import { CategoryType } from '@prisma/client';

export interface DefaultCategoryDef {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

export const DEFAULT_EXPENSE_CATEGORIES: DefaultCategoryDef[] = [
  { name: 'Ăn uống', type: 'EXPENSE', icon: 'utensils', color: '#F7A8B8' },
  { name: 'Mua sắm', type: 'EXPENSE', icon: 'shopping-bag', color: '#E8B4F8' },
  { name: 'Đi lại', type: 'EXPENSE', icon: 'car', color: '#A8D8EA' },
  { name: 'Nhà ở', type: 'EXPENSE', icon: 'home', color: '#FFD3B6' },
  { name: 'Hóa đơn', type: 'EXPENSE', icon: 'receipt', color: '#F9C784' },
  { name: 'Giải trí', type: 'EXPENSE', icon: 'gamepad-2', color: '#C5B4E3' },
  { name: 'Sức khỏe', type: 'EXPENSE', icon: 'heart-pulse', color: '#FFAAA5' },
  { name: 'Giáo dục', type: 'EXPENSE', icon: 'graduation-cap', color: '#B5EAD7' },
  { name: 'Du lịch', type: 'EXPENSE', icon: 'plane', color: '#98E2C6' },
  { name: 'Làm đẹp', type: 'EXPENSE', icon: 'sparkles', color: '#F8BBD0' },
  { name: 'Gia đình', type: 'EXPENSE', icon: 'users', color: '#FFE0AC' },
  { name: 'Khác', type: 'EXPENSE', icon: 'circle-ellipsis', color: '#D3C5E5' },
];

export const DEFAULT_INCOME_CATEGORIES: DefaultCategoryDef[] = [
  { name: 'Lương', type: 'INCOME', icon: 'banknote', color: '#98E2C6' },
  { name: 'Thưởng', type: 'INCOME', icon: 'gift', color: '#F7A8B8' },
  { name: 'Kinh doanh', type: 'INCOME', icon: 'store', color: '#FFD3B6' },
  { name: 'Đầu tư', type: 'INCOME', icon: 'trending-up', color: '#A8D8EA' },
  { name: 'Làm thêm', type: 'INCOME', icon: 'briefcase', color: '#C5B4E3' },
  { name: 'Khác', type: 'INCOME', icon: 'sparkles', color: '#B5EAD7' },
];

export const ALL_DEFAULT_CATEGORIES: DefaultCategoryDef[] = [
  ...DEFAULT_EXPENSE_CATEGORIES,
  ...DEFAULT_INCOME_CATEGORIES,
];
