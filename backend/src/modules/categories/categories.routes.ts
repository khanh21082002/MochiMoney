import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';

const router = Router();
router.use(authenticate);

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Tên danh mục không được để trống').max(50),
  type: z.enum(['INCOME', 'EXPENSE']),
  icon: z.string().trim().default('tag'),
  color: z.string().trim().default('#F7A8B8'),
});

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  icon: z.string().trim().optional(),
  color: z.string().trim().optional(),
});

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const type = req.query.type as 'INCOME' | 'EXPENSE' | undefined;
    const categories = await prisma.category.findMany({
      where: {
        userId: req.user!.id,
        ...(type === 'INCOME' || type === 'EXPENSE' ? { type } : {}),
      },
      orderBy: [{ type: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
    });

    res.json({ success: true, data: categories });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(categorySchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { name, type, icon, color } = req.body;

    const category = await prisma.category.create({
      data: {
        userId,
        name,
        type,
        icon,
        color,
        isDefault: false,
      },
    });

    res.status(201).json({ success: true, data: category });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(updateCategorySchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.category.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy danh mục', 404);

    const updated = await prisma.category.update({
      where: { id: existing.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body.icon !== undefined ? { icon: req.body.icon } : {}),
        ...(req.body.color !== undefined ? { color: req.body.color } : {}),
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.category.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy danh mục', 404);

    await prisma.category.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa danh mục' });
  } catch (err) {
    next(err);
  }
});

export default router;
