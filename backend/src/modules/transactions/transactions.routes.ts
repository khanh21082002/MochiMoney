import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { imageUpload } from '../../config/upload';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';
import { evaluateBudgetAlerts } from '../../utils/budgetAlerts';
import { awardActivityAndStreak } from '../../utils/gamification';

const router = Router();
router.use(authenticate);

const createTxSchema = z.object({
  title: z.string().trim().min(1, 'Tên giao dịch không được để trống').max(120),
  amount: z.coerce.number().positive('Số tiền phải lớn hơn 0'),
  type: z.enum(['INCOME', 'EXPENSE']),
  categoryId: z.string().uuid('Danh mục không hợp lệ').nullable().optional(),
  walletId: z.string().uuid('Ví không hợp lệ'),
  paymentMethod: z
    .enum(['CASH', 'BANK_TRANSFER', 'E_WALLET', 'CREDIT_CARD', 'OTHER'])
    .default('CASH'),
  transactionDate: z.string().min(1, 'Vui lòng chọn ngày giao dịch'),
  note: z.string().max(500).nullable().optional(),
  receiptUrl: z.string().max(500).nullable().optional(),
});

const updateTxSchema = createTxSchema.partial();

router.post(
  '/upload-receipt',
  imageUpload.single('receipt'),
  (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        throw new AppError('Vui lòng chọn hình ảnh hóa đơn', 400);
      }
      res.status(201).json({
        success: true,
        data: {
          receiptUrl: `/uploads/${req.file.filename}`,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const search = (req.query.search as string)?.trim() || '';
    const type = req.query.type as 'INCOME' | 'EXPENSE' | 'TRANSFER' | undefined;
    const categoryId = (req.query.categoryId as string) || undefined;
    const walletId = (req.query.walletId as string) || undefined;
    const startDate = (req.query.startDate as string) || undefined;
    const endDate = (req.query.endDate as string) || undefined;

    const where: Prisma.TransactionWhereInput = {
      userId,
      ...(type && ['INCOME', 'EXPENSE', 'TRANSFER'].includes(type) ? { type } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(walletId ? { OR: [{ walletId }, { toWalletId: walletId }] } : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: search, mode: 'insensitive' } },
                  { note: { contains: search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
      ...(startDate || endDate
        ? {
            transactionDate: {
              ...(startDate ? { gte: new Date(startDate) } : {}),
              ...(endDate
                ? {
                    lte: new Date(
                      endDate.length === 10 ? `${endDate}T23:59:59.999Z` : endDate
                    ),
                  }
                : {}),
            },
          }
        : {}),
    };

    const [total, items, aggIncome, aggExpense] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.findMany({
        where,
        include: {
          category: true,
          wallet: { select: { id: true, name: true, type: true, color: true, icon: true } },
          toWallet: { select: { id: true, name: true, type: true, color: true, icon: true } },
        },
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.transaction.aggregate({
        where: { ...where, type: 'INCOME' },
        _sum: { amount: true },
      }),
      prisma.transaction.aggregate({
        where: { ...where, type: 'EXPENSE' },
        _sum: { amount: true },
      }),
    ]);

    res.json({
      success: true,
      data: {
        items: items.map((t) => ({
          ...t,
          amount: decimalToNumber(t.amount),
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
        summary: {
          totalIncome: decimalToNumber(aggIncome._sum.amount),
          totalExpense: decimalToNumber(aggExpense._sum.amount),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createTxSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const {
      title,
      amount,
      type,
      categoryId,
      walletId,
      paymentMethod,
      transactionDate,
      note,
      receiptUrl,
    } = req.body;

    const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId } });
    if (!wallet) throw new AppError('Không tìm thấy ví hợp lệ', 404);

    if (categoryId) {
      const cat = await prisma.category.findFirst({ where: { id: categoryId, userId } });
      if (!cat) throw new AppError('Danh mục không hợp lệ', 404);
    }

    const decAmount = toDecimal(amount);
    const txDate = new Date(transactionDate);

    const created = await prisma.$transaction(async (tx) => {
      const record = await tx.transaction.create({
        data: {
          userId,
          walletId,
          categoryId: categoryId || null,
          title,
          amount: decAmount,
          type,
          paymentMethod,
          transactionDate: txDate,
          note: note || null,
          receiptUrl: receiptUrl || null,
        },
        include: {
          category: true,
          wallet: true,
        },
      });

      await tx.wallet.update({
        where: { id: walletId },
        data: {
          balance: type === 'INCOME' ? { increment: decAmount } : { decrement: decAmount },
        },
      });

      return record;
    });

    if (type === 'EXPENSE') {
      await evaluateBudgetAlerts(userId, txDate);
    }

    const reward = await awardActivityAndStreak(userId, 10, false).catch(() => null);

    res.status(201).json({
      success: true,
      data: {
        ...created,
        amount: decimalToNumber(created.amount),
        reward,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(updateTxSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.transaction.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy giao dịch', 404);

    if (existing.type === 'TRANSFER') {
      throw new AppError(
        'Giao dịch chuyển ví không thể sửa trực tiếp. Hãy xóa và tạo giao dịch chuyển ví mới để đảm bảo cân bằng số dư.',
        400
      );
    }

    const newType = (req.body.type ?? existing.type) as 'INCOME' | 'EXPENSE';
    const newAmount =
      req.body.amount !== undefined ? toDecimal(req.body.amount) : existing.amount;
    const newWalletId = req.body.walletId ?? existing.walletId;
    const newCategoryId =
      req.body.categoryId !== undefined ? req.body.categoryId : existing.categoryId;
    const newDate = req.body.transactionDate
      ? new Date(req.body.transactionDate)
      : existing.transactionDate;

    const targetWallet = await prisma.wallet.findFirst({
      where: { id: newWalletId, userId },
    });
    if (!targetWallet) throw new AppError('Ví không hợp lệ', 404);

    if (newCategoryId) {
      const cat = await prisma.category.findFirst({
        where: { id: newCategoryId, userId },
      });
      if (!cat) throw new AppError('Danh mục không hợp lệ', 404);
    }

    const updated = await prisma.$transaction(async (tx) => {
      // 1. Revert old wallet balance impact
      await tx.wallet.update({
        where: { id: existing.walletId },
        data: {
          balance:
            existing.type === 'INCOME'
              ? { decrement: existing.amount }
              : { increment: existing.amount },
        },
      });

      // 2. Apply new wallet balance impact
      await tx.wallet.update({
        where: { id: newWalletId },
        data: {
          balance:
            newType === 'INCOME' ? { increment: newAmount } : { decrement: newAmount },
        },
      });

      // 3. Update transaction
      return tx.transaction.update({
        where: { id: existing.id },
        data: {
          title: req.body.title ?? existing.title,
          amount: newAmount,
          type: newType,
          walletId: newWalletId,
          categoryId: newCategoryId,
          paymentMethod: req.body.paymentMethod ?? existing.paymentMethod,
          transactionDate: newDate,
          note: req.body.note !== undefined ? req.body.note : existing.note,
          receiptUrl:
            req.body.receiptUrl !== undefined ? req.body.receiptUrl : existing.receiptUrl,
        },
        include: { category: true, wallet: true },
      });
    });

    if (newType === 'EXPENSE') {
      await evaluateBudgetAlerts(userId, newDate);
    }

    res.json({
      success: true,
      data: {
        ...updated,
        amount: decimalToNumber(updated.amount),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.transaction.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy giao dịch', 404);

    await prisma.$transaction(async (tx) => {
      if (existing.type === 'INCOME') {
        await tx.wallet.update({
          where: { id: existing.walletId },
          data: { balance: { decrement: existing.amount } },
        });
      } else if (existing.type === 'EXPENSE') {
        await tx.wallet.update({
          where: { id: existing.walletId },
          data: { balance: { increment: existing.amount } },
        });
      } else if (existing.type === 'TRANSFER') {
        await tx.wallet.update({
          where: { id: existing.walletId },
          data: { balance: { increment: existing.amount } },
        });
        if (existing.toWalletId) {
          await tx.wallet.update({
            where: { id: existing.toWalletId },
            data: { balance: { decrement: existing.amount } },
          });
        }
      }

      await tx.transaction.delete({ where: { id: existing.id } });
    });

    res.json({ success: true, message: 'Đã xóa giao dịch và cập nhật lại số dư ví' });
  } catch (err) {
    next(err);
  }
});

export default router;
