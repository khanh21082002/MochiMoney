import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { AppError } from '../../utils/errors';
import { verifyAccessToken } from '../../utils/jwt';
import { registerSseClient } from '../../utils/realtime';

const router = Router();

// Real-time Server-Sent Events stream (authenticates via ?token=... or Authorization header)
router.get('/stream', (req: Request, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const token = queryToken || headerToken;

    if (!token) {
      throw new AppError('Vui lòng đăng nhập để kết nối thông báo thời gian thực', 401);
    }

    const payload = verifyAccessToken(token);
    registerSseClient(payload.userId, res);
  } catch {
    next(new AppError('Phiên đăng nhập đã hết hạn hoặc không hợp lệ', 401));
  }
});

router.use(authenticate);

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.notification.count({
        where: { userId, isRead: false },
      }),
    ]);

    res.json({
      success: true,
      data: { items, unreadCount },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.notification.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy thông báo', 404);

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true },
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/read-all', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ success: true, message: 'Đã đánh dấu tất cả thông báo là đã đọc' });
  } catch (err) {
    next(err);
  }
});

router.delete('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await prisma.notification.deleteMany({
      where: { userId: req.user!.id },
    });
    res.json({ success: true, message: 'Đã xóa tất cả thông báo' });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.notification.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy thông báo', 404);

    await prisma.notification.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa thông báo' });
  } catch (err) {
    next(err);
  }
});

export default router;
