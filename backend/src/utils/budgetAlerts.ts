import { prisma } from '../config/prisma';
import { decimalToNumber, formatVND } from './decimal';

export async function evaluateBudgetAlerts(userId: string, referenceDate: Date): Promise<void> {
  const month = referenceDate.getMonth() + 1;
  const year = referenceDate.getFullYear();

  const [budget, settings] = await Promise.all([
    prisma.budget.findFirst({
      where: {
        userId,
        OR: [
          { month, year },
          {
            startDate: { lte: referenceDate },
            endDate: { gte: referenceDate },
          },
        ],
      },
      include: {
        budgetCategories: {
          include: { category: true },
        },
      },
    }),
    prisma.userSetting.findUnique({ where: { userId } }),
  ]);

  if (!budget) return;

  const allow80 = settings?.notifyBudget80 ?? true;
  const allow90 = settings?.notifyBudget90 ?? true;
  const allow100 = settings?.notifyBudget100 ?? true;

  const expenses = await prisma.transaction.findMany({
    where: {
      userId,
      type: 'EXPENSE',
      transactionDate: {
        gte: budget.startDate,
        lte: budget.endDate,
      },
    },
    select: {
      amount: true,
      categoryId: true,
    },
  });

  const totalSpent = expenses.reduce((sum, tx) => sum + decimalToNumber(tx.amount), 0);
  const totalLimit = decimalToNumber(budget.totalLimit);

  if (totalLimit > 0) {
    const pct = (totalSpent / totalLimit) * 100;
    const updates: Record<string, boolean> = {};

    if (pct >= 100 && !budget.alert100Sent && allow100) {
      updates.alert100Sent = true;
      await prisma.notification.create({
        data: {
          userId,
          type: 'BUDGET_100',
          title: `Đã vượt ngân sách tổng (${Math.round(pct)}%)`,
          message: `Bạn đã chi ${formatVND(totalSpent)} / ${formatVND(totalLimit)} cho ${budget.name}. Hãy cân đối chi tiêu cùng Mochi nhé!`,
          metadata: { budgetId: budget.id, percent: Math.round(pct) },
        },
      });
    } else if (pct >= 90 && !budget.alert90Sent && allow90) {
      updates.alert90Sent = true;
      await prisma.notification.create({
        data: {
          userId,
          type: 'BUDGET_90',
          title: `Sắp chạm trần ngân sách (${Math.round(pct)}%)`,
          message: `Bạn đã dùng ${Math.round(pct)}% ngân sách tổng (${formatVND(totalSpent)} / ${formatVND(totalLimit)}).`,
          metadata: { budgetId: budget.id, percent: Math.round(pct) },
        },
      });
    } else if (pct >= 80 && !budget.alert80Sent && allow80) {
      updates.alert80Sent = true;
      await prisma.notification.create({
        data: {
          userId,
          type: 'BUDGET_80',
          title: `Cảnh báo ngân sách tổng (${Math.round(pct)}%)`,
          message: `Bạn đã dùng ${Math.round(pct)}% ngân sách ${budget.name}. Còn lại ${formatVND(Math.max(0, totalLimit - totalSpent))}.`,
          metadata: { budgetId: budget.id, percent: Math.round(pct) },
        },
      });
    }

    if (Object.keys(updates).length > 0) {
      await prisma.budget.update({ where: { id: budget.id }, data: updates });
    }
  }

  // Per-category budget alerts
  const spentByCategory = new Map<string, number>();
  for (const tx of expenses) {
    if (!tx.categoryId) continue;
    spentByCategory.set(
      tx.categoryId,
      (spentByCategory.get(tx.categoryId) || 0) + decimalToNumber(tx.amount)
    );
  }

  for (const bc of budget.budgetCategories) {
    const limit = decimalToNumber(bc.limitAmount);
    if (limit <= 0) continue;
    const spent = spentByCategory.get(bc.categoryId) || 0;
    const pct = (spent / limit) * 100;
    const updates: Record<string, boolean> = {};

    if (pct >= 100 && !bc.alert100Sent && allow100) {
      updates.alert100Sent = true;
      await prisma.notification.create({
        data: {
          userId,
          type: 'BUDGET_100',
          title: `Vượt ngân sách "${bc.category.name}" (${Math.round(pct)}%)`,
          message: `Danh mục "${bc.category.name}" đã chi ${formatVND(spent)} / hạn mức ${formatVND(limit)}.`,
          metadata: { budgetCategoryId: bc.id, categoryId: bc.categoryId, percent: Math.round(pct) },
        },
      });
    } else if (pct >= 90 && !bc.alert90Sent && allow90) {
      updates.alert90Sent = true;
      await prisma.notification.create({
        data: {
          userId,
          type: 'BUDGET_90',
          title: `Ngân sách "${bc.category.name}" đạt ${Math.round(pct)}%`,
          message: `Bạn đã dùng ${formatVND(spent)} / ${formatVND(limit)} cho danh mục "${bc.category.name}".`,
          metadata: { budgetCategoryId: bc.id, categoryId: bc.categoryId, percent: Math.round(pct) },
        },
      });
    } else if (pct >= 80 && !bc.alert80Sent && allow80) {
      updates.alert80Sent = true;
      await prisma.notification.create({
        data: {
          userId,
          type: 'BUDGET_80',
          title: `Ngân sách "${bc.category.name}" đạt ${Math.round(pct)}%`,
          message: `Mochi nhắc nhẹ: danh mục "${bc.category.name}" đã dùng ${Math.round(pct)}% ngân sách tháng.`,
          metadata: { budgetCategoryId: bc.id, categoryId: bc.categoryId, percent: Math.round(pct) },
        },
      });
    }

    if (Object.keys(updates).length > 0) {
      await prisma.budgetCategory.update({ where: { id: bc.id }, data: updates });
    }
  }
}
