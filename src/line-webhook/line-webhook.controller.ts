import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/public.decorator.js';
import {
  LineWebhookService,
  type LineWebhookEvent,
} from './line-webhook.service.js';

interface LineWebhookPayload {
  events?: LineWebhookEvent[];
}

@ApiTags('LINE Webhook')
@Controller('api/v1/line')
export class LineWebhookController {
  constructor(private readonly lineWebhookService: LineWebhookService) {}

  @Post('webhook')
  @Public()
  @HttpCode(200)
  async handleWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-line-signature') signature: string | undefined,
    @Body() body: LineWebhookPayload,
  ) {
    this.lineWebhookService.verifySignature(req.rawBody, signature);
    const events = Array.isArray(body?.events) ? body.events : [];
    await this.lineWebhookService.handleEvents(events);
    return { status: 'ok' };
  }
}
