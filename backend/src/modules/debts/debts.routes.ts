import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, formatVND, toDecimal } from '../../utils/decimal';

const router = Router();
router.use(authenticate);

const debtSchema = z.object({
  type: z.enum(['LEND', 'BORROW']),
  personName: z.string().trim().min(1, 'Tên người vay/cho vay không được để trống').max(80),
  phone: z.string().trim().max(25).nullable().optional(),
  principalAmount: z.coerce.number().positive('Số tiền phải lớn hơn 0'),
  startDate: z.string().optional(),
  dueDate: z.string().nullable().optional(),
  walletId: z.string().uuid().nullable().optional(),
  syncInitialWallet: z.boolean().optional().default(false),
  note: z.string().max(500).nullable().optional(),
  bankId: z.string().trim().max(20).nullable().optional(),
  bankAccountNo: z.string().trim().max(40).nullable().optional(),
});

const repaySchema = z.object({
  amount: z.coerce.number().positive('Số tiền thanh toán phải lớn hơn 0'),
  walletId: z.string().uuid().nullable().optional(),
  syncToWallet: z.boolean().optional().default(true),
  paidAt: z.string().optional(),
  note: z.string().max(300).nullable().optional(),
});

function buildDebtQrUrl(bankId: string | null, accountNo: string | null, amount: number, personName: string) {
  if (!bankId || !accountNo || amount <= 0) return null;
  const b = encodeURIComponent(bankId.trim().toUpperCase());
  const acc = encodeURIComponent(accountNo.trim());
  const memo = encodeURIComponent(`Thanh toan no ${personName}`.slice(0, 50));
  return `https://img.vietqr.io/image/${b}-${acc}-compact2.png?amount=${Math.round(amount)}&addInfo=${memo}`;
}

