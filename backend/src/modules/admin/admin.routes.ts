import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { PlanTier, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest, requireAdmin } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, formatVND } from '../../utils/decimal';
import { PLAN_CATALOG } from '../../utils/planLimits';
import { createAndPushNotification, pushRealtimeEvent } from '../../utils/realtime';

const router = Router();
router.use(authenticate, requireAdmin);

const updatePlanSchema = z.object({
  plan: z.enum(['FREE', 'PRO_MONTHLY', 'PRO_YEARLY']),
  durationMonths: z.coerce.number().int().min(1).max(60).optional(),
});

const updateStatusSchema = z.object({
  isActive: z.boolean(),
});

const updateRoleSchema = z.object({
  role: z.enum(['USER', 'ADMIN']),
});

const replySupportTicketSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
  adminReply: z.string().trim().min(2, 'Vui lòng nhập nội dung phản hồi').max(2500),
});

router.get('/overview', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const now = new Date();
    const selectedYear = Number(req.query.year) || now.getFullYear();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);

    const [users, paidOrders, pendingOrdersCount] = await Promise.all([
      prisma.user.findMany({
        select: {
          id: true,
          role: true,
          isActive: true,
          createdAt: true,
          subscription: true,
        },
      }),
      prisma.paymentOrder.findMany({
        where: { status: 'PAID' },
        select: {
          id: true,
          userId: true,
          plan: true,
          amount: true,
          paidAt: true,
          createdAt: true,
        },
      }),
      prisma.paymentOrder.count({ where: { status: 'PENDING' } }),
    ]);

    let activeUsers = 0;
    let lockedUsers = 0;
    let newUsersThisMonth = 0;
    let proMonthlyUsers = 0;
    let proYearlyUsers = 0;
    let trialUsers = 0;
    let freeUsers = 0;

    for (const u of users) {
      if (u.isActive) activeUsers++;
      else lockedUsers++;

      if (u.createdAt >= startOfMonth) newUsersThisMonth++;

      const sub = u.subscription;
      const isTrialActive =
        sub?.status === 'TRIALING' && (!sub.trialEndsAt || sub.trialEndsAt >= now);
      const isPaidProActive =
        sub &&
        sub.plan !== 'FREE' &&
        sub.status === 'ACTIVE' &&
        (!sub.currentPeriodEnd || sub.currentPeriodEnd >= now);

      if (isTrialActive) {
        trialUsers++;
      } else if (isPaidProActive && sub.plan === 'PRO_MONTHLY') {
        proMonthlyUsers++;
      } else if (isPaidProActive && sub.plan === 'PRO_YEARLY') {
        proYearlyUsers++;
      } else {
        freeUsers++;
      }
    }

    const totalUsers = users.length;
    const totalProUsers = proMonthlyUsers + proYearlyUsers;
    const conversionRate =
      totalUsers > 0 ? Math.round((totalProUsers / totalUsers) * 1000) / 10 : 0;

    let totalRevenue = 0;
    let revenueThisMonth = 0;
    let revenueProMonthly = 0;
    let revenueProYearly = 0;

    // Monthly breakdown for selectedYear (T1 .. T12)
    const monthlyBreakdown = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      label: `T${idx + 1}`,
      proMonthlyOrders: 0,
      proYearlyOrders: 0,
      totalProOrders: 0,
      proMonthlyRevenue: 0,
      proYearlyRevenue: 0,
      totalRevenue: 0,
      newUsers: 0,
    }));

    // Yearly breakdown map
    const yearlyMap = new Map<
      number,
      {
        year: number;
        proMonthlyOrders: number;
        proYearlyOrders: number;
        totalProOrders: number;
        proMonthlyRevenue: number;
        proYearlyRevenue: number;
        totalRevenue: number;
        newUsers: number;
        uniqueBuyers: Set<string>;
      }
    >();

    const ensureYear = (y: number) => {
      if (!yearlyMap.has(y)) {
        yearlyMap.set(y, {
          year: y,
          proMonthlyOrders: 0,
          proYearlyOrders: 0,
          totalProOrders: 0,
          proMonthlyRevenue: 0,
          proYearlyRevenue: 0,
          totalRevenue: 0,
          newUsers: 0,
          uniqueBuyers: new Set<string>(),
        });
      }
      return yearlyMap.get(y)!;
    };

    ensureYear(now.getFullYear());
    ensureYear(selectedYear);

    for (const u of users) {
      const y = u.createdAt.getFullYear();
      ensureYear(y).newUsers++;
      if (y === selectedYear) {
        monthlyBreakdown[u.createdAt.getMonth()].newUsers++;
      }
    }

    for (const order of paidOrders) {
      const amt = decimalToNumber(order.amount);
      const dt = order.paidAt || order.createdAt;
      const y = dt.getFullYear();
      const m = dt.getMonth();

      totalRevenue += amt;
      if (dt >= startOfMonth) revenueThisMonth += amt;
      if (order.plan === 'PRO_MONTHLY') revenueProMonthly += amt;
      if (order.plan === 'PRO_YEARLY') revenueProYearly += amt;

      const yrBucket = ensureYear(y);
      yrBucket.totalRevenue += amt;
      yrBucket.totalProOrders += 1;
      yrBucket.uniqueBuyers.add(order.userId);
      if (order.plan === 'PRO_MONTHLY') {
        yrBucket.proMonthlyOrders += 1;
        yrBucket.proMonthlyRevenue += amt;
      } else if (order.plan === 'PRO_YEARLY') {
        yrBucket.proYearlyOrders += 1;
        yrBucket.proYearlyRevenue += amt;
      }

      if (y === selectedYear) {
        const mBucket = monthlyBreakdown[m];
        mBucket.totalRevenue += amt;
        mBucket.totalProOrders += 1;
        if (order.plan === 'PRO_MONTHLY') {
          mBucket.proMonthlyOrders += 1;
          mBucket.proMonthlyRevenue += amt;
        } else if (order.plan === 'PRO_YEARLY') {
          mBucket.proYearlyOrders += 1;
          mBucket.proYearlyRevenue += amt;
        }
      }
    }

    const yearlyBreakdown = Array.from(yearlyMap.values())
      .map((y) => ({
        year: y.year,
        proMonthlyOrders: y.proMonthlyOrders,
        proYearlyOrders: y.proYearlyOrders,
        totalProOrders: y.totalProOrders,
        uniqueProBuyers: y.uniqueBuyers.size,
        proMonthlyRevenue: Math.round(y.proMonthlyRevenue),
        proYearlyRevenue: Math.round(y.proYearlyRevenue),
        totalRevenue: Math.round(y.totalRevenue),
        newUsers: y.newUsers,
      }))
      .sort((a, b) => b.year - a.year);

    const availableYears = Array.from(
      new Set([now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1, ...yearlyBreakdown.map((y) => y.year)])
    ).sort((a, b) => b - a);

    const planDistribution = [
      { name: 'Mochi Free', value: freeUsers, color: '#D3C5E5' },
      { name: 'Dùng thử 14 ngày', value: trialUsers, color: '#A8D8EA' },
      { name: 'Mochi Pro Tháng', value: proMonthlyUsers, color: '#F7A8B8' },
      { name: 'Mochi Pro Năm', value: proYearlyUsers, color: '#48C79B' },
    ];

    res.json({
      success: true,
      data: {
        selectedYear,
        availableYears,
        kpis: {
          totalUsers,
          activeUsers,
          lockedUsers,
          newUsersThisMonth,
          freeUsers,
          trialUsers,
          proMonthlyUsers,
          proYearlyUsers,
          totalProUsers,
          conversionRate,
          totalRevenue: Math.round(totalRevenue),
          revenueThisMonth: Math.round(revenueThisMonth),
          revenueProMonthly: Math.round(revenueProMonthly),
          revenueProYearly: Math.round(revenueProYearly),
          totalPaidOrders: paidOrders.length,
          pendingOrdersCount,
        },
        monthlyBreakdown,
        yearlyBreakdown,
        planDistribution,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const search = (req.query.search as string)?.trim() || '';
    const planFilter = (req.query.plan as string) || '';
    const roleFilter = (req.query.role as string) || '';
    const statusFilter = (req.query.status as string) || '';

    const where: Prisma.UserWhereInput = {
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(roleFilter === 'ADMIN' || roleFilter === 'USER' ? { role: roleFilter } : {}),
      ...(statusFilter === 'active'
        ? { isActive: true }
        : statusFilter === 'locked'
        ? { isActive: false }
        : {}),
      ...(planFilter === 'PRO_MONTHLY'
        ? { subscription: { is: { plan: 'PRO_MONTHLY', status: 'ACTIVE' } } }
        : planFilter === 'PRO_YEARLY'
        ? { subscription: { is: { plan: 'PRO_YEARLY', status: 'ACTIVE' } } }
        : planFilter === 'TRIAL'
        ? { subscription: { is: { status: 'TRIALING' } } }
        : planFilter === 'FREE'
        ? {
            OR: [
              { subscription: { is: null } },
              { subscription: { is: { plan: 'FREE' } } },
              { subscription: { is: { status: { in: ['EXPIRED', 'CANCELLED'] } } } },
            ],
          }
        : {}),
    };

    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1, 0, 0, 0);

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          fullName: true,
          avatarUrl: true,
          role: true,
          isActive: true,
          createdAt: true,
          subscription: true,
          _count: {
            select: {
              wallets: true,
              transactions: true,
              splitGroups: true,
            },
          },
          paymentOrders: {
            where: { status: 'PAID' },
            select: { amount: true },
          },
          aiUsageLogs: {
            where: { createdAt: { gte: startOfMonth } },
            select: { id: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const items = users.map((u) => {
      const totalPaidRevenue = u.paymentOrders.reduce(
        (sum, o) => sum + decimalToNumber(o.amount),
        0
      );
      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        avatarUrl: u.avatarUrl,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt,
        plan: u.subscription?.plan || 'FREE',
        subscriptionStatus: u.subscription?.status || 'ACTIVE',
        currentPeriodEnd: u.subscription?.currentPeriodEnd || u.subscription?.trialEndsAt || null,
        walletCount: u._count.wallets,
        transactionCount: u._count.transactions,
        splitGroupCount: u._count.splitGroups,
        aiUsedThisMonth: u.aiUsageLogs.length,
        totalPaidRevenue: Math.round(totalPaidRevenue),
      };
    });

    res.json({
      success: true,
      data: {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/users/:id/plan',
  validateBody(updatePlanSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const target = await prisma.user.findUnique({ where: { id: req.params.id } });
      if (!target) throw new AppError('Không tìm thấy tài khoản người dùng', 404);

      const plan = req.body.plan as PlanTier;
      const now = new Date();
      let periodEnd: Date | null = null;

      if (plan !== 'FREE') {
        const months = req.body.durationMonths || (plan === 'PRO_YEARLY' ? 12 : 1);
        periodEnd = new Date(now);
        periodEnd.setMonth(periodEnd.getMonth() + months);
      }

      const sub = await prisma.$transaction(async (tx) => {
        const updatedSub = await tx.subscription.upsert({
          where: { userId: target.id },
          update: {
            plan,
            status: 'ACTIVE',
            currentPeriodStart: plan === 'FREE' ? null : now,
            currentPeriodEnd: periodEnd,
          },
          create: {
            userId: target.id,
            plan,
            status: 'ACTIVE',
            currentPeriodStart: plan === 'FREE' ? null : now,
            currentPeriodEnd: periodEnd,
          },
        });

        await tx.notification.create({
          data: {
            userId: target.id,
            type: 'SYSTEM',
            title: `Cập nhật gói cước: ${PLAN_CATALOG[plan].name}`,
            message:
              plan === 'FREE'
                ? 'Gói tài khoản của bạn đã được chuyển về Mochi Free bởi quản trị viên.'
                : `Quản trị viên đã kích hoạt gói ${PLAN_CATALOG[plan].name} cho tài khoản của bạn!`,
          },
        });

        return updatedSub;
      });

      res.json({
        success: true,
        message: `Đã cập nhật gói ${PLAN_CATALOG[plan].name} cho ${target.fullName}`,
        data: sub,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/users/:id/status',
  validateBody(updateStatusSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (req.params.id === req.user!.id) {
        throw new AppError('Bạn không thể tự khóa tài khoản Admin của chính mình', 400);
      }
      const target = await prisma.user.findUnique({ where: { id: req.params.id } });
      if (!target) throw new AppError('Không tìm thấy tài khoản người dùng', 404);

      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { isActive: req.body.isActive },
        select: { id: true, email: true, fullName: true, isActive: true },
      });

      if (!req.body.isActive) {
        await prisma.refreshToken.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      res.json({
        success: true,
        message: req.body.isActive
          ? `Đã mở khóa tài khoản ${target.fullName}`
          : `Đã khóa tài khoản ${target.fullName}`,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/users/:id/role',
  validateBody(updateRoleSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (req.params.id === req.user!.id && req.body.role !== 'ADMIN') {
        throw new AppError('Bạn không thể tự hạ quyền Admin của chính mình', 400);
      }
      const target = await prisma.user.findUnique({ where: { id: req.params.id } });
      if (!target) throw new AppError('Không tìm thấy tài khoản người dùng', 404);

      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { role: req.body.role },
        select: { id: true, email: true, fullName: true, role: true },
      });

      res.json({
        success: true,
        message: `Đã đổi quyền của ${target.fullName} thành ${req.body.role}`,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/users/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (req.params.id === req.user!.id) {
      throw new AppError('Bạn không thể tự xóa tài khoản Admin của chính mình', 400);
    }
    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw new AppError('Không tìm thấy tài khoản', 404);

    await prisma.user.delete({ where: { id: target.id } });
    res.json({ success: true, message: `Đã xóa tài khoản ${target.email}` });
  } catch (err) {
    next(err);
  }
});

router.get('/orders', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const status = (req.query.status as string) || '';
    const plan = (req.query.plan as string) || '';

    const where: Prisma.PaymentOrderWhereInput = {
      ...(status && ['PENDING', 'PAID', 'CANCELLED', 'EXPIRED'].includes(status)
        ? { status: status as never }
        : {}),
      ...(plan && ['PRO_MONTHLY', 'PRO_YEARLY'].includes(plan)
        ? { plan: plan as PlanTier }
        : {}),
    };

    const [total, orders] = await Promise.all([
      prisma.paymentOrder.count({ where }),
      prisma.paymentOrder.findMany({
        where,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      success: true,
      data: {
        items: orders.map((o) => ({
          ...o,
          amount: decimalToNumber(o.amount),
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/orders/:orderCode/approve',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const order = await prisma.paymentOrder.findUnique({
        where: { orderCode: req.params.orderCode },
      });
      if (!order) throw new AppError('Không tìm thấy đơn thanh toán', 404);
      if (order.status === 'PAID') {
        throw new AppError('Đơn hàng này đã được thanh toán trước đó', 400);
      }

      const now = new Date();
      const periodEnd = new Date(now);
      if (order.plan === 'PRO_YEARLY') periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      else periodEnd.setMonth(periodEnd.getMonth() + 1);

      const planMeta = PLAN_CATALOG[order.plan];

      await prisma.$transaction(async (tx) => {
        await tx.paymentOrder.update({
          where: { id: order.id },
          data: { status: 'PAID', paidAt: now },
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

        await tx.notification.create({
          data: {
            userId: order.userId,
            type: 'SYSTEM',
            title: `Đơn ${order.orderCode} đã được duyệt!`,
            message: `Admin đã xác nhận thanh toán ${formatVND(order.amount)} và kích hoạt gói ${planMeta.name} cho bạn!`,
            metadata: { kind: 'PLAN_UPGRADED', orderCode: order.orderCode, plan: order.plan },
          },
        });
      });

      pushRealtimeEvent(order.userId, 'plan_upgraded', {
        plan: order.plan,
        orderCode: order.orderCode,
        amount: decimalToNumber(order.amount),
      });

      res.json({
        success: true,
        message: `Đã duyệt đơn ${order.orderCode} và kích hoạt ${planMeta.name}!`,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Admin Priority Support Queue (VIP tickets always pinned on top)
router.get('/support-tickets', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const statusFilter = String(req.query.status || 'ALL').toUpperCase();
    const priorityFilter = String(req.query.priority || 'ALL').toUpperCase();

    const where: Prisma.SupportTicketWhereInput = {
      ...(statusFilter !== 'ALL' && ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(statusFilter)
        ? { status: statusFilter as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' }
        : {}),
      ...(priorityFilter !== 'ALL' && ['VIP', 'NORMAL'].includes(priorityFilter)
        ? { priority: priorityFilter as 'VIP' | 'NORMAL' }
        : {}),
    };

    const [tickets, openVipCount, openNormalCount, resolvedCount] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              avatarUrl: true,
              subscription: { select: { plan: true, status: true, currentPeriodEnd: true } },
            },
          },
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      }),
      prisma.supportTicket.count({
        where: { priority: 'VIP', status: { in: ['OPEN', 'IN_PROGRESS'] } },
      }),
      prisma.supportTicket.count({
        where: { priority: 'NORMAL', status: { in: ['OPEN', 'IN_PROGRESS'] } },
      }),
      prisma.supportTicket.count({
        where: { status: { in: ['RESOLVED', 'CLOSED'] } },
      }),
    ]);

    res.json({
      success: true,
      data: {
        stats: {
          total: tickets.length,
          openVipCount,
          openNormalCount,
          resolvedCount,
        },
        tickets: tickets.map((t) => ({
          id: t.id,
          subject: t.subject,
          message: t.message,
          category: t.category,
          priority: t.priority,
          status: t.status,
          adminReply: t.adminReply,
          repliedAt: t.repliedAt,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
          user: {
            id: t.user.id,
            fullName: t.user.fullName,
            email: t.user.email,
            avatarUrl: t.user.avatarUrl,
            plan: t.user.subscription?.plan || 'FREE',
            isVip:
              t.user.subscription?.plan === 'PRO_YEARLY' &&
              t.user.subscription?.status === 'ACTIVE',
          },
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/support-tickets/:id/reply',
  validateBody(replySupportTicketSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const existing = await prisma.supportTicket.findUnique({
        where: { id: req.params.id },
      });
      if (!existing) throw new AppError('Không tìm thấy yêu cầu hỗ trợ', 404);

      const updated = await prisma.supportTicket.update({
        where: { id: existing.id },
        data: {
          status: req.body.status,
          adminReply: req.body.adminReply,
          repliedAt: new Date(),
          repliedByUserId: req.user!.id,
        },
      });

      await createAndPushNotification({
        userId: existing.userId,
        type: 'SYSTEM',
        title:
          existing.priority === 'VIP'
            ? `Phản hồi ưu tiên VIP: ${existing.subject}`
            : `Phản hồi yêu cầu hỗ trợ: ${existing.subject}`,
        message: req.body.adminReply.slice(0, 180),
        metadata: { kind: 'SUPPORT_REPLIED', ticketId: existing.id },
      });

      pushRealtimeEvent(existing.userId, 'support_updated', { ticketId: existing.id });

      res.json({
        success: true,
        message: 'Đã gửi phản hồi và thông báo cho người dùng!',
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
