export interface AnnualWrappedShareData {
  year: number;
  name: string;
  locale: string;
  headline: string;
  summary: string;
  transactionCount: number;
  activeMonths: number;
  netCashFlow: string;
  topCategory: string;
  bestMonth: string;
  investmentHighlight?: string;
}

const WIDTH = 1080;
const HEIGHT = 1350;

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function fitText(
  context: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
  startSize: number,
  weight = 700,
) {
  let size = startSize;
  while (size > 28) {
    context.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
    if (context.measureText(value).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function wrapText(
  context: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
) {
  const words = value.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= maxWidth) line = next;
    else {
      if (line) lines.push(line);
      line = word;
    }
  });
  if (line) lines.push(line);
  const visible = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    let last = visible[maxLines - 1];
    while (context.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    visible[maxLines - 1] = `${last}…`;
  }
  visible.forEach((item, index) => context.fillText(item, x, y + (index * lineHeight)));
}

export async function createAnnualWrappedImage(data: AnnualWrappedShareData) {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not supported');

  const background = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, '#07152f');
  background.addColorStop(.55, '#102f72');
  background.addColorStop(1, '#164e63');
  context.fillStyle = background;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.globalAlpha = .14;
  context.fillStyle = '#60a5fa';
  context.beginPath();
  context.arc(930, 140, 270, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#2dd4bf';
  context.beginPath();
  context.arc(60, 1210, 310, 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;

  context.fillStyle = '#ffffff';
  context.font = '700 34px Inter, system-ui, sans-serif';
  context.fillText('FinTrack', 78, 92);
  context.fillStyle = '#93c5fd';
  context.font = '700 22px Inter, system-ui, sans-serif';
  context.textAlign = 'right';
  context.fillText(`WRAPPED ${data.year}`, 1002, 90);
  context.textAlign = 'left';

  context.fillStyle = '#bfdbfe';
  context.font = '500 25px Inter, system-ui, sans-serif';
  context.fillText(data.name, 78, 176);
  context.fillStyle = '#ffffff';
  const headlineSize = fitText(context, data.headline, 924, 72, 750);
  context.font = `750 ${headlineSize}px Inter, system-ui, sans-serif`;
  wrapText(context, data.headline, 78, 255, 924, headlineSize * 1.12, 2);

  const cards = [
    { label: data.locale.startsWith('id') ? 'TRANSAKSI' : 'TRANSACTIONS', value: String(data.transactionCount), detail: `${data.activeMonths}/12 ${data.locale.startsWith('id') ? 'bulan aktif' : 'active months'}` },
    { label: data.locale.startsWith('id') ? 'ARUS KAS BERSIH' : 'NET CASH FLOW', value: data.netCashFlow, detail: data.locale.startsWith('id') ? 'Sepanjang tahun' : 'Across the year' },
    { label: data.locale.startsWith('id') ? 'KATEGORI TERATAS' : 'TOP CATEGORY', value: data.topCategory, detail: data.locale.startsWith('id') ? 'Pengeluaran terbesar' : 'Largest spending area' },
    { label: data.locale.startsWith('id') ? 'BULAN TERBAIK' : 'BEST MONTH', value: data.bestMonth, detail: data.locale.startsWith('id') ? 'Berdasarkan arus kas' : 'Based on cash flow' },
  ];

  cards.forEach((card, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = 78 + (column * 468);
    const y = 470 + (row * 216);
    roundedRect(context, x, y, 438, 184, 26);
    context.fillStyle = 'rgba(255,255,255,.09)';
    context.fill();
    context.strokeStyle = 'rgba(191,219,254,.22)';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = '#93c5fd';
    context.font = '700 18px Inter, system-ui, sans-serif';
    context.fillText(card.label, x + 28, y + 42);
    context.fillStyle = '#ffffff';
    const valueSize = fitText(context, card.value, 382, 42, 750);
    context.font = `750 ${valueSize}px Inter, system-ui, sans-serif`;
    context.fillText(card.value, x + 28, y + 103);
    context.fillStyle = '#bfdbfe';
    context.font = '500 19px Inter, system-ui, sans-serif';
    context.fillText(card.detail, x + 28, y + 145);
  });

  roundedRect(context, 78, 924, 924, 224, 30);
  context.fillStyle = 'rgba(3,15,38,.42)';
  context.fill();
  context.fillStyle = '#5eead4';
  context.font = '700 19px Inter, system-ui, sans-serif';
  context.fillText(data.locale.startsWith('id') ? 'TAHUNMU DALAM SATU KALIMAT' : 'YOUR YEAR IN ONE SENTENCE', 110, 972);
  context.fillStyle = '#ffffff';
  context.font = '600 31px Inter, system-ui, sans-serif';
  wrapText(context, data.summary, 110, 1024, 860, 43, 3);
  if (data.investmentHighlight) {
    context.fillStyle = '#99f6e4';
    context.font = '600 19px Inter, system-ui, sans-serif';
    context.fillText(data.investmentHighlight, 110, 1120);
  }

  context.fillStyle = '#bfdbfe';
  context.font = '500 18px Inter, system-ui, sans-serif';
  context.fillText(data.locale.startsWith('id') ? 'Dibuat dari data pribadi Anda di FinTrack' : 'Created from your personal FinTrack data', 78, 1270);
  context.textAlign = 'right';
  context.fillStyle = '#ffffff';
  context.font = '700 19px Inter, system-ui, sans-serif';
  context.fillText('fintrack-mentor.vercel.app', 1002, 1270);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Unable to create image')), 'image/png', 1);
  });
}

export function downloadAnnualWrappedImage(blob: Blob, year: number) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `FinTrack-Wrapped-${year}.png`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