function enrichDebt(d: {
  id: string;
  type: 'LEND' | 'BORROW';
  personName: string;
  phone: string | null;
  principalAmount: unknown;
  paidAmount: unknown;
  startDate: Date;
  dueDate: Date | null;
  status: 'OPEN' | 'PARTIAL' | 'PAID';
  note: string | null;
  bankId: string | null;
  bankAccountNo: string | null;
  walletId: string | null;
  wallet?: { id: string; name: string; color: string } | null;
  repayments?: Array<{ id: string; amount: unknown; paidAt: Date; note: string | null }>;
  createdAt: Date;
}) {
  const principal = decimalToNumber(d.principalAmount as never);
  const paid = decimalToNumber(d.paidAmount as never);
  const remaining = Math.max(0, Math.round(principal - paid));
  const percentPaid = principal > 0 ? Math.min(100, Math.round((paid / principal) * 1000) / 10) : 0;

  const now = new Date();
  const daysUntilDue = d.dueDate
    ? Math.ceil((new Date(d.dueDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const isOverdue = d.status !== 'PAID' && daysUntilDue !== null && daysUntilDue < 0;
  const isDueSoon = d.status !== 'PAID' && daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue <= 3;

  return {
    ...d,
    principalAmount: principal,
    paidAmount: paid,
    remainingAmount: remaining,
    percentPaid,
    daysUntilDue,
    isOverdue,
    isDueSoon,
    qrUrl: buildDebtQrUrl(d.bankId, d.bankAccountNo, remaining, d.personName),
    repayments: (d.repayments || []).map((r) => ({
      ...r,
      amount: decimalToNumber(r.amount as never),
    })),
  };
}

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const type = req.query.type as 'LEND' | 'BORROW' | undefined;
    const status = req.query.status as 'OPEN' | 'PARTIAL' | 'PAID' | undefined;

    const debts = await prisma.debt.findMany({
      where: {
        userId,
        ...(type === 'LEND' || type === 'BORROW' ? { type } : {}),
        ...(status && ['OPEN', 'PARTIAL', 'PAID'].includes(status) ? { status } : {}),
      },
      include: {
        wallet: { select: { id: true, name: true, color: true } },
        repayments: { orderBy: { paidAt: 'desc' } },
      },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
    });

    const items = debts.map(enrichDebt);
    const totalLentRemaining = items
      .filter((d) => d.type === 'LEND' && d.status !== 'PAID')
      .reduce((s, d) => s + d.remainingAmount, 0);
    const totalBorrowedRemaining = items
      .filter((d) => d.type === 'BORROW' && d.status !== 'PAID')
      .reduce((s, d) => s + d.remainingAmount, 0);
    const overdueCount = items.filter((d) => d.isOverdue).length;
    const dueSoonCount = items.filter((d) => d.isDueSoon).length;

    res.json({
      success: true,
      data: {
        items,
        summary: {
          totalLentRemaining,
          totalBorrowedRemaining,
          overdueCount,
          dueSoonCount,
          totalCount: items.length,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(debtSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const {
      type,
      personName,
      phone,
      principalAmount,
      startDate,
      dueDate,
      walletId,
      syncInitialWallet,
      note,
      bankId,
      bankAccountNo,
    } = req.body;

    if (walletId) {
      const w = await prisma.wallet.findFirst({ where: { id: walletId, userId } });
      if (!w) throw new AppError('Ví liên kết không hợp lệ', 404);
    }

    const decAmount = toDecimal(Math.round(principalAmount));
    const startDt = startDate ? new Date(startDate) : new Date();

    const created = await prisma.$transaction(async (tx) => {
      const debt = await tx.debt.create({
        data: {
          userId,
          walletId: walletId || null,
          type,
          personName,
          phone: phone || null,
          principalAmount: decAmount,
          paidAmount: toDecimal(0),
          startDate: startDt,
          dueDate: dueDate ? new Date(dueDate) : null,
          status: 'OPEN',
          note: note || null,
          bankId: bankId || null,
          bankAccountNo: bankAccountNo || null,
        },
        include: { wallet: { select: { id: true, name: true, color: true } }, repayments: true },
      });

      if (syncInitialWallet && walletId) {
        // LEND => money goes out of wallet (EXPENSE); BORROW => money comes into wallet (INCOME)
        const txType = type === 'LEND' ? 'EXPENSE' : 'INCOME';
        await tx.transaction.create({
          data: {
            userId,
            walletId,
            title: type === 'LEND' ? `Cho ${personName} vay` : `Vay tiền từ ${personName}`,
            amount: decAmount,
            type: txType,
            paymentMethod: 'BANK_TRANSFER',
            transactionDate: startDt,
            note: note || 'Ghi nhận từ Sổ Nợ & Cho vay',
          },
        });

        await tx.wallet.update({
          where: { id: walletId },
          data: {
            balance: txType === 'INCOME' ? { increment: decAmount } : { decrement: decAmount },
          },
        });
      }

      return debt;
    });

    res.status(201).json({ success: true, data: enrichDebt(created) });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(debtSchema.partial()), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.debt.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy khoản vay/nợ', 404);

    const updated = await prisma.debt.update({
      where: { id: existing.id },
      data: {
        ...(req.body.personName !== undefined ? { personName: req.body.personName } : {}),
        ...(req.body.phone !== undefined ? { phone: req.body.phone || null } : {}),
        ...(req.body.dueDate !== undefined
          ? { dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null }
          : {}),
        ...(req.body.note !== undefined ? { note: req.body.note } : {}),
        ...(req.body.bankId !== undefined ? { bankId: req.body.bankId || null } : {}),
        ...(req.body.bankAccountNo !== undefined
          ? { bankAccountNo: req.body.bankAccountNo || null }
          : {}),
      },
      include: { wallet: { select: { id: true, name: true, color: true } }, repayments: true },
    });

    res.json({ success: true, data: enrichDebt(updated) });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/repay',
  validateBody(repaySchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const debt = await prisma.debt.findFirst({
        where: { id: req.params.id, userId },
      });
      if (!debt) throw new AppError('Không tìm thấy khoản vay/nợ', 404);
      if (debt.status === 'PAID') throw new AppError('Khoản này đã được tất toán xong!', 400);

      const principal = decimalToNumber(debt.principalAmount);
      const alreadyPaid = decimalToNumber(debt.paidAmount);
      const remaining = Math.max(0, principal - alreadyPaid);
      const payAmt = Math.min(Math.round(req.body.amount), Math.round(remaining));

      const targetWalletId = req.body.walletId || debt.walletId;
      if (req.body.syncToWallet && targetWalletId) {
        const w = await prisma.wallet.findFirst({ where: { id: targetWalletId, userId } });
        if (!w) throw new AppError('Ví liên kết không hợp lệ', 404);
      }

      const decPay = toDecimal(payAmt);
      const newPaidTotal = alreadyPaid + payAmt;
      const nextStatus: 'OPEN' | 'PARTIAL' | 'PAID' =
        newPaidTotal >= principal - 1 ? 'PAID' : 'PARTIAL';
      const paidAt = req.body.paidAt ? new Date(req.body.paidAt) : new Date();

      const updated = await prisma.$transaction(async (tx) => {
        let txId: string | null = null;
        if (req.body.syncToWallet && targetWalletId) {
          // Recovering a LEND => INCOME; Paying back a BORROW => EXPENSE
          const txType = debt.type === 'LEND' ? 'INCOME' : 'EXPENSE';
          const record = await tx.transaction.create({
            data: {
              userId,
              walletId: targetWalletId,
              title:
                debt.type === 'LEND'
                  ? `Thu nợ từ ${debt.personName}`
                  : `Trả nợ cho ${debt.personName}`,
              amount: decPay,
              type: txType,
              paymentMethod: 'BANK_TRANSFER',
              transactionDate: paidAt,
              note: req.body.note || `Thanh toán từ Sổ Nợ (${nextStatus === 'PAID' ? 'Tất toán' : 'Trả một phần'})`,
            },
          });
          txId = record.id;

          await tx.wallet.update({
            where: { id: targetWalletId },
            data: {
              balance: txType === 'INCOME' ? { increment: decPay } : { decrement: decPay },
            },
          });
        }

        await tx.debtRepayment.create({
          data: {
            debtId: debt.id,
            walletId: req.body.syncToWallet ? targetWalletId || null : null,
            transactionId: txId,
            amount: decPay,
            paidAt,
            note: req.body.note || null,
          },
        });

        const updatedDebt = await tx.debt.update({
          where: { id: debt.id },
          data: {
            paidAmount: { increment: decPay },
            status: nextStatus,
          },
          include: {
            wallet: { select: { id: true, name: true, color: true } },
            repayments: { orderBy: { paidAt: 'desc' } },
          },
        });

        if (nextStatus === 'PAID') {
          await tx.notification.create({
            data: {
              userId,
              type: 'SYSTEM',
              title:
                debt.type === 'LEND'
                  ? `Đã thu đủ khoản cho ${debt.personName} vay!`
                  : `Chúc mừng đã trả hết nợ cho ${debt.personName}!`,
              message: `Khoản ${formatVND(principal)} đã được tất toán 100%.`,
            },
          });
        }

        return updatedDebt;
      });

      res.status(201).json({
        success: true,
        data: {
          debt: enrichDebt(updated),
          justPaidOff: nextStatus === 'PAID',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/:id/remind', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const debt = await prisma.debt.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!debt) throw new AppError('Không tìm thấy khoản vay/nợ', 404);

    const remaining = Math.max(
      0,
      decimalToNumber(debt.principalAmount) - decimalToNumber(debt.paidAmount)
    );
    await prisma.notification.create({
      data: {
        userId: req.user!.id,
        type: 'SYSTEM',
        title:
          debt.type === 'LEND'
            ? `Nhắc thu nợ: ${debt.personName}`
            : `Nhắc hạn trả nợ: ${debt.personName}`,
        message: `Còn lại ${formatVND(remaining)}${
          debt.dueDate ? ` (Hạn: ${new Date(debt.dueDate).toLocaleDateString('vi-VN')})` : ''
        }.`,
      },
    });

    res.json({ success: true, message: 'Đã tạo lời nhắc trong mục Thông báo!' });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.debt.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy khoản vay/nợ', 404);

    await prisma.debt.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa khoản vay/nợ' });
  } catch (err) {
    next(err);
  }
});

export default router;
