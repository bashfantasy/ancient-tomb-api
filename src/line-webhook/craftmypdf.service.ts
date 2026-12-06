import { Injectable, Logger } from '@nestjs/common';
import type { PrintableAreaItem } from '../areas/areas.service.js';

interface CraftMyPdfResponse {
  status?: string;
  file?: string;
  message?: string;
}

@Injectable()
export class CraftMyPdfService {
  private readonly logger = new Logger(CraftMyPdfService.name);

  async createPrintablePdf(items: PrintableAreaItem[]): Promise<string> {
    const apiKey = process.env['CRAFTMYPDF_API_KEY']?.trim();
    const templateId =
      process.env['CRAFTMYPDF_TEMPLATE_ID']?.trim() || 'd8777b23aec43972';
    const version = Number(process.env['CRAFTMYPDF_TEMPLATE_VERSION'] || 8);

    if (!apiKey) {
      throw new Error('CRAFTMYPDF_API_KEY is not configured');
    }

    const payload = {
      load_data_from: null,
      template_id: templateId,
      version,
      export_type: 'json',
      expiration: 60,
      output_file: '列印檔.pdf',
      is_cmyk: false,
      image_resample_res: 600,
      direct_download: 0,
      cloud_storage: 1,
      password_protected: false,
      data: {
        items,
      },
    };

    const response = await fetch('https://api.craftmypdf.com/v1/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.error(
        `CraftMyPDF HTTP ${response.status}: ${errorText.slice(0, 300)}`,
      );
      throw new Error(`CraftMyPDF HTTP ${response.status}`);
    }

    const data = (await response.json()) as CraftMyPdfResponse;
    if (data.status !== 'success' || !data.file) {
      this.logger.error(`CraftMyPDF failed: ${JSON.stringify(data)}`);
      throw new Error(data.message || 'CraftMyPDF generation failed');
    }

    return data.file;
  }
}
