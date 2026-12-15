import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';
import { evaluateBudgetAlerts } from '../../utils/budgetAlerts';

const router = Router();
router.use(authenticate);

const budgetCategoryItemSchema = z.object({
  categoryId: z.string().uuid('Danh mục không hợp lệ'),
  limitAmount: z.coerce.number().positive('Hạn mức danh mục phải lớn hơn 0'),
});

const budgetSchema = z.object({
  name: z.string().trim().min(1, 'Tên ngân sách không được để trống').max(100),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2020).max(2100),
  totalLimit: z.coerce.number().positive('Hạn mức tổng phải lớn hơn 0'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  categories: z.array(budgetCategoryItemSchema).optional().default([]),
});

function getStatus(percent: number): 'safe' | 'warning' | 'exceeded' {
  if (percent >= 100) return 'exceeded';
  if (percent >= 80) return 'warning';
  return 'safe';
}

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const month = req.query.month ? Number(req.query.month) : now.getMonth() + 1;
    const year = req.query.year ? Number(req.query.year) : now.getFullYear();
    const all = req.query.all === 'true';

    const budgets = await prisma.budget.findMany({
      where: all ? { userId } : { userId, month, year },
      include: {
        budgetCategories: {
          include: { category: true },
        },
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });

    const enriched = await Promise.all(
      budgets.map(async (b) => {
        const expenses = await prisma.transaction.findMany({
          where: {
            userId,
            type: 'EXPENSE',
            transactionDate: {
              gte: b.startDate,
              lte: b.endDate,
            },
          },
          select: { amount: true, categoryId: true },
        });

        const totalSpent = expenses.reduce((sum, tx) => sum + decimalToNumber(tx.amount), 0);
        const totalLimit = decimalToNumber(b.totalLimit);
        const percent = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 1000) / 10 : 0;

        const spentMap = new Map<string, number>();
        for (const tx of expenses) {
          if (!tx.categoryId) continue;
          spentMap.set(tx.categoryId, (spentMap.get(tx.categoryId) || 0) + decimalToNumber(tx.amount));
        }

        const categoryBudgets = b.budgetCategories.map((bc) => {
          const limitAmount = decimalToNumber(bc.limitAmount);
          const spent = spentMap.get(bc.categoryId) || 0;
          const catPercent = limitAmount > 0 ? Math.round((spent / limitAmount) * 1000) / 10 : 0;
          return {
            id: bc.id,
            categoryId: bc.categoryId,
            category: bc.category,
            limitAmount,
            spent,
            remaining: limitAmount - spent,
            percent: catPercent,
            status: getStatus(catPercent),
            alertLevel: catPercent >= 100 ? 100 : catPercent >= 90 ? 90 : catPercent >= 80 ? 80 : 0,
          };
        });

        return {
          id: b.id,
          name: b.name,
          month: b.month,
          year: b.year,
          startDate: b.startDate,
          endDate: b.endDate,
          totalLimit,
          totalSpent,
          remaining: totalLimit - totalSpent,
          percent,
          status: getStatus(percent),
          alertLevel: percent >= 100 ? 100 : percent >= 90 ? 90 : percent >= 80 ? 80 : 0,
          categories: categoryBudgets,
        };
      })
    );

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(budgetSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { name, month, year, totalLimit, startDate, endDate, categories } = req.body;

    const start = startDate ? new Date(startDate) : new Date(year, month - 1, 1, 0, 0, 0);
    const end = endDate ? new Date(endDate) : new Date(year, month, 0, 23, 59, 59);

    if (end < start) {
      throw new AppError('Ngày kết thúc phải sau ngày bắt đầu', 400);
    }

    if (categories.length > 0) {
      const catIds = categories.map((c: { categoryId: string }) => c.categoryId);
      const validCats = await prisma.category.count({
        where: { userId, id: { in: catIds } },
      });
      if (validCats !== new Set(catIds).size) {
        throw new AppError('Có danh mục không thuộc tài khoản của bạn', 400);
      }
    }

    const budget = await prisma.$transaction(async (tx) => {
      const upserted = await tx.budget.upsert({
        where: { userId_month_year: { userId, month, year } },
        update: {
          name,
          totalLimit: toDecimal(totalLimit),
          startDate: start,
          endDate: end,
          alert80Sent: false,
          alert90Sent: false,
          alert100Sent: false,
        },
        create: {
          userId,
          name,
          month,
          year,
          totalLimit: toDecimal(totalLimit),
          startDate: start,
          endDate: end,
        },
      });

      await tx.budgetCategory.deleteMany({ where: { budgetId: upserted.id } });

      if (categories.length > 0) {
        await tx.budgetCategory.createMany({
          data: categories.map((c: { categoryId: string; limitAmount: number }) => ({
            budgetId: upserted.id,
            categoryId: c.categoryId,
            limitAmount: toDecimal(c.limitAmount),
          })),
        });
      }

      return tx.budget.findUnique({
        where: { id: upserted.id },
        include: { budgetCategories: { include: { category: true } } },
      });
    });

    await evaluateBudgetAlerts(userId, start);

    res.status(201).json({ success: true, data: budget });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(budgetSchema.partial()), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.budget.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy ngân sách', 404);

    const { name, totalLimit, startDate, endDate, categories } = req.body;

    const updated = await prisma.$transaction(async (tx) => {
      const b = await tx.budget.update({
        where: { id: existing.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(totalLimit !== undefined
            ? {
                totalLimit: toDecimal(totalLimit),
                alert80Sent: false,
                alert90Sent: false,
                alert100Sent: false,
              }
            : {}),
          ...(startDate ? { startDate: new Date(startDate) } : {}),
          ...(endDate ? { endDate: new Date(endDate) } : {}),
        },
      });

      if (Array.isArray(categories)) {
        await tx.budgetCategory.deleteMany({ where: { budgetId: b.id } });
        if (categories.length > 0) {
          await tx.budgetCategory.createMany({
            data: categories.map((c: { categoryId: string; limitAmount: number }) => ({
              budgetId: b.id,
              categoryId: c.categoryId,
              limitAmount: toDecimal(c.limitAmount),
            })),
          });
        }
      }

      return tx.budget.findUnique({
        where: { id: b.id },
        include: { budgetCategories: { include: { category: true } } },
      });
    });

    await evaluateBudgetAlerts(userId, existing.startDate);

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.budget.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy ngân sách', 404);

    await prisma.budget.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa ngân sách' });
  } catch (err) {
    next(err);
  }
});

export default router;
