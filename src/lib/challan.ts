import type { Order } from '../../shared/types.ts';
import { formatBDT, formatDateBn, formatOrderStatus, formatPaymentMethod } from './format.ts';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export async function downloadOrderChallan(order: Order, storeBio?: string): Promise<void> {
  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Proceed even if font readiness API unavailable
  }

  const width = 920;
  const padX = 56;
  const contentW = width - padX * 2;
  const dpr = 2;

  const tempCanvas = document.createElement('canvas');
  const tempCtx = tempCanvas.getContext('2d');
  if (!tempCtx) return;

  const fontStack = '"Noto Sans Bengali", "Plus Jakarta Sans", system-ui, sans-serif';
  tempCtx.font = `400 20px ${fontStack}`;

  const addressLines = wrapText(tempCtx, order.address || '-', contentW - 180);
  const bioLines = storeBio?.trim() ? wrapText(tempCtx, storeBio.trim(), contentW) : [];

  const rowHeights = order.items.map((item) => {
    tempCtx.font = `600 20px ${fontStack}`;
    const titleLines = wrapText(tempCtx, `${item.title} (${item.variantLabel})`, 460);
    return Math.max(54, titleLines.length * 28 + 24);
  });
  const itemsTotalH = rowHeights.reduce((a, b) => a + b, 0);

  const headerH = 148;
  const metaH = 132;
  const customerH = 112 + addressLines.length * 28;
  const tableHeaderH = 48;
  const totalsH = 152;
  const paymentH = 122;
  const footerH = bioLines.length > 0 ? 78 + bioLines.length * 26 : 68;
  const height = headerH + metaH + customerH + tableHeaderH + itemsTotalH + totalsH + paymentH + footerH + 40;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  // Clean crisp white printable invoice surface
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Outer hairline border
  ctx.strokeStyle = '#E5DCE0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Top dark luxury header band
  ctx.fillStyle = '#140D11';
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = '#9F2A47';
  ctx.fillRect(0, headerH - 6, width, 6);

  ctx.fillStyle = '#F5ECE8';
  ctx.font = `700 40px ${fontStack}`;
  ctx.textAlign = 'left';
  ctx.fillText('NISHI - 18+', padX, 68);

  ctx.fillStyle = '#D8B898';
  ctx.font = `500 20px ${fontStack}`;
  ctx.fillText('অর্ডার চালান  ·  Order Challan', padX, 106);

  const statusMeta = formatOrderStatus(order.status);
  ctx.fillStyle = order.status === 'confirmed' || order.status === 'delivered' ? '#1C3A2F' : '#3B2816';
  ctx.beginPath();
  ctx.roundRect(width - padX - 180, 48, 180, 46, 10);
  ctx.fill();
  ctx.fillStyle = order.status === 'confirmed' || order.status === 'delivered' ? '#8FD4B6' : '#F3C88B';
  ctx.font = `600 18px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText(statusMeta.label, width - padX - 90, 77);
  ctx.textAlign = 'left';

  let y = headerH + 40;

  // Order metadata box
  ctx.fillStyle = '#FBF7F8';
  ctx.strokeStyle = '#EAE0E4';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, 96, 12);
  ctx.fill();
  ctx.stroke();

  const colW = contentW / 3;
  ctx.fillStyle = '#7D6A70';
  ctx.font = `500 15px ${fontStack}`;
  ctx.fillText('অর্ডার নম্বর', padX + 24, y + 32);
  ctx.fillText('তারিখ', padX + 24 + colW, y + 32);
  ctx.fillText('স্ট্যাটাস', padX + 24 + colW * 2, y + 32);

  ctx.fillStyle = '#140D11';
  ctx.font = `700 22px ${fontStack}`;
  ctx.fillText(order.referenceCode, padX + 24, y + 66);
  ctx.font = `600 20px ${fontStack}`;
  ctx.fillText(formatDateBn(order.createdAt), padX + 24 + colW, y + 66);
  ctx.fillStyle = order.status === 'confirmed' || order.status === 'delivered' ? '#1F6A52' : '#9A6316';
  ctx.fillText(statusMeta.label, padX + 24 + colW * 2, y + 66);

  y += 126;

  // Customer info
  ctx.fillStyle = '#9F2A47';
  ctx.font = `700 18px ${fontStack}`;
  ctx.fillText('গ্রাহকের তথ্য', padX, y + 20);
  y += 38;

  const drawInfoRow = (label: string, value: string, yPos: number) => {
    ctx.fillStyle = '#7D6A70';
    ctx.font = `500 18px ${fontStack}`;
    ctx.fillText(label, padX, yPos);
    ctx.fillStyle = '#1C1418';
    ctx.font = `500 19px ${fontStack}`;
    ctx.fillText(value, padX + 160, yPos);
  };

  drawInfoRow('প্রাপক:', order.recipientDisplay || '-', y + 8);
  y += 32;
  drawInfoRow('মোবাইল:', order.phone || '-', y + 8);
  y += 32;
  ctx.fillStyle = '#7D6A70';
  ctx.font = `500 18px ${fontStack}`;
  ctx.fillText('ঠিকানা:', padX, y + 8);
  ctx.fillStyle = '#1C1418';
  ctx.font = `500 19px ${fontStack}`;
  addressLines.forEach((line, idx) => {
    ctx.fillText(line, padX + 160, y + 8 + idx * 28);
  });
  y += addressLines.length * 28 + 26;

  // Ordered items table header
  ctx.fillStyle = '#140D11';
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, tableHeaderH, 8);
  ctx.fill();

  ctx.fillStyle = '#F5ECE8';
  ctx.font = `600 17px ${fontStack}`;
  ctx.fillText('পণ্যের বিবরণ', padX + 20, y + 30);
  ctx.textAlign = 'center';
  ctx.fillText('পরিমাণ', padX + contentW - 230, y + 30);
  ctx.textAlign = 'right';
  ctx.fillText('মূল্য', padX + contentW - 120, y + 30);
  ctx.fillText('মোট', padX + contentW - 20, y + 30);
  ctx.textAlign = 'left';
  y += tableHeaderH;

  // Items rows
  order.items.forEach((item, idx) => {
    const rh = rowHeights[idx];
    if (idx % 2 === 1) {
      ctx.fillStyle = '#FBF7F8';
      ctx.fillRect(padX, y, contentW, rh);
    }
    ctx.strokeStyle = '#EAE0E4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + rh);
    ctx.lineTo(padX + contentW, y + rh);
    ctx.stroke();

    ctx.fillStyle = '#1C1418';
    ctx.font = `600 19px ${fontStack}`;
    const titleLines = wrapText(ctx, `${item.title} (${item.variantLabel})`, 460);
    titleLines.forEach((ln, li) => {
      ctx.fillText(ln, padX + 20, y + 32 + li * 26);
    });

    ctx.textAlign = 'center';
    ctx.font = `500 19px ${fontStack}`;
    ctx.fillText(String(item.quantity), padX + contentW - 230, y + 32);

    ctx.textAlign = 'right';
    ctx.fillText(formatBDT(item.unitPrice), padX + contentW - 120, y + 32);
    ctx.font = `600 19px ${fontStack}`;
    ctx.fillText(formatBDT(item.lineTotal), padX + contentW - 20, y + 32);
    ctx.textAlign = 'left';

    y += rh;
  });

  // Totals block
  y += 22;
  const drawTotalRow = (label: string, value: string, bold = false) => {
    ctx.fillStyle = bold ? '#140D11' : '#5E4E53';
    ctx.font = `${bold ? 700 : 500} ${bold ? 24 : 19}px ${fontStack}`;
    ctx.textAlign = 'right';
    ctx.fillText(label, padX + contentW - 170, y);
    ctx.fillStyle = bold ? '#9F2A47' : '#1C1418';
    ctx.fillText(value, padX + contentW - 20, y);
    ctx.textAlign = 'left';
  };

  drawTotalRow('সাবটোটাল:', formatBDT(order.subtotal));
  y += 32;
  drawTotalRow('ডেলিভারি চার্জ:', order.deliveryFee === 0 ? 'ফ্রি' : formatBDT(order.deliveryFee));
  y += 20;
  ctx.strokeStyle = '#9F2A47';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + contentW - 340, y);
  ctx.lineTo(padX + contentW, y);
  ctx.stroke();
  y += 34;
  drawTotalRow('সর্বমোট:', formatBDT(order.total), true);
  y += 42;

  // Payment summary bar
  ctx.fillStyle = '#F6EFF1';
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, 88, 12);
  ctx.fill();

  ctx.fillStyle = '#7D6A70';
  ctx.font = `500 16px ${fontStack}`;
  ctx.fillText('পেমেন্ট মাধ্যম', padX + 24, y + 32);
  ctx.fillText('প্রেরক নম্বর', padX + 24 + contentW / 3, y + 32);
  ctx.fillText('Transaction ID', padX + 24 + (contentW / 3) * 2, y + 32);

  ctx.fillStyle = '#140D11';
  ctx.font = `600 19px ${fontStack}`;
  ctx.fillText(formatPaymentMethod(order.paymentMethod), padX + 24, y + 64);
  ctx.fillText(order.paymentSenderNumber || '-', padX + 24 + contentW / 3, y + 64);
  ctx.fillText(order.paymentTrxId || '-', padX + 24 + (contentW / 3) * 2, y + 64);
  y += 118;

  // Footer + bio
  ctx.strokeStyle = '#EAE0E4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(padX + contentW, y);
  ctx.stroke();
  y += 30;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7D6A70';
  ctx.font = `500 16px ${fontStack}`;
  if (bioLines.length > 0) {
    bioLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, y + i * 24);
    });
    y += bioLines.length * 24 + 8;
  }
  ctx.fillStyle = '#927E82';
  ctx.font = `500 15px ${fontStack}`;
  ctx.fillText('ধন্যবাদ · Nishi - 18+', width / 2, y + 4);

  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `NISHI-Challan-${order.referenceCode}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
