import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, formatVND, toDecimal } from '../../utils/decimal';
import { getUserEntitlements } from '../../utils/planLimits';

const router = Router();
router.use(authenticate);

const goalSchema = z.object({
  name: z.string().trim().min(1, 'Tên mục tiêu không được để trống').max(100),
  targetAmount: z.coerce.number().positive('Số tiền mục tiêu phải lớn hơn 0'),
  currentAmount: z.coerce.number().min(0).default(0),
  targetDate: z.string().nullable().optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  icon: z.string().trim().default('piggy-bank'),
  color: z.string().trim().default('#98E2C6'),
});

const contributeSchema = z.object({
  amount: z.coerce.number().positive('Số tiền nạp phải lớn hơn 0'),
  walletId: z.string().uuid().nullable().optional(),
});

function formatGoal(g: {
  id: string;
  name: string;
  targetAmount: unknown;
  currentAmount: unknown;
  targetDate: Date | null;
  imageUrl: string | null;
  icon: string;
  color: string;
  isCompleted: boolean;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  const target = decimalToNumber(g.targetAmount as never);
  const current = decimalToNumber(g.currentAmount as never);
  const percent = target > 0 ? Math.min(100, Math.round((current / target) * 1000) / 10) : 0;
  const remaining = Math.max(0, target - current);
  const daysLeft = g.targetDate
    ? Math.ceil((new Date(g.targetDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  return {
    ...g,
    targetAmount: target,
    currentAmount: current,
    remaining,
    percent,
    daysLeft,
  };
}

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const goals = await prisma.savingsGoal.findMany({
      where: { userId: req.user!.id },
      orderBy: [{ isCompleted: 'asc' }, { createdAt: 'desc' }],
    });

    const formatted = goals.map(formatGoal);
    const totalTarget = formatted.reduce((s, g) => s + g.targetAmount, 0);
    const totalSaved = formatted.reduce((s, g) => s + g.currentAmount, 0);

    res.json({
      success: true,
      data: {
        goals: formatted,
        summary: {
          totalTarget,
          totalSaved,
          completedCount: formatted.filter((g) => g.isCompleted).length,
          overallPercent: totalTarget > 0 ? Math.round((totalSaved / totalTarget) * 1000) / 10 : 0,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(goalSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const ent = await getUserEntitlements(userId);
    if (!ent.subscription.isPro && ent.usage.goalLimit !== null && ent.usage.goalCount >= ent.usage.goalLimit) {
      throw new AppError(
        `Gói Mochi Free hỗ trợ tối đa ${ent.usage.goalLimit} mục tiêu tiết kiệm. Nâng cấp Mochi Pro để tạo không giới hạn nhé!`,
        402,
        { code: 'GOAL_LIMIT_REACHED', upgradeUrl: '/pricing' }
      );
    }
    const { name, targetAmount, currentAmount, targetDate, imageUrl, icon, color } = req.body;
    const isCompleted = currentAmount >= targetAmount;

    const goal = await prisma.savingsGoal.create({
      data: {
        userId,
        name,
        targetAmount: toDecimal(targetAmount),
        currentAmount: toDecimal(currentAmount),
        targetDate: targetDate ? new Date(targetDate) : null,
        imageUrl: imageUrl || null,
        icon,
        color,
        isCompleted,
        completedAt: isCompleted ? new Date() : null,
      },
    });

    res.status(201).json({ success: true, data: formatGoal(goal) });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(goalSchema.partial()), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.savingsGoal.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy mục tiêu tiết kiệm', 404);

    const newTarget =
      req.body.targetAmount !== undefined
        ? req.body.targetAmount
        : decimalToNumber(existing.targetAmount);
    const newCurrent =
      req.body.currentAmount !== undefined
        ? req.body.currentAmount
        : decimalToNumber(existing.currentAmount);

    const nowCompleted = newCurrent >= newTarget;

    const updated = await prisma.savingsGoal.update({
      where: { id: existing.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body.targetAmount !== undefined
          ? { targetAmount: toDecimal(req.body.targetAmount) }
          : {}),
        ...(req.body.currentAmount !== undefined
          ? { currentAmount: toDecimal(req.body.currentAmount) }
          : {}),
        ...(req.body.targetDate !== undefined
          ? { targetDate: req.body.targetDate ? new Date(req.body.targetDate) : null }
          : {}),
        ...(req.body.imageUrl !== undefined ? { imageUrl: req.body.imageUrl } : {}),
        ...(req.body.icon !== undefined ? { icon: req.body.icon } : {}),
        ...(req.body.color !== undefined ? { color: req.body.color } : {}),
        isCompleted: nowCompleted,
        completedAt: nowCompleted ? existing.completedAt || new Date() : null,
      },
    });

    res.json({ success: true, data: formatGoal(updated) });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/contribute',
  validateBody(contributeSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const { amount, walletId } = req.body;

      const existing = await prisma.savingsGoal.findFirst({
        where: { id: req.params.id, userId },
      });
      if (!existing) throw new AppError('Không tìm thấy mục tiêu tiết kiệm', 404);

      if (walletId) {
        const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId } });
        if (!wallet) throw new AppError('Ví không hợp lệ', 404);
      }

      const decAmount = toDecimal(amount);
      const prevCompleted = existing.isCompleted;
      const nextCurrent = decimalToNumber(existing.currentAmount) + amount;
      const target = decimalToNumber(existing.targetAmount);
      const justCompleted = !prevCompleted && nextCurrent >= target;

      const updated = await prisma.$transaction(async (tx) => {
        if (walletId) {
          await tx.wallet.update({
            where: { id: walletId },
            data: { balance: { decrement: decAmount } },
          });
        }

        const goal = await tx.savingsGoal.update({
          where: { id: existing.id },
          data: {
            currentAmount: { increment: decAmount },
            isCompleted: nextCurrent >= target,
            completedAt: nextCurrent >= target ? existing.completedAt || new Date() : null,
          },
        });

        if (justCompleted) {
          await tx.notification.create({
            data: {
              userId,
              type: 'GOAL_COMPLETED',
              title: `Chúc mừng hoàn thành mục tiêu "${goal.name}"!`,
              message: `Bạn đã đạt 100% mục tiêu tiết kiệm ${formatVND(target)}. Mochi cực kỳ tự hào về bạn!`,
              metadata: { goalId: goal.id },
            },
          });
        }

        return goal;
      });

      res.json({
        success: true,
        data: {
          goal: formatGoal(updated),
          justCompleted,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.savingsGoal.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy mục tiêu tiết kiệm', 404);

    await prisma.savingsGoal.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa mục tiêu tiết kiệm' });
  } catch (err) {
    next(err);
  }
});

export default router;
