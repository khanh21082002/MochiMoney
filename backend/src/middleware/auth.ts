import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt';
import { AppError } from '../utils/errors';
import { prisma } from '../config/prisma';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role?: 'USER' | 'ADMIN';
  };
}

export function authenticate(req: AuthRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new AppError('Vui lòng đăng nhập để tiếp tục', 401));
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.userId, email: payload.email };
    next();
  } catch {
    next(new AppError('Phiên đăng nhập đã hết hạn hoặc không hợp lệ', 401));
  }
}

export async function requireAdmin(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      next(new AppError('Vui lòng đăng nhập để tiếp tục', 401));
      return;
    }
    const dbUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { role: true, isActive: true },
    });
    if (!dbUser || !dbUser.isActive) {
      next(new AppError('Tài khoản không tồn tại hoặc đã bị khóa', 403));
      return;
    }
    if (dbUser.role !== 'ADMIN') {
      next(new AppError('Bạn không có quyền quản trị (Admin) để truy cập khu vực này', 403));
      return;
    }
    req.user.role = dbUser.role;
    next();
  } catch (err) {
    next(err);
  }
}
