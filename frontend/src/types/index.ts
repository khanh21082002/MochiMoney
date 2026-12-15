export interface UserSettings {
  id: string;
  userId: string;
  currency: 'VND' | 'USD' | 'JPY' | 'EUR';
  dateFormat: string;
  theme: 'light' | 'dark';
  notifyBudget80: boolean;
  notifyBudget90: boolean;
  notifyBudget100: boolean;
  notifyRecurring: boolean;
  notifyWeeklySummary: boolean;
  notifyMonthlySummary: boolean;
}

export interface UserSubscription {
  plan: 'FREE' | 'PRO_MONTHLY' | 'PRO_YEARLY';
  status: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'CANCELLED';
  isPro: boolean;
  isVip?: boolean;
  isTrial: boolean;
  trialUsed: boolean;
  trialEndsAt?: string | null;
  currentPeriodEnd?: string | null;
  planName: string;
}

export interface UserUsage {
  aiUsedThisMonth: number;
  aiMonthlyLimit: number | null;
  aiRemaining: number | null;
  walletCount: number;
  walletLimit: number | null;
  goalCount: number;
  goalLimit: number | null;
}

export interface UserGamification {
  coins: number;
  currentStreak: number;
  longestStreak: number;
  lastCheckInDate?: string | null;
  checkedInToday: boolean;
  activeSkin: string;
  activeThemePack: string;
  ownedItemIds: string[];
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  role?: 'USER' | 'ADMIN';
  isActive?: boolean;
  createdAt?: string;
  settings?: UserSettings | null;
  subscription?: UserSubscription | null;
  usage?: UserUsage | null;
  gamification?: UserGamification | null;
}

export type WalletType = 'CASH' | 'BANK' | 'E_WALLET' | 'CREDIT_CARD' | 'CUSTOM';
export type CategoryType = 'INCOME' | 'EXPENSE';
export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER';
export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'E_WALLET' | 'CREDIT_CARD' | 'OTHER';
export type RecurringFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface Wallet {
  id: string;
  name: string;
  type: WalletType;
  balance: number;
  initialBalance: number;
  currency: string;
  icon: string;
  color: string;
  isDefault: boolean;
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: boolean;
}

export interface Transaction {
  id: string;
  walletId: string;
  toWalletId?: string | null;
  categoryId?: string | null;
  title: string;
  amount: number;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  transactionDate: string;
  note?: string | null;
  receiptUrl?: string | null;
  category?: Category | null;
  wallet?: Pick<Wallet, 'id' | 'name' | 'color' | 'icon'>;
  toWallet?: Pick<Wallet, 'id' | 'name'> | null;
}

export interface BudgetCategoryItem {
  id: string;
  categoryId: string;
  category: Category;
  limitAmount: number;
  spent: number;
  remaining: number;
  percent: number;
  status: 'safe' | 'warning' | 'exceeded';
  alertLevel: number;
}

export interface Budget {
  id: string;
  name: string;
  month: number;
  year: number;
  startDate: string;
  endDate: string;
  totalLimit: number;
  totalSpent: number;
  remaining: number;
  percent: number;
  status: 'safe' | 'warning' | 'exceeded';
  alertLevel: number;
  categories: BudgetCategoryItem[];
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  remaining: number;
  percent: number;
  targetDate?: string | null;
  daysLeft?: number | null;
  imageUrl?: string | null;
  icon: string;
  color: string;
  isCompleted: boolean;
  completedAt?: string | null;
}

export interface RecurringTransaction {
  id: string;
  walletId: string;
  categoryId?: string | null;
  title: string;
  amount: number;
  type: CategoryType;
  paymentMethod: PaymentMethod;
  frequency: RecurringFrequency;
  startDate: string;
  nextRunDate: string;
  endDate?: string | null;
  note?: string | null;
  isActive: boolean;
  lastRunAt?: string | null;
  wallet?: Pick<Wallet, 'id' | 'name' | 'color' | 'icon'>;
  category?: Category | null;
}

export interface FinancialNote {
  id: string;
  entryDate: string;
  spentToday?: string | null;
  unnecessaryExpense?: string | null;
  savedToday: number;
  financialPlan?: string | null;
  mood: 'happy' | 'proud' | 'neutral' | 'worried';
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}
