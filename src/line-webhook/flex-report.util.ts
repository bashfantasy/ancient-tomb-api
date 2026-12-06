import type { ZoneSubtotal } from '../areas/areas.service.js';

export function formatTaipeiTimestamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  const hour = map['hour'] === '24' ? '00' : (map['hour'] ?? '00');
  return `${map['year']}-${map['month']}-${map['day']} ${hour}:${map['minute']}:${map['second']}`;
}

export function formatCurrency(amount: number): string {
  return Math.trunc(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function buildSubtotalFlexMessage(
  zones: ZoneSubtotal[],
  grandTotal: number,
  dateStr: string,
): Record<string, unknown> {
  const zoneRows = zones.map((zone) => ({
    offsetTop: '10px',
    layout: 'horizontal',
    borderColor: '#3E007C',
    borderWidth: '1px',
    type: 'box',
    contents: [
      {
        layout: 'vertical',
        borderColor: '#3E007C',
        borderWidth: '1px',
        width: '50px',
        height: '25px',
        type: 'box',
        contents: [
          {
            size: 'sm',
            text: `${zone.areaId}區`,
            align: 'center',
            type: 'text',
          },
        ],
      },
      {
        layout: 'vertical',
        borderColor: '#3E007C',
        borderWidth: '1px',
        type: 'box',
        contents: [{ type: 'filler' }],
      },
      {
        layout: 'vertical',
        borderColor: '#3E007C',
        borderWidth: '1px',
        width: '70px',
        type: 'box',
        contents: [
          {
            size: 'sm',
            text: formatCurrency(zone.total),
            align: 'end',
            type: 'text',
          },
        ],
      },
    ],
  }));

  return {
    type: 'flex',
    altText: '產生報表',
    contents: {
      size: 'giga',
      type: 'bubble',
      body: {
        layout: 'vertical',
        type: 'box',
        contents: [
          {
            layout: 'horizontal',
            type: 'box',
            contents: [
              {
                layout: 'vertical',
                type: 'box',
                contents: [
                  {
                    layout: 'baseline',
                    paddingTop: '10px',
                    type: 'box',
                    contents: [
                      {
                        weight: 'bold',
                        text: '古墓派 - 專業墓園管理',
                        align: 'center',
                        type: 'text',
                      },
                    ],
                  },
                ],
              },
              {
                layout: 'vertical',
                backgroundColor: '#ECD9FF66',
                width: '150px',
                type: 'box',
                cornerRadius: '5px',
                contents: [{ type: 'filler' }],
              },
            ],
          },
          {
            layout: 'vertical',
            offsetTop: '5px',
            borderColor: '#3E007C',
            borderWidth: '2px',
            type: 'box',
            paddingAll: '5px',
            contents: [
              {
                layout: 'horizontal',
                type: 'box',
                contents: [
                  {
                    layout: 'vertical',
                    type: 'box',
                    contents: [
                      {
                        size: 'sm',
                        text: `日期: ${dateStr}`,
                        type: 'text',
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            offsetTop: '10px',
            layout: 'horizontal',
            backgroundColor: '#ECD9FF66',
            borderColor: '#3E007C',
            borderWidth: '1px',
            type: 'box',
            contents: [
              {
                layout: 'vertical',
                borderColor: '#3E007C',
                borderWidth: '1px',
                width: '50px',
                type: 'box',
                contents: [
                  {
                    size: 'sm',
                    flex: 1,
                    text: '區域',
                    type: 'text',
                    align: 'center',
                  },
                ],
              },
              {
                layout: 'vertical',
                borderColor: '#3E007C',
                borderWidth: '1px',
                type: 'box',
                contents: [
                  {
                    size: 'sm',
                    text: '備註',
                    type: 'text',
                    align: 'center',
                  },
                ],
              },
              {
                layout: 'vertical',
                borderColor: '#3E007C',
                borderWidth: '1px',
                width: '70px',
                type: 'box',
                contents: [
                  {
                    size: 'sm',
                    text: '金額(元)',
                    align: 'center',
                    type: 'text',
                  },
                ],
              },
            ],
          },
          ...zoneRows,
          {
            offsetTop: '30px',
            layout: 'horizontal',
            paddingBottom: '20px',
            type: 'box',
            contents: [
              {
                layout: 'vertical',
                type: 'box',
                contents: [
                  {
                    layout: 'baseline',
                    type: 'box',
                    contents: [
                      {
                        size: 'sm',
                        flex: 1,
                        text: `金額小計(元): ${formatCurrency(grandTotal)}`,
                        type: 'text',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  };
}

export function buildPdfCarouselMessage(
  fileUrl: string,
  dateStr: string,
  thumbnailUrl: string,
): Record<string, unknown> {
  return {
    type: 'template',
    altText: '產生 PDF 列印檔',
    template: {
      type: 'carousel',
      imageAspectRatio: 'rectangle',
      imageSize: 'cover',
      columns: [
        {
          thumbnailImageUrl: thumbnailUrl,
          imageBackgroundColor: '#FFFFFF',
          title: '產生 PDF 列印檔',
          text: `檔案 60 分鐘內有效\n${dateStr} 開始計時`,
          actions: [
            {
              type: 'uri',
              label: '開啟列印檔',
              uri: fileUrl,
            },
          ],
        },
      ],
    },
  };
}

export function buildUnauthorizedFlexMessage(
  heroImageUrl: string,
): Record<string, unknown> {
  return {
    type: 'flex',
    altText: '權限不足',
    contents: {
      type: 'bubble',
      hero: {
        type: 'image',
        url: heroImageUrl,
        size: 'full',
        aspectRatio: '4:3',
        aspectMode: 'cover',
        backgroundColor: '#FBF3D9',
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: [
          {
            type: 'text',
            text: '權限不足',
            size: 'lg',
            align: 'center',
            color: '#1D1203',
            wrap: true,
          },
        ],
      },
      styles: {
        body: {
          backgroundColor: '#FFFFFF',
        },
      },
    },
  };
}
