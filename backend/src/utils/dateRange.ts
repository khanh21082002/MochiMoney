export type PeriodType = 'day' | 'week' | 'month' | 'quarter' | 'year';

export function getPeriodRange(period: PeriodType, refDateStr?: string): { start: Date; end: Date; label: string } {
  const base = refDateStr ? new Date(refDateStr) : new Date();
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const y = safeBase.getFullYear();
  const m = safeBase.getMonth();
  const d = safeBase.getDate();

  if (period === 'day') {
    const start = new Date(y, m, d, 0, 0, 0, 0);
    const end = new Date(y, m, d, 23, 59, 59, 999);
    return { start, end, label: `Ngày ${String(d).padStart(2, '0')}/${String(m + 1).padStart(2, '0')}/${y}` };
  }

  if (period === 'week') {
    const dayOfWeek = safeBase.getDay(); // 0 = Sun
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const start = new Date(y, m, d + diffToMonday, 0, 0, 0, 0);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
    return {
      start,
      end,
      label: `Tuần ${String(start.getDate()).padStart(2, '0')}/${String(start.getMonth() + 1).padStart(2, '0')} - ${String(end.getDate()).padStart(2, '0')}/${String(end.getMonth() + 1).padStart(2, '0')}/${y}`,
    };
  }

  if (period === 'quarter') {
    const q = Math.floor(m / 3);
    const start = new Date(y, q * 3, 1, 0, 0, 0, 0);
    const end = new Date(y, q * 3 + 3, 0, 23, 59, 59, 999);
    return { start, end, label: `Quý ${q + 1}/${y}` };
  }

  if (period === 'year') {
    const start = new Date(y, 0, 1, 0, 0, 0, 0);
    const end = new Date(y, 11, 31, 23, 59, 59, 999);
    return { start, end, label: `Năm ${y}` };
  }

  // Default: month
  const start = new Date(y, m, 1, 0, 0, 0, 0);
  const end = new Date(y, m + 1, 0, 23, 59, 59, 999);
  return { start, end, label: `Tháng ${m + 1}/${y}` };
}
