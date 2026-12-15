import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';

const router = Router();
router.use(authenticate);

const noteSchema = z.object({
  entryDate: z.string().min(1, 'Vui lòng chọn ngày ghi chú'),
  spentToday: z.string().max(1500).nullable().optional(),
  unnecessaryExpense: z.string().max(1500).nullable().optional(),
  savedToday: z.coerce.number().min(0).default(0),
  financialPlan: z.string().max(2000).nullable().optional(),
  mood: z.enum(['happy', 'proud', 'neutral', 'worried']).default('happy'),
});

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const search = (req.query.search as string)?.trim() || '';

    const where: Prisma.FinancialNoteWhereInput = {
      userId,
      ...(search
        ? {
            OR: [
              { spentToday: { contains: search, mode: 'insensitive' } },
              { unnecessaryExpense: { contains: search, mode: 'insensitive' } },
              { financialPlan: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, notes] = await Promise.all([
      prisma.financialNote.count({ where }),
      prisma.financialNote.findMany({
        where,
        orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      success: true,
      data: {
        items: notes.map((n) => ({
          ...n,
          savedToday: decimalToNumber(n.savedToday),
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

router.post('/', validateBody(noteSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { entryDate, spentToday, unnecessaryExpense, savedToday, financialPlan, mood } = req.body;

    const created = await prisma.financialNote.create({
      data: {
        userId,
        entryDate: new Date(entryDate),
        spentToday: spentToday || null,
        unnecessaryExpense: unnecessaryExpense || null,
        savedToday: toDecimal(savedToday),
        financialPlan: financialPlan || null,
        mood,
      },
    });

    res.status(201).json({
      success: true,
      data: { ...created, savedToday: decimalToNumber(created.savedToday) },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(noteSchema.partial()), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.financialNote.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy ghi chú nhật ký', 404);

    const updated = await prisma.financialNote.update({
      where: { id: existing.id },
      data: {
        ...(req.body.entryDate ? { entryDate: new Date(req.body.entryDate) } : {}),
        ...(req.body.spentToday !== undefined ? { spentToday: req.body.spentToday } : {}),
        ...(req.body.unnecessaryExpense !== undefined
          ? { unnecessaryExpense: req.body.unnecessaryExpense }
          : {}),
        ...(req.body.savedToday !== undefined
          ? { savedToday: toDecimal(req.body.savedToday) }
          : {}),
        ...(req.body.financialPlan !== undefined ? { financialPlan: req.body.financialPlan } : {}),
        ...(req.body.mood !== undefined ? { mood: req.body.mood } : {}),
      },
    });

    res.json({
      success: true,
      data: { ...updated, savedToday: decimalToNumber(updated.savedToday) },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.financialNote.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!existing) throw new AppError('Không tìm thấy ghi chú nhật ký', 404);

    await prisma.financialNote.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa nhật ký tài chính' });
  } catch (err) {
    next(err);
  }
});

export default router;
