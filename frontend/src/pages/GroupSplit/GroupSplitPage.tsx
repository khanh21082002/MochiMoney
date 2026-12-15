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
  CheckCircle2,
  Copy,
  Crown,
  Edit2,
  Plus,
  QrCode,
  Receipt,
  Share2,
  Sparkles,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  Wand2,
} from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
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
import { formatCurrency, formatDateVN, PASTEL_PALETTE, toDateInputValue } from '../../utils/format';
import { CategoryIcon } from '../../utils/icons';
import styles from './GroupSplitPage.module.scss';

interface GroupSummary {
  id: string;
  name: string;
  description?: string | null;
  icon: string;
  color: string;
  memberCount: number;
  expenseCount: number;
  totalSpent: number;
  ownerBalance: number;
  pendingTransferCount: number;
  isSettled: boolean;
}

interface MemberBalance {
  id: string;
  name: string;
  isOwner: boolean;
  bankId: string | null;
  bankAccountNo: string | null;
  avatarColor: string;
  totalPaid: number;
  totalShare: number;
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

interface GroupDetail {
  id: string;
  name: string;
  description?: string | null;
  icon: string;
  color: string;
  totalSpent: number;
  isSettled: boolean;
  members: MemberBalance[];
  suggestedTransfers: SuggestedTransfer[];
  expenses: Array<{
    id: string;
    title: string;
    totalAmount: number;
    splitMethod: 'EQUAL' | 'EXACT' | 'PERCENT';
    expenseDate: string;
    note?: string | null;
    paidBy: { id: string; name: string };
    shares: Array<{ id: string; memberId: string; shareAmount: number; percentage?: number | null; member: { id: string; name: string } }>;
  }>;
  settlements: Array<{
    id: string;
    amount: number;
    settledAt: string;
    note?: string | null;
    fromMember: { id: string; name: string };
    toMember: { id: string; name: string };
  }>;
}

const GROUP_PRESETS = [
  { name: 'Ăn lẩu hội bạn thân', icon: 'utensils', color: '#F7A8B8' },
  { name: 'Du lịch Đà Lạt 3N2Đ', icon: 'plane', color: '#A8D8EA' },
  { name: 'Cà phê & Trà sữa team', icon: 'coffee', color: '#FFD3B6' },
  { name: 'Tiền phòng ở ghép', icon: 'home', color: '#C5B4E3' },
];

const POPULAR_BANKS = ['MB', 'VCB', 'TCB', 'ACB', 'BIDV', 'VTB', 'TPB', 'VPB', 'STB', 'OCB', 'MSB', 'VIB'];

export const GroupSplitPage: React.FC = () => {
  const { user, refreshUser, bumpDataVersion } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const currency = user?.settings?.currency || 'VND';
  const isPro = Boolean(user?.subscription?.isPro);
  const aiRemaining = user?.usage?.aiRemaining;
  const aiMonthlyLimit = user?.usage?.aiMonthlyLimit;

  const [groups, setGroups] = useState<GroupSummary[]>([]);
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
  const [memberForm, setMemberForm] = useState({ name: '', bankId: '', bankAccountNo: '' });

  const [qrTransfer, setQrTransfer] = useState<SuggestedTransfer | null>(null);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  const loadGroups = useCallback(async (keepSelectedId?: string | null) => {
    setLoading(true);
    setError('');
    try {
      const [gRes, wRes, cRes] = await Promise.all([
        api.get('/groups'),
        api.get('/wallets'),
        api.get('/categories', { params: { type: 'EXPENSE' } }),
      ]);
      const list: GroupSummary[] = gRes.data.data.groups || [];
      setGroups(list);
      setOverview(gRes.data.data.overview);
      setWallets(wRes.data.data.wallets || []);
      setCategories(cRes.data.data || []);

      const nextId =
        keepSelectedId && list.some((g) => g.id === keepSelectedId)
          ? keepSelectedId
          : list[0]?.id || null;
      setSelectedId(nextId);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await api.get(`/groups/${id}`);
      setDetail(res.data.data);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const friendNames = newGroupForm.friendsText
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await api.post('/groups', {
        name: newGroupForm.name.trim(),
        description: newGroupForm.description.trim() || null,
        icon: newGroupForm.icon,
        color: newGroupForm.color,
        members: friendNames.map((name) => ({ name })),
      });
      showToast(`Đã tạo nhóm "${newGroupForm.name}" thành công!`);
      setCreateGroupOpen(false);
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
    const owner = detail.members.find((m) => m.isOwner) || detail.members[0];
    const allIds = detail.members.map((m) => m.id);
    const equalPct = allIds.length > 0 ? (100 / allIds.length).toFixed(1) : '100';
    const customMap: Record<string, string> = {};
    allIds.forEach((id) => {
      customMap[id] = equalPct;
    });
    const defWallet = wallets.find((w) => w.isDefault) || wallets[0];
    const foodCat = categories.find((c) => c.name === 'Ăn uống') || categories[0];

    setExpForm({
      title: '',
      totalAmount: '',
      paidByMemberId: owner?.id || '',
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

      await api.post(`/groups/${detail.id}/expenses`, payload);
      showToast(
        expForm.syncToPersonal
          ? 'Đã chia bill nhóm và đồng bộ phần của bạn vào Giao dịch cá nhân!'
          : 'Đã thêm khoản chi nhóm và tự động tính lại số dư!'
      );
      setExpenseModalOpen(false);
      if (expForm.syncToPersonal) bumpDataVersion();
      await Promise.all([loadGroups(detail.id), loadDetail(detail.id)]);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleSettleTransfer = async (t: SuggestedTransfer) => {
    if (!detail) return;
    try {
      await api.post(`/groups/${detail.id}/settlements`, {
        fromMemberId: t.fromMemberId,
        toMemberId: t.toMemberId,
        amount: t.amount,
        note: `Thanh toán chia bill nhóm ${detail.name}`,
      });
      setQrTransfer(null);
      const updatedRes = await api.get(`/groups/${detail.id}`);
      const nextDetail: GroupDetail = updatedRes.data.data;
      setDetail(nextDetail);
      loadGroups(detail.id);

      if (nextDetail.isSettled) {
        confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
        showToast('Tuyệt vời! Nhóm đã chốt sổ thanh toán xong 100%!');
      } else {
        showToast(`Đã ghi nhận ${t.fromName} trả ${formatCurrency(t.amount, currency)} cho ${t.toName}!`);
      }
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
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
    if (m) {
      setEditingMember(m);
      setMemberForm({ name: m.name, bankId: m.bankId || '', bankAccountNo: m.bankAccountNo || '' });
    } else {
      setEditingMember(null);
      setMemberForm({ name: '', bankId: '', bankAccountNo: '' });
    }
    setMemberModalOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    try {
      const payload = {
        name: memberForm.name.trim(),
        bankId: memberForm.bankId.trim() || null,
        bankAccountNo: memberForm.bankAccountNo.trim() || null,
      };
      if (editingMember) {
        await api.put(`/groups/${detail.id}/members/${editingMember.id}`, payload);
        showToast('Đã cập nhật thông tin thành viên & tài khoản VietQR!');
      } else {
        await api.post(`/groups/${detail.id}/members`, payload);
        showToast(`Đã thêm "${payload.name}" vào nhóm!`);
      }
      setMemberModalOpen(false);
      await Promise.all([loadGroups(detail.id), loadDetail(detail.id)]);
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
                  {g.isSettled && <Chip label="Đã xong" size="small" color="success" />}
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
                      <Button variant="outlined" size="small" startIcon={<Share2 size={15} />} onClick={handleCopyZaloSummary}>
                        Copy gửi Zalo
                      </Button>
                      <Button variant="contained" size="small" startIcon={<Plus size={16} />} onClick={openAddExpense}>
                        Thêm khoản chi
                      </Button>
                      <Tooltip title="Xóa nhóm">
                        <IconButton size="small" color="error" onClick={() => setDeletingGroupId(detail.id)}>
                          <Trash2 size={17} />
                        </IconButton>
                      </Tooltip>
                    </div>
                  </div>
                </div>

                {/* Suggested Optimal Transfers */}
                <div className={styles.card}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
                      {detail.suggestedTransfers.map((t, idx) => (
                        <div key={`${t.fromMemberId}-${t.toMemberId}-${idx}`} className={styles.transferRow}>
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
                          </div>

                          <div style={{ display: 'flex', gap: 8 }}>
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<QrCode size={15} />}
                              onClick={() => setQrTransfer(t)}
                            >
                              VietQR
                            </Button>
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              startIcon={<CheckCircle2 size={15} />}
                              onClick={() => handleSettleTransfer(t)}
                            >
                              Đã trả
                            </Button>
                          </div>
                        </div>
                      ))}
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
                    <div className={styles.memberGrid}>
                      {detail.members.map((m) => (
                        <div key={m.id} className={styles.memberCard}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <Avatar sx={{ width: 34, height: 34, bgcolor: m.avatarColor, fontWeight: 800, fontSize: '0.88rem' }}>
                                {m.name[0]?.toUpperCase()}
                              </Avatar>
                              <div>
                                <strong>{m.name}</strong>
                                {m.bankId && m.bankAccountNo && (
                                  <div style={{ fontSize: '0.75rem', color: 'var(--mochi-text-muted)' }}>
                                    {m.bankId} • {m.bankAccountNo}
                                  </div>
                                )}
                              </div>
                            </div>
                            <Tooltip title="Sửa tên / Thêm số TK VietQR">
                              <IconButton size="small" onClick={() => openMemberModal(m)}>
                                <Edit2 size={15} />
                              </IconButton>
                            </Tooltip>
                          </div>

                          <div style={{ fontSize: '0.83rem', color: 'var(--mochi-text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                            <span>Đã ứng: {formatCurrency(m.totalPaid, currency)}</span>
                            <span>Phần chia: {formatCurrency(m.totalShare, currency)}</span>
                          </div>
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
                      ))}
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
                        {detail.settlements.map((st) => (
                          <div key={st.id} className={styles.transferRow}>
                            <div>
                              <strong>{st.fromMember.name}</strong> đã trả <strong>{st.toMember.name}</strong>{' '}
                              <Chip label={formatCurrency(st.amount, currency)} color="success" size="small" />
                              <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)', marginTop: 4 }}>
                                {formatDateVN(st.settledAt, 'DD/MM/YYYY HH:mm')}
                              </div>
                            </div>
                            <Tooltip title="Hoàn tác">
                              <IconButton size="small" color="error" onClick={() => handleUndoSettlement(st.id)}>
                                <Undo2 size={16} />
                              </IconButton>
                            </Tooltip>
                          </div>
                        ))}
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
            <TextField
              label="Danh sách bạn bè (ngăn cách bằng dấu phẩy)"
              placeholder="VD: Minh Thư, Hoàng Nam, Khánh Linh"
              helperText="Mochi tự động thêm bạn làm thành viên đầu tiên của nhóm."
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
                onChange={(_, v) => v && setExpForm({ ...expForm, splitMethod: v })}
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

            {(expForm.splitMethod === 'EXACT' || expForm.splitMethod === 'PERCENT') && detail && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {detail.members.map((m) => (
                  <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: 10, alignItems: 'center' }}>
                    <strong>{m.name}</strong>
                    <TextField
                      size="small"
                      type="number"
                      label={expForm.splitMethod === 'EXACT' ? 'Số tiền (VND)' : 'Phần trăm (%)'}
                      value={expForm.customValues[m.id] ?? ''}
                      onChange={(e) =>
                        setExpForm({
                          ...expForm,
                          customValues: { ...expForm.customValues, [m.id]: e.target.value },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            )}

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

      {/* Member Add / Edit Bank Modal */}
      <Dialog open={memberModalOpen} onClose={() => setMemberModalOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleSaveMember}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {editingMember ? 'Cập nhật thành viên & VietQR' : 'Thêm thành viên vào nhóm'}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <TextField
              label="Tên thành viên"
              value={memberForm.name}
              onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
              required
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
              Lưu thành viên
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
          {qrTransfer && (
            <Button variant="contained" color="success" onClick={() => handleSettleTransfer(qrTransfer)}>
              Đánh dấu đã trả
            </Button>
          )}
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
