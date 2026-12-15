import dayjs from 'dayjs';

export function formatCurrency(amount: number | string, currency = 'VND'): string {
  const numeric = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(numeric)) return '0đ';

  if (currency === 'VND') {
    const formatted = new Intl.NumberFormat('vi-VN', {
      maximumFractionDigits: 0,
    }).format(Math.round(numeric));
    return `${formatted}đ`;
  }

  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatShortCurrency(amount: number | string): string {
  const numeric = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(numeric)) return '0đ';
  const abs = Math.abs(numeric);
  const sign = numeric < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}tỷ`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}tr`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)}đ`;
}

export function formatDateVN(date: string | Date | null | undefined, format = 'DD/MM/YYYY'): string {
  if (!date) return '—';
  const d = dayjs(date);
  if (!d.isValid()) return '—';
  return d.format(format);
}

export function toDateInputValue(date?: string | Date | null): string {
  const d = date ? dayjs(date) : dayjs();
  return d.isValid() ? d.format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD');
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Tiền mặt',
  BANK_TRANSFER: 'Chuyển khoản',
  E_WALLET: 'Ví điện tử',
  CREDIT_CARD: 'Thẻ tín dụng',
  OTHER: 'Khác',
};

export const WALLET_TYPE_LABELS: Record<string, string> = {
  CASH: 'Tiền mặt',
  BANK: 'Tài khoản ngân hàng',
  E_WALLET: 'Ví điện tử',
  CREDIT_CARD: 'Thẻ tín dụng',
  CUSTOM: 'Ví tùy chỉnh',
};

export const FREQUENCY_LABELS: Record<string, string> = {
  DAILY: 'Hằng ngày',
  WEEKLY: 'Hằng tuần',
  MONTHLY: 'Hằng tháng',
  YEARLY: 'Hằng năm',
};

export const PASTEL_PALETTE = [
  '#F7A8B8',
  '#C5B4E3',
  '#98E2C6',
  '#FFD3B6',
  '#A8D8EA',
  '#F9C784',
  '#FFAAA5',
  '#B5EAD7',
  '#E8B4F8',
  '#F8BBD0',
  '#FFE0AC',
  '#D3C5E5',
];
