import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import confetti from 'canvas-confetti';
import {
  Alert,
  Avatar,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from '@mui/material';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Edit2,
  Eye,
  ImagePlus,
  Plus,
  QrCode,
  Receipt,
  Search,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  Wand2,
  XCircle,
} from 'lucide-react';
import { api, getApiErrorMessage, resolveAssetUrl } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Category, Wallet } from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
} from '../../components/common';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { VipBadge } from '../../components/common/VipBadge';
import { formatCurrency, formatDateVN, PASTEL_PALETTE, toDateInputValue } from '../../utils/format';
import { CategoryIcon } from '../../utils/icons';
import { compressImageToDataUrl } from '../../utils/imageCompress';
import styles from './GroupSplitPage.module.scss';

interface AppUserCandidate {
  id: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  isVip?: boolean;
}

interface PendingGroupInvite {
  memberId: string;
  groupId: string;
  groupName: string;
  groupDescription?: string | null;
  groupIcon: string;
  groupColor: string;
  invitedByName: string;
  invitedByEmail: string;
  acceptedMemberCount: number;
  expenseCount: number;
  invitedAt: string;
}

interface PendingMemberInvite {
  id: string;
  name: string;
  avatarColor: string;
  linkedUserId?: string | null;
  linkedUser?: AppUserCandidate | null;
  invitedAt: string;
}

interface GroupSummary {
  id: string;
  name: string;
  description?: string | null;
  icon: string;
  color: string;
  isGroupOwner: boolean;
  memberCount: number;
  pendingInviteCount?: number;
  linkedMemberCount?: number;
  expenseCount: number;
  totalSpent: number;
  ownerBalance: number;
  myBalance?: number;
  pendingTransferCount: number;
  pendingProofCount?: number;
  isSettled: boolean;
}

interface MemberBalance {
  id: string;
  name: string;
  isOwner: boolean;
  linkedUserId?: string | null;
  linkedUser?: AppUserCandidate | null;
  bankId: string | null;
  bankAccountNo: string | null;
  avatarColor: string;
  totalPaid: number;
  totalShare: number;
  settlementsSent?: number;
  settlementsReceived?: number;
  netBalance: number;
}

interface SuggestedTransfer {
  fromMemberId: string;
  fromName: string;
  fromLinkedUserId?: string | null;
  toMemberId: string;
  toName: string;
  toLinkedUserId?: string | null;
  toBankId: string | null;
  toBankAccountNo: string | null;
  amount: number;
  qrUrl: string | null;
  hasPendingProof?: boolean;
  pendingSettlementId?: string | null;
  isPayer?: boolean;
  isReceiver?: boolean;
  canPay?: boolean;
  canConfirmDirect?: boolean;
  canAct?: boolean;
}

interface SettlementItem {
  id: string;
  amount: number;
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED';
  proofImageUrl?: string | null;
  submittedByUserId?: string | null;
  confirmedAt?: string | null;
  settledAt: string;
  note?: string | null;
  canReview?: boolean;
  canUndo?: boolean;
  fromMember: { id: string; name: string; linkedUserId?: string | null };
  toMember: { id: string; name: string; linkedUserId?: string | null };
}

interface GroupDetail {
  id: string;
  name: string;
  description?: string | null;
  icon: string;
  color: string;
  isGroupOwner: boolean;
  currentUserMemberId?: string | null;
  totalSpent: number;
  isSettled: boolean;
  pendingProofCount?: number;
  members: MemberBalance[];
  pendingInvites?: PendingMemberInvite[];
  suggestedTransfers: SuggestedTransfer[];
  expenses: Array<{
    id: string;
    title: string;
    totalAmount: number;
    splitMethod: 'EQUAL' | 'EXACT' | 'PERCENT';
    expenseDate: string;
    note?: string | null;
    paidBy: { id: string; name: string; linkedUserId?: string | null };
    shares: Array<{ id: string; memberId: string; shareAmount: number; percentage?: number | null; member: { id: string; name: string } }>;
  }>;
  settlements: SettlementItem[];
}

const GROUP_PRESETS = [
  { name: 'Ăn lẩu hội bạn thân', icon: 'utensils', color: '#F7A8B8' },
  { name: 'Du lịch Đà Lạt 3N2Đ', icon: 'plane', color: '#A8D8EA' },
  { name: 'Cà phê & Trà sữa team', icon: 'coffee', color: '#FFD3B6' },
  { name: 'Tiền phòng ở ghép', icon: 'home', color: '#C5B4E3' },
];

const POPULAR_BANKS = ['MB', 'VCB', 'TCB', 'ACB', 'BIDV', 'VTB', 'TPB', 'VPB', 'STB', 'OCB', 'MSB', 'VIB'];

function buildEqualPercentMap(memberIds: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const n = memberIds.length;
  if (n === 0) return map;
  const baseBps = Math.floor(10000 / n);
  let rem = 10000 - baseBps * n;
  memberIds.forEach((id) => {
    const bps = baseBps + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
    map[id] = (bps / 100).toFixed(2).replace(/\.00$/, '');
  });
  return map;
}

function buildEqualVndMap(totalAmount: number, memberIds: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const n = memberIds.length;
  if (n === 0) return map;
  const total = Math.max(0, Math.round(totalAmount));
  if (total === 0) {
    memberIds.forEach((id) => {
      map[id] = '';
    });
    return map;
  }
  const base = Math.floor(total / n);
  let rem = total - base * n;
  memberIds.forEach((id) => {
    const amt = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
    map[id] = String(amt);
  });
  return map;
}

