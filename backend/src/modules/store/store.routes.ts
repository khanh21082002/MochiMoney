import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import {
  awardActivityAndStreak,
  getOrCreateGamification,
  STORE_CATALOG,
} from '../../utils/gamification';

const router = Router();
router.use(authenticate);

const buySchema = z.object({
  itemId: z.string().min(1),
  method: z.enum(['COINS', 'VIETQR']).default('COINS'),
});

const equipSchema = z.object({
  itemId: z.string().min(1),
});

router.get('/status', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const profile = await getOrCreateGamification(req.user!.id);
    const ownedSet = new Set(profile.ownedItemIds);

    res.json({
      success: true,
      data: {
        profile,
        catalog: STORE_CATALOG.map((item) => ({
          ...item,
          owned: ownedSet.has(item.id),
          equipped:
            item.type === 'SKIN'
              ? profile.activeSkin === item.id
              : profile.activeThemePack === item.id,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/check-in', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const resCheck = await awardActivityAndStreak(req.user!.id, 25, true);
    if (resCheck.alreadyCheckedIn) {
      throw new AppError('Hôm nay bạn đã điểm danh nhận xu rồi! Quay lại ngày mai để giữ chuỗi nhé.', 400);
    }
    const profile = await getOrCreateGamification(req.user!.id);
    res.status(201).json({
      success: true,
      message: `Điểm danh thành công! +${resCheck.coinsAdded} xu Mochi (Chuỗi ${resCheck.currentStreak} ngày)!`,
      data: { ...resCheck, profile },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/buy', validateBody(buySchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { itemId, method } = req.body;
    const item = STORE_CATALOG.find((i) => i.id === itemId);
    if (!item) throw new AppError('Vật phẩm không tồn tại trong Mochi Store', 404);

    const profile = await getOrCreateGamification(userId);
    if (profile.ownedItemIds.includes(item.id)) {
      throw new AppError('Bạn đã sở hữu vật phẩm này rồi!', 400);
    }

    if (method === 'COINS') {
      if (profile.coins < item.coinPrice) {
        throw new AppError(
          `Chưa đủ xu Mochi (cần ${item.coinPrice} xu, hiện có ${profile.coins} xu). Hãy điểm danh hằng ngày, ghi chép thu chi hoặc mua trực tiếp bằng VietQR nhé!`,
          400
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.userGamification.update({
          where: { userId },
          data: {
            coins: { decrement: item.coinPrice },
            ...(item.type === 'SKIN'
              ? { activeSkin: item.id }
              : { activeThemePack: item.id }),
          },
        });

        await tx.userStoreItem.create({
          data: {
            userId,
            itemId: item.id,
            itemType: item.type,
            acquiredVia: 'COINS',
          },
        });
      });
    } else {
      // Direct purchase unlock (sandbox/instant confirm for one-time item)
      await prisma.$transaction(async (tx) => {
        await tx.userStoreItem.create({
          data: {
            userId,
            itemId: item.id,
            itemType: item.type,
            acquiredVia: 'VIETQR',
          },
        });

        await tx.userGamification.update({
          where: { userId },
          data:
            item.type === 'SKIN'
              ? { activeSkin: item.id }
              : { activeThemePack: item.id },
        });
      });
    }

    const updatedProfile = await getOrCreateGamification(userId);
    res.status(201).json({
      success: true,
      message: `Đã mở khóa và trang bị "${item.name}" thành công!`,
      data: { profile: updatedProfile, item },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/equip', validateBody(equipSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const item = STORE_CATALOG.find((i) => i.id === req.body.itemId);
    if (!item) throw new AppError('Vật phẩm không tồn tại', 404);

    const profile = await getOrCreateGamification(userId);
    if (!profile.ownedItemIds.includes(item.id)) {
      throw new AppError('Bạn chưa sở hữu vật phẩm này', 403);
    }

    await prisma.userGamification.update({
      where: { userId },
      data:
        item.type === 'SKIN'
          ? { activeSkin: item.id }
          : { activeThemePack: item.id },
    });

    const updatedProfile = await getOrCreateGamification(userId);
    res.json({
      success: true,
      message: `Đã áp dụng "${item.name}"!`,
      data: { profile: updatedProfile },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
