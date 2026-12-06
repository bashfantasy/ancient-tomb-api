import { createHmac } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AreasService } from '../areas/areas.service.js';
import { CraftMyPdfService } from './craftmypdf.service.js';
import { formatCurrency } from './flex-report.util.js';
import { LineWebhookService } from './line-webhook.service.js';

describe('LineWebhookService & CraftMyPdfService', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env['LINE_CHANNEL_SECRET'] = 'test-channel-secret';
    process.env['LINE_CHANNEL_ACCESS_TOKEN'] = 'test-channel-token';
    process.env['ALLOWED_LINE_USER_IDS'] = 'U_STANLEY,U_FAY';
    process.env['PUBLIC_WEB_ORIGIN'] = 'https://ancient-tomb.netlify.app';
    process.env['CRAFTMYPDF_API_KEY'] = 'test-craft-key';
    process.env['CRAFTMYPDF_TEMPLATE_ID'] = 'd8777b23aec43972';
    process.env['CRAFTMYPDF_TEMPLATE_VERSION'] = '8';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('verifies valid X-Line-Signature and rejects tampered signature', () => {
    const service = new LineWebhookService(
      {} as AreasService,
      new CraftMyPdfService(),
    );
    const rawBody = Buffer.from(JSON.stringify({ events: [] }), 'utf8');
    const validSig = createHmac('sha256', 'test-channel-secret')
      .update(rawBody)
      .digest('base64');

    expect(() => service.verifySignature(rawBody, validSig)).not.toThrow();
    expect(() => service.verifySignature(rawBody, 'bad-signature')).toThrow(
      UnauthorizedException,
    );
    expect(() => service.verifySignature(undefined, validSig)).toThrow(
      UnauthorizedException,
    );
  });

  it('replies unauthorized Flex Message for non-allowlisted user', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const service = new LineWebhookService(
      {} as AreasService,
      new CraftMyPdfService(),
    );

    await service.handleEvents([
      {
        type: 'message',
        replyToken: 'reply-1',
        source: { userId: 'U_OUTSIDER' },
        message: { type: 'text', text: '報表產生中' },
      },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const replyCall = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(replyCall[0]).toBe('https://api.line.me/v2/bot/message/reply');
    const body = JSON.parse(replyCall[1].body as string) as {
      messages: Array<{ altText: string; contents: { hero: { url: string } } }>;
    };
    expect(body.messages[0]?.altText).toBe('權限不足');
    expect(body.messages[0]?.contents.hero.url).toBe(
      'https://ancient-tomb.netlify.app/images/unauthorized.jpg',
    );
  });

  it('replies formatted Flex subtotal table when allowlisted user sends 報表產生中', async () => {
    const areasService = {
      getZoneSubtotals: vi.fn().mockResolvedValue({
        zones: [
          { areaId: 'A', total: 201200 },
          { areaId: 'Y', total: 24000 },
        ],
        grandTotal: 225200,
      }),
    } as unknown as AreasService;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const service = new LineWebhookService(areasService, new CraftMyPdfService());
    await service.handleEvents([
      {
        type: 'message',
        replyToken: 'reply-2',
        source: { userId: 'U_STANLEY' },
        message: { type: 'text', text: '報表產生中' },
      },
    ]);

    const replyCall = fetchMock.mock.calls[1] as [string, RequestInit];
    const bodyStr = replyCall[1].body as string;
    expect(bodyStr).toContain('古墓派 - 專業墓園管理');
    expect(bodyStr).toContain('201,200');
    expect(bodyStr).toContain('金額小計(元): 225,200');
    expect(formatCurrency(1333200)).toBe('1,333,200');
  });

  it('calls CraftMyPDF and replies carousel card when allowlisted user sends 列印檔產生中', async () => {
    const areasService = {
      findOccupiedForPrint: vi.fn().mockResolvedValue([
        {
          area_key: 'A1',
          ancestor: '祖先甲',
          descendant: '後代甲',
          bill: 1000,
          phone: '0912345678',
          remark: '',
        },
      ]),
    } as unknown as AreasService;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 })) // loading animation
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'success',
            file: 'https://cdn.craftmypdf.com/test.pdf',
          }),
          { status: 200 },
        ),
      ) // craftmypdf
      .mockResolvedValueOnce(new Response('{}', { status: 200 })); // line reply
    vi.stubGlobal('fetch', fetchMock);

    const service = new LineWebhookService(areasService, new CraftMyPdfService());
    await service.handleEvents([
      {
        type: 'message',
        replyToken: 'reply-3',
        source: { userId: 'U_FAY' },
        message: { type: 'text', text: '列印檔產生中' },
      },
    ]);

    const craftCall = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(craftCall[0]).toBe('https://api.craftmypdf.com/v1/create');
    const replyCall = fetchMock.mock.calls[2] as [string, RequestInit];
    const replyBody = replyCall[1].body as string;
    expect(replyBody).toContain('https://cdn.craftmypdf.com/test.pdf');
    expect(replyBody).toContain(
      'https://ancient-tomb.netlify.app/images/pdf-thumb.jpg',
    );
  });

  it('replies fallback error text when CraftMyPDF fails', async () => {
    const areasService = {
      findOccupiedForPrint: vi.fn().mockResolvedValue([]),
    } as unknown as AreasService;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('error', { status: 500 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const service = new LineWebhookService(areasService, new CraftMyPdfService());
    await service.handleEvents([
      {
        type: 'message',
        replyToken: 'reply-4',
        source: { userId: 'U_FAY' },
        message: { type: 'text', text: '列印檔產生中' },
      },
    ]);

    const replyCall = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(replyCall[1].body as string).toContain('列印檔產生失敗');
  });
});
