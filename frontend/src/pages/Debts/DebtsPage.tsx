import React, { useCallback, useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Alert,
  Button,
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
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Clock,
  Copy,
  Plus,
  QrCode,
  Share2,
  Trash2,
} from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Wallet } from '../../types';
import {
  ConfirmDialog,
  CuteProgressBar,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
} from '../../components/common';
import { formatCurrency, formatDateVN, toDateInputValue } from '../../utils/format';
import styles from './DebtsPage.module.scss';

interface DebtItem {
  id: string;
  type: 'LEND' | 'BORROW';
  personName: string;
  phone?: string | null;
  principalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  percentPaid: number;
  startDate: string;
  dueDate?: string | null;
  daysUntilDue?: number | null;
  isOverdue: boolean;
  isDueSoon: boolean;
  status: 'OPEN' | 'PARTIAL' | 'PAID';
  note?: string | null;
  bankId?: string | null;
  bankAccountNo?: string | null;
  walletId?: string | null;
  wallet?: { id: string; name: string } | null;
  qrUrl?: string | null;
  repayments: Array<{ id: string; amount: number; paidAt: string; note?: string | null }>;
}

const BANKS = ['MB', 'VCB', 'TCB', 'ACB', 'BIDV', 'VTB', 'TPB', 'VPB'];

