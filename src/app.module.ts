import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AreasModule } from './areas/areas.module.js';
import { LineAllowlistGuard } from './auth/line-allowlist.guard.js';
import { HealthModule } from './health/health.module.js';
import { LineWebhookModule } from './line-webhook/line-webhook.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [PrismaModule, HealthModule, AreasModule, LineWebhookModule],
  providers: [
    {
      provide: APP_GUARD,
      useClass: LineAllowlistGuard,
    },
  ],
})
export class AppModule {}
