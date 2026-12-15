import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';
import { evaluateBudgetAlerts } from '../../utils/budgetAlerts';

const router = Router();
router.use(authenticate);

const PASTEL_COLORS = ['#F7A8B8', '#C5B4E3', '#98E2C6', '#FFD3B6', '#A8D8EA', '#F9C784', '#E8B4F8'];

const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Tên nhóm không được để trống').max(80),
  description: z.string().trim().max(300).nullable().optional(),
  icon: z.string().trim().default('users'),
  color: z.string().trim().default('#F7A8B8'),
  members: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        isOwner: z.boolean().optional(),
        bankId: z.string().trim().max(20).nullable().optional(),
        bankAccountNo: z.string().trim().max(40).nullable().optional(),
      })
    )
    .optional()
    .default([]),
});

const updateGroupSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  icon: z.string().trim().optional(),
  color: z.string().trim().optional(),
});

const memberSchema = z.object({
  name: z.string().trim().min(1, 'Tên thành viên không được để trống').max(60),
  bankId: z.string().trim().max(20).nullable().optional(),
  bankAccountNo: z.string().trim().max(40).nullable().optional(),
  avatarColor: z.string().trim().optional(),
});

const expenseSchema = z.object({
  title: z.string().trim().min(1, 'Tên khoản chi không được để trống').max(120),
  totalAmount: z.coerce.number().positive('Số tiền phải lớn hơn 0'),
  paidByMemberId: z.string().uuid('Người trả tiền không hợp lệ'),
  splitMethod: z.enum(['EQUAL', 'EXACT', 'PERCENT']).default('EQUAL'),
  expenseDate: z.string().optional(),
  note: z.string().max(400).nullable().optional(),
  // For EQUAL: memberIds array; for EXACT/PERCENT: shares array
  participantIds: z.array(z.string().uuid()).optional(),
  shares: z
    .array(
      z.object({
        memberId: z.string().uuid(),
        amount: z.coerce.number().min(0).optional(),
        percentage: z.coerce.number().min(0).max(100).optional(),
      })
    )
    .optional(),
  // Optional sync of owner's share into personal Transactions & Wallet
  syncToPersonal: z.boolean().optional().default(false),
  walletId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
});

const settlementSchema = z.object({
  fromMemberId: z.string().uuid('Người trả không hợp lệ'),
  toMemberId: z.string().uuid('Người nhận không hợp lệ'),
  amount: z.coerce.number().positive('Số tiền thanh toán phải lớn hơn 0'),
  note: z.string().max(300).nullable().optional(),
});

interface MemberBalance {
  id: string;
  name: string;
  isOwner: boolean;
  bankId: string | null;
  bankAccountNo: string | null;
  avatarColor: string;
  totalPaid: number;
  totalShare: number;
  settlementsSent: number;
  settlementsReceived: number;
  netBalance: number;
}

interface SuggestedTransfer {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  toBankId: string | null;
  toBankAccountNo: string | null;
  amount: number;
  qrUrl: string | null;
}

function buildMemberVietQrUrl(
  bankId: string | null,
  accountNo: string | null,
  amount: number,
  memo: string,
  accountName: string
): string | null {
  if (!bankId || !accountNo) return null;
  const cleanBank = encodeURIComponent(bankId.trim().toUpperCase());
  const cleanAcc = encodeURIComponent(accountNo.trim());
  const addInfo = encodeURIComponent(memo.slice(0, 50));
  const accName = encodeURIComponent(accountName);
  return `https://img.vietqr.io/image/${cleanBank}-${cleanAcc}-compact2.png?amount=${Math.round(amount)}&addInfo=${addInfo}&accountName=${accName}`;
}

