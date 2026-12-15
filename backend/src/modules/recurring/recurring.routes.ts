import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { RecurringFrequency } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';
import { evaluateBudgetAlerts } from '../../utils/budgetAlerts';

const router = Router();
router.use(authenticate);

const recurringSchema = z.object({
  title: z.string().trim().min(1, 'Tên giao dịch định kỳ không được để trống').max(120),
  amount: z.coerce.number().positive('Số tiền phải lớn hơn 0'),
  type: z.enum(['INCOME', 'EXPENSE']),
  walletId: z.string().uuid('Ví không hợp lệ'),
  categoryId: z.string().uuid().nullable().optional(),
  paymentMethod: z
    .enum(['CASH', 'BANK_TRANSFER', 'E_WALLET', 'CREDIT_CARD', 'OTHER'])
    .default('BANK_TRANSFER'),
  frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
  startDate: z.string().min(1),
  endDate: z.string().nullable().optional(),
  note: z.string().max(400).nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

function advanceDate(date: Date, frequency: RecurringFrequency): Date {
  const next = new Date(date);
  switch (frequency) {
    case 'DAILY':
      next.setDate(next.getDate() + 1);
      break;
    case 'WEEKLY':
      next.setDate(next.getDate() + 7);
      break;
    case 'MONTHLY':
      next.setMonth(next.getMonth() + 1);
      break;
    case 'YEARLY':
      next.setFullYear(next.getFullYear() + 1);
      break;
  }
  return next;
}

async function executeRecurringRule(userId: string, ruleId: string, runDate = new Date()) {
  const rule = await prisma.recurringTransaction.findFirst({
    where: { id: ruleId, userId },
  });
  if (!rule) throw new AppError('Không tìm thấy giao dịch định kỳ', 404);

  const nextRunDate = advanceDate(rule.nextRunDate, rule.frequency);
  const shouldDeactivate = Boolean(rule.endDate && nextRunDate > rule.endDate);

  const txRecord = await prisma.$transaction(async (tx) => {
    const createdTx = await tx.transaction.create({
      data: {
        userId,
        walletId: rule.walletId,
        categoryId: rule.categoryId,
        recurringId: rule.id,
        title: rule.title,
        amount: rule.amount,
        type: rule.type,
        paymentMethod: rule.paymentMethod,
        transactionDate: runDate,
        note: rule.note ? `[Định kỳ] ${rule.note}` : '[Giao dịch định kỳ tự động]',
      },
    });

    await tx.wallet.update({
      where: { id: rule.walletId },
      data: {
        balance:
          rule.type === 'INCOME' ? { increment: rule.amount } : { decrement: rule.amount },
      },
    });

    await tx.recurringTransaction.update({
      where: { id: rule.id },
      data: {
        lastRunAt: runDate,
        nextRunDate,
        isActive: shouldDeactivate ? false : rule.isActive,
      },
    });

    return createdTx;
  });

  if (rule.type === 'EXPENSE') {
    await evaluateBudgetAlerts(userId, runDate);
  }

  return txRecord;
}

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const items = await prisma.recurringTransaction.findMany({
      where: { userId: req.user!.id },
      include: {
        wallet: { select: { id: true, name: true, color: true, icon: true } },
        category: true,
      },
      orderBy: [{ isActive: 'desc' }, { nextRunDate: 'asc' }],
    });

    res.json({
      success: true,
      data: items.map((r) => ({
        ...r,
        amount: decimalToNumber(r.amount),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(recurringSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const {
      title,
      amount,
      type,
      walletId,
      categoryId,
      paymentMethod,
      frequency,
      startDate,
      endDate,
      note,
      isActive,
    } = req.body;

    const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId } });
    if (!wallet) throw new AppError('Ví không hợp lệ', 404);

    if (categoryId) {
      const cat = await prisma.category.findFirst({ where: { id: categoryId, userId } });
      if (!cat) throw new AppError('Danh mục không hợp lệ', 404);
    }

    const start = new Date(startDate);
    const created = await prisma.recurringTransaction.create({
      data: {
        userId,
        walletId,
        categoryId: categoryId || null,
        title,
        amount: toDecimal(amount),
        type,
        paymentMethod,
        frequency,
        startDate: start,
        nextRunDate: start,
        endDate: endDate ? new Date(endDate) : null,
        note: note || null,
        isActive,
      },
      include: { wallet: true, category: true },
    });

    res.status(201).json({
      success: true,
      data: { ...created, amount: decimalToNumber(created.amount) },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(recurringSchema.partial()), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.recurringTransaction.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy giao dịch định kỳ', 404);

    if (req.body.walletId) {
      const w = await prisma.wallet.findFirst({ where: { id: req.body.walletId, userId } });
      if (!w) throw new AppError('Ví không hợp lệ', 404);
    }

    const updated = await prisma.recurringTransaction.update({
      where: { id: existing.id },
      data: {
        ...(req.body.title !== undefined ? { title: req.body.title } : {}),
        ...(req.body.amount !== undefined ? { amount: toDecimal(req.body.amount) } : {}),
        ...(req.body.type !== undefined ? { type: req.body.type } : {}),
        ...(req.body.walletId !== undefined ? { walletId: req.body.walletId } : {}),
        ...(req.body.categoryId !== undefined ? { categoryId: req.body.categoryId } : {}),
        ...(req.body.paymentMethod !== undefined ? { paymentMethod: req.body.paymentMethod } : {}),
        ...(req.body.frequency !== undefined ? { frequency: req.body.frequency } : {}),
        ...(req.body.startDate !== undefined
          ? { startDate: new Date(req.body.startDate), nextRunDate: new Date(req.body.startDate) }
          : {}),
        ...(req.body.endDate !== undefined
          ? { endDate: req.body.endDate ? new Date(req.body.endDate) : null }
          : {}),
        ...(req.body.note !== undefined ? { note: req.body.note } : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
      },
      include: { wallet: true, category: true },
    });

    res.json({
      success: true,
      data: { ...updated, amount: decimalToNumber(updated.amount) },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/toggle', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.recurringTransaction.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy giao dịch định kỳ', 404);

    const updated = await prisma.recurringTransaction.update({
      where: { id: existing.id },
      data: { isActive: !existing.isActive },
    });

    res.json({
      success: true,
      data: { ...updated, amount: decimalToNumber(updated.amount) },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/run', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const tx = await executeRecurringRule(req.user!.id, req.params.id, new Date());
    res.status(201).json({
      success: true,
      data: { ...tx, amount: decimalToNumber(tx.amount) },
      message: 'Đã thực thi giao dịch định kỳ thành công',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/process-due', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const dueRules = await prisma.recurringTransaction.findMany({
      where: {
        userId,
        isActive: true,
        nextRunDate: { lte: now },
      },
    });

    let executedCount = 0;
    for (const rule of dueRules) {
      await executeRecurringRule(userId, rule.id, rule.nextRunDate);
      executedCount++;
    }

    res.json({
      success: true,
      data: { executedCount },
      message:
        executedCount > 0
          ? `Đã tự động ghi nhận ${executedCount} giao dịch định kỳ đến hạn`
          : 'Không có giao dịch định kỳ nào đến hạn',
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.recurringTransaction.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy giao dịch định kỳ', 404);

    await prisma.recurringTransaction.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa giao dịch định kỳ' });
  } catch (err) {
    next(err);
  }
});

export default router;
