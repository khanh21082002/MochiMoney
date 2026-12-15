import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { SettlementStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, toDecimal } from '../../utils/decimal';
import { evaluateBudgetAlerts } from '../../utils/budgetAlerts';
import {
  createAndPushNotification,
  createAndPushNotifications,
  pushRealtimeEventToMany,
} from '../../utils/realtime';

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
        linkedUserId: z.string().uuid().nullable().optional(),
        linkedUserEmail: z.string().trim().email().nullable().optional(),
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
  name: z.string().trim().max(60).optional(),
  linkedUserId: z.string().uuid().nullable().optional(),
  linkedUserEmail: z.string().trim().email('Email không hợp lệ').nullable().optional(),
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
  syncToPersonal: z.boolean().optional().default(false),
  walletId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
});

const settlementSchema = z.object({
  fromMemberId: z.string().uuid('Người trả không hợp lệ'),
  toMemberId: z.string().uuid('Người nhận không hợp lệ'),
  amount: z.coerce.number().positive('Số tiền thanh toán phải lớn hơn 0'),
  note: z.string().max(300).nullable().optional(),
  proofImageUrl: z
    .string()
    .max(2_800_000, 'Ảnh bill quá lớn, vui lòng chọn ảnh nhẹ hơn (dưới 2MB)')
    .refine(
      (val) =>
        val.startsWith('data:image/') ||
        val.startsWith('/uploads/') ||
        val.startsWith('https://') ||
        val.startsWith('http://'),
      'Định dạng ảnh chụp bill không hợp lệ'
    )
    .nullable()
    .optional(),
});

const reviewSettlementSchema = z.object({
  action: z.enum(['CONFIRM', 'REJECT']),
  reason: z.string().trim().max(240).optional(),
});

const respondInviteSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE']),
});

interface LinkedUserSummary {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  isVip?: boolean;
}

