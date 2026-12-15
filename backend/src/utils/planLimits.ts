import { AiFeatureType, PlanTier } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from './errors';

export interface PlanCatalogItem {
  id: PlanTier;
  name: string;
  price: number;
  billingCycle: 'forever' | 'month' | 'year';
  badge?: string;
  aiMonthlyLimit: number | null; // null = unlimited
  walletLimit: number | null;
  goalLimit: number | null;
  features: string[];
}

export const PLAN_CATALOG: Record<PlanTier, PlanCatalogItem> = {
  FREE: {
    id: 'FREE',
    name: 'Mochi Free',
    price: 0,
    billingCycle: 'forever',
    aiMonthlyLimit: 10,
    walletLimit: 4,
    goalLimit: 4,
    features: [
      'Ghi chép thu chi, ngân sách & nhật ký không giới hạn',
      'Tối đa 4 ví & 4 mục tiêu tiết kiệm',
      '10 lượt Mochi AI / tháng (Chat, Nhập nhanh AI, Quét hóa đơn)',
      'Biểu đồ cơ bản & cảnh báo ngân sách 80/90/100%',
    ],
  },
  PRO_MONTHLY: {
    id: 'PRO_MONTHLY',
    name: 'Mochi Pro Tháng',
    price: 39000,
    billingCycle: 'month',
    badge: 'Phổ biến',
    aiMonthlyLimit: null,
    walletLimit: null,
    goalLimit: null,
    features: [
      'Mochi AI không giới hạn (Nhập câu tự nhiên + Quét hóa đơn OCR + Tư vấn AI)',
      'Không giới hạn số lượng Ví, Ngân sách & Mục tiêu tiết kiệm',
      'Xuất báo cáo Excel & PDF nâng cao không giới hạn',
      'Ưu tiên cập nhật tính năng Ví chung & Mochi Store',
    ],
  },
  PRO_YEARLY: {
    id: 'PRO_YEARLY',
    name: 'Mochi Pro Năm',
    price: 299000,
    billingCycle: 'year',
    badge: 'Tiết kiệm 36%',
    aiMonthlyLimit: null,
    walletLimit: null,
    goalLimit: null,
    features: [
      'Toàn bộ đặc quyền Mochi Pro trong 12 tháng (chỉ ~24.900đ/tháng)',
      'Mochi AI, Nhập nhanh tự nhiên & Quét hóa đơn OCR không giới hạn',
      'Không giới hạn Ví, Ngân sách & Mục tiêu tiết kiệm',
      'Huy hiệu Mochi Pro VIP & hỗ trợ ưu tiên',
    ],
  },
};

export async function getUserEntitlements(userId: string) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);

  let sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!sub) {
    sub = await prisma.subscription.create({
      data: { userId, plan: 'FREE', status: 'ACTIVE' },
    });
  }

  // Auto-expire finished trial or paid period
  let effectivePlan: PlanTier = sub.plan;
  let effectiveStatus = sub.status;

  if (sub.status === 'TRIALING' && sub.trialEndsAt && sub.trialEndsAt < now) {
    effectivePlan = 'FREE';
    effectiveStatus = 'EXPIRED';
    sub = await prisma.subscription.update({
      where: { id: sub.id },
      data: { plan: 'FREE', status: 'EXPIRED' },
    });
  } else if (
    sub.plan !== 'FREE' &&
    sub.status === 'ACTIVE' &&
    sub.currentPeriodEnd &&
    sub.currentPeriodEnd < now
  ) {
    effectivePlan = 'FREE';
    effectiveStatus = 'EXPIRED';
    sub = await prisma.subscription.update({
      where: { id: sub.id },
      data: { plan: 'FREE', status: 'EXPIRED' },
    });
  }

  const isPro =
    effectivePlan !== 'FREE' &&
    (effectiveStatus === 'ACTIVE' || effectiveStatus === 'TRIALING');
  const isVip = Boolean(
    effectivePlan === 'PRO_YEARLY' && effectiveStatus === 'ACTIVE'
  );

  const [aiUsedThisMonth, walletCount, goalCount] = await Promise.all([
    prisma.aiUsageLog.count({
      where: { userId, createdAt: { gte: startOfMonth } },
    }),
    prisma.wallet.count({ where: { userId } }),
    prisma.savingsGoal.count({ where: { userId } }),
  ]);

  const planMeta = isPro ? PLAN_CATALOG[effectivePlan] : PLAN_CATALOG.FREE;
  const aiLimit = isPro ? null : PLAN_CATALOG.FREE.aiMonthlyLimit;

  return {
    subscription: {
      plan: effectivePlan,
      status: effectiveStatus,
      isPro,
      isVip,
      isTrial: effectiveStatus === 'TRIALING',
      trialUsed: sub.trialUsed,
      trialEndsAt: sub.trialEndsAt,
      currentPeriodEnd: sub.currentPeriodEnd,
      planName: isPro && effectiveStatus === 'TRIALING' ? 'Mochi Pro (Dùng thử 14 ngày)' : planMeta.name,
    },
    usage: {
      aiUsedThisMonth,
      aiMonthlyLimit: aiLimit,
      aiRemaining: aiLimit === null ? null : Math.max(0, aiLimit - aiUsedThisMonth),
      walletCount,
      walletLimit: isPro ? null : PLAN_CATALOG.FREE.walletLimit,
      goalCount,
      goalLimit: isPro ? null : PLAN_CATALOG.FREE.goalLimit,
    },
  };
}

export async function consumeAiQuota(userId: string, feature: AiFeatureType) {
  const ent = await getUserEntitlements(userId);
  if (!ent.subscription.isPro && ent.usage.aiMonthlyLimit !== null) {
    if (ent.usage.aiUsedThisMonth >= ent.usage.aiMonthlyLimit) {
      throw new AppError(
        `Bạn đã dùng hết ${ent.usage.aiMonthlyLimit}/${ent.usage.aiMonthlyLimit} lượt Mochi AI miễn phí tháng này. Nâng cấp Mochi Pro để dùng không giới hạn nhé!`,
        402,
        { code: 'AI_QUOTA_EXCEEDED', upgradeUrl: '/pricing' }
      );
    }
  }

  await prisma.aiUsageLog.create({
    data: { userId, feature },
  });

  return getUserEntitlements(userId);
}
