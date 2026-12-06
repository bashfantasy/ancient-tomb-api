import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { AreasService } from '../areas/areas.service.js';
import { parseAllowlist } from '../auth/line-allowlist.guard.js';
import { CraftMyPdfService } from './craftmypdf.service.js';
import {
  buildPdfCarouselMessage,
  buildSubtotalFlexMessage,
  buildUnauthorizedFlexMessage,
  formatTaipeiTimestamp,
} from './flex-report.util.js';

export interface LineWebhookEvent {
  type?: string;
  replyToken?: string;
  source?: {
    type?: string;
    userId?: string;
  };
  message?: {
    type?: string;
    text?: string;
  };
}

@Injectable()
export class LineWebhookService {
  private readonly logger = new Logger(LineWebhookService.name);

  constructor(
    private readonly areasService: AreasService,
    private readonly craftMyPdfService: CraftMyPdfService,
  ) {}

  verifySignature(rawBody: Buffer | undefined, signature?: string): void {
    const channelSecret = process.env['LINE_CHANNEL_SECRET']?.trim();
    if (!channelSecret) {
      throw new UnauthorizedException('LINE_CHANNEL_SECRET is not configured');
    }
    if (!rawBody || !signature) {
      throw new UnauthorizedException('Missing LINE webhook signature');
    }

    const expected = createHmac('sha256', channelSecret)
      .update(rawBody)
      .digest('base64');

    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(signature.trim(), 'utf8');

    if (
      expectedBuf.length !== actualBuf.length ||
      !timingSafeEqual(expectedBuf, actualBuf)
    ) {
      throw new UnauthorizedException('Invalid LINE webhook signature');
    }
  }

  async handleEvents(events: LineWebhookEvent[]): Promise<void> {
    await Promise.all(events.map((event) => this.handleEvent(event)));
  }

  private async handleEvent(event: LineWebhookEvent): Promise<void> {
    const userId = event.source?.userId;
    const replyToken = event.replyToken;
    if (!userId || !replyToken) {
      return;
    }

    const accessToken = process.env['LINE_CHANNEL_ACCESS_TOKEN']?.trim();
    if (!accessToken) {
      this.logger.error('LINE_CHANNEL_ACCESS_TOKEN is not configured');
      return;
    }

    const publicWebOrigin = (
      process.env['PUBLIC_WEB_ORIGIN']?.trim() ||
      'https://ancient-tomb.netlify.app'
    ).replace(/\/+$/, '');

    await this.startLoadingAnimation(accessToken, userId, 60);

    const allowlist = parseAllowlist(process.env['ALLOWED_LINE_USER_IDS']);
    if (!allowlist.has(userId)) {
      const msg = buildUnauthorizedFlexMessage(
        `${publicWebOrigin}/images/unauthorized.jpg`,
      );
      await this.replyMessage(accessToken, replyToken, [msg]);
      return;
    }

    if (event.type !== 'message' || event.message?.type !== 'text') {
      return;
    }

    const text = event.message.text?.trim();
    if (text === '報表產生中') {
      try {
        const { zones, grandTotal } =
          await this.areasService.getZoneSubtotals();
        const dateStr = formatTaipeiTimestamp();
        const flexMsg = buildSubtotalFlexMessage(zones, grandTotal, dateStr);
        await this.replyMessage(accessToken, replyToken, [flexMsg]);
      } catch (err) {
        this.logger.error('Failed to generate subtotal report', err);
        await this.replyMessage(accessToken, replyToken, [
          { type: 'text', text: '報表產生失敗' },
        ]);
      }
      return;
    }

    if (text === '列印檔產生中') {
      try {
        const items = await this.areasService.findOccupiedForPrint();
        const fileUrl = await this.craftMyPdfService.createPrintablePdf(items);
        const dateStr = formatTaipeiTimestamp();
        const carouselMsg = buildPdfCarouselMessage(
          fileUrl,
          dateStr,
          `${publicWebOrigin}/images/pdf-thumb.jpg`,
        );
        await this.replyMessage(accessToken, replyToken, [carouselMsg]);
      } catch (err) {
        this.logger.error('Failed to generate printable PDF', err);
        await this.replyMessage(accessToken, replyToken, [
          { type: 'text', text: '列印檔產生失敗' },
        ]);
      }
    }
  }

  private async startLoadingAnimation(
    accessToken: string,
    chatId: string,
    loadingSeconds: number,
  ): Promise<void> {
    try {
      await fetch('https://api.line.me/v2/bot/chat/loading/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ chatId, loadingSeconds }),
        signal: AbortSignal.timeout(5000),
      });
    } catch (err) {
      this.logger.warn(`startLoadingAnimation failed: ${String(err)}`);
    }
  }

  private async replyMessage(
    accessToken: string,
    replyToken: string,
    messages: Record<string, unknown>[],
  ): Promise<void> {
    const response = await fetch('https://api.line.me/v2/bot/message/reply', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ replyToken, messages }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.error(
        `LINE replyMessage HTTP ${response.status}: ${errorText.slice(0, 300)}`,
      );
    }
  }
}
