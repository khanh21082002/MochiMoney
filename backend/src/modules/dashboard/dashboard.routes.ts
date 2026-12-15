import { Router, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { decimalToNumber } from '../../utils/decimal';
import { getPeriodRange, PeriodType } from '../../utils/dateRange';

const router = Router();
router.use(authenticate);

router.get('/summary', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const rawPeriod = (req.query.period as string) || 'month';
    const period: PeriodType = ['day', 'week', 'month', 'year'].includes(rawPeriod)
      ? (rawPeriod as PeriodType)
      : 'month';
    const refDateStr = req.query.date as string | undefined;
    const { start, end, label } = getPeriodRange(period, refDateStr);

    const now = refDateStr && !Number.isNaN(new Date(refDateStr).getTime())
      ? new Date(refDateStr)
      : new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    const [wallets, periodTx, recentTx, budget, savingsGoals] = await Promise.all([
      prisma.wallet.findMany({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      }),
      prisma.transaction.findMany({
        where: {
          userId,
          type: { in: ['INCOME', 'EXPENSE'] },
          transactionDate: { gte: start, lte: end },
        },
        include: {
          category: true,
          wallet: { select: { id: true, name: true, color: true } },
        },
        orderBy: { transactionDate: 'asc' },
      }),
      prisma.transaction.findMany({
        where: { userId },
        include: {
          category: true,
          wallet: { select: { id: true, name: true, color: true, icon: true } },
          toWallet: { select: { id: true, name: true } },
        },
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
        take: 8,
      }),
      prisma.budget.findFirst({
        where: { userId, month: currentMonth, year: currentYear },
        include: {
          budgetCategories: {
            include: { category: true },
          },
        },
      }),
      prisma.savingsGoal.findMany({
        where: { userId },
        orderBy: [{ isCompleted: 'asc' }, { createdAt: 'desc' }],
        take: 4,
      }),
    ]);

    const totalBalance = wallets.reduce((sum, w) => sum + decimalToNumber(w.balance), 0);

    let totalIncome = 0;
    let totalExpense = 0;
    const categoryMap = new Map<
      string,
      { categoryId: string; name: string; color: string; icon: string; amount: number }
    >();
    const seriesMap = new Map<string, { label: string; income: number; expense: number }>();

    for (const tx of periodTx) {
      const amt = decimalToNumber(tx.amount);
      if (tx.type === 'INCOME') totalIncome += amt;
      if (tx.type === 'EXPENSE') {
        totalExpense += amt;
        const catId = tx.categoryId || 'uncategorized';
        const existing = categoryMap.get(catId) || {
          categoryId: catId,
          name: tx.category?.name || 'Khác',
          color: tx.category?.color || '#D3C5E5',
          icon: tx.category?.icon || 'tag',
          amount: 0,
        };
        existing.amount += amt;
        categoryMap.set(catId, existing);
      }

      const d = new Date(tx.transactionDate);
      let bucketKey = '';
      if (period === 'day') {
        bucketKey = `${String(d.getHours()).padStart(2, '0')}:00`;
      } else if (period === 'year') {
        bucketKey = `T${d.getMonth() + 1}`;
      } else {
        bucketKey = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      }

      const bucket = seriesMap.get(bucketKey) || { label: bucketKey, income: 0, expense: 0 };
      if (tx.type === 'INCOME') bucket.income += amt;
      if (tx.type === 'EXPENSE') bucket.expense += amt;
      seriesMap.set(bucketKey, bucket);
    }

    const remainingAmount = totalIncome - totalExpense;
    const expenseRatio =
      totalIncome > 0 ? Math.round((totalExpense / totalIncome) * 1000) / 10 : totalExpense > 0 ? 100 : 0;

    const categoryBreakdown = Array.from(categoryMap.values())
      .sort((a, b) => b.amount - a.amount)
      .map((c) => ({
        ...c,
        percent: totalExpense > 0 ? Math.round((c.amount / totalExpense) * 1000) / 10 : 0,
      }));

    const largestExpenses = periodTx
      .filter((t) => t.type === 'EXPENSE')
      .map((t) => ({
        id: t.id,
        title: t.title,
        amount: decimalToNumber(t.amount),
        transactionDate: t.transactionDate,
        category: t.category,
        wallet: t.wallet,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    // Monthly budget status
    let budgetOverview = null;
    if (budget) {
      const monthExpenses = await prisma.transaction.findMany({
        where: {
          userId,
          type: 'EXPENSE',
          transactionDate: { gte: budget.startDate, lte: budget.endDate },
        },
        select: { amount: true, categoryId: true },
      });
      const spentTotal = monthExpenses.reduce((s, t) => s + decimalToNumber(t.amount), 0);
      const limitTotal = decimalToNumber(budget.totalLimit);
      const spentByCat = new Map<string, number>();
      for (const tx of monthExpenses) {
        if (tx.categoryId) {
          spentByCat.set(tx.categoryId, (spentByCat.get(tx.categoryId) || 0) + decimalToNumber(tx.amount));
        }
      }

      budgetOverview = {
        id: budget.id,
        name: budget.name,
        totalLimit: limitTotal,
        totalSpent: spentTotal,
        remaining: limitTotal - spentTotal,
        percent: limitTotal > 0 ? Math.round((spentTotal / limitTotal) * 1000) / 10 : 0,
        categories: budget.budgetCategories.map((bc) => {
          const lim = decimalToNumber(bc.limitAmount);
          const sp = spentByCat.get(bc.categoryId) || 0;
          const pct = lim > 0 ? Math.round((sp / lim) * 1000) / 10 : 0;
          return {
            id: bc.id,
            categoryId: bc.categoryId,
            categoryName: bc.category.name,
            categoryColor: bc.category.color,
            categoryIcon: bc.category.icon,
            limitAmount: lim,
            spent: sp,
            remaining: lim - sp,
            percent: pct,
            status: pct >= 100 ? 'exceeded' : pct >= 80 ? 'warning' : 'safe',
          };
        }),
      };
    }

    res.json({
      success: true,
      data: {
        period,
        periodLabel: label,
        range: { start, end },
        overview: {
          totalBalance,
          totalIncome,
          totalExpense,
          remainingAmount,
          expenseRatio,
          remainingBudget: budgetOverview ? budgetOverview.remaining : null,
        },
        incomeExpenseChart: Array.from(seriesMap.values()),
        categoryBreakdown,
        recentTransactions: recentTx.map((t) => ({
          ...t,
          amount: decimalToNumber(t.amount),
        })),
        largestExpenses,
        budgetOverview,
        savingsGoals: savingsGoals.map((g) => {
          const target = decimalToNumber(g.targetAmount);
          const current = decimalToNumber(g.currentAmount);
          return {
            ...g,
            targetAmount: target,
            currentAmount: current,
            percent: target > 0 ? Math.min(100, Math.round((current / target) * 1000) / 10) : 0,
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
