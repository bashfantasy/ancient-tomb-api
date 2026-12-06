import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AreasService } from './areas.service.js';

describe('AreasService', () => {
  it('searches areas by keyword and maps raw rows to AreaItem', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([
        {
          area_id: 'A',
          area_no: 1,
          ancestor: '先人甲',
          descendant: '孝男甲',
          bill: 2000,
          phone: '0912345678',
          remark: '備註',
        },
      ]),
    } as unknown as PrismaService;

    const service = new AreasService(prisma);
    const result = await service.searchByKeyword('A1');

    expect(result).toEqual([
      {
        areaId: 'A',
        areaNo: 1,
        ancestor: '先人甲',
        descendant: '孝男甲',
        bill: 2000,
        phone: '0912345678',
        remark: '備註',
      },
    ]);
  });

  it('updates an existing area inside a transaction', async () => {
    const tx = {
      area: {
        findUnique: vi.fn().mockResolvedValue({ areaId: 'A', areaNo: 1 }),
        update: vi.fn().mockResolvedValue({
          areaId: 'A',
          areaNo: 1,
          ancestor: '王老先生',
          descendant: '王小明',
          bill: 1500,
          phone: '0900111222',
          remark: '已繳',
        }),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaService;

    const service = new AreasService(prisma);
    const updated = await service.updateArea('a', 1, {
      ancestor: ' 王老先生 ',
      descendant: '王小明',
      bill: 1500,
      phone: '0900111222',
      remark: '已繳',
    });

    expect(tx.area.update).toHaveBeenCalledWith({
      where: { areaId_areaNo: { areaId: 'A', areaNo: 1 } },
      data: {
        ancestor: '王老先生',
        descendant: '王小明',
        bill: 1500,
        phone: '0900111222',
        remark: '已繳',
      },
    });
    expect(updated.bill).toBe(1500);
  });

  it('resets an existing area to empty fields and bill 0', async () => {
    const tx = {
      area: {
        findUnique: vi.fn().mockResolvedValue({ areaId: 'B', areaNo: 12 }),
        update: vi.fn().mockResolvedValue({
          areaId: 'B',
          areaNo: 12,
          ancestor: '',
          descendant: '',
          bill: 0,
          phone: '',
          remark: '',
        }),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaService;

    const service = new AreasService(prisma);
    const reset = await service.resetArea('B', 12);

    expect(reset).toEqual({
      areaId: 'B',
      areaNo: 12,
      ancestor: '',
      descendant: '',
      bill: 0,
      phone: '',
      remark: '',
    });
  });

  it('throws NotFoundException when updating or resetting non-existent plot', async () => {
    const tx = {
      area: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaService;

    const service = new AreasService(prisma);
    await expect(service.updateArea('Z', 99, { bill: 100 })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.resetArea('Z', 99)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('aggregates zone subtotals and grand total', async () => {
    const prisma = {
      area: {
        groupBy: vi.fn().mockResolvedValue([
          { areaId: 'A', _sum: { bill: 201200 } },
          { areaId: 'B', _sum: { bill: 207100 } },
        ]),
      },
    } as unknown as PrismaService;

    const service = new AreasService(prisma);
    const summary = await service.getZoneSubtotals();
    expect(summary).toEqual({
      zones: [
        { areaId: 'A', total: 201200 },
        { areaId: 'B', total: 207100 },
      ],
      grandTotal: 408300,
    });
  });
});
