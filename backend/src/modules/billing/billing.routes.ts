import { Router, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { PlanTier } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, formatVND, toDecimal } from '../../utils/decimal';
import { getUserEntitlements, PLAN_CATALOG } from '../../utils/planLimits';
import { pushRealtimeEvent } from '../../utils/realtime';

const router = Router();

const createOrderSchema = z.object({
  plan: z.enum(['PRO_MONTHLY', 'PRO_YEARLY']),
});

const webhookSchema = z.object({
  orderCode: z.string().min(4),
  amount: z.coerce.number().positive(),
  secret: z.string().optional(),
});

function buildVietQrUrl(amount: number, orderCode: string): string {
  const bankId = encodeURIComponent(env.vietqrBankId);
  const accNo = encodeURIComponent(env.vietqrAccountNo);
  const accName = encodeURIComponent(env.vietqrAccountName);
  const addInfo = encodeURIComponent(orderCode);
  return `https://img.vietqr.io/image/${bankId}-${accNo}-compact2.png?amount=${Math.round(amount)}&addInfo=${addInfo}&accountName=${accName}`;
}

async function activatePaidOrder(orderCode: string) {
  const order = await prisma.paymentOrder.findUnique({ where: { orderCode } });
  if (!order) throw new AppError('Không tìm thấy đơn thanh toán', 404);
  if (order.status === 'PAID') return order;

  const now = new Date();
  const periodEnd = new Date(now);
  if (order.plan === 'PRO_YEARLY') {
    periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  } else {
    periodEnd.setMonth(periodEnd.getMonth() + 1);
  }

  const planMeta = PLAN_CATALOG[order.plan];

  const paidOrder = await prisma.$transaction(async (tx) => {
    const updatedOrder = await tx.paymentOrder.update({
      where: { id: order.id },
      data: {
        status: 'PAID',
        paidAt: now,
      },
    });

    await tx.subscription.upsert({
      where: { userId: order.userId },
      update: {
        plan: order.plan,
        status: 'ACTIVE',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
      create: {
        userId: order.userId,
        plan: order.plan,
        status: 'ACTIVE',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
    });

    const notif = await tx.notification.create({
      data: {
        userId: order.userId,
        type: 'SYSTEM',
        title: `Chào mừng bạn đến với ${planMeta.name}!`,
        message: `Thanh toán ${formatVND(order.amount)} (Mã ${order.orderCode}) đã hoàn tất. Bạn đã mở khóa toàn bộ đặc quyền Mochi Pro không giới hạn!`,
        metadata: { kind: 'PLAN_UPGRADED', orderCode: order.orderCode, plan: order.plan },
      },
    });

    return { updatedOrder, notif };
  });

  pushRealtimeEvent(order.userId, 'notification', paidOrder.notif);
  pushRealtimeEvent(order.userId, 'plan_upgraded', {
    plan: order.plan,
    orderCode: order.orderCode,
    amount: decimalToNumber(order.amount),
  });
  return paidOrder.updatedOrder;
}

// Public production-ready webhook for SePay / PayOS VietQR callbacks
router.post('/webhook', validateBody(webhookSchema), async (req, res: Response, next: NextFunction) => {
  try {
    const headerSecret = (req.headers['x-mochi-webhook-secret'] as string) || req.body.secret;
    if (headerSecret !== env.billingWebhookSecret) {
      throw new AppError('Webhook secret không hợp lệ', 401);
    }

    const order = await prisma.paymentOrder.findUnique({
      where: { orderCode: req.body.orderCode },
    });
    if (!order) throw new AppError('Đơn hàng không tồn tại', 404);
    if (req.body.amount < decimalToNumber(order.amount)) {
      throw new AppError('Số tiền thanh toán chưa đủ theo đơn hàng', 400);
    }

    const updated = await activatePaidOrder(order.orderCode);
    res.json({
      success: true,
      message: 'Đã xác nhận thanh toán và kích hoạt Mochi Pro',
      data: { orderCode: updated.orderCode, status: updated.status },
    });
  } catch (err) {
    next(err);
  }
});

// Protected billing routes
router.use(authenticate);

router.get('/status', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const [entitlements, orders] = await Promise.all([
      getUserEntitlements(userId),
      prisma.paymentOrder.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    res.json({
      success: true,
      data: {
        ...entitlements,
        plans: Object.values(PLAN_CATALOG),
        orders: orders.map((o) => ({
          ...o,
          amount: decimalToNumber(o.amount),
        })),
        vietqrBank: {
          bankId: env.vietqrBankId,
          accountNo: env.vietqrAccountNo,
          accountName: env.vietqrAccountName,
        },
        sandboxConfirmEnabled: env.nodeEnv !== 'production',
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/start-trial', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.subscription.findUnique({ where: { userId } });

    if (existing?.trialUsed) {
      throw new AppError('Tài khoản của bạn đã sử dụng lượt dùng thử 14 ngày trước đó', 400);
    }
    if (existing && existing.plan !== 'FREE' && existing.status === 'ACTIVE') {
      throw new AppError('Tài khoản của bạn đang ở gói Mochi Pro rồi!', 400);
    }

    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.subscription.upsert({
        where: { userId },
        update: {
          plan: 'PRO_MONTHLY',
          status: 'TRIALING',
          trialUsed: true,
          trialEndsAt,
          currentPeriodStart: now,
          currentPeriodEnd: trialEndsAt,
        },
        create: {
          userId,
          plan: 'PRO_MONTHLY',
          status: 'TRIALING',
          trialUsed: true,
          trialEndsAt,
          currentPeriodStart: now,
          currentPeriodEnd: trialEndsAt,
        },
      });

      await tx.notification.create({
        data: {
          userId,
          type: 'SYSTEM',
          title: 'Kích hoạt dùng thử Mochi Pro 14 ngày!',
          message: 'Bạn đã mở khóa toàn bộ tính năng Mochi Pro (AI không giới hạn, Quét hóa đơn OCR, Không giới hạn ví) trong 14 ngày miễn phí!',
        },
      });
    });

    const entitlements = await getUserEntitlements(userId);
    res.status(201).json({
      success: true,
      message: 'Kích hoạt dùng thử Mochi Pro 14 ngày thành công!',
      data: entitlements,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/create-order',
  validateBody(createOrderSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const plan = req.body.plan as PlanTier;
      const planInfo = PLAN_CATALOG[plan];
      if (!planInfo || planInfo.price <= 0) {
        throw new AppError('Gói thanh toán không hợp lệ', 400);
      }

      const orderCode = `MOCHI${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
      const qrUrl = buildVietQrUrl(planInfo.price, orderCode);

      const order = await prisma.paymentOrder.create({
        data: {
          userId,
          orderCode,
          plan,
          amount: toDecimal(planInfo.price),
          currency: 'VND',
          paymentMethod: 'VIETQR',
          status: 'PENDING',
          qrUrl,
          expiresAt,
        },
      });

      res.status(201).json({
        success: true,
        data: {
          order: {
            ...order,
            amount: decimalToNumber(order.amount),
          },
          bankInfo: {
            bankId: env.vietqrBankId,
            accountNo: env.vietqrAccountNo,
            accountName: env.vietqrAccountName,
            transferContent: orderCode,
          },
          sandboxConfirmEnabled: env.nodeEnv !== 'production',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/orders/:orderCode/confirm', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (env.nodeEnv === 'production') {
      throw new AppError('Xác nhận thủ công chỉ khả dụng ở môi trường thử nghiệm. Production dùng Webhook VietQR tự động.', 403);
    }

    const order = await prisma.paymentOrder.findFirst({
      where: { orderCode: req.params.orderCode, userId: req.user!.id },
    });
    if (!order) throw new AppError('Không tìm thấy đơn thanh toán', 404);

    const paid = await activatePaidOrder(order.orderCode);
    const entitlements = await getUserEntitlements(req.user!.id);

    res.json({
      success: true,
      message: 'Thanh toán thành công! Tài khoản đã nâng cấp lên Mochi Pro!',
      data: {
        order: { ...paid, amount: decimalToNumber(paid.amount) },
        ...entitlements,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
