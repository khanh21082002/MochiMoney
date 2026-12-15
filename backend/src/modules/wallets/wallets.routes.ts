import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';
import { getUserEntitlements } from '../../utils/planLimits';

const router = Router();
router.use(authenticate);

const walletSchema = z.object({
  name: z.string().trim().min(1, 'Tên ví không được để trống').max(60),
  type: z.enum(['CASH', 'BANK', 'E_WALLET', 'CREDIT_CARD', 'CUSTOM']),
  initialBalance: z.coerce.number().finite().default(0),
  currency: z.string().trim().min(2).max(10).default('VND'),
  icon: z.string().trim().default('wallet'),
  color: z.string().trim().default('#F7A8B8'),
  isDefault: z.boolean().optional(),
});

const updateWalletSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  type: z.enum(['CASH', 'BANK', 'E_WALLET', 'CREDIT_CARD', 'CUSTOM']).optional(),
  balance: z.coerce.number().finite().optional(),
  icon: z.string().trim().optional(),
  color: z.string().trim().optional(),
  isDefault: z.boolean().optional(),
});

const transferSchema = z.object({
  fromWalletId: z.string().uuid('Ví nguồn không hợp lệ'),
  toWalletId: z.string().uuid('Ví đích không hợp lệ'),
  amount: z.coerce.number().positive('Số tiền chuyển phải lớn hơn 0'),
  transactionDate: z.string().optional(),
  note: z.string().max(300).optional(),
});

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const wallets = await prisma.wallet.findMany({
      where: { userId: req.user!.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });

    const formatted = wallets.map((w) => ({
      ...w,
      balance: decimalToNumber(w.balance),
      initialBalance: decimalToNumber(w.initialBalance),
    }));

    const totalBalance = formatted.reduce((acc, w) => acc + w.balance, 0);

    res.json({
      success: true,
      data: {
        wallets: formatted,
        totalBalance,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(walletSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const ent = await getUserEntitlements(userId);
    if (!ent.subscription.isPro && ent.usage.walletLimit !== null && ent.usage.walletCount >= ent.usage.walletLimit) {
      throw new AppError(
        `Gói Mochi Free hỗ trợ tối đa ${ent.usage.walletLimit} ví. Nâng cấp Mochi Pro để tạo không giới hạn ví nhé!`,
        402,
        { code: 'WALLET_LIMIT_REACHED', upgradeUrl: '/pricing' }
      );
    }
    const { name, type, initialBalance, currency, icon, color, isDefault } = req.body;

    const wallet = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.wallet.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      return tx.wallet.create({
        data: {
          userId,
          name,
          type,
          initialBalance: toDecimal(initialBalance),
          balance: toDecimal(initialBalance),
          currency,
          icon,
          color,
          isDefault: Boolean(isDefault),
        },
      });
    });

    res.status(201).json({
      success: true,
      data: {
        ...wallet,
        balance: decimalToNumber(wallet.balance),
        initialBalance: decimalToNumber(wallet.initialBalance),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(updateWalletSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.wallet.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy ví', 404);

    const { name, type, balance, icon, color, isDefault } = req.body;

    const updated = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.wallet.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      return tx.wallet.update({
        where: { id: existing.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(type !== undefined ? { type } : {}),
          ...(balance !== undefined ? { balance: toDecimal(balance) } : {}),
          ...(icon !== undefined ? { icon } : {}),
          ...(color !== undefined ? { color } : {}),
          ...(isDefault !== undefined ? { isDefault } : {}),
        },
      });
    });

    res.json({
      success: true,
      data: {
        ...updated,
        balance: decimalToNumber(updated.balance),
        initialBalance: decimalToNumber(updated.initialBalance),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.wallet.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy ví', 404);

    const txCount = await prisma.transaction.count({
      where: {
        userId,
        OR: [{ walletId: existing.id }, { toWalletId: existing.id }],
      },
    });

    if (txCount > 0) {
      throw new AppError(
        `Ví này đang có ${txCount} giao dịch liên kết. Hãy xóa hoặc chuyển các giao dịch trước khi xóa ví.`,
        400
      );
    }

    await prisma.wallet.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa ví thành công' });
  } catch (err) {
    next(err);
  }
});

router.post('/transfer', validateBody(transferSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { fromWalletId, toWalletId, amount, transactionDate, note } = req.body;

    if (fromWalletId === toWalletId) {
      throw new AppError('Ví nguồn và ví đích phải khác nhau', 400);
    }

    const [fromWallet, toWallet] = await Promise.all([
      prisma.wallet.findFirst({ where: { id: fromWalletId, userId } }),
      prisma.wallet.findFirst({ where: { id: toWalletId, userId } }),
    ]);

    if (!fromWallet || !toWallet) {
      throw new AppError('Không tìm thấy ví nguồn hoặc ví đích hợp lệ', 404);
    }

    const decAmount = toDecimal(amount);
    const txDate = transactionDate ? new Date(transactionDate) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const updatedFrom = await tx.wallet.update({
        where: { id: fromWallet.id },
        data: { balance: { decrement: decAmount } },
      });

      const updatedTo = await tx.wallet.update({
        where: { id: toWallet.id },
        data: { balance: { increment: decAmount } },
      });

      const transferTx = await tx.transaction.create({
        data: {
          userId,
          walletId: fromWallet.id,
          toWalletId: toWallet.id,
          title: `Chuyển tiền: ${fromWallet.name} → ${toWallet.name}`,
          amount: decAmount,
          type: 'TRANSFER',
          paymentMethod: 'BANK_TRANSFER',
          transactionDate: txDate,
          note: note || 'Chuyển tiền nội bộ giữa các ví',
        },
        include: {
          wallet: true,
          toWallet: true,
        },
      });

      return { transferTx, updatedFrom, updatedTo };
    });

    res.status(201).json({
      success: true,
      data: {
        transaction: {
          ...result.transferTx,
          amount: decimalToNumber(result.transferTx.amount),
        },
        fromWallet: {
          ...result.updatedFrom,
          balance: decimalToNumber(result.updatedFrom.balance),
        },
        toWallet: {
          ...result.updatedTo,
          balance: decimalToNumber(result.updatedTo.balance),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
