import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateAreaDto } from './dto/update-area.dto.js';

export interface AreaItem {
  areaId: string;
  areaNo: number;
  ancestor: string;
  descendant: string;
  bill: number;
  phone: string;
  remark: string;
}

export interface ZoneSubtotal {
  areaId: string;
  total: number;
}

export interface PrintableAreaItem {
  area_key: string;
  ancestor: string;
  descendant: string;
  bill: number;
  phone: string;
  remark: string;
}

interface RawAreaRow {
  area_id: string;
  area_no: number;
  ancestor: string;
  descendant: string;
  bill: number;
  phone: string;
  remark: string;
}

@Injectable()
export class AreasService {
  constructor(private readonly prisma: PrismaService) {}

  async searchByKeyword(keyword?: string): Promise<AreaItem[]> {
    const trimmed = (keyword ?? '').trim();
    const pattern = `%${trimmed}%`;

    const rows = await this.prisma.$queryRaw<RawAreaRow[]>`
      SELECT area_id, area_no, ancestor, descendant, bill, phone, remark
      FROM areas
      WHERE (area_id || area_no::text) ILIKE ${pattern}
         OR descendant ILIKE ${pattern}
      ORDER BY area_id ASC, area_no ASC
    `;

    return rows.map((row) => ({
      areaId: row.area_id,
      areaNo: Number(row.area_no),
      ancestor: row.ancestor,
      descendant: row.descendant,
      bill: Number(row.bill),
      phone: row.phone,
      remark: row.remark,
    }));
  }

  async updateArea(
    areaId: string,
    areaNo: number,
    dto: UpdateAreaDto,
  ): Promise<AreaItem> {
    const normalizedId = areaId.trim().toUpperCase();

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.area.findUnique({
        where: {
          areaId_areaNo: { areaId: normalizedId, areaNo },
        },
      });

      if (!existing) {
        throw new NotFoundException(`查無區碼 ${normalizedId}${areaNo}`);
      }

      const updated = await tx.area.update({
        where: {
          areaId_areaNo: { areaId: normalizedId, areaNo },
        },
        data: {
          ancestor: (dto.ancestor ?? '').trim(),
          descendant: (dto.descendant ?? '').trim(),
          bill: dto.bill ?? 0,
          phone: (dto.phone ?? '').trim(),
          remark: (dto.remark ?? '').trim(),
        },
      });

      return {
        areaId: updated.areaId,
        areaNo: updated.areaNo,
        ancestor: updated.ancestor,
        descendant: updated.descendant,
        bill: updated.bill,
        phone: updated.phone,
        remark: updated.remark,
      };
    });
  }

  async resetArea(areaId: string, areaNo: number): Promise<AreaItem> {
    const normalizedId = areaId.trim().toUpperCase();

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.area.findUnique({
        where: {
          areaId_areaNo: { areaId: normalizedId, areaNo },
        },
      });

      if (!existing) {
        throw new NotFoundException(`查無區碼 ${normalizedId}${areaNo}`);
      }

      const updated = await tx.area.update({
        where: {
          areaId_areaNo: { areaId: normalizedId, areaNo },
        },
        data: {
          ancestor: '',
          descendant: '',
          bill: 0,
          phone: '',
          remark: '',
        },
      });

      return {
        areaId: updated.areaId,
        areaNo: updated.areaNo,
        ancestor: updated.ancestor,
        descendant: updated.descendant,
        bill: updated.bill,
        phone: updated.phone,
        remark: updated.remark,
      };
    });
  }

  async getZoneSubtotals(): Promise<{
    zones: ZoneSubtotal[];
    grandTotal: number;
  }> {
    const grouped = await this.prisma.area.groupBy({
      by: ['areaId'],
      _sum: { bill: true },
      orderBy: { areaId: 'asc' },
    });

    const zones: ZoneSubtotal[] = grouped.map((row) => ({
      areaId: row.areaId,
      total: Number(row._sum.bill ?? 0),
    }));

    const grandTotal = zones.reduce((acc, item) => acc + item.total, 0);
    return { zones, grandTotal };
  }

  async findOccupiedForPrint(): Promise<PrintableAreaItem[]> {
    const rows = await this.prisma.area.findMany({
      where: {
        NOT: {
          descendant: '',
        },
      },
      orderBy: [{ areaId: 'asc' }, { areaNo: 'asc' }],
    });

    return rows
      .filter((row) => row.descendant.trim().length > 0)
      .map((row) => ({
        area_key: `${row.areaId}${row.areaNo}`,
        ancestor: row.ancestor,
        descendant: row.descendant,
        bill: row.bill,
        phone: row.phone,
        remark: row.remark,
      }));
  }
}