export const GroupSplitPage: React.FC = () => {
  const { user, refreshUser, bumpDataVersion } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const currency = user?.settings?.currency || 'VND';
  const isPro = Boolean(user?.subscription?.isPro);
  const aiRemaining = user?.usage?.aiRemaining;
  const aiMonthlyLimit = user?.usage?.aiMonthlyLimit;

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingGroupInvite[]>([]);
  const [respondingInviteGroupId, setRespondingInviteGroupId] = useState<string | null>(null);
  const [overview, setOverview] = useState({ groupCount: 0, totalYouAreOwed: 0, totalYouOwe: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [detailTab, setDetailTab] = useState(0);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');

  // Personal wallets & categories for optional personal sync
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  // Modals
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupForm, setNewGroupForm] = useState({
    name: '',
    description: '',
    icon: 'users',
    color: PASTEL_PALETTE[0],
    friendsText: 'Minh Thư, Hoàng Nam, Khánh Linh',
  });

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [aiGroupInput, setAiGroupInput] = useState('');
  const [aiParsing, setAiParsing] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [paywallMsg, setPaywallMsg] = useState('');
  const [expForm, setExpForm] = useState({
    title: '',
    totalAmount: '',
    paidByMemberId: '',
    splitMethod: 'EQUAL' as 'EQUAL' | 'EXACT' | 'PERCENT',
    expenseDate: toDateInputValue(),
    note: '',
    participantIds: [] as string[],
    customValues: {} as Record<string, string>,
    syncToPersonal: false,
    walletId: '',
    categoryId: '',
  });

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberBalance | null>(null);
  const [memberAddMode, setMemberAddMode] = useState<'APP' | 'MANUAL'>('APP');
  const [memberForm, setMemberForm] = useState({
    name: '',
    bankId: '',
    bankAccountNo: '',
    linkedUserId: '' as string,
    linkedUserEmail: '' as string,
  });

  // Search registered Mochi Money app users (for Create Group & Add/Link Member)
  const [createInvitedUsers, setCreateInvitedUsers] = useState<AppUserCandidate[]>([]);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<AppUserCandidate[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  // Payment proof submission & lightbox preview & review rejection
  const [proofTransfer, setProofTransfer] = useState<SuggestedTransfer | null>(null);
  const [proofImageDataUrl, setProofImageDataUrl] = useState<string | null>(null);
  const [proofNote, setProofNote] = useState('');
  const [proofSubmitting, setProofSubmitting] = useState(false);
  const [previewProof, setPreviewProof] = useState<{
    imageUrl: string;
    title: string;
    subtitle: string;
    settlement?: SettlementItem;
  } | null>(null);
  const [rejectingSettlement, setRejectingSettlement] = useState<SettlementItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const [qrTransfer, setQrTransfer] = useState<SuggestedTransfer | null>(null);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  const loadGroups = useCallback(async (keepSelectedId?: string | null, silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [gRes, wRes, cRes] = await Promise.all([
        api.get('/groups'),
        api.get('/wallets'),
        api.get('/categories', { params: { type: 'EXPENSE' } }),
      ]);
      const list: GroupSummary[] = gRes.data.data.groups || [];
      setGroups(list);
      setPendingInvites(gRes.data.data.pendingInvites || []);
      setOverview(gRes.data.data.overview);
      setWallets(wRes.data.data.wallets || []);
      setCategories(cRes.data.data || []);

      setSelectedId((prevSelected) => {
        const target = keepSelectedId !== undefined ? keepSelectedId : prevSelected;
        if (target && list.some((g) => g.id === target)) return target;
        return list[0]?.id || null;
      });
    } catch (err) {
      if (!silent) setError(getApiErrorMessage(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string, silent = false) => {
    if (!silent) setDetailLoading(true);
    try {
      const res = await api.get(`/groups/${id}`);
      setDetail(res.data.data);
    } catch (err) {
      if (!silent) showToast(getApiErrorMessage(err), 'error');
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  // Silent real-time refresh whenever another member updates any shared group
  useEffect(() => {
    const onGroupUpdated = () => {
      loadGroups(undefined, true);
      if (selectedId) {
        loadDetail(selectedId, true);
      }
    };
    window.addEventListener('mochi-group-updated', onGroupUpdated);
    return () => window.removeEventListener('mochi-group-updated', onGroupUpdated);
  }, [loadGroups, loadDetail, selectedId]);

  useEffect(() => {
    const q = userSearchQuery.trim();
    if (q.length < 2) {
      setUserSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await api.get('/groups/users/search', { params: { q } });
        setUserSearchResults(res.data.data || []);
      } catch {
        setUserSearchResults([]);
      } finally {
        setSearchingUsers(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [userSearchQuery]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const friendNames = newGroupForm.friendsText
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const membersPayload = [
        ...createInvitedUsers.map((u) => ({
          name: u.fullName,
          linkedUserId: u.id,
        })),
        ...friendNames.map((name) => ({ name })),
      ];

      const res = await api.post('/groups', {
        name: newGroupForm.name.trim(),
        description: newGroupForm.description.trim() || null,
        icon: newGroupForm.icon,
        color: newGroupForm.color,
        members: membersPayload,
      });
      showToast(
        createInvitedUsers.length > 0
          ? `Đã tạo nhóm "${newGroupForm.name}" và gửi lời mời cho ${createInvitedUsers.length} bạn dùng Mochi Money!`
          : `Đã tạo nhóm "${newGroupForm.name}" thành công!`
      );
      setCreateGroupOpen(false);
      setCreateInvitedUsers([]);
      setUserSearchQuery('');
      setUserSearchResults([]);
      setNewGroupForm({ name: '', description: '', icon: 'users', color: '#F7A8B8', friendsText: '' });
      await loadGroups(res.data.data.id);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const openAddExpense = () => {
    if (!detail) return;
    setAiGroupInput('');
    setPaywallMsg('');
    const me =
      detail.members.find((m) => m.id === detail.currentUserMemberId) ||
      detail.members.find((m) => m.isOwner) ||
      detail.members[0];
    const allIds = detail.members.map((m) => m.id);
    const customMap = buildEqualPercentMap(allIds);
    const defWallet = wallets.find((w) => w.isDefault) || wallets[0];
    const foodCat = categories.find((c) => c.name === 'Ăn uống') || categories[0];

    setExpForm({
      title: '',
      totalAmount: '',
      paidByMemberId: me?.id || '',
      splitMethod: 'EQUAL',
      expenseDate: toDateInputValue(),
      note: '',
      participantIds: allIds,
      customValues: customMap,
      syncToPersonal: false,
      walletId: defWallet?.id || '',
      categoryId: foodCat?.id || '',
    });
    setExpenseModalOpen(true);
  };

  const handleAiParseGroupExpense = async (customText?: string) => {
    if (!detail) return;
    const text = (customText ?? aiGroupInput).trim();
    if (!text) return showToast('Hãy nhập nội dung chia bill trước nhé!', 'warning');

    setPaywallMsg('');
    setAiParsing(true);
    try {
      const res = await api.post('/ai/parse-group-expense', {
        groupId: detail.id,
        text,
      });
      const p = res.data.data.parsed;
      setExpForm((prev) => ({
        ...prev,
        title: p.title || prev.title,
        totalAmount: p.totalAmount > 0 ? String(p.totalAmount) : prev.totalAmount,
        paidByMemberId: p.paidByMemberId || prev.paidByMemberId,
        splitMethod: p.splitMethod || 'EQUAL',
        participantIds:
          Array.isArray(p.participantIds) && p.participantIds.length > 0
            ? p.participantIds
            : prev.participantIds,
        customValues:
          p.customValues && Object.keys(p.customValues).length > 0
            ? { ...prev.customValues, ...p.customValues }
            : prev.customValues,
        expenseDate: p.expenseDate || prev.expenseDate,
        note: p.note || prev.note,
      }));
      showToast('Mochi AI đã tách xong hóa đơn nhóm! Kiểm tra lại rồi bấm Lưu & Chia bill nhé.');
      refreshUser().catch(() => {});
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 402) {
        setPaywallMsg(getApiErrorMessage(err));
      } else {
        showToast(getApiErrorMessage(err), 'error');
      }
    } finally {
      setAiParsing(false);
    }
  };

  const handleAiScanGroupReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPaywallMsg('');
    setOcrScanning(true);
    const formData = new FormData();
    formData.append('receipt', file);
    try {
      const res = await api.post('/ai/scan-receipt', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const p = res.data.data.parsed;
      setExpForm((prev) => ({
        ...prev,
        title: p.title || prev.title,
        totalAmount: p.amount > 0 ? String(p.amount) : prev.totalAmount,
        expenseDate: p.transactionDate || prev.expenseDate,
        note: p.note || prev.note,
      }));
      showToast(
        res.data.data.provider === 'gemini-vision'
          ? 'Mochi AI Vision đã quét xong hóa đơn nhóm!'
          : 'Đã nhận ảnh hóa đơn! Bạn kiểm tra số tiền rồi bấm Lưu nhé.'
      );
      refreshUser().catch(() => {});
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 402) {
        setPaywallMsg(getApiErrorMessage(err));
      } else {
        showToast(getApiErrorMessage(err), 'error');
      }
    } finally {
      setOcrScanning(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const total = Number(expForm.totalAmount);
    if (!total || total <= 0) return showToast('Số tiền hóa đơn phải lớn hơn 0', 'warning');

    try {
      const payload: Record<string, unknown> = {
        title: expForm.title.trim(),
        totalAmount: total,
        paidByMemberId: expForm.paidByMemberId,
        splitMethod: expForm.splitMethod,
        expenseDate: new Date(`${expForm.expenseDate}T12:00:00`).toISOString(),
        note: expForm.note.trim() || null,
        syncToPersonal: expForm.syncToPersonal,
        walletId: expForm.syncToPersonal ? expForm.walletId : null,
        categoryId: expForm.syncToPersonal ? expForm.categoryId : null,
      };

      if (expForm.splitMethod === 'EQUAL') {
        if (expForm.participantIds.length === 0) {
          return showToast('Vui lòng chọn ít nhất 1 thành viên để chia tiền', 'warning');
        }
        payload.participantIds = expForm.participantIds;
      } else if (expForm.splitMethod === 'EXACT') {
        payload.shares = detail.members.map((m) => ({
          memberId: m.id,
          amount: Number(expForm.customValues[m.id] || 0),
        }));
      } else {
        payload.shares = detail.members.map((m) => ({
          memberId: m.id,
          percentage: Number(expForm.customValues[m.id] || 0),
        }));
      }

      const res = await api.post(`/groups/${detail.id}/expenses`, payload);
      const didSync = Boolean(res.data.data?.syncedToPersonal);
      showToast(
        didSync
          ? 'Đã chia bill nhóm và đồng bộ phần của bạn vào Giao dịch cá nhân!'
          : 'Đã thêm khoản chi nhóm và tự động tính lại số dư!'
      );
      setExpenseModalOpen(false);
      if (didSync) bumpDataVersion();
      await Promise.all([loadGroups(detail.id), loadDetail(detail.id)]);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const openProofModal = (t: SuggestedTransfer) => {
    setQrTransfer(null);
    setProofTransfer(t);
    setProofImageDataUrl(null);
    setProofNote(`Thanh toán chia bill nhóm ${detail?.name || ''}`);
  };

  const handlePickProofImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 1080, 0.78);
      setProofImageDataUrl(compressed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xử lý ảnh chụp bill', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmitProofSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !proofTransfer) return;
    setProofSubmitting(true);
    try {
      const res = await api.post(`/groups/${detail.id}/settlements`, {
        fromMemberId: proofTransfer.fromMemberId,
        toMemberId: proofTransfer.toMemberId,
        amount: proofTransfer.amount,
        note: proofNote.trim() || `Thanh toán chia bill nhóm ${detail.name}`,
        proofImageUrl: proofImageDataUrl || null,
      });
      const needsConfirm = Boolean(res.data.data?.needsReceiverConfirm);
      setProofTransfer(null);
      setProofImageDataUrl(null);
      const updatedRes = await api.get(`/groups/${detail.id}`);
      const nextDetail: GroupDetail = updatedRes.data.data;
      setDetail(nextDetail);
      loadGroups(detail.id);

      if (needsConfirm) {
        showToast(
          `Đã gửi ảnh xác nhận chuyển khoản cho ${proofTransfer.toName}! Bạn ấy sẽ nhận được thông báo ngay.`
        );
      } else if (nextDetail.isSettled) {
        confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
        showToast('Tuyệt vời! Nhóm đã chốt sổ thanh toán xong 100%!');
      } else {
        showToast(
          `Đã ghi nhận ${proofTransfer.fromName} trả ${formatCurrency(proofTransfer.amount, currency)} cho ${proofTransfer.toName}!`
        );
      }
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setProofSubmitting(false);
    }
  };

  const handleReviewSettlement = async (
    settlementId: string,
    action: 'CONFIRM' | 'REJECT',
    reason?: string
  ) => {
    if (!detail) return;
    setReviewingId(settlementId);
    try {
      await api.patch(`/groups/${detail.id}/settlements/${settlementId}/review`, {
        action,
        ...(reason ? { reason } : {}),
      });
      setRejectingSettlement(null);
      setRejectReason('');
      setPreviewProof(null);

      const updatedRes = await api.get(`/groups/${detail.id}`);
      const nextDetail: GroupDetail = updatedRes.data.data;
      setDetail(nextDetail);
      loadGroups(detail.id);

      if (action === 'CONFIRM') {
        if (nextDetail.isSettled) {
          confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
          showToast('Đã xác nhận nhận tiền! Nhóm đã chốt sổ 100%!');
        } else {
          showToast('Đã xác nhận nhận tiền thành công! Số dư nhóm đã được cập nhật.');
        }
      } else {
        showToast('Đã từ chối xác nhận và gửi thông báo để bạn ấy kiểm tra lại.', 'info');
      }
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setReviewingId(null);
    }
  };

  const handleUndoSettlement = async (settlementId: string) => {
    if (!detail) return;
    try {
      await api.delete(`/groups/${detail.id}/settlements/${settlementId}`);
      showToast('Đã hoàn tác lượt thanh toán');
      await Promise.all([loadGroups(detail.id), loadDetail(detail.id)]);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const openMemberModal = (m?: MemberBalance) => {
    setUserSearchQuery('');
    setUserSearchResults([]);
    if (m) {
      setEditingMember(m);
      setMemberAddMode(m.linkedUserId ? 'APP' : 'MANUAL');
      setMemberForm({
        name: m.name,
        bankId: m.bankId || '',
        bankAccountNo: m.bankAccountNo || '',
        linkedUserId: m.linkedUserId || '',
        linkedUserEmail: m.linkedUser?.email || '',
      });
    } else {
      setEditingMember(null);
      setMemberAddMode('APP');
      setMemberForm({ name: '', bankId: '', bankAccountNo: '', linkedUserId: '', linkedUserEmail: '' });
    }
    setMemberModalOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    try {
      const payload: Record<string, unknown> = {
        name: memberForm.name.trim() || undefined,
        bankId: memberForm.bankId.trim() || null,
        bankAccountNo: memberForm.bankAccountNo.trim() || null,
      };
      if (memberForm.linkedUserId) {
        payload.linkedUserId = memberForm.linkedUserId;
      } else if (memberAddMode === 'APP' && memberForm.linkedUserEmail.trim()) {
        payload.linkedUserEmail = memberForm.linkedUserEmail.trim();
      }

      if (editingMember) {
        await api.put(`/groups/${detail.id}/members/${editingMember.id}`, payload);
        showToast('Đã cập nhật thông tin thành viên & tài khoản VietQR!');
      } else {
        if (memberAddMode === 'APP' && !payload.linkedUserId && !payload.linkedUserEmail) {
          return showToast('Hãy tìm chọn bạn dùng Mochi Money hoặc nhập email tài khoản của bạn ấy!', 'warning');
        }
        await api.post(`/groups/${detail.id}/members`, payload);
        showToast(
          payload.linkedUserId || payload.linkedUserEmail
            ? 'Đã gửi lời mời tham gia nhóm! Bạn ấy cần bấm Đồng ý để chính thức vào nhóm.'
            : `Đã thêm "${memberForm.name.trim()}" vào nhóm!`
        );
      }
      setMemberModalOpen(false);
      await Promise.all([loadGroups(detail.id), loadDetail(detail.id)]);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleRespondInvite = async (groupId: string, action: 'ACCEPT' | 'DECLINE') => {
    setRespondingInviteGroupId(groupId);
    try {
      const res = await api.post(`/groups/${groupId}/invite/respond`, { action });
      if (action === 'ACCEPT') {
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.65 } });
        showToast(res.data.message || 'Bạn đã đồng ý tham gia nhóm chia bill!');
        await loadGroups(groupId);
      } else {
        showToast(res.data.message || 'Đã từ chối lời mời tham gia nhóm', 'info');
        await loadGroups();
      }
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setRespondingInviteGroupId(null);
    }
  };

  const handleCancelPendingInvite = async (memberId: string, name: string) => {
    if (!detail) return;
    try {
      await api.delete(`/groups/${detail.id}/members/${memberId}`);
      showToast(`Đã hủy lời mời gửi cho ${name}`);
      await Promise.all([loadGroups(detail.id, true), loadDetail(detail.id, true)]);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleCopyZaloSummary = () => {
    if (!detail) return;
    const lines = [
      `🍡 TỔNG KẾT CHIA BILL: ${detail.name.toUpperCase()}`,
      `💰 Tổng chi tiêu nhóm: ${formatCurrency(detail.totalSpent, currency)} (${detail.expenses.length} khoản chi)`,
      '',
      '📊 Cân đối từng thành viên:',
      ...detail.members.map((m) => {
        const sign = m.netBalance > 0 ? `+${formatCurrency(m.netBalance, currency)} (nhận lại)` : m.netBalance < 0 ? `${formatCurrency(m.netBalance, currency)} (cần trả)` : '0đ (đã xong)';
        return `• ${m.name}: Đã trả ${formatCurrency(m.totalPaid, currency)} | Phần chia ${formatCurrency(m.totalShare, currency)} → ${sign}`;
      }),
      '',
      detail.suggestedTransfers.length === 0
        ? '✅ Nhóm đã thanh toán xong toàn bộ!'
        : '💸 Gợi ý chuyển khoản tối ưu:',
      ...detail.suggestedTransfers.map(
        (t, idx) =>
          `${idx + 1}. ${t.fromName} ➔ ${t.toName}: ${formatCurrency(t.amount, currency)}${
            t.toBankId && t.toBankAccountNo ? ` (${t.toBankId} - ${t.toBankAccountNo})` : ''
          }`
      ),
      '',
      '— Tạo bởi Mochi Money 🍡',
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    showToast('Đã sao chép bảng tổng kết! Bạn có thể dán thẳng vào nhóm Zalo/Messenger.');
  };

  const handleDeleteGroup = async () => {
    if (!deletingGroupId) return;
    try {
      await api.delete(`/groups/${deletingGroupId}`);
      showToast('Đã xóa nhóm chia bill');
      setDeletingGroupId(null);
      await loadGroups();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDeleteExpense = async () => {
    if (!detail || !deletingExpenseId) return;
    try {
      await api.delete(`/groups/${detail.id}/expenses/${deletingExpenseId}`);
      showToast('Đã xóa khoản chi và tính lại số dư nhóm');
      setDeletingExpenseId(null);
      await Promise.all([loadGroups(detail.id), loadDetail(detail.id)]);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const liveEqualPerPerson =
    expForm.splitMethod === 'EQUAL' && expForm.participantIds.length > 0 && Number(expForm.totalAmount) > 0
      ? Math.round(Number(expForm.totalAmount) / expForm.participantIds.length)
      : 0;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h2 style={{ margin: 0, fontWeight: 800 }}>Chia bill nhóm bạn bè</h2>
          <span style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.92rem' }}>
            Chia tiền đi ăn, du lịch, ở ghép rõ ràng — tự tính ít lượt chuyển khoản nhất & tạo mã VietQR
          </span>
        </div>
        <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => setCreateGroupOpen(true)}>
          Tạo nhóm mới
        </Button>
      </div>

      {/* Overview KPI */}
      <div className={styles.kpiGrid}>
        <StatCard
          label="Nhóm đang quản lý"
          value={`${overview.groupCount} nhóm`}
          subtitle="Đi ăn, du lịch & sinh hoạt chung"
          icon={<Users size={20} />}
          tintBg="var(--mochi-lavender-soft)"
          tintColor="var(--mochi-lavender)"
        />
        <StatCard
          label="Bạn bè cần trả cho bạn"
          value={formatCurrency(overview.totalYouAreOwed, currency)}
          subtitle="Tổng tiền bạn đang ứng trước"
          icon={<ArrowDownLeft size={20} />}
          tintBg="var(--mochi-mint-soft)"
          tintColor="var(--mochi-mint)"
        />
        <StatCard
          label="Bạn cần trả lại nhóm"
          value={formatCurrency(overview.totalYouOwe, currency)}
          subtitle="Tổng tiền bạn đang nợ các nhóm"
          icon={<ArrowUpRight size={20} />}
          tintBg="var(--mochi-danger-soft)"
          tintColor="var(--mochi-danger)"
        />
      </div>

      {/* Pending Group Invitations for Current User */}
      {pendingInvites.length > 0 && (
        <div className={styles.pendingCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <UserPlus size={18} color="#7C5CE6" />
              Lời mời tham gia nhóm đang chờ bạn xác nhận ({pendingInvites.length})
            </strong>
            <Chip label="Bạn cần đồng ý trước khi vào nhóm" size="small" color="secondary" variant="outlined" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {pendingInvites.map((inv) => (
              <div key={inv.memberId} className={styles.proofRow}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 13,
                      background: `${inv.groupColor}33`,
                      color: inv.groupColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <CategoryIcon name={inv.groupIcon} size={20} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: '0.98rem' }}>{inv.groupName}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-secondary)', marginTop: 2 }}>
                      <strong>{inv.invitedByName}</strong> mời bạn tham gia • {inv.acceptedMemberCount} thành viên •{' '}
                      {inv.expenseCount} khoản chi
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--mochi-text-muted)', marginTop: 2 }}>
                      Gửi lúc {formatDateVN(inv.invitedAt, 'DD/MM/YYYY HH:mm')}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    size="small"
                    variant="contained"
                    color="success"
                    disabled={respondingInviteGroupId === inv.groupId}
                    startIcon={<Check size={15} />}
                    onClick={() => handleRespondInvite(inv.groupId, 'ACCEPT')}
                  >
                    Đồng ý vào nhóm
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    disabled={respondingInviteGroupId === inv.groupId}
                    startIcon={<XCircle size={15} />}
                    onClick={() => handleRespondInvite(inv.groupId, 'DECLINE')}
                  >
                    Từ chối
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState cards={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadGroups()} />
      ) : groups.length === 0 ? (
        <EmptyState
          title="Chưa có nhóm chia bill nào"
          description="Tạo nhóm đi ăn lẩu, cà phê hoặc du lịch cùng hội bạn để Mochi chia tiền chuẩn từng đồng và tạo mã VietQR nhé!"
          actionLabel="Tạo nhóm chia bill đầu tiên"
          onAction={() => setCreateGroupOpen(true)}
          mood="waving"
        />
      ) : (
        <div className={styles.layoutGrid}>
          {/* Left: Groups List */}
          <div className={styles.groupList}>
            {groups.map((g) => (
              <div
                key={g.id}
                className={`${styles.groupCard} ${selectedId === g.id ? styles.active : ''}`}
                style={{ borderLeftColor: g.color }}
                onClick={() => setSelectedId(g.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        background: `${g.color}33`,
                        color: g.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <CategoryIcon name={g.icon} size={18} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {g.name}
                      </strong>
                      <span style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)' }}>
                        {g.memberCount} thành viên • {g.expenseCount} khoản chi
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                    {!g.isGroupOwner && <Chip label="Được mời" size="small" color="secondary" variant="outlined" />}
                    {(g.pendingProofCount ?? 0) > 0 && (
                      <Chip
                        icon={<Clock size={12} />}
                        label={`${g.pendingProofCount} chờ duyệt`}
                        size="small"
                        color="warning"
                      />
                    )}
                    {g.isSettled && <Chip label="Đã xong" size="small" color="success" />}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700 }}>
                  <span style={{ color: 'var(--mochi-text-secondary)' }}>
                    Tổng: {formatCurrency(g.totalSpent, currency)}
                  </span>
                  <span
                    style={{
                      color:
                        g.ownerBalance > 0
                          ? 'var(--mochi-mint)'
                          : g.ownerBalance < 0
                          ? 'var(--mochi-danger)'
                          : 'var(--mochi-text-muted)',
                    }}
                  >
                    {g.ownerBalance > 0
                      ? `+${formatCurrency(g.ownerBalance, currency)}`
                      : g.ownerBalance < 0
                      ? formatCurrency(g.ownerBalance, currency)
                      : 'Cân bằng'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Right: Group Detail */}
          <div className={styles.detailCol}>
            {detailLoading && !detail ? (
              <LoadingState cards={2} />
            ) : detail ? (
              <>
                {/* Group Header Banner */}
                <div className={styles.card}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <MochiMascot mood={detail.isSettled ? 'celebrating' : 'waving'} size={62} animate={true} />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <h3 style={{ margin: 0, fontSize: '1.28rem', fontWeight: 800 }}>{detail.name}</h3>
                          {detail.isSettled && (
                            <Chip icon={<CheckCircle2 size={14} />} label="Đã chốt sổ 100%" color="success" size="small" />
                          )}
                        </div>
                        <div style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.9rem', marginTop: 4 }}>
                          Tổng chi nhóm: <strong>{formatCurrency(detail.totalSpent, currency)}</strong> •{' '}
                          {detail.members.length} thành viên
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<UserPlus size={15} />}
                        onClick={() => openMemberModal()}
                      >
                        Mời bạn dùng app
                      </Button>
                      <Button variant="outlined" size="small" startIcon={<Share2 size={15} />} onClick={handleCopyZaloSummary}>
                        Copy gửi Zalo
                      </Button>
                      <Button variant="contained" size="small" startIcon={<Plus size={16} />} onClick={openAddExpense}>
                        Thêm khoản chi
                      </Button>
                      {detail.isGroupOwner && (
                        <Tooltip title="Xóa nhóm">
                          <IconButton size="small" color="error" onClick={() => setDeletingGroupId(detail.id)}>
                            <Trash2 size={17} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                </div>

                {/* Pending Payment Proofs Banner */}
                {detail.settlements.some((s) => s.status === 'PENDING') && (
                  <div className={styles.pendingCard}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <strong style={{ fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Clock size={18} color="#D97706" />
                        Chuyển khoản đang chờ xác nhận ({detail.settlements.filter((s) => s.status === 'PENDING').length})
                      </strong>
                      <Chip label="Kiểm tra ảnh bill trước khi xác nhận" size="small" color="warning" variant="outlined" />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {detail.settlements
                        .filter((s) => s.status === 'PENDING')
                        .map((st) => {
                          const imgSrc = resolveAssetUrl(st.proofImageUrl);
                          return (
                            <div key={st.id} className={styles.proofRow}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
                                {imgSrc ? (
                                  <button
                                    type="button"
                                    className={styles.proofThumbBtn}
                                    title="Bấm xem ảnh bill chuyển khoản"
                                    onClick={() =>
                                      setPreviewProof({
                                        imageUrl: imgSrc,
                                        title: `${st.fromMember.name} ➔ ${st.toMember.name} (${formatCurrency(st.amount, currency)})`,
                                        subtitle: `${formatDateVN(st.settledAt, 'DD/MM/YYYY HH:mm')}${st.note ? ` • ${st.note}` : ''}`,
                                        settlement: st,
                                      })
                                    }
                                  >
                                    <img src={imgSrc} alt="Ảnh chuyển khoản" />
                                  </button>
                                ) : (
                                  <div
                                    style={{
                                      width: 52,
                                      height: 52,
                                      borderRadius: 12,
                                      background: 'var(--mochi-lavender-soft)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <Receipt size={22} color="var(--mochi-lavender)" />
                                  </div>
                                )}

                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <strong>{st.fromMember.name}</strong>
                                    <ArrowRight size={14} color="var(--mochi-pink)" />
                                    <strong>{st.toMember.name}</strong>
                                    <Chip
                                      label={formatCurrency(st.amount, currency)}
                                      size="small"
                                      color="warning"
                                      sx={{ fontWeight: 800 }}
                                    />
                                  </div>
                                  <div style={{ fontSize: '0.8rem', color: 'var(--mochi-text-secondary)', marginTop: 3 }}>
                                    {formatDateVN(st.settledAt, 'DD/MM/YYYY HH:mm')}
                                    {st.note ? ` • ${st.note}` : ''}
                                  </div>
                                  {imgSrc && (
                                    <Button
                                      size="small"
                                      startIcon={<Eye size={13} />}
                                      sx={{ mt: 0.4, px: 0.8, py: 0.1, fontSize: '0.76rem' }}
                                      onClick={() =>
                                        setPreviewProof({
                                          imageUrl: imgSrc,
                                          title: `${st.fromMember.name} ➔ ${st.toMember.name} (${formatCurrency(st.amount, currency)})`,
                                          subtitle: `${formatDateVN(st.settledAt, 'DD/MM/YYYY HH:mm')}${st.note ? ` • ${st.note}` : ''}`,
                                          settlement: st,
                                        })
                                      }
                                    >
                                      Xem ảnh chụp bill
                                    </Button>
                                  )}
                                </div>
                              </div>

                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                {st.canReview ? (
                                  <>
                                    <Button
                                      size="small"
                                      variant="contained"
                                      color="success"
                                      disabled={reviewingId === st.id}
                                      startIcon={<Check size={15} />}
                                      onClick={() => handleReviewSettlement(st.id, 'CONFIRM')}
                                    >
                                      Đã nhận tiền
                                    </Button>
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      color="error"
                                      disabled={reviewingId === st.id}
                                      startIcon={<XCircle size={15} />}
                                      onClick={() => {
                                        setRejectingSettlement(st);
                                        setRejectReason('');
                                      }}
                                    >
                                      Chưa nhận
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Chip
                                      icon={<Clock size={13} />}
                                      label={`Chờ ${st.toMember.name} xác nhận`}
                                      size="small"
                                      color="warning"
                                      variant="outlined"
                                    />
                                    {st.canUndo && (
                                      <Tooltip title="Hủy gửi xác nhận này">
                                        <IconButton size="small" color="error" onClick={() => handleUndoSettlement(st.id)}>
                                          <Undo2 size={15} />
                                        </IconButton>
                                      </Tooltip>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Suggested Optimal Transfers */}
                <div className={styles.card}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong style={{ fontSize: '1.04rem' }}>
                      Gợi ý chuyển khoản tối ưu ({detail.suggestedTransfers.length} lượt)
                    </strong>
                    <Chip label="Thuật toán ít giao dịch nhất" size="small" variant="outlined" />
                  </div>

                  {detail.suggestedTransfers.length === 0 ? (
                    <Alert severity="success" sx={{ borderRadius: '14px', fontWeight: 700 }}>
                      {detail.expenses.length === 0
                        ? 'Nhóm chưa có khoản chi nào. Nhấn "+ Thêm khoản chi" để bắt đầu chia bill nhé!'
                        : 'Tuyệt vời! Mọi thành viên trong nhóm đã thanh toán cân bằng 100%.'}
                    </Alert>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {detail.suggestedTransfers.map((t, idx) => {
                        const isPayer =
                          t.isPayer ??
                          Boolean(
                            (t.fromLinkedUserId && t.fromLinkedUserId === user?.id) ||
                              (detail.currentUserMemberId && t.fromMemberId === detail.currentUserMemberId)
                          );
                        const isReceiver =
                          t.isReceiver ??
                          Boolean(
                            (t.toLinkedUserId && t.toLinkedUserId === user?.id) ||
                              (detail.currentUserMemberId && t.toMemberId === detail.currentUserMemberId)
                          );
                        const canConfirmDirect =
                          t.canConfirmDirect ??
                          Boolean(isReceiver || (!t.fromLinkedUserId && !t.toLinkedUserId && detail.isGroupOwner));
                        const transferWithPerms: SuggestedTransfer = {
                          ...t,
                          isPayer,
                          isReceiver,
                          canPay: isPayer,
                          canConfirmDirect,
                          canAct: isPayer || canConfirmDirect,
                        };
                        const isReceiverAppUser = Boolean(t.toLinkedUserId && t.toLinkedUserId !== user?.id);
                        return (
                          <div
                            key={`${t.fromMemberId}-${t.toMemberId}-${idx}`}
                            className={styles.transferRow}
                            style={
                              isPayer
                                ? { borderColor: 'var(--mochi-pink)', background: 'var(--mochi-pink-soft)' }
                                : undefined
                            }
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <strong>{t.fromName}</strong>
                              <ArrowRight size={16} color="var(--mochi-pink)" />
                              <strong>{t.toName}</strong>
                              <Chip
                                label={formatCurrency(t.amount, currency)}
                                color="primary"
                                size="small"
                                sx={{ fontWeight: 800 }}
                              />
                              {isPayer && (
                                <Chip label="Khoản bạn cần trả" size="small" color="secondary" variant="outlined" />
                              )}
                              {isReceiver && (
                                <Chip label="Bạn sẽ nhận" size="small" color="success" variant="outlined" />
                              )}
                              {t.hasPendingProof && (
                                <Chip
                                  icon={<Clock size={12} />}
                                  label="Đã gửi bill • Chờ duyệt"
                                  size="small"
                                  color="warning"
                                />
                              )}
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                              {isPayer ? (
                                <>
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<QrCode size={15} />}
                                    onClick={() => setQrTransfer(transferWithPerms)}
                                  >
                                    VietQR
                                  </Button>
                                  <Button
                                    size="small"
                                    variant="contained"
                                    color={isReceiverAppUser ? 'primary' : 'success'}
                                    startIcon={<ImagePlus size={15} />}
                                    disabled={Boolean(t.hasPendingProof)}
                                    onClick={() => openProofModal(transferWithPerms)}
                                  >
                                    {t.hasPendingProof
                                      ? 'Đã gửi bill'
                                      : isReceiverAppUser
                                      ? 'Thanh toán / Gửi ảnh CK'
                                      : 'Thanh toán ngay'}
                                  </Button>
                                </>
                              ) : canConfirmDirect ? (
                                t.hasPendingProof ? (
                                  <Chip
                                    icon={<Clock size={13} />}
                                    label="Hãy duyệt ảnh bill ở khung trên"
                                    size="small"
                                    color="warning"
                                  />
                                ) : (
                                  <Button
                                    size="small"
                                    variant="contained"
                                    color="success"
                                    startIcon={<CheckCircle2 size={15} />}
                                    onClick={() => openProofModal(transferWithPerms)}
                                  >
                                    Xác nhận đã nhận
                                  </Button>
                                )
                              ) : (
                                <Chip
                                  icon={<Clock size={13} />}
                                  label={`Chờ ${t.fromName} thanh toán`}
                                  size="small"
                                  variant="outlined"
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Tabs: Expenses | Members | Settlements */}
                <div className={styles.card}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <Tabs value={detailTab} onChange={(_, v) => setDetailTab(v)}>
                      <Tab label={`Khoản chi (${detail.expenses.length})`} />
                      <Tab label={`Thành viên (${detail.members.length})`} />
                      <Tab label={`Đã thanh toán (${detail.settlements.length})`} />
                    </Tabs>
                    {detailTab === 1 && (
                      <Button size="small" startIcon={<UserPlus size={15} />} onClick={() => openMemberModal()}>
                        Thêm bạn
                      </Button>
                    )}
                  </div>

                  {/* TAB 0: Expenses */}
                  {detailTab === 0 && (
                    detail.expenses.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--mochi-text-muted)' }}>
                        Chưa có hóa đơn nào trong nhóm này.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {detail.expenses.map((exp) => (
                          <div key={exp.id} className={styles.expenseRow}>
                            <div style={{ flex: 1, minWidth: 220 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <Receipt size={16} color="var(--mochi-pink)" />
                                <strong style={{ fontSize: '0.98rem' }}>{exp.title}</strong>
                                <Chip
                                  size="small"
                                  label={
                                    exp.splitMethod === 'EQUAL'
                                      ? 'Chia đều'
                                      : exp.splitMethod === 'EXACT'
                                      ? 'Theo số tiền'
                                      : 'Theo %'
                                  }
                                />
                              </div>
                              <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-muted)', marginTop: 4 }}>
                                <strong>{exp.paidBy.name}</strong> đã trả trước • {formatDateVN(exp.expenseDate)}
                                {exp.note ? ` • ${exp.note}` : ''}
                              </div>
                              <div className={styles.shareChipRow}>
                                {exp.shares.map((s) => (
                                  <Chip
                                    key={s.id}
                                    size="small"
                                    variant="outlined"
                                    label={`${s.member.name}: ${formatCurrency(s.shareAmount, currency)}`}
                                    sx={{ fontSize: '0.75rem' }}
                                  />
                                ))}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <strong style={{ fontSize: '1.05rem', color: 'var(--mochi-pink)' }}>
                                {formatCurrency(exp.totalAmount, currency)}
                              </strong>
                              <IconButton size="small" color="error" onClick={() => setDeletingExpenseId(exp.id)}>
                                <Trash2 size={16} />
                              </IconButton>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {/* TAB 1: Members */}
                  {detailTab === 1 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div className={styles.memberGrid}>
                        {detail.members.map((m) => {
                          const isMe = m.id === detail.currentUserMemberId;
                          const canEditMember = detail.isGroupOwner || isMe;
                          return (
                            <div key={m.id} className={styles.memberCard}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                  <Avatar
                                    src={resolveAssetUrl(m.linkedUser?.avatarUrl)}
                                    sx={{ width: 36, height: 36, bgcolor: m.avatarColor, fontWeight: 800, fontSize: '0.88rem' }}
                                  >
                                    {m.name[0]?.toUpperCase()}
                                  </Avatar>
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                      <strong>{m.name}</strong>
                                      {m.linkedUser?.isVip && <VipBadge size="xs" label="PRO VIP" />}
                                      {m.linkedUser && (
                                        <Chip
                                          icon={<Smartphone size={11} />}
                                          label="Dùng app"
                                          size="small"
                                          color="success"
                                          variant="outlined"
                                          sx={{ height: 20, fontSize: '0.7rem' }}
                                        />
                                      )}
                                    </div>
                                    {m.linkedUser?.email && (
                                      <div style={{ fontSize: '0.74rem', color: 'var(--mochi-text-muted)', wordBreak: 'break-all' }}>
                                        {m.linkedUser.email}
                                      </div>
                                    )}
                                    {m.bankId && m.bankAccountNo && (
                                      <div style={{ fontSize: '0.75rem', color: 'var(--mochi-text-secondary)', marginTop: 2 }}>
                                        {m.bankId} • {m.bankAccountNo}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {canEditMember && (
                                  <Tooltip title="Sửa thông tin / Liên kết app / VietQR">
                                    <IconButton size="small" onClick={() => openMemberModal(m)}>
                                      <Edit2 size={15} />
                                    </IconButton>
                                  </Tooltip>
                                )}
                              </div>

                              <div style={{ fontSize: '0.83rem', color: 'var(--mochi-text-secondary)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                                <span>Đã ứng: {formatCurrency(m.totalPaid, currency)}</span>
                                <span>Phần chia: {formatCurrency(m.totalShare, currency)}</span>
                              </div>
                              {((m.settlementsSent ?? 0) > 0 || (m.settlementsReceived ?? 0) > 0) && (
                                <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                                  {(m.settlementsSent ?? 0) > 0 && (
                                    <span>Đã trả nợ: {formatCurrency(m.settlementsSent ?? 0, currency)}</span>
                                  )}
                                  {(m.settlementsReceived ?? 0) > 0 && (
                                    <span>Đã nhận lại: {formatCurrency(m.settlementsReceived ?? 0, currency)}</span>
                                  )}
                                </div>
                              )}
                              <div
                                style={{
                                  fontWeight: 800,
                                  fontSize: '0.92rem',
                                  color:
                                    m.netBalance > 0
                                      ? 'var(--mochi-mint)'
                                      : m.netBalance < 0
                                      ? 'var(--mochi-danger)'
                                      : 'var(--mochi-text-muted)',
                                }}
                              >
                                {m.netBalance > 0
                                  ? `Được nhận lại: +${formatCurrency(m.netBalance, currency)}`
                                  : m.netBalance < 0
                                  ? `Cần trả thêm: ${formatCurrency(m.netBalance, currency)}`
                                  : 'Đã cân bằng (0đ)'}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {detail.pendingInvites && detail.pendingInvites.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <strong style={{ fontSize: '0.9rem', color: 'var(--mochi-text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Clock size={15} color="#D97706" />
                            Lời mời đang chờ bạn bè đồng ý ({detail.pendingInvites.length})
                          </strong>
                          <div className={styles.memberGrid}>
                            {detail.pendingInvites.map((pm) => (
                              <div
                                key={pm.id}
                                className={styles.memberCard}
                                style={{ borderStyle: 'dashed', opacity: 0.9 }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                    <Avatar
                                      src={resolveAssetUrl(pm.linkedUser?.avatarUrl)}
                                      sx={{ width: 34, height: 34, bgcolor: pm.avatarColor, fontWeight: 800, fontSize: '0.86rem' }}
                                    >
                                      {pm.name[0]?.toUpperCase()}
                                    </Avatar>
                                    <div style={{ minWidth: 0 }}>
                                      <strong>{pm.name}</strong>
                                      {pm.linkedUser?.email && (
                                        <div style={{ fontSize: '0.74rem', color: 'var(--mochi-text-muted)', wordBreak: 'break-all' }}>
                                          {pm.linkedUser.email}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  {detail.isGroupOwner && (
                                    <Tooltip title="Hủy lời mời">
                                      <IconButton
                                        size="small"
                                        color="error"
                                        onClick={() => handleCancelPendingInvite(pm.id, pm.name)}
                                      >
                                        <Trash2 size={15} />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                </div>
                                <Chip
                                  icon={<Clock size={12} />}
                                  label="Chờ bạn ấy đồng ý vào nhóm"
                                  size="small"
                                  color="warning"
                                  variant="outlined"
                                  sx={{ alignSelf: 'flex-start' }}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: Settlements */}
                  {detailTab === 2 && (
                    detail.settlements.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--mochi-text-muted)' }}>
                        Chưa có lượt thanh toán trả nợ nào được ghi nhận.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {detail.settlements.map((st) => {
                          const imgSrc = resolveAssetUrl(st.proofImageUrl);
                          const statusChip =
                            st.status === 'CONFIRMED'
                              ? { label: 'Đã xác nhận', color: 'success' as const }
                              : st.status === 'PENDING'
                              ? { label: 'Chờ xác nhận', color: 'warning' as const }
                              : { label: 'Đã từ chối', color: 'error' as const };
                          const canUndo = Boolean(st.canUndo);

                          return (
                            <div key={st.id} className={styles.transferRow}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
                                {imgSrc && (
                                  <button
                                    type="button"
                                    className={styles.proofThumbBtn}
                                    title="Bấm phóng to ảnh bill"
                                    onClick={() =>
                                      setPreviewProof({
                                        imageUrl: imgSrc,
                                        title: `${st.fromMember.name} ➔ ${st.toMember.name} (${formatCurrency(st.amount, currency)})`,
                                        subtitle: `${formatDateVN(st.settledAt, 'DD/MM/YYYY HH:mm')}${st.note ? ` • ${st.note}` : ''}`,
                                        settlement: st,
                                      })
                                    }
                                  >
                                    <img src={imgSrc} alt="Ảnh bill chuyển khoản" />
                                  </button>
                                )}
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <strong>{st.fromMember.name}</strong> trả <strong>{st.toMember.name}</strong>
                                    <Chip label={formatCurrency(st.amount, currency)} color={statusChip.color} size="small" />
                                    <Chip label={statusChip.label} color={statusChip.color} variant="outlined" size="small" />
                                  </div>
                                  <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)', marginTop: 4 }}>
                                    {formatDateVN(st.settledAt, 'DD/MM/YYYY HH:mm')}
                                    {st.note ? ` • ${st.note}` : ''}
                                  </div>
                                  {imgSrc && (
                                    <Button
                                      size="small"
                                      startIcon={<Eye size={13} />}
                                      sx={{ mt: 0.3, px: 0.6, py: 0, fontSize: '0.75rem' }}
                                      onClick={() =>
                                        setPreviewProof({
                                          imageUrl: imgSrc,
                                          title: `${st.fromMember.name} ➔ ${st.toMember.name} (${formatCurrency(st.amount, currency)})`,
                                          subtitle: `${formatDateVN(st.settledAt, 'DD/MM/YYYY HH:mm')}${st.note ? ` • ${st.note}` : ''}`,
                                          settlement: st,
                                        })
                                      }
                                    >
                                      Xem ảnh bill
                                    </Button>
                                  )}
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                {st.canReview && (
                                  <>
                                    <Button
                                      size="small"
                                      variant="contained"
                                      color="success"
                                      disabled={reviewingId === st.id}
                                      onClick={() => handleReviewSettlement(st.id, 'CONFIRM')}
                                    >
                                      Xác nhận
                                    </Button>
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      color="error"
                                      disabled={reviewingId === st.id}
                                      onClick={() => {
                                        setRejectingSettlement(st);
                                        setRejectReason('');
                                      }}
                                    >
                                      Từ chối
                                    </Button>
                                  </>
                                )}
                                {canUndo && (
                                  <Tooltip title="Hoàn tác">
                                    <IconButton size="small" color="error" onClick={() => handleUndoSettlement(st.id)}>
                                      <Undo2 size={16} />
                                    </IconButton>
                                  </Tooltip>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      <Dialog open={createGroupOpen} onClose={() => setCreateGroupOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleCreateGroup}>
          <DialogTitle sx={{ fontWeight: 800 }}>Tạo nhóm chia bill mới</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {GROUP_PRESETS.map((p) => (
                <Chip
                  key={p.name}
                  label={p.name}
                  clickable
                  onClick={() => setNewGroupForm({ ...newGroupForm, name: p.name, icon: p.icon, color: p.color })}
                />
              ))}
            </div>
            <TextField
              label="Tên nhóm / Chuyến đi"
              placeholder="VD: Lẩu cuối tuần, Du lịch Phú Quốc..."
              value={newGroupForm.name}
              onChange={(e) => setNewGroupForm({ ...newGroupForm, name: e.target.value })}
              required
              fullWidth
            />
            <TextField
              label="Mô tả ngắn (tùy chọn)"
              value={newGroupForm.description}
              onChange={(e) => setNewGroupForm({ ...newGroupForm, description: e.target.value })}
              fullWidth
            />
            <div className={styles.userSearchBox}>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Smartphone size={15} color="var(--mochi-pink)" />
                Mời bạn cùng dùng Mochi Money (nhận thông báo & gửi ảnh bill qua app)
              </div>
              <TextField
                size="small"
                placeholder="Tìm theo email hoặc họ tên bạn bè trên app..."
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                InputProps={{ startAdornment: <Search size={15} style={{ marginRight: 6, opacity: 0.6 }} /> }}
                fullWidth
              />
              {createInvitedUsers.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {createInvitedUsers.map((u) => (
                    <Chip
                      key={u.id}
                      color="secondary"
                      size="small"
                      label={`${u.fullName} (${u.email})`}
                      onDelete={() => setCreateInvitedUsers((prev) => prev.filter((x) => x.id !== u.id))}
                    />
                  ))}
                </div>
              )}
              {userSearchQuery.trim().length >= 2 && (
                <div className={styles.userSearchList}>
                  {searchingUsers ? (
                    <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>Đang tìm tài khoản...</span>
                  ) : userSearchResults.length === 0 ? (
                    <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
                      Không tìm thấy tài khoản nào khớp "{userSearchQuery}".
                    </span>
                  ) : (
                    userSearchResults.map((u) => {
                      const added = createInvitedUsers.some((x) => x.id === u.id);
                      return (
                        <div
                          key={u.id}
                          className={styles.userSearchItem}
                          onClick={() => {
                            if (!added) {
                              setCreateInvitedUsers((prev) => [...prev, u]);
                              setUserSearchQuery('');
                              setUserSearchResults([]);
                            }
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <Avatar src={resolveAssetUrl(u.avatarUrl)} sx={{ width: 28, height: 28, fontSize: '0.8rem' }}>
                              {u.fullName[0]?.toUpperCase()}
                            </Avatar>
                            <div style={{ minWidth: 0 }}>
                              <strong style={{ display: 'block', fontSize: '0.85rem' }}>{u.fullName}</strong>
                              <span style={{ fontSize: '0.75rem', color: 'var(--mochi-text-muted)' }}>{u.email}</span>
                            </div>
                          </div>
                          <Chip label={added ? 'Đã chọn' : '+ Mời'} size="small" color={added ? 'default' : 'primary'} />
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <TextField
              label="Hoặc nhập thêm bạn ngoài app (ngăn cách bằng dấu phẩy)"
              placeholder="VD: Minh Thư, Hoàng Nam"
              helperText="Mochi tự động thêm bạn làm trưởng nhóm."
              value={newGroupForm.friendsText}
              onChange={(e) => setNewGroupForm({ ...newGroupForm, friendsText: e.target.value })}
              multiline
              minRows={2}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setCreateGroupOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Tạo nhóm
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Add Group Expense Modal */}
      <Dialog open={expenseModalOpen} onClose={() => setExpenseModalOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleAddExpense}>
          <DialogTitle
            sx={{
              fontWeight: 800,
              pb: 1,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 1,
            }}
          >
            <span>Thêm khoản chi nhóm</span>
            <Chip
              size="small"
              icon={isPro ? <Crown size={13} /> : <Sparkles size={13} />}
              color={isPro ? 'secondary' : 'default'}
              label={
                isPro
                  ? 'Mochi Pro • AI Không giới hạn'
                  : aiMonthlyLimit
                  ? `Còn ${aiRemaining ?? 0}/${aiMonthlyLimit} lượt AI`
                  : 'Mochi AI'
              }
              onClick={() => {
                setExpenseModalOpen(false);
                navigate('/pricing');
              }}
              clickable
            />
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '10px !important' }}>
            {/* AI Smart Capture Box */}
            <div
              style={{
                padding: 14,
                borderRadius: 16,
                background: 'linear-gradient(135deg, var(--mochi-pink-soft) 0%, var(--mochi-lavender-soft) 100%)',
                border: '1px solid var(--mochi-border-hover)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Wand2 size={15} color="var(--mochi-pink)" />
                  Nhập siêu tốc với Mochi AI
                </strong>
                <Button
                  component="label"
                  size="small"
                  variant="outlined"
                  startIcon={<Camera size={14} />}
                  disabled={ocrScanning || aiParsing}
                  sx={{ bgcolor: 'var(--mochi-surface)', py: 0.4 }}
                >
                  {ocrScanning ? 'Đang quét bill...' : 'Quét hóa đơn OCR'}
                  <input type="file" accept="image/*" hidden onChange={handleAiScanGroupReceipt} />
                </Button>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <TextField
                  size="small"
                  placeholder='VD: "Lẩu Haidilao 840k Minh Thư trả chia đều cả nhóm" hoặc "Cà phê 180k tôi trả"'
                  value={aiGroupInput}
                  onChange={(e) => setAiGroupInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAiParseGroupExpense();
                    }
                  }}
                  fullWidth
                />
                <Button
                  variant="contained"
                  size="small"
                  disabled={aiParsing || !aiGroupInput.trim()}
                  onClick={() => handleAiParseGroupExpense()}
                  sx={{ whiteSpace: 'nowrap', px: 2 }}
                >
                  {aiParsing ? 'Đang tách...' : 'Tách AI'}
                </Button>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(() => {
                  const friendName =
                    detail?.members.find((m) => !m.isOwner)?.name || 'Minh Thư';
                  return [
                    `Lẩu nướng 600k tôi trả chia đều`,
                    `Cà phê 180k ${friendName} trả`,
                    `Homestay 1.2tr chia đều hôm qua`,
                  ];
                })().map((sample) => (
                  <Chip
                    key={sample}
                    label={sample}
                    size="small"
                    onClick={() => {
                      setAiGroupInput(sample);
                      handleAiParseGroupExpense(sample);
                    }}
                    clickable
                    sx={{ bgcolor: 'var(--mochi-surface)', fontSize: '0.74rem' }}
                  />
                ))}
              </div>
            </div>

            {paywallMsg && (
              <Alert
                severity="warning"
                sx={{ borderRadius: '14px' }}
                action={
                  <Button
                    color="inherit"
                    size="small"
                    variant="outlined"
                    onClick={() => {
                      setExpenseModalOpen(false);
                      navigate('/pricing');
                    }}
                  >
                    Nâng cấp Pro
                  </Button>
                }
              >
                {paywallMsg}
              </Alert>
            )}

            <TextField
              label="Tên khoản chi / Hóa đơn"
              placeholder="VD: Lẩu Haidilao, Tiền Homestay, Mua đồ nướng..."
              value={expForm.title}
              onChange={(e) => setExpForm({ ...expForm, title: e.target.value })}
              required
              fullWidth
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField
                label="Tổng số tiền (VND)"
                type="number"
                value={expForm.totalAmount}
                onChange={(e) => setExpForm({ ...expForm, totalAmount: e.target.value })}
                required
                fullWidth
              />
              <TextField
                label="Ngày chi"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={expForm.expenseDate}
                onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                required
                fullWidth
              />
            </div>

            <FormControl fullWidth required>
              <InputLabel>Ai đã trả tiền hóa đơn này?</InputLabel>
              <Select
                label="Ai đã trả tiền hóa đơn này?"
                value={expForm.paidByMemberId}
                onChange={(e) => setExpForm({ ...expForm, paidByMemberId: e.target.value })}
              >
                {detail?.members.map((m) => (
                  <MenuItem key={m.id} value={m.id}>
                    {m.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: 6 }}>Cách chia tiền:</div>
              <ToggleButtonGroup
                value={expForm.splitMethod}
                exclusive
                fullWidth
                size="small"
                onChange={(_, v) => {
                  if (!v || !detail) return;
                  const ids = detail.members.map((m) => m.id);
                  const nextCustom =
                    v === 'EXACT'
                      ? buildEqualVndMap(Number(expForm.totalAmount || 0), ids)
                      : v === 'PERCENT'
                      ? buildEqualPercentMap(ids)
                      : expForm.customValues;
                  setExpForm({ ...expForm, splitMethod: v, customValues: nextCustom });
                }}
              >
                <ToggleButton value="EQUAL">Chia đều</ToggleButton>
                <ToggleButton value="EXACT">Theo số tiền</ToggleButton>
                <ToggleButton value="PERCENT">Theo phần trăm (%)</ToggleButton>
              </ToggleButtonGroup>
            </div>

            {expForm.splitMethod === 'EQUAL' && detail && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: '0.83rem', color: 'var(--mochi-text-secondary)' }}>
                  Chọn người tham gia chia đều
                  {liveEqualPerPerson > 0 ? ` (~${formatCurrency(liveEqualPerPerson, currency)}/người)` : ''}:
                </div>
                {detail.members.map((m) => (
                  <FormControlLabel
                    key={m.id}
                    control={
                      <Checkbox
                        checked={expForm.participantIds.includes(m.id)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...expForm.participantIds, m.id]
                            : expForm.participantIds.filter((id) => id !== m.id);
                          setExpForm({ ...expForm, participantIds: next });
                        }}
                      />
                    }
                    label={m.name}
                  />
                ))}
              </div>
            )}

            {(expForm.splitMethod === 'EXACT' || expForm.splitMethod === 'PERCENT') && detail && (() => {
              const totalNum = Math.round(Number(expForm.totalAmount || 0));
              const ids = detail.members.map((m) => m.id);
              const enteredSum = detail.members.reduce(
                (acc, m) => acc + (Number(expForm.customValues[m.id] || 0) || 0),
                0
              );
              const isExact = expForm.splitMethod === 'EXACT';
              const target = isExact ? totalNum : 100;
              const diff = Math.round((target - enteredSum) * 100) / 100;
              const isMatched = isExact ? Math.abs(diff) === 0 && totalNum > 0 : Math.abs(diff) <= 0.1;

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 12,
                      background: isMatched ? 'rgba(72, 199, 155, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                    }}
                  >
                    <span>
                      {isExact
                        ? `Đã chia: ${formatCurrency(Math.round(enteredSum), currency)} / ${formatCurrency(totalNum, currency)}`
                        : `Tổng phần trăm: ${Math.round(enteredSum * 100) / 100}% / 100%`}
                      {!isMatched && target > 0 && (
                        <span style={{ color: 'var(--mochi-danger)', marginLeft: 6 }}>
                          ({diff > 0
                            ? `thiếu ${isExact ? formatCurrency(Math.round(diff), currency) : `${diff}%`}`
                            : `dư ${isExact ? formatCurrency(Math.round(Math.abs(diff)), currency) : `${Math.abs(diff)}%`}`})
                        </span>
                      )}
                    </span>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() =>
                        setExpForm({
                          ...expForm,
                          customValues: isExact ? buildEqualVndMap(totalNum, ids) : buildEqualPercentMap(ids),
                        })
                      }
                    >
                      Chia đều tự động
                    </Button>
                  </div>

                  {detail.members.map((m) => {
                    const rawVal = Number(expForm.customValues[m.id] || 0);
                    const pctVndPreview =
                      !isExact && totalNum > 0 && rawVal > 0 ? Math.round((totalNum * rawVal) / 100) : 0;
                    return (
                      <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '1fr 165px', gap: 10, alignItems: 'center' }}>
                        <div>
                          <strong>{m.name}</strong>
                          {!isExact && pctVndPreview > 0 && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--mochi-text-muted)' }}>
                              ≈ {formatCurrency(pctVndPreview, currency)}
                            </div>
                          )}
                        </div>
                        <TextField
                          size="small"
                          type="number"
                          inputProps={{ min: 0, step: isExact ? 1000 : 0.1 }}
                          label={isExact ? 'Số tiền (VND)' : 'Phần trăm (%)'}
                          value={expForm.customValues[m.id] ?? ''}
                          onChange={(e) =>
                            setExpForm({
                              ...expForm,
                              customValues: { ...expForm.customValues, [m.id]: e.target.value },
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <FormControlLabel
              control={
                <Switch
                  checked={expForm.syncToPersonal}
                  onChange={(e) => setExpForm({ ...expForm, syncToPersonal: e.target.checked })}
                />
              }
              label="Đồng bộ phần chi của bạn vào Giao dịch cá nhân"
            />

            {expForm.syncToPersonal && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <FormControl size="small" fullWidth>
                  <InputLabel>Ví cá nhân</InputLabel>
                  <Select
                    label="Ví cá nhân"
                    value={expForm.walletId}
                    onChange={(e) => setExpForm({ ...expForm, walletId: e.target.value })}
                  >
                    {wallets.map((w) => (
                      <MenuItem key={w.id} value={w.id}>
                        {w.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl size="small" fullWidth>
                  <InputLabel>Danh mục</InputLabel>
                  <Select
                    label="Danh mục"
                    value={expForm.categoryId}
                    onChange={(e) => setExpForm({ ...expForm, categoryId: e.target.value })}
                  >
                    {categories.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </div>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setExpenseModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu & Chia bill
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Member Add / Edit Bank / Link App User Modal */}
      <Dialog open={memberModalOpen} onClose={() => setMemberModalOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleSaveMember}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {editingMember ? 'Cập nhật thành viên & VietQR' : 'Thêm thành viên vào nhóm'}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            {!editingMember && (
              <ToggleButtonGroup
                value={memberAddMode}
                exclusive
                fullWidth
                size="small"
                onChange={(_, v) => {
                  if (v) {
                    setMemberAddMode(v);
                    setMemberForm((prev) => ({ ...prev, linkedUserId: '', linkedUserEmail: '' }));
                  }
                }}
              >
                <ToggleButton value="APP">
                  <Smartphone size={14} style={{ marginRight: 6 }} />
                  Bạn dùng app
                </ToggleButton>
                <ToggleButton value="MANUAL">
                  <UserPlus size={14} style={{ marginRight: 6 }} />
                  Ngoài app
                </ToggleButton>
              </ToggleButtonGroup>
            )}

            {((!editingMember && memberAddMode === 'APP') ||
              (editingMember && detail?.isGroupOwner && !editingMember.isOwner && !editingMember.linkedUserId)) && (
              <div className={styles.userSearchBox}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                  {editingMember
                    ? 'Liên kết thành viên này với tài khoản Mochi Money (tùy chọn)'
                    : 'Tìm tài khoản Mochi Money theo email hoặc tên'}
                </div>
                <TextField
                  size="small"
                  placeholder="Nhập email hoặc tên bạn bè..."
                  value={userSearchQuery}
                  onChange={(e) => {
                    setUserSearchQuery(e.target.value);
                    setMemberForm((prev) => ({ ...prev, linkedUserEmail: e.target.value, linkedUserId: '' }));
                  }}
                  InputProps={{ startAdornment: <Search size={15} style={{ marginRight: 6, opacity: 0.6 }} /> }}
                  fullWidth
                />
                {memberForm.linkedUserId && (
                  <Chip
                    color="success"
                    size="small"
                    label={`Đã chọn: ${memberForm.name} (${memberForm.linkedUserEmail})`}
                    onDelete={() =>
                      setMemberForm((prev) => ({ ...prev, linkedUserId: '', linkedUserEmail: '' }))
                    }
                  />
                )}
                {userSearchQuery.trim().length >= 2 && !memberForm.linkedUserId && (
                  <div className={styles.userSearchList}>
                    {searchingUsers ? (
                      <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>Đang tìm...</span>
                    ) : userSearchResults.length === 0 ? (
                      <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
                        Chưa thấy tài khoản khớp "{userSearchQuery}".
                      </span>
                    ) : (
                      userSearchResults.map((u) => (
                        <div
                          key={u.id}
                          className={styles.userSearchItem}
                          onClick={() => {
                            setMemberForm((prev) => ({
                              ...prev,
                              name: prev.name || u.fullName,
                              linkedUserId: u.id,
                              linkedUserEmail: u.email,
                            }));
                            setUserSearchQuery('');
                            setUserSearchResults([]);
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <Avatar src={resolveAssetUrl(u.avatarUrl)} sx={{ width: 28, height: 28, fontSize: '0.8rem' }}>
                              {u.fullName[0]?.toUpperCase()}
                            </Avatar>
                            <div style={{ minWidth: 0 }}>
                              <strong style={{ display: 'block', fontSize: '0.84rem' }}>{u.fullName}</strong>
                              <span style={{ fontSize: '0.74rem', color: 'var(--mochi-text-muted)' }}>{u.email}</span>
                            </div>
                          </div>
                          <Chip label="Chọn" size="small" color="primary" />
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            <TextField
              label="Tên hiển thị trong nhóm"
              placeholder={memberAddMode === 'APP' ? 'Tự điền theo tên tài khoản' : 'VD: Minh Thư'}
              value={memberForm.name}
              onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
              required={Boolean(editingMember) || memberAddMode === 'MANUAL'}
              fullWidth
            />
            <FormControl fullWidth size="small">
              <InputLabel>Ngân hàng nhận tiền (VietQR - tùy chọn)</InputLabel>
              <Select
                label="Ngân hàng nhận tiền (VietQR - tùy chọn)"
                value={memberForm.bankId}
                onChange={(e) => setMemberForm({ ...memberForm, bankId: e.target.value })}
              >
                <MenuItem value="">Chưa thiết lập</MenuItem>
                {POPULAR_BANKS.map((b) => (
                  <MenuItem key={b} value={b}>
                    {b}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Số tài khoản ngân hàng (tùy chọn)"
              placeholder="VD: 0123456789"
              value={memberForm.bankAccountNo}
              onChange={(e) => setMemberForm({ ...memberForm, bankAccountNo: e.target.value })}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setMemberModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              {editingMember ? 'Lưu thay đổi' : memberAddMode === 'APP' ? 'Mời vào nhóm' : 'Lưu thành viên'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* VietQR Transfer Modal */}
      <Dialog open={Boolean(qrTransfer)} onClose={() => setQrTransfer(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Mã VietQR thanh toán chia bill</DialogTitle>
        {qrTransfer && (
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center' }}>
            <div>
              <strong>{qrTransfer.fromName}</strong> chuyển cho <strong>{qrTransfer.toName}</strong>
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--mochi-pink)' }}>
              {formatCurrency(qrTransfer.amount, currency)}
            </div>

            {qrTransfer.qrUrl ? (
              <>
                <img
                  src={qrTransfer.qrUrl}
                  alt="VietQR chia bill"
                  style={{ width: 220, height: 220, borderRadius: 16, background: '#fff', padding: 6 }}
                />
                <div style={{ fontSize: '0.88rem', color: 'var(--mochi-text-secondary)' }}>
                  {qrTransfer.toBankId} • <strong>{qrTransfer.toBankAccountNo}</strong>{' '}
                  <IconButton
                    size="small"
                    onClick={() => {
                      navigator.clipboard.writeText(qrTransfer.toBankAccountNo || '');
                      showToast('Đã sao chép số tài khoản!');
                    }}
                  >
                    <Copy size={14} />
                  </IconButton>
                </div>
              </>
            ) : (
              <Alert severity="info" sx={{ borderRadius: '14px', textAlign: 'left' }}>
                <strong>{qrTransfer.toName}</strong> chưa có số tài khoản ngân hàng. Hãy vào tab{' '}
                <strong>Thành viên</strong> và bấm biểu tượng bút để thêm ngân hàng VietQR cho bạn ấy nhé!
              </Alert>
            )}
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 2.5, justifyContent: 'space-between' }}>
          <Button onClick={() => setQrTransfer(null)} color="inherit">
            Đóng
          </Button>
          {qrTransfer && qrTransfer.canAct && !qrTransfer.hasPendingProof && (
            <Button
              variant="contained"
              color={qrTransfer.isPayer ? 'primary' : 'success'}
              startIcon={qrTransfer.isPayer ? <ImagePlus size={16} /> : <CheckCircle2 size={16} />}
              onClick={() => openProofModal(qrTransfer)}
            >
              {qrTransfer.isPayer ? 'Gửi ảnh đã CK' : 'Xác nhận đã nhận'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Submit Transfer Proof Screenshot Modal */}
      <Dialog open={Boolean(proofTransfer)} onClose={() => !proofSubmitting && setProofTransfer(null)} maxWidth="xs" fullWidth>
        <form onSubmit={handleSubmitProofSettlement}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {proofTransfer?.isPayer
              ? 'Gửi xác nhận & ảnh chụp bill chuyển khoản'
              : 'Xác nhận đã nhận thanh toán'}
          </DialogTitle>
          {proofTransfer && (
            <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 14,
                  background: 'var(--mochi-pink-soft)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: '0.9rem' }}>
                  <strong>{proofTransfer.fromName}</strong> ➔ <strong>{proofTransfer.toName}</strong>
                </span>
                <strong style={{ fontSize: '1.1rem', color: 'var(--mochi-pink)' }}>
                  {formatCurrency(proofTransfer.amount, currency)}
                </strong>
              </div>

              {proofTransfer.toLinkedUserId && proofTransfer.toLinkedUserId !== user?.id && (
                <Alert severity="info" sx={{ borderRadius: '12px', fontSize: '0.82rem' }}>
                  Ảnh chụp chuyển khoản sẽ được gửi kèm thông báo cho <strong>{proofTransfer.toName}</strong> để họ xem bill và bấm xác nhận đã nhận tiền.
                </Alert>
              )}

              <label className={styles.proofDropzone}>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={handlePickProofImage}
                />
                {proofImageDataUrl ? (
                  <>
                    <img src={proofImageDataUrl} alt="Xem trước ảnh chuyển khoản" className={styles.proofPreviewImg} />
                    <span style={{ fontSize: '0.82rem', color: 'var(--mochi-pink)', fontWeight: 700 }}>
                      Bấm để chọn lại ảnh chụp bill khác
                    </span>
                  </>
                ) : (
                  <>
                    <ImagePlus size={32} color="var(--mochi-pink)" />
                    <strong style={{ fontSize: '0.92rem' }}>Chọn hoặc chụp ảnh bill chuyển khoản</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
                      Hỗ trợ ảnh chụp màn hình ngân hàng / MoMo (tự động nén gọn nhẹ)
                    </span>
                  </>
                )}
              </label>

              <TextField
                label="Lời nhắn / Ghi chú (tùy chọn)"
                placeholder="VD: Mình vừa chuyển VCB rồi nha!"
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                fullWidth
                size="small"
              />
            </DialogContent>
          )}
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setProofTransfer(null)} color="inherit" disabled={proofSubmitting}>
              Hủy
            </Button>
            <Button type="submit" variant="contained" color="success" disabled={proofSubmitting}>
              {proofSubmitting
                ? 'Đang gửi...'
                : proofTransfer?.toLinkedUserId && proofTransfer.toLinkedUserId !== user?.id
                ? 'Gửi ảnh xác nhận'
                : 'Xác nhận đã trả'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Lightbox Image Preview Modal */}
      <Dialog open={Boolean(previewProof)} onClose={() => setPreviewProof(null)} maxWidth="sm" fullWidth>
        {previewProof && (
          <>
            <DialogTitle sx={{ fontWeight: 800, pb: 0.5 }}>
              <div>{previewProof.title}</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--mochi-text-secondary)', marginTop: 2 }}>
                {previewProof.subtitle}
              </div>
            </DialogTitle>
            <DialogContent sx={{ display: 'flex', justifyContent: 'center', pt: '12px !important' }}>
              <img
                src={previewProof.imageUrl}
                alt="Ảnh chụp bill chuyển khoản"
                style={{ maxWidth: '100%', maxHeight: '68vh', borderRadius: 14, objectFit: 'contain' }}
              />
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2.5, justifyContent: 'space-between' }}>
              <Button onClick={() => setPreviewProof(null)} color="inherit">
                Đóng
              </Button>
              {previewProof.settlement?.canReview && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    variant="outlined"
                    color="error"
                    disabled={reviewingId === previewProof.settlement.id}
                    onClick={() => {
                      const target = previewProof.settlement!;
                      setPreviewProof(null);
                      setRejectingSettlement(target);
                      setRejectReason('');
                    }}
                  >
                    Chưa nhận
                  </Button>
                  <Button
                    variant="contained"
                    color="success"
                    disabled={reviewingId === previewProof.settlement.id}
                    startIcon={<Check size={16} />}
                    onClick={() => handleReviewSettlement(previewProof.settlement!.id, 'CONFIRM')}
                  >
                    Xác nhận đã nhận tiền
                  </Button>
                </div>
              )}
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* Reject Settlement Reason Modal */}
      <Dialog open={Boolean(rejectingSettlement)} onClose={() => setRejectingSettlement(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Từ chối xác nhận chuyển khoản?</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: '8px !important' }}>
          <span style={{ fontSize: '0.88rem', color: 'var(--mochi-text-secondary)' }}>
            Mochi sẽ gửi thông báo cho <strong>{rejectingSettlement?.fromMember.name}</strong> để bạn ấy kiểm tra lại giao dịch hoặc gửi lại ảnh bill đúng hơn.
          </span>
          <TextField
            label="Lý do (tùy chọn)"
            placeholder="VD: Chưa thấy tiền vào tài khoản / ảnh bị mờ..."
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            fullWidth
            size="small"
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setRejectingSettlement(null)} color="inherit">
            Hủy
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={!rejectingSettlement || reviewingId === rejectingSettlement.id}
            onClick={() =>
              rejectingSettlement &&
              handleReviewSettlement(rejectingSettlement.id, 'REJECT', rejectReason.trim() || undefined)
            }
          >
            Xác nhận từ chối
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingGroupId)}
        title="Xóa nhóm chia bill này?"
        message="Toàn bộ thành viên, khoản chi và lịch sử thanh toán trong nhóm sẽ bị xóa."
        onConfirm={handleDeleteGroup}
        onClose={() => setDeletingGroupId(null)}
      />
      <ConfirmDialog
        open={Boolean(deletingExpenseId)}
        title="Xóa khoản chi này?"
        message="Số dư các thành viên trong nhóm sẽ được tự động tính toán lại."
        onConfirm={handleDeleteExpense}
        onClose={() => setDeletingExpenseId(null)}
      />
    </div>
  );
};
