import { Router, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { imageUpload } from '../../config/upload';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';

const router = Router();
router.use(authenticate);

const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(80),
  email: z.string().trim().email('Email không hợp lệ').toLowerCase().optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại'),
  newPassword: z.string().min(6, 'Mật khẩu mới tối thiểu 6 ký tự').max(100),
});

const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Vui lòng nhập mật khẩu để xác nhận xóa tài khoản'),
});

const preferencesSchema = z.object({
  currency: z.enum(['VND', 'USD', 'JPY', 'EUR']).optional(),
  dateFormat: z.enum(['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY']).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  notifyBudget80: z.boolean().optional(),
  notifyBudget90: z.boolean().optional(),
  notifyBudget100: z.boolean().optional(),
  notifyRecurring: z.boolean().optional(),
  notifyWeeklySummary: z.boolean().optional(),
  notifyMonthlySummary: z.boolean().optional(),
});

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarUrl: true,
        createdAt: true,
        settings: true,
      },
    });
    if (!user) throw new AppError('Không tìm thấy tài khoản', 404);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.put('/profile', validateBody(profileSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { fullName, email } = req.body;

    if (email) {
      const conflict = await prisma.user.findFirst({
        where: { email, NOT: { id: userId } },
      });
      if (conflict) throw new AppError('Email này đã được sử dụng bởi tài khoản khác', 409);
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        fullName,
        ...(email ? { email } : {}),
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarUrl: true,
        settings: true,
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/avatar',
  imageUpload.single('avatar'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.file) throw new AppError('Vui lòng chọn ảnh đại diện', 400);
      const avatarUrl = `/uploads/${req.file.filename}`;

      const updated = await prisma.user.update({
        where: { id: req.user!.id },
        data: { avatarUrl },
        select: { id: true, email: true, fullName: true, avatarUrl: true },
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.put('/password', validateBody(passwordSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new AppError('Không tìm thấy người dùng', 404);

    const valid = await bcrypt.compare(req.body.currentPassword, user.passwordHash);
    if (!valid) throw new AppError('Mật khẩu hiện tại không chính xác', 400);

    const newHash = await bcrypt.hash(req.body.newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    res.json({ success: true, message: 'Đổi mật khẩu thành công' });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/preferences',
  validateBody(preferencesSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const updated = await prisma.userSetting.upsert({
        where: { userId },
        update: req.body,
        create: {
          userId,
          ...req.body,
        },
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/backup', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const [wallets, categories, transactions, budgets, savingsGoals, recurring, notes, settings] =
      await Promise.all([
        prisma.wallet.findMany({ where: { userId } }),
        prisma.category.findMany({ where: { userId } }),
        prisma.transaction.findMany({ where: { userId } }),
        prisma.budget.findMany({
          where: { userId },
          include: { budgetCategories: true },
        }),
        prisma.savingsGoal.findMany({ where: { userId } }),
        prisma.recurringTransaction.findMany({ where: { userId } }),
        prisma.financialNote.findMany({ where: { userId } }),
        prisma.userSetting.findUnique({ where: { userId } }),
      ]);

    const backupPayload = {
      app: 'Mochi Money',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      data: {
        settings,
        wallets: wallets.map((w) => ({
          ...w,
          balance: decimalToNumber(w.balance),
          initialBalance: decimalToNumber(w.initialBalance),
        })),
        categories,
        transactions: transactions.map((t) => ({
          ...t,
          amount: decimalToNumber(t.amount),
        })),
        budgets: budgets.map((b) => ({
          ...b,
          totalLimit: decimalToNumber(b.totalLimit),
          budgetCategories: b.budgetCategories.map((bc) => ({
            ...bc,
            limitAmount: decimalToNumber(bc.limitAmount),
          })),
        })),
        savingsGoals: savingsGoals.map((g) => ({
          ...g,
          targetAmount: decimalToNumber(g.targetAmount),
          currentAmount: decimalToNumber(g.currentAmount),
        })),
        recurring: recurring.map((r) => ({
          ...r,
          amount: decimalToNumber(r.amount),
        })),
        notes: notes.map((n) => ({
          ...n,
          savedToday: decimalToNumber(n.savedToday),
        })),
      },
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mochi-money-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(backupPayload, null, 2));
  } catch (err) {
    next(err);
  }
});

router.post('/restore', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const payload = req.body?.data;
    if (!payload || !Array.isArray(payload.wallets) || !Array.isArray(payload.categories)) {
      throw new AppError('Tệp sao lưu không đúng định dạng Mochi Money', 400);
    }

    await prisma.$transaction(async (tx) => {
      await tx.transaction.deleteMany({ where: { userId } });
      await tx.recurringTransaction.deleteMany({ where: { userId } });
      await tx.budget.deleteMany({ where: { userId } });
      await tx.savingsGoal.deleteMany({ where: { userId } });
      await tx.financialNote.deleteMany({ where: { userId } });
      await tx.wallet.deleteMany({ where: { userId } });
      await tx.category.deleteMany({ where: { userId } });

      const walletIdMap = new Map<string, string>();
      for (const w of payload.wallets) {
        const created = await tx.wallet.create({
          data: {
            userId,
            name: w.name,
            type: w.type || 'CASH',
            balance: toDecimal(w.balance ?? 0),
            initialBalance: toDecimal(w.initialBalance ?? 0),
            currency: w.currency || 'VND',
            icon: w.icon || 'wallet',
            color: w.color || '#F7A8B8',
            isDefault: Boolean(w.isDefault),
          },
        });
        walletIdMap.set(w.id, created.id);
      }

      const categoryIdMap = new Map<string, string>();
      for (const c of payload.categories) {
        const created = await tx.category.create({
          data: {
            userId,
            name: c.name,
            type: c.type || 'EXPENSE',
            icon: c.icon || 'tag',
            color: c.color || '#C5B4E3',
            isDefault: Boolean(c.isDefault),
          },
        });
        categoryIdMap.set(c.id, created.id);
      }

      if (Array.isArray(payload.transactions)) {
        for (const t of payload.transactions) {
          const mappedWallet = walletIdMap.get(t.walletId);
          if (!mappedWallet) continue;
          await tx.transaction.create({
            data: {
              userId,
              walletId: mappedWallet,
              toWalletId: t.toWalletId ? walletIdMap.get(t.toWalletId) || null : null,
              categoryId: t.categoryId ? categoryIdMap.get(t.categoryId) || null : null,
              title: t.title,
              amount: toDecimal(t.amount ?? 0),
              type: t.type || 'EXPENSE',
              paymentMethod: t.paymentMethod || 'CASH',
              transactionDate: new Date(t.transactionDate),
              note: t.note || null,
              receiptUrl: t.receiptUrl || null,
            },
          });
        }
      }

      if (Array.isArray(payload.savingsGoals)) {
        for (const g of payload.savingsGoals) {
          await tx.savingsGoal.create({
            data: {
              userId,
              name: g.name,
              targetAmount: toDecimal(g.targetAmount ?? 0),
              currentAmount: toDecimal(g.currentAmount ?? 0),
              targetDate: g.targetDate ? new Date(g.targetDate) : null,
              imageUrl: g.imageUrl || null,
              icon: g.icon || 'piggy-bank',
              color: g.color || '#98E2C6',
              isCompleted: Boolean(g.isCompleted),
              completedAt: g.completedAt ? new Date(g.completedAt) : null,
            },
          });
        }
      }

      if (Array.isArray(payload.notes)) {
        for (const n of payload.notes) {
          await tx.financialNote.create({
            data: {
              userId,
              entryDate: new Date(n.entryDate),
              spentToday: n.spentToday || null,
              unnecessaryExpense: n.unnecessaryExpense || null,
              savedToday: toDecimal(n.savedToday ?? 0),
              financialPlan: n.financialPlan || null,
              mood: n.mood || 'happy',
            },
          });
        }
      }
    });

    res.json({ success: true, message: 'Khôi phục dữ liệu thành công!' });
  } catch (err) {
    next(err);
  }
});

// Self-service permanent account deletion (Required by Apple App Store & Google Play)
router.delete(
  '/account',
  validateBody(deleteAccountSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
      if (!user) throw new AppError('Không tìm thấy tài khoản', 404);

      const valid = await bcrypt.compare(req.body.password, user.passwordHash);
      if (!valid) {
        throw new AppError('Mật khẩu xác nhận không chính xác', 400);
      }

      await prisma.user.delete({ where: { id: user.id } });
      res.json({
        success: true,
        message: 'Tài khoản và toàn bộ dữ liệu tài chính của bạn đã được xóa vĩnh viễn.',
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
