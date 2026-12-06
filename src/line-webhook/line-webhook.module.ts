import { Module } from '@nestjs/common';
import { AreasModule } from '../areas/areas.module.js';
import { CraftMyPdfService } from './craftmypdf.service.js';
import { LineWebhookController } from './line-webhook.controller.js';
import { LineWebhookService } from './line-webhook.service.js';

@Module({
  imports: [AreasModule],
  controllers: [LineWebhookController],
  providers: [CraftMyPdfService, LineWebhookService],
})
export class LineWebhookModule {}