function computeGroupBalances(
  groupName: string,
  members: Array<{
    id: string;
    name: string;
    isOwner: boolean;
    bankId: string | null;
    bankAccountNo: string | null;
    avatarColor: string;
  }>,
  expenses: Array<{
    paidByMemberId: string;
    totalAmount: unknown;
    shares: Array<{ memberId: string; shareAmount: unknown }>;
  }>,
  settlements: Array<{
    fromMemberId: string;
    toMemberId: string;
    amount: unknown;
  }>
): { memberBalances: MemberBalance[]; suggestedTransfers: SuggestedTransfer[]; totalSpent: number; isSettled: boolean } {
  const map = new Map<string, MemberBalance>();
  for (const m of members) {
    map.set(m.id, {
      ...m,
      totalPaid: 0,
      totalShare: 0,
      settlementsSent: 0,
      settlementsReceived: 0,
      netBalance: 0,
    });
  }

  let totalSpent = 0;
  for (const e of expenses) {
    const amt = decimalToNumber(e.totalAmount as never);
    totalSpent += amt;
    const payer = map.get(e.paidByMemberId);
    if (payer) payer.totalPaid += amt;

    for (const s of e.shares) {
      const target = map.get(s.memberId);
      if (target) target.totalShare += decimalToNumber(s.shareAmount as never);
    }
  }

  for (const st of settlements) {
    const amt = decimalToNumber(st.amount as never);
    const sender = map.get(st.fromMemberId);
    const receiver = map.get(st.toMemberId);
    if (sender) sender.settlementsSent += amt;
    if (receiver) receiver.settlementsReceived += amt;
  }

  const memberBalances: MemberBalance[] = [];
  for (const b of map.values()) {
    b.netBalance = Math.round(b.totalPaid + b.settlementsSent - b.totalShare - b.settlementsReceived);
    memberBalances.push(b);
  }

  // Greedy debt minimization: match largest debtor with largest creditor
  const debtors = memberBalances
    .filter((b) => b.netBalance < -100)
    .map((b) => ({ ...b, rem: -b.netBalance }))
    .sort((a, b) => b.rem - a.rem);

  const creditors = memberBalances
    .filter((b) => b.netBalance > 100)
    .map((b) => ({ ...b, rem: b.netBalance }))
    .sort((a, b) => b.rem - a.rem);

  const suggestedTransfers: SuggestedTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const transferAmt = Math.min(d.rem, c.rem);

    if (transferAmt >= 100) {
      suggestedTransfers.push({
        fromMemberId: d.id,
        fromName: d.name,
        toMemberId: c.id,
        toName: c.name,
        toBankId: c.bankId,
        toBankAccountNo: c.bankAccountNo,
        amount: Math.round(transferAmt),
        qrUrl: buildMemberVietQrUrl(
          c.bankId,
          c.bankAccountNo,
          transferAmt,
          `Chia bill ${groupName}`,
          c.name
        ),
      });
    }

    d.rem -= transferAmt;
    c.rem -= transferAmt;
    if (d.rem < 100) i++;
    if (c.rem < 100) j++;
  }

  return {
    memberBalances,
    suggestedTransfers,
    totalSpent: Math.round(totalSpent),
    isSettled: expenses.length > 0 && suggestedTransfers.length === 0,
  };
}

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const groups = await prisma.splitGroup.findMany({
      where: { userId },
      include: {
        members: { orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }] },
        expenses: { include: { shares: true } },
        settlements: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    let totalYouAreOwed = 0;
    let totalYouOwe = 0;

    const summaries = groups.map((g) => {
      const calc = computeGroupBalances(g.name, g.members, g.expenses, g.settlements);
      const owner = calc.memberBalances.find((m) => m.isOwner);
      const ownerBalance = owner?.netBalance ?? 0;
      if (ownerBalance > 0) totalYouAreOwed += ownerBalance;
      if (ownerBalance < 0) totalYouOwe += Math.abs(ownerBalance);

      return {
        id: g.id,
        name: g.name,
        description: g.description,
        icon: g.icon,
        color: g.color,
        currency: g.currency,
        memberCount: g.members.length,
        expenseCount: g.expenses.length,
        totalSpent: calc.totalSpent,
        ownerBalance,
        pendingTransferCount: calc.suggestedTransfers.length,
        isSettled: calc.isSettled,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
      };
    });

    res.json({
      success: true,
      data: {
        groups: summaries,
        overview: {
          groupCount: summaries.length,
          totalYouAreOwed: Math.round(totalYouAreOwed),
          totalYouOwe: Math.round(totalYouOwe),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createGroupSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } });
    const { name, description, icon, color, members } = req.body;

    const hasOwner = members.some((m: { isOwner?: boolean }) => m.isOwner);
    const memberRows = [
      ...(hasOwner
        ? []
        : [
            {
              name: `${user?.fullName || 'Tôi'} (Bạn)`,
              isOwner: true,
              bankId: null,
              bankAccountNo: null,
              avatarColor: PASTEL_COLORS[0],
            },
          ]),
      ...members.map(
        (m: { name: string; isOwner?: boolean; bankId?: string | null; bankAccountNo?: string | null }, idx: number) => ({
          name: m.name,
          isOwner: Boolean(m.isOwner),
          bankId: m.bankId || null,
          bankAccountNo: m.bankAccountNo || null,
          avatarColor: PASTEL_COLORS[(idx + 1) % PASTEL_COLORS.length],
        })
      ),
    ];

    const created = await prisma.splitGroup.create({
      data: {
        userId,
        name,
        description: description || null,
        icon,
        color,
        members: { create: memberRows },
      },
      include: { members: true },
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const group = await prisma.splitGroup.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
      include: {
        members: { orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }] },
        expenses: {
          include: {
            paidBy: true,
            shares: { include: { member: true } },
          },
          orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        },
        settlements: {
          include: { fromMember: true, toMember: true },
          orderBy: { settledAt: 'desc' },
        },
      },
    });
    if (!group) throw new AppError('Không tìm thấy nhóm chia bill', 404);

    const calc = computeGroupBalances(group.name, group.members, group.expenses, group.settlements);

    res.json({
      success: true,
      data: {
        id: group.id,
        name: group.name,
        description: group.description,
        icon: group.icon,
        color: group.color,
        currency: group.currency,
        totalSpent: calc.totalSpent,
        isSettled: calc.isSettled,
        members: calc.memberBalances,
        suggestedTransfers: calc.suggestedTransfers,
        expenses: group.expenses.map((e) => ({
          ...e,
          totalAmount: decimalToNumber(e.totalAmount),
          shares: e.shares.map((s) => ({
            ...s,
            shareAmount: decimalToNumber(s.shareAmount),
            percentage: s.percentage ? decimalToNumber(s.percentage) : null,
          })),
        })),
        settlements: group.settlements.map((st) => ({
          ...st,
          amount: decimalToNumber(st.amount),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody(updateGroupSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.splitGroup.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy nhóm chia bill', 404);

    const updated = await prisma.splitGroup.update({
      where: { id: existing.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body.description !== undefined ? { description: req.body.description } : {}),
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
    const existing = await prisma.splitGroup.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!existing) throw new AppError('Không tìm thấy nhóm chia bill', 404);

    await prisma.splitGroup.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa nhóm chia bill' });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/members', validateBody(memberSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const group = await prisma.splitGroup.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
      include: { _count: { select: { members: true } } },
    });
    if (!group) throw new AppError('Không tìm thấy nhóm chia bill', 404);

    const member = await prisma.splitMember.create({
      data: {
        groupId: group.id,
        name: req.body.name,
        bankId: req.body.bankId || null,
        bankAccountNo: req.body.bankAccountNo || null,
        avatarColor:
          req.body.avatarColor || PASTEL_COLORS[group._count.members % PASTEL_COLORS.length],
      },
    });

    res.status(201).json({ success: true, data: member });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/:id/members/:memberId',
  validateBody(memberSchema.partial()),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const group = await prisma.splitGroup.findFirst({
        where: { id: req.params.id, userId: req.user!.id },
      });
      if (!group) throw new AppError('Không tìm thấy nhóm', 404);

      const member = await prisma.splitMember.findFirst({
        where: { id: req.params.memberId, groupId: group.id },
      });
      if (!member) throw new AppError('Không tìm thấy thành viên', 404);

      const updated = await prisma.splitMember.update({
        where: { id: member.id },
        data: {
          ...(req.body.name !== undefined ? { name: req.body.name } : {}),
          ...(req.body.bankId !== undefined ? { bankId: req.body.bankId || null } : {}),
          ...(req.body.bankAccountNo !== undefined
            ? { bankAccountNo: req.body.bankAccountNo || null }
            : {}),
          ...(req.body.avatarColor !== undefined ? { avatarColor: req.body.avatarColor } : {}),
        },
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/members/:memberId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const group = await prisma.splitGroup.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!group) throw new AppError('Không tìm thấy nhóm', 404);

    const member = await prisma.splitMember.findFirst({
      where: { id: req.params.memberId, groupId: group.id },
    });
    if (!member) throw new AppError('Không tìm thấy thành viên', 404);
    if (member.isOwner) {
      throw new AppError('Không thể xóa chủ nhóm', 400);
    }

    const usedCount =
      (await prisma.splitExpense.count({ where: { paidByMemberId: member.id } })) +
      (await prisma.splitShare.count({ where: { memberId: member.id } })) +
      (await prisma.splitSettlement.count({
        where: { OR: [{ fromMemberId: member.id }, { toMemberId: member.id }] },
      }));

    if (usedCount > 0) {
      throw new AppError(
        'Thành viên này đã có khoản chi hoặc thanh toán trong nhóm nên không thể xóa',
        400
      );
    }

    await prisma.splitMember.delete({ where: { id: member.id } });
    res.json({ success: true, message: 'Đã xóa thành viên khỏi nhóm' });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/expenses',
  validateBody(expenseSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const group = await prisma.splitGroup.findFirst({
        where: { id: req.params.id, userId },
        include: { members: true },
      });
      if (!group) throw new AppError('Không tìm thấy nhóm chia bill', 404);

      const {
        title,
        totalAmount,
        paidByMemberId,
        splitMethod,
        expenseDate,
        note,
        participantIds,
        shares,
        syncToPersonal,
        walletId,
        categoryId,
      } = req.body;

      const memberIdsSet = new Set(group.members.map((m) => m.id));
      if (!memberIdsSet.has(paidByMemberId)) {
        throw new AppError('Người trả tiền không thuộc nhóm này', 400);
      }

      const computedShares: Array<{ memberId: string; shareAmount: number; percentage: number | null }> = [];
      const roundedTotal = Math.round(totalAmount);

      if (splitMethod === 'EQUAL') {
        const ids: string[] =
          Array.isArray(participantIds) && participantIds.length > 0
            ? participantIds.filter((id: string) => memberIdsSet.has(id))
            : group.members.map((m) => m.id);

        if (ids.length === 0) {
          throw new AppError('Vui lòng chọn ít nhất 1 thành viên để chia tiền', 400);
        }

        const baseShare = Math.floor(roundedTotal / ids.length);
        let remainder = roundedTotal - baseShare * ids.length;
        const pct = Math.round((100 / ids.length) * 100) / 100;

        for (const memberId of ids) {
          const extra = remainder > 0 ? 1 : 0;
          if (remainder > 0) remainder--;
          computedShares.push({
            memberId,
            shareAmount: baseShare + extra,
            percentage: pct,
          });
        }
      } else if (splitMethod === 'EXACT') {
        if (!Array.isArray(shares) || shares.length === 0) {
          throw new AppError('Vui lòng nhập số tiền cho từng thành viên', 400);
        }
        let sum = 0;
        for (const s of shares) {
          if (!memberIdsSet.has(s.memberId)) continue;
          const amt = Math.round(Number(s.amount || 0));
          if (amt <= 0) continue;
          sum += amt;
          computedShares.push({
            memberId: s.memberId,
            shareAmount: amt,
            percentage: Math.round((amt / roundedTotal) * 10000) / 100,
          });
        }
        if (Math.abs(sum - roundedTotal) > 1) {
          throw new AppError(
            `Tổng tiền chia (${sum.toLocaleString('vi-VN')}đ) chưa khớp tổng hóa đơn (${roundedTotal.toLocaleString('vi-VN')}đ)`,
            400
          );
        }
      } else if (splitMethod === 'PERCENT') {
        if (!Array.isArray(shares) || shares.length === 0) {
          throw new AppError('Vui lòng nhập phần trăm chia cho từng thành viên', 400);
        }
        let pctSum = 0;
        const validItems = shares.filter(
          (s: { memberId: string; percentage?: number }) =>
            memberIdsSet.has(s.memberId) && Number(s.percentage || 0) > 0
        );
        for (const s of validItems) pctSum += Number(s.percentage || 0);
        if (Math.abs(pctSum - 100) > 0.1) {
          throw new AppError(`Tổng phần trăm phải bằng 100% (hiện tại: ${pctSum}%)`, 400);
        }

        let allocated = 0;
        validItems.forEach((s: { memberId: string; percentage?: number }, idx: number) => {
          const pct = Number(s.percentage || 0);
          const amt =
            idx === validItems.length - 1
              ? roundedTotal - allocated
              : Math.round((roundedTotal * pct) / 100);
          allocated += amt;
          computedShares.push({ memberId: s.memberId, shareAmount: amt, percentage: pct });
        });
      }

      const txDate = expenseDate ? new Date(expenseDate) : new Date();
      const ownerMember = group.members.find((m) => m.isOwner);
      const ownerShare = ownerMember
        ? computedShares.find((s) => s.memberId === ownerMember.id)?.shareAmount || 0
        : 0;

      const created = await prisma.$transaction(async (tx) => {
        const exp = await tx.splitExpense.create({
          data: {
            groupId: group.id,
            paidByMemberId,
            title,
            totalAmount: toDecimal(roundedTotal),
            splitMethod,
            expenseDate: txDate,
            note: note || null,
            shares: {
              create: computedShares.map((s) => ({
                memberId: s.memberId,
                shareAmount: toDecimal(s.shareAmount),
                percentage: s.percentage !== null ? toDecimal(s.percentage) : null,
              })),
            },
          },
          include: { paidBy: true, shares: { include: { member: true } } },
        });

        await tx.splitGroup.update({ where: { id: group.id }, data: { updatedAt: new Date() } });

        // Optional: Sync owner's share into personal expenses
        if (syncToPersonal && walletId && ownerShare > 0) {
          const wallet = await tx.wallet.findFirst({ where: { id: walletId, userId } });
          if (wallet) {
            const decShare = toDecimal(ownerShare);
            await tx.transaction.create({
              data: {
                userId,
                walletId: wallet.id,
                categoryId: categoryId || null,
                title: `[Chia bill: ${group.name}] ${title}`,
                amount: decShare,
                type: 'EXPENSE',
                paymentMethod: wallet.type === 'BANK' ? 'BANK_TRANSFER' : wallet.type === 'E_WALLET' ? 'E_WALLET' : 'CASH',
                transactionDate: txDate,
                note: `Phần chia của bạn trong hóa đơn nhóm (${roundedTotal.toLocaleString('vi-VN')}đ)`,
              },
            });
            await tx.wallet.update({
              where: { id: wallet.id },
              data: { balance: { decrement: decShare } },
            });
          }
        }

        return exp;
      });

      if (syncToPersonal && walletId && ownerShare > 0) {
        await evaluateBudgetAlerts(userId, txDate);
      }

      res.status(201).json({
        success: true,
        data: {
          ...created,
          totalAmount: decimalToNumber(created.totalAmount),
          shares: created.shares.map((s) => ({
            ...s,
            shareAmount: decimalToNumber(s.shareAmount),
          })),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/expenses/:expenseId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const group = await prisma.splitGroup.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!group) throw new AppError('Không tìm thấy nhóm', 404);

    const exp = await prisma.splitExpense.findFirst({
      where: { id: req.params.expenseId, groupId: group.id },
    });
    if (!exp) throw new AppError('Không tìm thấy khoản chi nhóm', 404);

    await prisma.splitExpense.delete({ where: { id: exp.id } });
    res.json({ success: true, message: 'Đã xóa khoản chi nhóm' });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/settlements',
  validateBody(settlementSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const group = await prisma.splitGroup.findFirst({
        where: { id: req.params.id, userId: req.user!.id },
        include: { members: true },
      });
      if (!group) throw new AppError('Không tìm thấy nhóm', 404);

      const { fromMemberId, toMemberId, amount, note } = req.body;
      if (fromMemberId === toMemberId) {
        throw new AppError('Người trả và người nhận phải khác nhau', 400);
      }
      const memberIds = new Set(group.members.map((m) => m.id));
      if (!memberIds.has(fromMemberId) || !memberIds.has(toMemberId)) {
        throw new AppError('Thành viên không thuộc nhóm này', 400);
      }

      const settled = await prisma.splitSettlement.create({
        data: {
          groupId: group.id,
          fromMemberId,
          toMemberId,
          amount: toDecimal(Math.round(amount)),
          note: note || 'Đã thanh toán chia bill',
        },
        include: { fromMember: true, toMember: true },
      });

      await prisma.splitGroup.update({ where: { id: group.id }, data: { updatedAt: new Date() } });

      res.status(201).json({
        success: true,
        data: { ...settled, amount: decimalToNumber(settled.amount) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/settlements/:settlementId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const group = await prisma.splitGroup.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!group) throw new AppError('Không tìm thấy nhóm', 404);

    const st = await prisma.splitSettlement.findFirst({
      where: { id: req.params.settlementId, groupId: group.id },
    });
    if (!st) throw new AppError('Không tìm thấy lịch sử thanh toán', 404);

    await prisma.splitSettlement.delete({ where: { id: st.id } });
    res.json({ success: true, message: 'Đã hoàn tác lượt thanh toán' });
  } catch (err) {
    next(err);
  }
});

export default router;
