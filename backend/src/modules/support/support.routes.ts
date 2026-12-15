import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { getUserEntitlements } from '../../utils/planLimits';
import { createAndPushNotifications } from '../../utils/realtime';

const router = Router();
router.use(authenticate);

const createTicketSchema = z.object({
  subject: z.string().trim().min(4, 'Tiêu đề tối thiểu 4 ký tự').max(140),
  message: z.string().trim().min(10, 'Nội dung chi tiết tối thiểu 10 ký tự').max(2500),
  category: z.enum(['BILLING', 'BUG', 'FEATURE', 'ACCOUNT', 'OTHER']).default('OTHER'),
});

router.get('/tickets', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const [ent, tickets] = await Promise.all([
      getUserEntitlements(userId),
      prisma.supportTicket.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const isVip = ent.subscription.isVip;
    res.json({
      success: true,
      data: {
        isVip,
        plan: ent.subscription.plan,
        planName: ent.subscription.planName,
        slaLabel: isVip
          ? 'Hàng chờ ưu tiên VIP — phản hồi trong vòng 2 giờ'
          : 'Hàng chờ tiêu chuẩn — phản hồi trong 24–48 giờ',
        stats: {
          total: tickets.length,
          openCount: tickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length,
          resolvedCount: tickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length,
        },
        tickets,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/tickets',
  validateBody(createTicketSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const [ent, user, admins] = await Promise.all([
        getUserEntitlements(userId),
        prisma.user.findUnique({ where: { id: userId }, select: { fullName: true, email: true } }),
        prisma.user.findMany({
          where: { role: 'ADMIN', isActive: true, id: { not: userId } },
          select: { id: true },
        }),
      ]);

      const isVip = ent.subscription.isVip;
      const ticket = await prisma.supportTicket.create({
        data: {
          userId,
          subject: req.body.subject,
          message: req.body.message,
          category: req.body.category,
          priority: isVip ? 'VIP' : 'NORMAL',
          status: 'OPEN',
        },
      });

      if (admins.length > 0) {
        await createAndPushNotifications(
          admins.map((a) => ({
            userId: a.id,
            type: 'SYSTEM',
            title: isVip
              ? `Yêu cầu hỗ trợ ưu tiên VIP từ ${user?.fullName || 'Khách VIP'}`
              : `Yêu cầu hỗ trợ mới từ ${user?.fullName || 'Người dùng'}`,
            message: `[${req.body.category}] ${req.body.subject}`,
            metadata: {
              kind: isVip ? 'VIP_SUPPORT_TICKET' : 'SUPPORT_TICKET',
              ticketId: ticket.id,
              priority: ticket.priority,
            },
          }))
        );
      }

      res.status(201).json({
        success: true,
        message: isVip
          ? 'Đã gửi yêu cầu vào hàng chờ ưu tiên Mochi Pro VIP! Đội ngũ sẽ phản hồi bạn sớm nhất.'
          : 'Đã gửi yêu cầu hỗ trợ thành công!',
        data: ticket,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
