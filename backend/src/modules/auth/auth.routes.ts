import { Router, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { validateBody } from '../../middleware/validate';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { AppError } from '../../utils/errors';
import {
  hashToken,
  refreshExpiresAt,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt';
import { ALL_DEFAULT_CATEGORIES } from '../../utils/defaultCategories';
import { getUserEntitlements } from '../../utils/planLimits';
import { getOrCreateGamification } from '../../utils/gamification';

const router = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(80),
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  password: z
    .string()
    .min(6, 'Mật khẩu tối thiểu 6 ký tự')
    .max(100, 'Mật khẩu quá dài'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Thiếu refresh token'),
});

async function issueTokens(userId: string, email: string) {
  const accessToken = signAccessToken({ userId, email });
  const refreshToken = signRefreshToken({ userId, email });

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(refreshToken),
      expiresAt: refreshExpiresAt(),
    },
  });

  return { accessToken, refreshToken };
}

router.post(
  '/register',
  validateBody(registerSchema),
  async (req, res: Response, next: NextFunction) => {
    try {
      const { fullName, email, password } = req.body;

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        throw new AppError('Email này đã được đăng ký', 409);
      }

      const passwordHash = await bcrypt.hash(password, 12);

      const user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            fullName,
            email,
            passwordHash,
            settings: {
              create: {
                currency: 'VND',
                dateFormat: 'DD/MM/YYYY',
                theme: 'light',
              },
            },
            wallets: {
              create: [
                {
                  name: 'Tiền mặt',
                  type: 'CASH',
                  balance: new Prisma.Decimal('0'),
                  initialBalance: new Prisma.Decimal('0'),
                  currency: 'VND',
                  icon: 'banknote',
                  color: '#98E2C6',
                  isDefault: true,
                },
                {
                  name: 'Tài khoản ngân hàng',
                  type: 'BANK',
                  balance: new Prisma.Decimal('0'),
                  initialBalance: new Prisma.Decimal('0'),
                  currency: 'VND',
                  icon: 'landmark',
                  color: '#A8D8EA',
                },
              ],
            },
          },
          include: { settings: true },
        });

        await tx.category.createMany({
          data: ALL_DEFAULT_CATEGORIES.map((c) => ({
            userId: createdUser.id,
            name: c.name,
            type: c.type,
            icon: c.icon,
            color: c.color,
            isDefault: true,
          })),
        });

        return createdUser;
      });

      const tokens = await issueTokens(user.id, user.email);

      res.status(201).json({
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            role: user.role,
            isActive: user.isActive,
            settings: user.settings,
          },
          ...tokens,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/login',
  validateBody(loginSchema),
  async (req, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body;
      const user = await prisma.user.findUnique({
        where: { email },
        include: { settings: true },
      });

      if (!user) {
        throw new AppError('Email hoặc mật khẩu không chính xác', 401);
      }

      if (!user.isActive) {
        throw new AppError('Tài khoản của bạn đã bị tạm khóa bởi quản trị viên', 403);
      }

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        throw new AppError('Email hoặc mật khẩu không chính xác', 401);
      }

      const tokens = await issueTokens(user.id, user.email);

      res.json({
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            role: user.role,
            isActive: user.isActive,
            settings: user.settings,
          },
          ...tokens,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/refresh',
  validateBody(refreshSchema),
  async (req, res: Response, next: NextFunction) => {
    try {
      const { refreshToken } = req.body;
      let payload;
      try {
        payload = verifyRefreshToken(refreshToken);
      } catch {
        throw new AppError('Refresh token không hợp lệ hoặc đã hết hạn', 401);
      }

      const tokenHash = hashToken(refreshToken);
      const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

      if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
        throw new AppError('Phiên làm việc đã bị thu hồi hoặc hết hạn', 401);
      }

      await prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });

      const tokens = await issueTokens(payload.userId, payload.email);
      res.json({ success: true, data: tokens });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/logout', async (req, res: Response, next: NextFunction) => {
  try {
    const refreshToken = req.body?.refreshToken;
    if (typeof refreshToken === 'string' && refreshToken.length > 0) {
      const tokenHash = hashToken(refreshToken);
      await prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.json({ success: true, message: 'Đăng xuất thành công' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarUrl: true,
        role: true,
        isActive: true,
        createdAt: true,
        settings: true,
      },
    });
    if (!user) throw new AppError('Không tìm thấy người dùng', 404);
    if (!user.isActive) throw new AppError('Tài khoản đã bị tạm khóa', 403);
    const [entitlements, gamification] = await Promise.all([
      getUserEntitlements(user.id),
      getOrCreateGamification(user.id),
    ]);
    res.json({ success: true, data: { ...user, ...entitlements, gamification } });
  } catch (err) {
    next(err);
  }
});

export default router;