interface MemberBalance {
  id: string;
  name: string;
  isOwner: boolean;
  linkedUserId: string | null;
  linkedUser: LinkedUserSummary | null;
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
  fromIsOwner: boolean;
  fromLinkedUserId: string | null;
  toMemberId: string;
  toName: string;
  toIsOwner: boolean;
  toLinkedUserId: string | null;
  toBankId: string | null;
  toBankAccountNo: string | null;
  amount: number;
  qrUrl: string | null;
  hasPendingProof: boolean;
  pendingSettlementId: string | null;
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
    linkedUserId: string | null;
    linkedUser?: LinkedUserSummary | null;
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
    id: string;
    fromMemberId: string;
    toMemberId: string;
    amount: unknown;
    status: SettlementStatus;
  }>
): {
  memberBalances: MemberBalance[];
  suggestedTransfers: SuggestedTransfer[];
  totalSpent: number;
  isSettled: boolean;
  pendingProofCount: number;
} {
  const map = new Map<string, MemberBalance>();
  for (const m of members) {
    map.set(m.id, {
      id: m.id,
      name: m.name,
      isOwner: m.isOwner,
      linkedUserId: m.linkedUserId,
      linkedUser: m.linkedUser || null,
      bankId: m.bankId,
      bankAccountNo: m.bankAccountNo,
      avatarColor: m.avatarColor,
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

  let pendingProofCount = 0;
  const pendingPairMap = new Map<string, string>();
  for (const st of settlements) {
    if (st.status === 'PENDING') {
      pendingProofCount++;
      pendingPairMap.set(`${st.fromMemberId}:${st.toMemberId}`, st.id);
      continue;
    }
    if (st.status !== 'CONFIRMED') continue;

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

  const debtors = memberBalances
    .filter((b) => b.netBalance < 0)
    .map((b) => ({ ...b, rem: -b.netBalance }))
    .sort((a, b) => b.rem - a.rem);

  const creditors = memberBalances
    .filter((b) => b.netBalance > 0)
    .map((b) => ({ ...b, rem: b.netBalance }))
    .sort((a, b) => b.rem - a.rem);

  const suggestedTransfers: SuggestedTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const transferAmt = Math.min(d.rem, c.rem);

    if (transferAmt >= 1) {
      const pendingId = pendingPairMap.get(`${d.id}:${c.id}`) || null;
      suggestedTransfers.push({
        fromMemberId: d.id,
        fromName: d.name,
        fromIsOwner: d.isOwner,
        fromLinkedUserId: d.linkedUserId,
        toMemberId: c.id,
        toName: c.name,
        toIsOwner: c.isOwner,
        toLinkedUserId: c.linkedUserId,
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
        hasPendingProof: Boolean(pendingId),
        pendingSettlementId: pendingId,
      });
    }

    d.rem -= transferAmt;
    c.rem -= transferAmt;
    if (d.rem < 1) i++;
    if (c.rem < 1) j++;
  }

  return {
    memberBalances,
    suggestedTransfers,
    totalSpent: Math.round(totalSpent),
    isSettled: expenses.length > 0 && suggestedTransfers.length === 0,
    pendingProofCount,
  };
}

function groupAccessWhere(groupId: string, userId: string) {
  return {
    id: groupId,
    OR: [
      { userId },
      { members: { some: { linkedUserId: userId, inviteStatus: 'ACCEPTED' as const } } },
    ],
  };
}

async function resolveAppUser(linkedUserId?: string | null, linkedUserEmail?: string | null) {
  if (linkedUserId) {
    const found = await prisma.user.findFirst({
      where: { id: linkedUserId, isActive: true },
      select: { id: true, fullName: true, email: true, avatarUrl: true },
    });
    if (!found) throw new AppError('Không tìm thấy tài khoản Mochi Money này', 404);
    return found;
  }
  if (linkedUserEmail) {
    const found = await prisma.user.findFirst({
      where: { email: linkedUserEmail.trim().toLowerCase(), isActive: true },
      select: { id: true, fullName: true, email: true, avatarUrl: true },
    });
    if (!found) {
      throw new AppError(
        `Không tìm thấy tài khoản Mochi Money với email "${linkedUserEmail}". Hãy nhắc bạn ấy đăng ký app trước hoặc thêm thành viên thường nhé!`,
        404
      );
    }
    return found;
  }
  return null;
}

// Search registered Mochi Money users to invite into a group
router.get('/users/search', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.json({ success: true, data: [] });
    }

    const users = await prisma.user.findMany({
      where: {
        isActive: true,
        id: { not: req.user!.id },
        OR: [
          { email: { contains: q, mode: 'insensitive' } },
          { fullName: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        avatarUrl: true,
      },
      take: 8,
      orderBy: { fullName: 'asc' },
    });

    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
});

// List all active groups + pending invitations awaiting the user's confirmation
router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const [groups, pendingInviteRows] = await Promise.all([
      prisma.splitGroup.findMany({
        where: {
          OR: [
            { userId },
            { members: { some: { linkedUserId: userId, inviteStatus: 'ACCEPTED' } } },
          ],
        },
        include: {
          members: {
            include: {
              linkedUser: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
            },
            orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
          },
          expenses: { include: { shares: true } },
          settlements: true,
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.splitMember.findMany({
        where: {
          linkedUserId: userId,
          inviteStatus: 'PENDING',
        },
        include: {
          group: {
            include: {
              user: { select: { id: true, fullName: true, email: true } },
              members: { where: { inviteStatus: 'ACCEPTED' }, select: { id: true } },
              _count: { select: { expenses: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    let totalYouAreOwed = 0;
    let totalYouOwe = 0;

    const summaries = groups.map((g) => {
      const acceptedMembers = g.members.filter((m) => m.inviteStatus === 'ACCEPTED');
      const pendingMemberCount = g.members.filter((m) => m.inviteStatus === 'PENDING').length;
      const calc = computeGroupBalances(g.name, acceptedMembers, g.expenses, g.settlements);
      const myMember =
        calc.memberBalances.find((m) => m.linkedUserId === userId) ||
        (g.userId === userId ? calc.memberBalances.find((m) => m.isOwner) : undefined);
      const myBalance = myMember?.netBalance ?? 0;

      if (myBalance > 0) totalYouAreOwed += myBalance;
      if (myBalance < 0) totalYouOwe += Math.abs(myBalance);

      return {
        id: g.id,
        name: g.name,
        description: g.description,
        icon: g.icon,
        color: g.color,
        currency: g.currency,
        isGroupOwner: g.userId === userId,
        memberCount: acceptedMembers.length,
        pendingInviteCount: pendingMemberCount,
        linkedMemberCount: acceptedMembers.filter((m) => Boolean(m.linkedUserId)).length,
        expenseCount: g.expenses.length,
        totalSpent: calc.totalSpent,
        ownerBalance: myBalance,
        myBalance,
        pendingTransferCount: calc.suggestedTransfers.length,
        pendingProofCount: calc.pendingProofCount,
        isSettled: calc.isSettled,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
      };
    });

    const pendingInvites = pendingInviteRows.map((row) => ({
      memberId: row.id,
      groupId: row.group.id,
      groupName: row.group.name,
      groupDescription: row.group.description,
      groupIcon: row.group.icon,
      groupColor: row.group.color,
      invitedByName: row.group.user.fullName,
      invitedByEmail: row.group.user.email,
      acceptedMemberCount: row.group.members.length,
      expenseCount: row.group._count.expenses,
      invitedAt: row.createdAt,
    }));

    res.json({
      success: true,
      data: {
        groups: summaries,
        pendingInvites,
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

    const invitedUserIds = new Set<string>();
    const resolvedMembers: Array<{
      name: string;
      isOwner: boolean;
      linkedUserId: string | null;
      inviteStatus: 'ACCEPTED' | 'PENDING';
      invitedByUserId: string | null;
      bankId: string | null;
      bankAccountNo: string | null;
      avatarColor: string;
    }> = [];

    const hasOwner = members.some((m: { isOwner?: boolean }) => m.isOwner);
    if (!hasOwner) {
      resolvedMembers.push({
        name: `${user?.fullName || 'Tôi'} (Bạn)`,
        isOwner: true,
        linkedUserId: userId,
        inviteStatus: 'ACCEPTED',
        invitedByUserId: null,
        bankId: null,
        bankAccountNo: null,
        avatarColor: PASTEL_COLORS[0],
      });
    }

    for (let idx = 0; idx < members.length; idx++) {
      const m = members[idx];
      let linkedId: string | null = null;
      let displayName = m.name;

      if (m.linkedUserId || m.linkedUserEmail) {
        const appUser = await resolveAppUser(m.linkedUserId, m.linkedUserEmail);
        if (appUser && appUser.id !== userId && !invitedUserIds.has(appUser.id)) {
          linkedId = appUser.id;
          displayName = m.name || appUser.fullName;
          invitedUserIds.add(appUser.id);
        }
      }

      const isPendingInvite = Boolean(!m.isOwner && linkedId && linkedId !== userId);
      resolvedMembers.push({
        name: displayName,
        isOwner: Boolean(m.isOwner),
        linkedUserId: m.isOwner ? userId : linkedId,
        inviteStatus: isPendingInvite ? 'PENDING' : 'ACCEPTED',
        invitedByUserId: isPendingInvite ? userId : null,
        bankId: m.bankId || null,
        bankAccountNo: m.bankAccountNo || null,
        avatarColor: PASTEL_COLORS[(idx + 1) % PASTEL_COLORS.length],
      });
    }

    const created = await prisma.splitGroup.create({
      data: {
        userId,
        name,
        description: description || null,
        icon,
        color,
        members: { create: resolvedMembers },
      },
      include: {
        members: {
          include: {
            linkedUser: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          },
        },
      },
    });

    if (invitedUserIds.size > 0) {
      await createAndPushNotifications(
        Array.from(invitedUserIds).map((targetId) => ({
          userId: targetId,
          type: 'SYSTEM',
          title: `Lời mời tham gia nhóm "${created.name}"`,
          message: `${user?.fullName || 'Một người bạn'} mời bạn tham gia nhóm chia bill "${created.name}". Vào mục Chia bill nhóm để đồng ý hoặc từ chối nhé!`,
          metadata: { kind: 'GROUP_INVITE', groupId: created.id },
        }))
      );
      pushRealtimeEventToMany(Array.from(invitedUserIds), 'group_updated', {
        groupId: created.id,
        reason: 'GROUP_INVITE',
      });
    }

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

function effectiveMemberUserId(
  groupOwnerId: string,
  member: { isOwner?: boolean; linkedUserId: string | null }
): string | null {
  return member.linkedUserId || (member.isOwner ? groupOwnerId : null);
}

function getTransferPermissions(
  groupOwnerId: string,
  currentUserId: string,
  fromMember: { isOwner?: boolean; linkedUserId: string | null },
  toMember: { isOwner?: boolean; linkedUserId: string | null }
) {
  const fromUid = effectiveMemberUserId(groupOwnerId, fromMember);
  const toUid = effectiveMemberUserId(groupOwnerId, toMember);
  const isPayer = Boolean(fromUid && fromUid === currentUserId);
  const isReceiver = Boolean(toUid && toUid === currentUserId);
  const isOfflineManagedByOwner = !fromUid && !toUid && groupOwnerId === currentUserId;
  return {
    isPayer,
    isReceiver,
    canPay: isPayer,
    canConfirmDirect: isReceiver || isOfflineManagedByOwner,
    canAct: isPayer || isReceiver || isOfflineManagedByOwner,
  };
}

function canUserReviewSettlement(
  groupOwnerId: string,
  currentUserId: string,
  toMember: { isOwner?: boolean; linkedUserId: string | null }
): boolean {
  const toUid = effectiveMemberUserId(groupOwnerId, toMember);
  if (toUid) return toUid === currentUserId;
  return groupOwnerId === currentUserId;
}

function canUserUndoSettlement(
  groupOwnerId: string,
  currentUserId: string,
  st: {
    status: SettlementStatus;
    submittedByUserId: string | null;
    fromMember: { isOwner?: boolean; linkedUserId: string | null };
    toMember: { isOwner?: boolean; linkedUserId: string | null };
  }
): boolean {
  const fromUid = effectiveMemberUserId(groupOwnerId, st.fromMember);
  const toUid = effectiveMemberUserId(groupOwnerId, st.toMember);
  if (st.status !== 'CONFIRMED') {
    return st.submittedByUserId === currentUserId || fromUid === currentUserId;
  }
  if (toUid) {
    return toUid === currentUserId;
  }
  return groupOwnerId === currentUserId;
}

router.get('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const group = await prisma.splitGroup.findFirst({
      where: groupAccessWhere(req.params.id, userId),
      include: {
        members: {
          include: {
            linkedUser: {
              select: {
                id: true,
                fullName: true,
                email: true,
                avatarUrl: true,
                subscription: { select: { plan: true, status: true, currentPeriodEnd: true } },
              },
            },
          },
          orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
        },
        expenses: {
          include: {
            paidBy: true,
            shares: { include: { member: true } },
          },
          orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        },
        settlements: {
          include: {
            fromMember: {
              include: {
                linkedUser: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
              },
            },
            toMember: {
              include: {
                linkedUser: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
              },
            },
          },
          orderBy: { settledAt: 'desc' },
        },
      },
    });
    if (!group) throw new AppError('Không tìm thấy nhóm chia bill', 404);

    const now = new Date();
    const mapLinkedUser = (
      u?: {
        id: string;
        fullName: string;
        email: string;
        avatarUrl: string | null;
        subscription?: { plan: string; status: string; currentPeriodEnd: Date | null } | null;
      } | null
    ): LinkedUserSummary | null => {
      if (!u) return null;
      const sub = u.subscription;
      const isVip = Boolean(
        sub &&
          sub.plan === 'PRO_YEARLY' &&
          sub.status === 'ACTIVE' &&
          (!sub.currentPeriodEnd || sub.currentPeriodEnd >= now)
      );
      return { id: u.id, fullName: u.fullName, email: u.email, avatarUrl: u.avatarUrl, isVip };
    };

    const acceptedMembers = group.members
      .filter((m) => m.inviteStatus === 'ACCEPTED')
      .map((m) => ({ ...m, linkedUser: mapLinkedUser(m.linkedUser) }));
    const pendingInviteMembers = group.members
      .filter((m) => m.inviteStatus === 'PENDING')
      .map((m) => ({
        id: m.id,
        name: m.name,
        avatarColor: m.avatarColor,
        linkedUserId: m.linkedUserId,
        linkedUser: mapLinkedUser(m.linkedUser),
        invitedAt: m.createdAt,
      }));

    const calc = computeGroupBalances(group.name, acceptedMembers, group.expenses, group.settlements);
    const myMember =
      acceptedMembers.find((m) => m.linkedUserId === userId) ||
      (group.userId === userId ? acceptedMembers.find((m) => m.isOwner) : undefined);

    res.json({
      success: true,
      data: {
        id: group.id,
        name: group.name,
        description: group.description,
        icon: group.icon,
        color: group.color,
        currency: group.currency,
        isGroupOwner: group.userId === userId,
        currentUserMemberId: myMember?.id || null,
        totalSpent: calc.totalSpent,
        isSettled: calc.isSettled,
        pendingProofCount: calc.pendingProofCount,
        members: calc.memberBalances,
        pendingInvites: pendingInviteMembers,
        suggestedTransfers: calc.suggestedTransfers.map((t) => ({
          ...t,
          fromLinkedUserId: t.fromLinkedUserId || (t.fromIsOwner ? group.userId : null),
          toLinkedUserId: t.toLinkedUserId || (t.toIsOwner ? group.userId : null),
          ...getTransferPermissions(
            group.userId,
            userId,
            { isOwner: t.fromIsOwner, linkedUserId: t.fromLinkedUserId },
            { isOwner: t.toIsOwner, linkedUserId: t.toLinkedUserId }
          ),
        })),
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
          id: st.id,
          amount: decimalToNumber(st.amount),
          status: st.status,
          proofImageUrl: st.proofImageUrl,
          submittedByUserId: st.submittedByUserId,
          confirmedAt: st.confirmedAt,
          settledAt: st.settledAt,
          note: st.note,
          fromMember: {
            id: st.fromMember.id,
            name: st.fromMember.name,
            linkedUserId: st.fromMember.linkedUserId,
          },
          toMember: {
            id: st.toMember.id,
            name: st.toMember.name,
            linkedUserId: st.toMember.linkedUserId,
          },
          canReview:
            st.status === 'PENDING' &&
            canUserReviewSettlement(group.userId, userId, st.toMember),
          canUndo: canUserUndoSettlement(group.userId, userId, st),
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
    if (!existing) throw new AppError('Chỉ trưởng nhóm mới có quyền chỉnh sửa nhóm này', 404);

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
    if (!existing) throw new AppError('Chỉ trưởng nhóm mới có quyền xóa nhóm chia bill', 404);

    await prisma.splitGroup.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Đã xóa nhóm chia bill' });
  } catch (err) {
    next(err);
  }
});

// Invited user accepts or declines joining a group
router.post(
  '/:id/invite/respond',
  validateBody(respondInviteSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const { action } = req.body as { action: 'ACCEPT' | 'DECLINE' };

      const pendingMember = await prisma.splitMember.findFirst({
        where: {
          groupId: req.params.id,
          linkedUserId: userId,
          inviteStatus: 'PENDING',
        },
        include: {
          group: {
            include: {
              members: {
                where: { inviteStatus: 'ACCEPTED' },
                select: { linkedUserId: true },
              },
            },
          },
          linkedUser: { select: { fullName: true } },
        },
      });

      if (!pendingMember) {
        throw new AppError('Không tìm thấy lời mời tham gia nhóm đang chờ xác nhận', 404);
      }

      const displayName = pendingMember.linkedUser?.fullName || pendingMember.name;
      const notifyUserIds = Array.from(
        new Set(
          [pendingMember.group.userId, pendingMember.invitedByUserId].filter(
            (id): id is string => Boolean(id && id !== userId)
          )
        )
      );
      const realtimeTargets = [
        pendingMember.group.userId,
        userId,
        ...pendingMember.group.members.map((m) => m.linkedUserId),
      ];

      if (action === 'ACCEPT') {
        await prisma.splitMember.update({
          where: { id: pendingMember.id },
          data: { inviteStatus: 'ACCEPTED' },
        });

        await prisma.splitGroup.update({
          where: { id: pendingMember.groupId },
          data: { updatedAt: new Date() },
        });

        if (notifyUserIds.length > 0) {
          await createAndPushNotifications(
            notifyUserIds.map((targetId) => ({
              userId: targetId,
              type: 'SYSTEM',
              title: `${displayName} đã tham gia nhóm "${pendingMember.group.name}"`,
              message: `${displayName} đã đồng ý lời mời và chính thức trở thành thành viên của nhóm "${pendingMember.group.name}".`,
              metadata: { kind: 'GROUP_INVITE_ACCEPTED', groupId: pendingMember.groupId },
            }))
          );
        }

        pushRealtimeEventToMany(realtimeTargets, 'group_updated', {
          groupId: pendingMember.groupId,
          reason: 'INVITE_ACCEPTED',
        });

        return res.json({
          success: true,
          message: `Bạn đã tham gia nhóm "${pendingMember.group.name}"!`,
          data: { groupId: pendingMember.groupId, status: 'ACCEPTED' },
        });
      }

      // DECLINE: remove unaccepted pending row so list stays clean and can be re-invited later
      await prisma.splitMember.delete({ where: { id: pendingMember.id } });

      if (notifyUserIds.length > 0) {
        await createAndPushNotifications(
          notifyUserIds.map((targetId) => ({
            userId: targetId,
            type: 'SYSTEM',
            title: `${displayName} đã từ chối lời mời vào nhóm`,
            message: `${displayName} đã từ chối tham gia nhóm chia bill "${pendingMember.group.name}".`,
            metadata: { kind: 'GROUP_INVITE_DECLINED', groupId: pendingMember.groupId },
          }))
        );
      }

      pushRealtimeEventToMany(realtimeTargets, 'group_updated', {
        groupId: pendingMember.groupId,
        reason: 'INVITE_DECLINED',
      });

      res.json({
        success: true,
        message: `Đã từ chối lời mời tham gia nhóm "${pendingMember.group.name}"`,
        data: { groupId: pendingMember.groupId, status: 'DECLINED' },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/:id/members', validateBody(memberSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const group = await prisma.splitGroup.findFirst({
      where: groupAccessWhere(req.params.id, userId),
      include: { members: true },
    });
    if (!group) throw new AppError('Không tìm thấy nhóm chia bill', 404);

    const appUser = await resolveAppUser(req.body.linkedUserId, req.body.linkedUserEmail);
    if (appUser) {
      const existingMember = group.members.find((m) => m.linkedUserId === appUser.id);
      if (existingMember) {
        throw new AppError(
          existingMember.inviteStatus === 'PENDING'
            ? `Đã gửi lời mời cho ${appUser.fullName} rồi, đang chờ bạn ấy đồng ý`
            : `${appUser.fullName} đã là thành viên trong nhóm này rồi`,
          409
        );
      }
    }

    const memberName = (req.body.name || '').trim() || appUser?.fullName || '';
    if (!memberName) {
      throw new AppError('Vui lòng nhập tên thành viên hoặc chọn người dùng Mochi Money', 400);
    }

    const isPendingInvite = Boolean(appUser && appUser.id !== userId);
    const member = await prisma.splitMember.create({
      data: {
        groupId: group.id,
        linkedUserId: appUser?.id || null,
        inviteStatus: isPendingInvite ? 'PENDING' : 'ACCEPTED',
        invitedByUserId: isPendingInvite ? userId : null,
        name: memberName,
        bankId: req.body.bankId || null,
        bankAccountNo: req.body.bankAccountNo || null,
        avatarColor:
          req.body.avatarColor || PASTEL_COLORS[group.members.length % PASTEL_COLORS.length],
      },
      include: {
        linkedUser: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
      },
    });

    if (appUser && appUser.id !== userId) {
      const inviter = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } });
      await createAndPushNotification({
        userId: appUser.id,
        type: 'SYSTEM',
        title: `Lời mời tham gia nhóm "${group.name}"`,
        message: `${inviter?.fullName || 'Một người bạn'} mời bạn tham gia nhóm chia bill "${group.name}". Mở Chia bill nhóm để đồng ý hoặc từ chối nhé!`,
        metadata: { kind: 'GROUP_INVITE', groupId: group.id },
      });
    }

    pushRealtimeEventToMany(
      [group.userId, ...group.members.map((m) => m.linkedUserId), appUser?.id],
      'group_updated',
      { groupId: group.id, reason: 'MEMBER_ADDED' }
    );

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
      const userId = req.user!.id;
      const group = await prisma.splitGroup.findFirst({
        where: groupAccessWhere(req.params.id, userId),
        include: { members: true },
      });
      if (!group) throw new AppError('Không tìm thấy nhóm', 404);

      const member = group.members.find((m) => m.id === req.params.memberId);
      if (!member) throw new AppError('Không tìm thấy thành viên', 404);

      const isOwner = group.userId === userId;
      const isSelfMember = member.linkedUserId === userId;
      if (!isOwner && !isSelfMember) {
        throw new AppError('Bạn chỉ có thể chỉnh sửa thông tin của chính mình hoặc khi là trưởng nhóm', 403);
      }

      let linkedUserIdUpdate: string | null | undefined = undefined;
      let newlyLinkedUser: LinkedUserSummary | null = null;

      if (isOwner && (req.body.linkedUserId !== undefined || req.body.linkedUserEmail !== undefined)) {
        if (req.body.linkedUserId === null && !req.body.linkedUserEmail) {
          linkedUserIdUpdate = null;
        } else {
          const appUser = await resolveAppUser(req.body.linkedUserId, req.body.linkedUserEmail);
          if (appUser) {
            const duplicate = group.members.find(
              (m) => m.id !== member.id && m.linkedUserId === appUser.id
            );
            if (duplicate) {
              throw new AppError(`${appUser.fullName} đã được liên kết với thành viên khác trong nhóm`, 409);
            }
            linkedUserIdUpdate = appUser.id;
            if (appUser.id !== member.linkedUserId) {
              newlyLinkedUser = appUser;
            }
          }
        }
      }

      const updated = await prisma.splitMember.update({
        where: { id: member.id },
        data: {
          ...(req.body.name !== undefined && req.body.name.trim() ? { name: req.body.name.trim() } : {}),
          ...(linkedUserIdUpdate !== undefined ? { linkedUserId: linkedUserIdUpdate } : {}),
          ...(req.body.bankId !== undefined ? { bankId: req.body.bankId || null } : {}),
          ...(req.body.bankAccountNo !== undefined
            ? { bankAccountNo: req.body.bankAccountNo || null }
            : {}),
          ...(req.body.avatarColor !== undefined ? { avatarColor: req.body.avatarColor } : {}),
        },
        include: {
          linkedUser: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
        },
      });

      if (newlyLinkedUser && newlyLinkedUser.id !== userId) {
        const inviter = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } });
        await createAndPushNotification({
          userId: newlyLinkedUser.id,
          type: 'SYSTEM',
          title: `Bạn được liên kết vào nhóm "${group.name}"`,
          message: `${inviter?.fullName || 'Trưởng nhóm'} đã liên kết tài khoản của bạn vào nhóm chia bill "${group.name}".`,
          metadata: { kind: 'GROUP_INVITE', groupId: group.id },
        });
      }

      pushRealtimeEventToMany(
        [group.userId, ...group.members.map((m) => m.linkedUserId), newlyLinkedUser?.id],
        'group_updated',
        { groupId: group.id, reason: 'MEMBER_UPDATED' }
      );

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
    if (!group) throw new AppError('Chỉ trưởng nhóm mới có quyền xóa thành viên', 404);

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
    if (member.linkedUserId) {
      pushRealtimeEventToMany([group.userId, member.linkedUserId], 'group_updated', {
        groupId: group.id,
        reason: 'MEMBER_REMOVED',
      });
    }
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
        where: groupAccessWhere(req.params.id, userId),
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

      const activeMembers = group.members.filter((m) => m.inviteStatus === 'ACCEPTED');
      const memberIdsSet = new Set(activeMembers.map((m) => m.id));
      if (!memberIdsSet.has(paidByMemberId)) {
        throw new AppError('Người trả tiền không thuộc danh sách thành viên đã tham gia nhóm', 400);
      }

      const computedShares: Array<{ memberId: string; shareAmount: number; percentage: number | null }> = [];
      const roundedTotal = Math.round(totalAmount);

      if (splitMethod === 'EQUAL') {
        if (Array.isArray(participantIds) && participantIds.length === 0) {
          throw new AppError('Vui lòng chọn ít nhất 1 thành viên để chia tiền', 400);
        }
        const rawIds: string[] = Array.isArray(participantIds)
          ? participantIds.filter((id: string) => memberIdsSet.has(id))
          : activeMembers.map((m) => m.id);
        const ids = Array.from(new Set(rawIds));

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
        const dedupExact = new Map<string, number>();
        for (const s of shares) {
          if (!memberIdsSet.has(s.memberId)) continue;
          const amt = Math.round(Number(s.amount || 0));
          if (amt <= 0) continue;
          dedupExact.set(s.memberId, (dedupExact.get(s.memberId) || 0) + amt);
        }
        let sum = 0;
        for (const [memberId, amt] of dedupExact.entries()) {
          sum += amt;
          computedShares.push({
            memberId,
            shareAmount: amt,
            percentage: Math.round((amt / roundedTotal) * 10000) / 100,
          });
        }
        if (computedShares.length === 0) {
          throw new AppError('Vui lòng nhập số tiền lớn hơn 0 cho ít nhất 1 thành viên', 400);
        }
        if (sum !== roundedTotal) {
          const diff = roundedTotal - sum;
          throw new AppError(
            `Tổng tiền chia (${sum.toLocaleString('vi-VN')}đ) chưa khớp tổng hóa đơn (${roundedTotal.toLocaleString('vi-VN')}đ, ${
              diff > 0 ? `còn thiếu ${diff.toLocaleString('vi-VN')}đ` : `dư ${Math.abs(diff).toLocaleString('vi-VN')}đ`
            })`,
            400
          );
        }
      } else if (splitMethod === 'PERCENT') {
        if (!Array.isArray(shares) || shares.length === 0) {
          throw new AppError('Vui lòng nhập phần trăm chia cho từng thành viên', 400);
        }
        const dedupPct = new Map<string, number>();
        for (const s of shares) {
          if (!memberIdsSet.has(s.memberId)) continue;
          const pct = Number(s.percentage || 0);
          if (pct <= 0) continue;
          dedupPct.set(s.memberId, (dedupPct.get(s.memberId) || 0) + pct);
        }
        const validItems = Array.from(dedupPct.entries()).map(([memberId, percentage]) => ({
          memberId,
          percentage,
        }));
        if (validItems.length === 0) {
          throw new AppError('Vui lòng nhập phần trăm lớn hơn 0 cho ít nhất 1 thành viên', 400);
        }
        const pctSum = validItems.reduce((acc, s) => acc + s.percentage, 0);
        if (Math.abs(pctSum - 100) > 0.15) {
          throw new AppError(
            `Tổng phần trăm phải bằng 100% (hiện tại: ${Math.round(pctSum * 100) / 100}%)`,
            400
          );
        }

        let allocated = 0;
        validItems.forEach((s, idx) => {
          const amt =
            idx === validItems.length - 1
              ? roundedTotal - allocated
              : Math.round((roundedTotal * s.percentage) / 100);
          allocated += amt;
          computedShares.push({
            memberId: s.memberId,
            shareAmount: amt,
            percentage: Math.round(s.percentage * 100) / 100,
          });
        });
      }

      const txDate = expenseDate ? new Date(expenseDate) : new Date();
      const myMember =
        group.members.find((m) => m.linkedUserId === userId) ||
        (group.userId === userId ? group.members.find((m) => m.isOwner) : undefined);
      const myShare = myMember
        ? computedShares.find((s) => s.memberId === myMember.id)?.shareAmount || 0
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

        if (syncToPersonal && walletId && myShare > 0) {
          const wallet = await tx.wallet.findFirst({ where: { id: walletId, userId } });
          if (wallet) {
            const decShare = toDecimal(myShare);
            await tx.transaction.create({
              data: {
                userId,
                walletId: wallet.id,
                categoryId: categoryId || null,
                title: `[Chia bill: ${group.name}] ${title}`,
                amount: decShare,
                type: 'EXPENSE',
                paymentMethod:
                  wallet.type === 'BANK' ? 'BANK_TRANSFER' : wallet.type === 'E_WALLET' ? 'E_WALLET' : 'CASH',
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

      const didSyncToPersonal = Boolean(syncToPersonal && walletId && myShare > 0);
      if (didSyncToPersonal) {
        await evaluateBudgetAlerts(userId, txDate);
      }

      // Notify other linked members involved in this expense
      const notificationsToCreate = created.shares
        .filter((s) => s.member.linkedUserId && s.member.linkedUserId !== userId)
        .map((s) => ({
          userId: s.member.linkedUserId!,
          type: 'SYSTEM' as const,
          title: `Hóa đơn mới trong nhóm "${group.name}"`,
          message: `${created.paidBy.name} vừa thêm "${title}" (${roundedTotal.toLocaleString('vi-VN')}đ). Phần chia của bạn là ${decimalToNumber(s.shareAmount).toLocaleString('vi-VN')}đ.`,
          metadata: { kind: 'GROUP_EXPENSE_ADDED', groupId: group.id, expenseId: created.id },
        }));

      if (notificationsToCreate.length > 0) {
        await createAndPushNotifications(notificationsToCreate);
      }

      pushRealtimeEventToMany(
        [group.userId, ...group.members.map((m) => m.linkedUserId)],
        'group_updated',
        { groupId: group.id, reason: 'EXPENSE_ADDED' }
      );

      res.status(201).json({
        success: true,
        data: {
          ...created,
          totalAmount: decimalToNumber(created.totalAmount),
          syncedToPersonal: didSyncToPersonal,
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
    const userId = req.user!.id;
    const group = await prisma.splitGroup.findFirst({
      where: groupAccessWhere(req.params.id, userId),
    });
    if (!group) throw new AppError('Không tìm thấy nhóm', 404);

    const exp = await prisma.splitExpense.findFirst({
      where: { id: req.params.expenseId, groupId: group.id },
      include: { paidBy: true },
    });
    if (!exp) throw new AppError('Không tìm thấy khoản chi nhóm', 404);

    if (group.userId !== userId && exp.paidBy.linkedUserId !== userId) {
      throw new AppError('Chỉ trưởng nhóm hoặc người tạo/ứng khoản chi mới được xóa', 403);
    }

    const groupMembers = await prisma.splitMember.findMany({
      where: { groupId: group.id },
      select: { linkedUserId: true },
    });

    await prisma.splitExpense.delete({ where: { id: exp.id } });
    pushRealtimeEventToMany(
      [group.userId, ...groupMembers.map((m) => m.linkedUserId)],
      'group_updated',
      { groupId: group.id, reason: 'EXPENSE_DELETED' }
    );
    res.json({ success: true, message: 'Đã xóa khoản chi nhóm' });
  } catch (err) {
    next(err);
  }
});

// Record settlement OR submit transfer screenshot proof for receiver confirmation
router.post(
  '/:id/settlements',
  validateBody(settlementSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const group = await prisma.splitGroup.findFirst({
        where: groupAccessWhere(req.params.id, userId),
        include: { members: true },
      });
      if (!group) throw new AppError('Không tìm thấy nhóm', 404);

      const { fromMemberId, toMemberId, amount, note, proofImageUrl } = req.body;
      if (fromMemberId === toMemberId) {
        throw new AppError('Người trả và người nhận phải khác nhau', 400);
      }

      const fromMember = group.members.find((m) => m.id === fromMemberId);
      const toMember = group.members.find((m) => m.id === toMemberId);
      if (!fromMember || !toMember) {
        throw new AppError('Thành viên không thuộc nhóm này', 400);
      }

      // Strict per-user permission: only the actual payer, actual receiver, or group owner for offline-only pairs
      const perms = getTransferPermissions(group.userId, userId, fromMember, toMember);
      if (!perms.canAct) {
        throw new AppError(
          `Chỉ ${fromMember.name} (người trả) hoặc ${toMember.name} (người nhận) mới có thể thao tác khoản thanh toán này`,
          403
        );
      }

      // Prevent duplicate settlements while a PENDING transfer proof already exists between these 2 members
      const existingPending = await prisma.splitSettlement.findFirst({
        where: {
          groupId: group.id,
          fromMemberId,
          toMemberId,
          status: 'PENDING',
        },
      });
      if (existingPending) {
        throw new AppError(
          'Đang có 1 xác nhận chuyển khoản chờ duyệt giữa 2 thành viên này. Hãy duyệt hoặc hủy yêu cầu đang chờ trước để tránh trừ nợ 2 lần!',
          409
        );
      }

      const roundedAmount = Math.round(amount);
      const effectiveToUserId = effectiveMemberUserId(group.userId, toMember);
      const effectiveFromUserId = effectiveMemberUserId(group.userId, fromMember);
      // If receiver is ANOTHER linked Mochi Money app user, create as PENDING so receiver inspects proof & confirms
      const needsReceiverConfirm = Boolean(
        effectiveToUserId && effectiveToUserId !== userId
      );

      const settled = await prisma.splitSettlement.create({
        data: {
          groupId: group.id,
          fromMemberId,
          toMemberId,
          amount: toDecimal(roundedAmount),
          status: needsReceiverConfirm ? 'PENDING' : 'CONFIRMED',
          proofImageUrl: proofImageUrl || null,
          submittedByUserId: userId,
          confirmedAt: needsReceiverConfirm ? null : new Date(),
          note:
            note ||
            (proofImageUrl ? 'Đã chuyển khoản kèm ảnh chụp bill' : 'Đã thanh toán chia bill'),
        },
        include: { fromMember: true, toMember: true },
      });

      await prisma.splitGroup.update({ where: { id: group.id }, data: { updatedAt: new Date() } });

      if (needsReceiverConfirm && effectiveToUserId) {
        await createAndPushNotification({
          userId: effectiveToUserId,
          type: 'SYSTEM',
          title: proofImageUrl
            ? `${fromMember.name} đã gửi ảnh chuyển khoản`
            : `${fromMember.name} báo đã chuyển khoản`,
          message: `${fromMember.name} vừa gửi xác nhận đã chuyển ${roundedAmount.toLocaleString('vi-VN')}đ cho bạn trong nhóm "${group.name}"${
            proofImageUrl ? ' kèm ảnh chụp bill' : ''
          }. Mở Chia bill nhóm để kiểm tra và xác nhận nhé!`,
          metadata: {
            kind: 'GROUP_SETTLEMENT_PROOF',
            groupId: group.id,
            settlementId: settled.id,
          },
        });
      } else if (effectiveFromUserId && effectiveFromUserId !== userId) {
        await createAndPushNotification({
          userId: effectiveFromUserId,
          type: 'SYSTEM',
          title: `Đã xác nhận thanh toán trong "${group.name}"`,
          message: `${toMember.name} đã xác nhận nhận ${roundedAmount.toLocaleString('vi-VN')}đ từ bạn trong nhóm "${group.name}".`,
          metadata: {
            kind: 'GROUP_SETTLEMENT_CONFIRMED',
            groupId: group.id,
            settlementId: settled.id,
          },
        });
      }

      pushRealtimeEventToMany(
        [group.userId, ...group.members.map((m) => m.linkedUserId)],
        'group_updated',
        { groupId: group.id, reason: 'SETTLEMENT_CREATED' }
      );

      res.status(201).json({
        success: true,
        data: {
          ...settled,
          amount: decimalToNumber(settled.amount),
          needsReceiverConfirm,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Receiver (or group owner) confirms or rejects a PENDING transfer proof
router.patch(
  '/:id/settlements/:settlementId/review',
  validateBody(reviewSettlementSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const group = await prisma.splitGroup.findFirst({
        where: groupAccessWhere(req.params.id, userId),
      });
      if (!group) throw new AppError('Không tìm thấy nhóm', 404);

      const st = await prisma.splitSettlement.findFirst({
        where: { id: req.params.settlementId, groupId: group.id },
        include: { fromMember: true, toMember: true },
      });
      if (!st) throw new AppError('Không tìm thấy giao dịch thanh toán', 404);
      if (st.status !== 'PENDING') {
        throw new AppError('Giao dịch này đã được xử lý trước đó rồi', 400);
      }

      const canReview = canUserReviewSettlement(group.userId, userId, st.toMember);
      if (!canReview) {
        throw new AppError(`Chỉ ${st.toMember.name} (người nhận tiền) mới có quyền xác nhận hoặc từ chối bill này`, 403);
      }

      const { action, reason } = req.body;
      const nextStatus: SettlementStatus = action === 'CONFIRM' ? 'CONFIRMED' : 'REJECTED';
      const nextNote =
        action === 'REJECT' && reason
          ? `${st.note ? `${st.note} • ` : ''}Từ chối: ${reason}`
          : st.note;

      const updated = await prisma.splitSettlement.update({
        where: { id: st.id },
        data: {
          status: nextStatus,
          confirmedAt: action === 'CONFIRM' ? new Date() : null,
          note: nextNote,
        },
        include: { fromMember: true, toMember: true },
      });

      await prisma.splitGroup.update({ where: { id: group.id }, data: { updatedAt: new Date() } });

      const groupMembers = await prisma.splitMember.findMany({
        where: { groupId: group.id },
        select: { linkedUserId: true },
      });

      const notifyTargetId = st.fromMember.linkedUserId || st.submittedByUserId;
      if (notifyTargetId && notifyTargetId !== userId) {
        const amtStr = decimalToNumber(st.amount).toLocaleString('vi-VN');
        await createAndPushNotification({
          userId: notifyTargetId,
          type: 'SYSTEM',
          title:
            action === 'CONFIRM'
              ? `${st.toMember.name} đã xác nhận nhận tiền`
              : `${st.toMember.name} chưa xác nhận chuyển khoản`,
          message:
            action === 'CONFIRM'
              ? `${st.toMember.name} đã xác nhận nhận đủ ${amtStr}đ trong nhóm "${group.name}". Số dư đã được cập nhật!`
              : `${st.toMember.name} đã từ chối xác nhận khoản ${amtStr}đ trong nhóm "${group.name}"${
                  reason ? ` (Lý do: ${reason})` : ''
                }. Hãy kiểm tra lại và gửi lại ảnh bill nhé!`,
          metadata: {
            kind: action === 'CONFIRM' ? 'GROUP_SETTLEMENT_CONFIRMED' : 'GROUP_SETTLEMENT_REJECTED',
            groupId: group.id,
            settlementId: st.id,
          },
        });
      }

      pushRealtimeEventToMany(
        [group.userId, ...groupMembers.map((m) => m.linkedUserId)],
        'group_updated',
        { groupId: group.id, reason: `SETTLEMENT_${action}` }
      );

      res.json({
        success: true,
        data: {
          ...updated,
          amount: decimalToNumber(updated.amount),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/settlements/:settlementId', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const group = await prisma.splitGroup.findFirst({
      where: groupAccessWhere(req.params.id, userId),
    });
    if (!group) throw new AppError('Không tìm thấy nhóm', 404);

    const st = await prisma.splitSettlement.findFirst({
      where: { id: req.params.settlementId, groupId: group.id },
      include: { fromMember: true, toMember: true },
    });
    if (!st) throw new AppError('Không tìm thấy lịch sử thanh toán', 404);

    if (!canUserUndoSettlement(group.userId, userId, st)) {
      throw new AppError('Chỉ chính người gửi (khi chờ duyệt) hoặc người nhận tiền mới được hoàn tác giao dịch này', 403);
    }

    const groupMembers = await prisma.splitMember.findMany({
      where: { groupId: group.id },
      select: { linkedUserId: true },
    });

    await prisma.splitSettlement.delete({ where: { id: st.id } });
    pushRealtimeEventToMany(
      [group.userId, ...groupMembers.map((m) => m.linkedUserId)],
      'group_updated',
      { groupId: group.id, reason: 'SETTLEMENT_DELETED' }
    );
    res.json({ success: true, message: 'Đã hoàn tác lượt thanh toán' });
  } catch (err) {
    next(err);
  }
});

export default router;
