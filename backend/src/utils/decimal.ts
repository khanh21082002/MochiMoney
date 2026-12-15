import { Prisma } from '@prisma/client';

export function toDecimal(value: string | number | Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

export function decimalToNumber(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(new Prisma.Decimal(value).toFixed(2));
}

export function formatVND(amount: number | Prisma.Decimal): string {
  const num = typeof amount === 'number' ? amount : decimalToNumber(amount);
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(num))}đ`;
}
