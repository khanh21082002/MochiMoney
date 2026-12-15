import { Router, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, formatVND, toDecimal } from '../../utils/decimal';
import { evaluateBudgetAlerts } from '../../utils/budgetAlerts';
import { awardActivityAndStreak } from '../../utils/gamification';

const router = Router();

const createConnectionSchema = z.object({
  walletId: z.string().uuid('Ví ngân hàng không hợp lệ'),
  provider: z.enum(['SEPAY', 'CASSO']).default('SEPAY'),
  bankCode: z.string().trim().min(2, 'Chọn ngân hàng').max(20),
  accountNumber: z.string().trim().min(4, 'Số tài khoản tối thiểu 4 ký tự').max(40),
});

const simulateSchema = z.object({
  direction: z.enum(['IN', 'OUT']).default('OUT'),
  amount: z.coerce.number().positive('Số tiền phải lớn hơn 0'),
  description: z.string().trim().min(2, 'Nhập nội dung biến động số dư').max(300),
});

function normalizeVN(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

async function guessCategoryId(
  userId: string,
  type: 'INCOME' | 'EXPENSE',
  description: string
): Promise<string | null> {
  const cats = await prisma.category.findMany({ where: { userId, type } });
  const norm = normalizeVN(description);

  const rules: Record<string, string[]> = {
    'an uong': ['highlands', 'phuc long', 'starbucks', 'grabfood', 'shopeefood', 'winmart', 'bach hoa xanh', 'circle k', 'pho', 'com', 'tra sua', 'ca phe', 'lau', 'nuong', 'an'],
    'mua sam': ['shopee', 'lazada', 'tiki', 'uniqlo', 'zara', 'mua', 'sieu thi'],
    'di lai': ['grab', 'xanh sm', 'be ', 'petrolimex', 'xang', 'taxi', 've xe'],
    'hoa don': ['evn', 'tien dien', 'tien nuoc', 'fpt', 'viettel', 'vnpt', 'internet', 'wifi'],
    'nha o': ['thue nha', 'tien phong', 'chung cu'],
    'giai tri': ['cgv', 'lotte cinema', 'netflix', 'spotify'],
    'luong': ['luong', 'salary', 'payroll'],
    'thuong': ['thuong', 'bonus'],
    'lam them': ['freelance', 'du an'],
  };

  for (const c of cats) {
    const cname = normalizeVN(c.name);
    if (norm.includes(cname)) return c.id;
    const kws = rules[cname] || [];
    if (kws.some((kw) => norm.includes(kw))) return c.id;
  }

  return cats.find((c) => normalizeVN(c.name) === 'khac')?.id || cats[0]?.id || null;
}

async function processBankEvent(
  connection: {
    id: string;
    userId: string;
    walletId: string;
    bankCode: string;
    accountNumber: string;
    provider: string;
    wallet: { name: string };
  },
  event: {
    externalRef: string;
    direction: 'IN' | 'OUT';
    amount: number;
    description: string;
    transactionDate: Date;
    rawPayload?: unknown;
  }
) {
  // Idempotent deduplication by externalRef
  const existingLog = await prisma.bankSyncLog.findUnique({
    where: {
      connectionId_externalRef: {
        connectionId: connection.id,
        externalRef: event.externalRef,
      },
    },
  });
  if (existingLog) {
    return { skipped: true, log: existingLog, transaction: null };
  }

  const txType: 'INCOME' | 'EXPENSE' = event.direction === 'IN' ? 'INCOME' : 'EXPENSE';
  const categoryId = await guessCategoryId(connection.userId, txType, event.description);
  const decAmount = toDecimal(Math.round(event.amount));
  const title = `[${connection.bankCode}] ${event.description.slice(0, 90)}`;

  const result = await prisma.$transaction(async (tx) => {
    const createdTx = await tx.transaction.create({
      data: {
        userId: connection.userId,
        walletId: connection.walletId,
        categoryId,
        title,
        amount: decAmount,
        type: txType,
        paymentMethod: 'BANK_TRANSFER',
        transactionDate: event.transactionDate,
        note: `Đồng bộ tự động qua ${connection.provider} (${connection.bankCode} • ${connection.accountNumber})`,
      },
      include: { category: true, wallet: true },
    });

    await tx.wallet.update({
      where: { id: connection.walletId },
      data: {
        balance: txType === 'INCOME' ? { increment: decAmount } : { decrement: decAmount },
      },
    });

    const log = await tx.bankSyncLog.create({
      data: {
        connectionId: connection.id,
        userId: connection.userId,
        externalRef: event.externalRef,
        direction: event.direction,
        amount: decAmount,
        description: event.description,
        transactionId: createdTx.id,
        rawPayload: (event.rawPayload ?? {}) as never,
      },
    });

    await tx.bankSyncConnection.update({
      where: { id: connection.id },
      data: {
        lastSyncedAt: new Date(),
        totalSyncedCount: { increment: 1 },
      },
    });

    await tx.notification.create({
      data: {
        userId: connection.userId,
        type: 'SYSTEM',
        title: `Tự động ghi nhận biến động ${connection.bankCode}`,
        message: `${txType === 'INCOME' ? '+' : '-'}${formatVND(event.amount)} vào ví ${connection.wallet.name}: "${event.description}"`,
        metadata: { transactionId: createdTx.id, bankCode: connection.bankCode },
      },
    });

    return { createdTx, log };
  });

  if (txType === 'EXPENSE') {
    await evaluateBudgetAlerts(connection.userId, event.transactionDate);
  }
  await awardActivityAndStreak(connection.userId, 10, false).catch(() => {});

  return {
    skipped: false,
    log: result.log,
    transaction: {
      ...result.createdTx,
      amount: decimalToNumber(result.createdTx.amount),
    },
  };
}

// Public SePay / Casso Webhook Receiver (authenticated by unique per-connection webhookToken)
router.post('/webhook/:token', async (req, res: Response, next: NextFunction) => {
  try {
    const connection = await prisma.bankSyncConnection.findUnique({
      where: { webhookToken: req.params.token },
      include: { wallet: { select: { name: true } } },
    });
    if (!connection || !connection.isActive) {
      throw new AppError('Webhook token không tồn tại hoặc kết nối đang tạm dừng', 404);
    }

    const body = req.body || {};
    const events: Array<{
      externalRef: string;
      direction: 'IN' | 'OUT';
      amount: number;
      description: string;
      transactionDate: Date;
      rawPayload: unknown;
    }> = [];

    // Format 1: Casso webhook ({ data: [ { id, tid, description, amount, when } ] })
    if (Array.isArray(body.data)) {
      for (const item of body.data) {
        const rawAmt = Number(item.amount || 0);
        if (!rawAmt) continue;
        events.push({
          externalRef: String(item.tid || item.id || crypto.randomUUID()),
          direction: rawAmt >= 0 ? 'IN' : 'OUT',
          amount: Math.abs(rawAmt),
          description: String(item.description || 'Biến động số dư Casso'),
          transactionDate: item.when ? new Date(item.when) : new Date(),
          rawPayload: item,
        });
      }
    } else {
      // Format 2: SePay webhook ({ id, referenceCode, content, transferType: 'in'|'out', transferAmount, transactionDate })
      const rawAmt = Number(body.transferAmount ?? body.amount ?? 0);
      if (rawAmt > 0) {
        const dir =
          String(body.transferType || body.direction || 'out').toLowerCase() === 'in'
            ? 'IN'
            : 'OUT';
        events.push({
          externalRef: String(body.referenceCode || body.id || crypto.randomUUID()),
          direction: dir,
          amount: Math.abs(rawAmt),
          description: String(body.content || body.description || 'Biến động số dư SePay'),
          transactionDate: body.transactionDate ? new Date(body.transactionDate) : new Date(),
          rawPayload: body,
        });
      }
    }

    if (events.length === 0) {
      throw new AppError('Payload webhook không có giao dịch hợp lệ', 400);
    }

    let synced = 0;
    let skipped = 0;
    for (const ev of events) {
      const r = await processBankEvent(connection, ev);
      if (r.skipped) skipped++;
      else synced++;
    }

    res.status(200).json({
      success: true,
      message: `Đã đồng bộ ${synced} giao dịch mới (${skipped} giao dịch trùng đã bỏ qua)`,
      data: { synced, skipped },
    });
  } catch (err) {
    next(err);
  }
});

// Protected routes for managing user's Bank Sync connections
router.use(authenticate);

router.get('/connections', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const [connections, logs] = await Promise.all([
      prisma.bankSyncConnection.findMany({
        where: { userId },
        include: { wallet: { select: { id: true, name: true, balance: true, color: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.bankSyncLog.findMany({
        where: { userId },
        include: { connection: { select: { bankCode: true, provider: true, accountNumber: true } } },
        orderBy: { syncedAt: 'desc' },
        take: 25,
      }),
    ]);

    res.json({
      success: true,
      data: {
        connections: connections.map((c) => ({
          ...c,
          wallet: { ...c.wallet, balance: decimalToNumber(c.wallet.balance) },
          webhookPath: `/api/bank-sync/webhook/${c.webhookToken}`,
        })),
        logs: logs.map((l) => ({
          ...l,
          amount: decimalToNumber(l.amount),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/connections',
  validateBody(createConnectionSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const { walletId, provider, bankCode, accountNumber } = req.body;

      const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId } });
      if (!wallet) throw new AppError('Không tìm thấy ví ngân hàng hợp lệ', 404);

      const webhookToken = `bk_${crypto.randomBytes(14).toString('hex')}`;
      const created = await prisma.bankSyncConnection.create({
        data: {
          userId,
          walletId,
          provider,
          bankCode: bankCode.toUpperCase(),
          accountNumber,
          webhookToken,
        },
        include: { wallet: { select: { id: true, name: true, balance: true, color: true } } },
      });

      res.status(201).json({
        success: true,
        data: {
          ...created,
          wallet: { ...created.wallet, balance: decimalToNumber(created.wallet.balance) },
          webhookPath: `/api/bank-sync/webhook/${created.webhookToken}`,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch('/connections/:id/toggle', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.bankSyncConnection.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy kết nối ngân hàng', 404);

    const updated = await prisma.bankSyncConnection.update({
      where: { id: existing.id },
      data: { isActive: !existing.isActive },
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/connections/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.bankSyncConnection.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy kết nối ngân hàng', 404);

    await prisma.bankSyncConnection.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã ngắt kết nối đồng bộ ngân hàng' });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/connections/:id/simulate',
  validateBody(simulateSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const connection = await prisma.bankSyncConnection.findFirst({
        where: { id: req.params.id, userId: req.user!.id },
        include: { wallet: { select: { name: true } } },
      });
      if (!connection) throw new AppError('Không tìm thấy kết nối ngân hàng', 404);
      if (!connection.isActive) {
        throw new AppError('Kết nối đang tạm dừng. Hãy bật lại trước khi giả lập biến động.', 400);
      }

      const externalRef = `SIM-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const result = await processBankEvent(connection, {
        externalRef,
        direction: req.body.direction,
        amount: req.body.amount,
        description: req.body.description,
        transactionDate: new Date(),
        rawPayload: { simulated: true, provider: connection.provider },
      });

      res.status(201).json({
        success: true,
        message: `Đã tự động đồng bộ biến động ${connection.bankCode} vào ví ${connection.wallet.name}!`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