export const DebtsPage: React.FC = () => {
  const { user, bumpDataVersion, dataVersion } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';

  const [tab, setTab] = useState<'ALL' | 'LEND' | 'BORROW'>('ALL');
  const [items, setItems] = useState<DebtItem[]>([]);
  const [summary, setSummary] = useState({
    totalLentRemaining: 0,
    totalBorrowedRemaining: 0,
    overdueCount: 0,
    dueSoonCount: 0,
  });
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [repayTarget, setRepayTarget] = useState<DebtItem | null>(null);
  const [qrTarget, setQrTarget] = useState<DebtItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DebtItem | null>(null);

  const [form, setForm] = useState({
    type: 'LEND' as 'LEND' | 'BORROW',
    personName: '',
    phone: '',
    principalAmount: '',
    startDate: toDateInputValue(),
    dueDate: '',
    walletId: '',
    syncInitialWallet: false,
    bankId: '',
    bankAccountNo: '',
    note: '',
  });

  const [repayForm, setRepayForm] = useState({
    amount: '',
    walletId: '',
    syncToWallet: true,
    note: '',
  });

  const loadDebts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dRes, wRes] = await Promise.all([
        api.get('/debts', { params: { type: tab === 'ALL' ? undefined : tab } }),
        api.get('/wallets'),
      ]);
      setItems(dRes.data.data.items || []);
      setSummary(dRes.data.data.summary);
      setWallets(wRes.data.data.wallets || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadDebts();
  }, [loadDebts, dataVersion]);

  const openCreate = () => {
    const defWallet = wallets.find((w) => w.isDefault) || wallets[0];
    setForm({
      type: tab === 'BORROW' ? 'BORROW' : 'LEND',
      personName: '',
      phone: '',
      principalAmount: '',
      startDate: toDateInputValue(),
      dueDate: '',
      walletId: defWallet?.id || '',
      syncInitialWallet: false,
      bankId: '',
      bankAccountNo: '',
      note: '',
    });
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/debts', {
        type: form.type,
        personName: form.personName.trim(),
        phone: form.phone.trim() || null,
        principalAmount: Number(form.principalAmount),
        startDate: new Date(`${form.startDate}T12:00:00`).toISOString(),
        dueDate: form.dueDate ? new Date(`${form.dueDate}T23:59:59`).toISOString() : null,
        walletId: form.walletId || null,
        syncInitialWallet: form.syncInitialWallet,
        bankId: form.bankId || null,
        bankAccountNo: form.bankAccountNo.trim() || null,
        note: form.note.trim() || null,
      });
      showToast(form.type === 'LEND' ? 'Đã ghi nhận khoản cho vay!' : 'Đã ghi nhận khoản đi vay!');
      setCreateOpen(false);
      if (form.syncInitialWallet) bumpDataVersion();
      loadDebts();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const openRepay = (d: DebtItem) => {
    const defWallet = d.walletId || wallets.find((w) => w.isDefault)?.id || wallets[0]?.id || '';
    setRepayTarget(d);
    setRepayForm({
      amount: String(d.remainingAmount),
      walletId: defWallet,
      syncToWallet: true,
      note: '',
    });
  };

  const handleRepay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayTarget) return;
    try {
      const res = await api.post(`/debts/${repayTarget.id}/repay`, {
        amount: Number(repayForm.amount),
        walletId: repayForm.syncToWallet ? repayForm.walletId || null : null,
        syncToWallet: repayForm.syncToWallet,
        note: repayForm.note.trim() || null,
      });
      setRepayTarget(null);
      if (res.data.data.justPaidOff) {
        confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
        showToast('Chúc mừng! Khoản vay/nợ đã tất toán 100%!');
      } else {
        showToast('Đã ghi nhận thanh toán một phần thành công!');
      }
      if (repayForm.syncToWallet) bumpDataVersion();
      loadDebts();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleRemind = async (d: DebtItem) => {
    try {
      const res = await api.post(`/debts/${d.id}/remind`);
      showToast(res.data.message);
      bumpDataVersion();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleCopyReminder = (d: DebtItem) => {
    const msg =
      d.type === 'LEND'
        ? `Chào ${d.personName} ơi, mình nhắc nhẹ khoản ${formatCurrency(d.remainingAmount, currency)}${
            d.dueDate ? ` (hạn ${formatDateVN(d.dueDate)})` : ''
          } nhé. Khi nào tiện bạn chuyển giúp mình nha 🍡`
        : `Chào ${d.personName}, mình đang chuẩn bị chuyển khoản trả bạn ${formatCurrency(d.remainingAmount, currency)}. Cảm ơn bạn nhiều nha 🍡`;
    navigator.clipboard.writeText(msg);
    showToast('Đã sao chép tin nhắn nhắc khéo để dán vào Zalo/Messenger!');
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/debts/${deleteTarget.id}`);
      showToast('Đã xóa khoản vay/nợ');
      setDeleteTarget(null);
      loadDebts();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h2 style={{ margin: 0, fontWeight: 800 }}>Sổ Nợ & Cho vay cá nhân</h2>
          <span style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.92rem' }}>
            Theo dõi rõ từng khoản vay/mượn, hạn trả, trả từng phần & đồng bộ trực tiếp vào Ví
          </span>
        </div>
        <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>
          Ghi khoản vay / cho vay
        </Button>
      </div>

      <div className={styles.kpiGrid}>
        <StatCard
          label="Đang cho vay (chờ thu)"
          value={formatCurrency(summary.totalLentRemaining, currency)}
          subtitle="Tổng tiền bạn bè đang mượn bạn"
          icon={<ArrowDownLeft size={20} />}
          tintBg="var(--mochi-mint-soft)"
          tintColor="var(--mochi-mint)"
        />
        <StatCard
          label="Đang đi vay (cần trả)"
          value={formatCurrency(summary.totalBorrowedRemaining, currency)}
          subtitle="Tổng dư nợ bạn cần thanh toán"
          icon={<ArrowUpRight size={20} />}
          tintBg="var(--mochi-danger-soft)"
          tintColor="var(--mochi-danger)"
        />
        <StatCard
          label="Quá hạn thanh toán"
          value={`${summary.overdueCount} khoản`}
          subtitle="Cần nhắc hoặc xử lý sớm"
          icon={<AlertTriangle size={20} />}
          tintBg="var(--mochi-danger-soft)"
          tintColor="var(--mochi-danger)"
        />
        <StatCard
          label="Sắp đến hạn (≤ 3 ngày)"
          value={`${summary.dueSoonCount} khoản`}
          subtitle="Mochi giúp bạn không quên hạn"
          icon={<Clock size={20} />}
          tintBg="var(--mochi-warning-soft)"
          tintColor="var(--mochi-warning)"
        />
      </div>

      <div
        style={{
          background: 'var(--mochi-surface)',
          border: '1px solid var(--mochi-border)',
          borderRadius: 16,
          padding: '4px 12px',
          alignSelf: 'flex-start',
        }}
      >
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab value="ALL" label="Tất cả" />
          <Tab value="LEND" label="Cho vay (Phải thu)" />
          <Tab value="BORROW" label="Đi vay (Phải trả)" />
        </Tabs>
      </div>

      {loading ? (
        <LoadingState cards={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDebts} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Sổ Nợ & Cho vay đang sạch bóng!"
          description="Ghi lại các khoản cho bạn bè mượn hoặc vay nóng kèm hạn trả để theo dõi minh bạch từng lần trả góp nhé."
          actionLabel="Thêm khoản đầu tiên"
          onAction={openCreate}
          mood="happy"
        />
      ) : (
        <div className={styles.grid}>
          {items.map((d) => (
            <div
              key={d.id}
              className={styles.debtCard}
              style={{
                borderTopColor:
                  d.status === 'PAID'
                    ? '#48C79B'
                    : d.type === 'LEND'
                    ? '#6EC3E6'
                    : '#F28BA8',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Chip
                      size="small"
                      label={d.type === 'LEND' ? 'Cho vay' : 'Đi vay'}
                      color={d.type === 'LEND' ? 'success' : 'error'}
                      variant="outlined"
                    />
                    <strong style={{ fontSize: '1.05rem' }}>{d.personName}</strong>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)', marginTop: 4 }}>
                    Ngày tạo: {formatDateVN(d.startDate)}
                    {d.dueDate ? ` • Hạn trả: ${formatDateVN(d.dueDate)}` : ''}
                  </div>
                </div>
                {d.status === 'PAID' ? (
                  <Chip size="small" label="Đã tất toán" color="success" />
                ) : d.isOverdue ? (
                  <Chip size="small" label="Quá hạn" color="error" />
                ) : d.isDueSoon ? (
                  <Chip size="small" label="Sắp đến hạn" color="warning" />
                ) : (
                  <Chip size="small" label={d.status === 'PARTIAL' ? 'Trả một phần' : 'Đang mở'} />
                )}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.92rem', marginBottom: 6 }}>
                  <span>Đã trả: {formatCurrency(d.paidAmount, currency)}</span>
                  <span style={{ color: 'var(--mochi-pink)' }}>
                    Còn lại: {formatCurrency(d.remainingAmount, currency)}
                  </span>
                </div>
                <CuteProgressBar
                  percent={d.percentPaid}
                  variant="custom"
                  color={d.type === 'LEND' ? '#48C79B' : '#F28BA8'}
                  height={10}
                />
                <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)', marginTop: 4 }}>
                  Tổng gốc: {formatCurrency(d.principalAmount, currency)} ({d.percentPaid}%)
                </div>
              </div>

              {d.note && (
                <div style={{ fontSize: '0.84rem', color: 'var(--mochi-text-secondary)' }}>
                  Ghi chú: {d.note}
                </div>
              )}

              {d.repayments.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {d.repayments.slice(0, 3).map((r) => (
                    <Chip
                      key={r.id}
                      size="small"
                      variant="outlined"
                      label={`${formatDateVN(r.paidAt)}: ${formatCurrency(r.amount, currency)}`}
                      sx={{ fontSize: '0.74rem' }}
                    />
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 4 }}>
                <Button
                  size="small"
                  variant="contained"
                  disabled={d.status === 'PAID'}
                  onClick={() => openRepay(d)}
                >
                  {d.status === 'PAID'
                    ? 'Hoàn tất'
                    : d.type === 'LEND'
                    ? 'Ghi nhận thu nợ'
                    : 'Ghi nhận trả nợ'}
                </Button>
                <div style={{ display: 'flex', gap: 2 }}>
                  {d.qrUrl && d.status !== 'PAID' && (
                    <Tooltip title="Mã VietQR">
                      <IconButton size="small" color="primary" onClick={() => setQrTarget(d)}>
                        <QrCode size={16} />
                      </IconButton>
                    </Tooltip>
                  )}
                  {d.status !== 'PAID' && (
                    <>
                      <Tooltip title="Copy nhắc khéo Zalo">
                        <IconButton size="small" onClick={() => handleCopyReminder(d)}>
                          <Share2 size={16} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Đưa vào Thông báo nhắc hạn">
                        <IconButton size="small" onClick={() => handleRemind(d)}>
                          <Bell size={16} />
                        </IconButton>
                      </Tooltip>
                    </>
                  )}
                  <Tooltip title="Xóa">
                    <IconButton size="small" color="error" onClick={() => setDeleteTarget(d)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </Tooltip>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Debt Modal */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleCreate}>
          <DialogTitle sx={{ fontWeight: 800 }}>Ghi khoản Nợ / Cho vay mới</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <ToggleButtonGroup
              value={form.type}
              exclusive
              fullWidth
              onChange={(_, v) => v && setForm({ ...form, type: v })}
            >
              <ToggleButton value="LEND">Cho vay (Người khác mượn)</ToggleButton>
              <ToggleButton value="BORROW">Đi vay (Mình mượn)</ToggleButton>
            </ToggleButtonGroup>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField
                label="Tên người vay / cho vay"
                value={form.personName}
                onChange={(e) => setForm({ ...form, personName: e.target.value })}
                required
              />
              <TextField
                label="Số tiền (VND)"
                type="number"
                value={form.principalAmount}
                onChange={(e) => setForm({ ...form, principalAmount: e.target.value })}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField
                label="Ngày bắt đầu"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                required
              />
              <TextField
                label="Ngày hẹn trả (tùy chọn)"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <FormControl size="small" fullWidth>
                <InputLabel>Ngân hàng VietQR (tùy chọn)</InputLabel>
                <Select
                  label="Ngân hàng VietQR (tùy chọn)"
                  value={form.bankId}
                  onChange={(e) => setForm({ ...form, bankId: e.target.value })}
                >
                  <MenuItem value="">Chưa có</MenuItem>
                  {BANKS.map((b) => (
                    <MenuItem key={b} value={b}>{b}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                size="small"
                label="Số TK ngân hàng (tùy chọn)"
                value={form.bankAccountNo}
                onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })}
              />
            </div>

            <FormControlLabel
              control={
                <Switch
                  checked={form.syncInitialWallet}
                  onChange={(e) => setForm({ ...form, syncInitialWallet: e.target.checked })}
                />
              }
              label="Đồng bộ luôn vào Ví & Giao dịch cá nhân"
            />

            {form.syncInitialWallet && (
              <FormControl size="small" fullWidth>
                <InputLabel>Ví thực hiện</InputLabel>
                <Select
                  label="Ví thực hiện"
                  value={form.walletId}
                  onChange={(e) => setForm({ ...form, walletId: e.target.value })}
                >
                  {wallets.map((w) => (
                    <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            <TextField
              label="Ghi chú"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setCreateOpen(false)} color="inherit">Hủy</Button>
            <Button type="submit" variant="contained">Lưu sổ nợ</Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Partial / Full Repayment Modal */}
      <Dialog open={Boolean(repayTarget)} onClose={() => setRepayTarget(null)} maxWidth="xs" fullWidth>
        <form onSubmit={handleRepay}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {repayTarget?.type === 'LEND'
              ? `Thu nợ từ ${repayTarget?.personName}`
              : `Trả nợ cho ${repayTarget?.personName}`}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <Alert severity="info" sx={{ borderRadius: '14px' }}>
              Còn lại: <strong>{formatCurrency(repayTarget?.remainingAmount || 0, currency)}</strong> (có thể nhập một phần để trả góp).
            </Alert>
            <TextField
              label="Số tiền thanh toán đợt này (VND)"
              type="number"
              value={repayForm.amount}
              onChange={(e) => setRepayForm({ ...repayForm, amount: e.target.value })}
              required
              fullWidth
            />
            <FormControlLabel
              control={
                <Switch
                  checked={repayForm.syncToWallet}
                  onChange={(e) => setRepayForm({ ...repayForm, syncToWallet: e.target.checked })}
                />
              }
              label="Cập nhật vào số dư Ví & lịch sử Giao dịch"
            />
            {repayForm.syncToWallet && (
              <FormControl size="small" fullWidth>
                <InputLabel>Ví nhận / trả tiền</InputLabel>
                <Select
                  label="Ví nhận / trả tiền"
                  value={repayForm.walletId}
                  onChange={(e) => setRepayForm({ ...repayForm, walletId: e.target.value })}
                >
                  {wallets.map((w) => (
                    <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
            <TextField
              label="Ghi chú đợt trả"
              value={repayForm.note}
              onChange={(e) => setRepayForm({ ...repayForm, note: e.target.value })}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setRepayTarget(null)} color="inherit">Hủy</Button>
            <Button type="submit" variant="contained" color="success">Xác nhận thanh toán</Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* VietQR Modal */}
      <Dialog open={Boolean(qrTarget)} onClose={() => setQrTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Mã VietQR thanh toán ({qrTarget?.personName})</DialogTitle>
        {qrTarget && (
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center' }}>
            <strong style={{ fontSize: '1.35rem', color: 'var(--mochi-pink)' }}>
              {formatCurrency(qrTarget.remainingAmount, currency)}
            </strong>
            {qrTarget.qrUrl && (
              <img src={qrTarget.qrUrl} alt="VietQR" style={{ width: 220, height: 220, borderRadius: 14, background: '#fff', padding: 6 }} />
            )}
            <div>
              {qrTarget.bankId} • <strong>{qrTarget.bankAccountNo}</strong>{' '}
              <IconButton
                size="small"
                onClick={() => {
                  navigator.clipboard.writeText(qrTarget.bankAccountNo || '');
                  showToast('Đã sao chép số tài khoản!');
                }}
              >
                <Copy size={14} />
              </IconButton>
            </div>
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setQrTarget(null)}>Đóng</Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa khoản vay/nợ này?"
        message={`Bạn chắc chắn muốn xóa khoản liên quan tới "${deleteTarget?.personName}"?`}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
