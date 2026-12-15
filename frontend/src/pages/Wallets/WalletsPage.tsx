import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Tab,
  Tabs,
  TextField,
} from '@mui/material';
import { ArrowLeftRight, Edit2, Landmark, Plus, Trash2 } from 'lucide-react';
import { BankSyncPanel } from './BankSyncPanel';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Wallet, WalletType } from '../../types';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '../../components/common';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { formatCurrency, PASTEL_PALETTE, toDateInputValue, WALLET_TYPE_LABELS } from '../../utils/format';
import { CategoryIcon } from '../../utils/icons';
import styles from './WalletsPage.module.scss';

const WALLET_ICONS: Record<WalletType, string> = {
  CASH: 'banknote',
  BANK: 'landmark',
  E_WALLET: 'smartphone',
  CREDIT_CARD: 'credit-card',
  CUSTOM: 'wallet',
};

export const WalletsPage: React.FC<{ initialTab?: number }> = ({ initialTab = 0 }) => {
  const { user, dataVersion, bumpDataVersion } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';
  const [tab, setTab] = useState(initialTab);

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [totalBalance, setTotalBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Wallet | null>(null);
  const [deleting, setDeleting] = useState<Wallet | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    type: 'CASH' as WalletType,
    initialBalance: '0',
    color: PASTEL_PALETTE[2],
  });

  const [transferForm, setTransferForm] = useState({
    fromWalletId: '',
    toWalletId: '',
    amount: '',
    transactionDate: toDateInputValue(),
    note: '',
  });

  const loadWallets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/wallets');
      setWallets(res.data.data.wallets || []);
      setTotalBalance(res.data.data.totalBalance || 0);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallets();
  }, [loadWallets, dataVersion]);

  const openModal = (w?: Wallet) => {
    if (w) {
      setEditing(w);
      setForm({
        name: w.name,
        type: w.type,
        initialBalance: String(w.balance),
        color: w.color,
      });
    } else {
      setEditing(null);
      setForm({ name: '', type: 'BANK', initialBalance: '0', color: '#A8D8EA' });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/wallets/${editing.id}`, {
          name: form.name.trim(),
          type: form.type,
          balance: Number(form.initialBalance),
          icon: WALLET_ICONS[form.type],
          color: form.color,
        });
        showToast('Đã cập nhật thông tin ví!');
      } else {
        await api.post('/wallets', {
          name: form.name.trim(),
          type: form.type,
          initialBalance: Number(form.initialBalance),
          currency,
          icon: WALLET_ICONS[form.type],
          color: form.color,
        });
        showToast('Đã tạo ví mới thành công!');
      }
      setModalOpen(false);
      bumpDataVersion();
      loadWallets();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/wallets/transfer', {
        fromWalletId: transferForm.fromWalletId,
        toWalletId: transferForm.toWalletId,
        amount: Number(transferForm.amount),
        transactionDate: new Date(`${transferForm.transactionDate}T12:00:00`).toISOString(),
        note: transferForm.note.trim() || undefined,
      });
      showToast('Chuyển tiền giữa các ví thành công! (Không tính nhầm thu/chi)');
      setTransferOpen(false);
      setTransferForm({ fromWalletId: '', toWalletId: '', amount: '', transactionDate: toDateInputValue(), note: '' });
      bumpDataVersion();
      loadWallets();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/wallets/${deleting.id}`);
      showToast('Đã xóa ví');
      setDeleting(null);
      bumpDataVersion();
      loadWallets();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h2 style={{ margin: 0, fontWeight: 800 }}>Ví và Tài khoản</h2>
          <span style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.92rem' }}>
            Quản lý số dư từng ví và chuyển tiền nội bộ an toàn
          </span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            startIcon={<ArrowLeftRight size={17} />}
            disabled={wallets.length < 2}
            onClick={() => {
              setTransferForm({
                fromWalletId: wallets[0]?.id || '',
                toWalletId: wallets[1]?.id || '',
                amount: '',
                transactionDate: toDateInputValue(),
                note: '',
              });
              setTransferOpen(true);
            }}
          >
            Chuyển tiền giữa ví
          </Button>
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openModal()}>
            Thêm ví mới
          </Button>
        </div>
      </div>

      <div className={styles.totalBanner}>
        <div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--mochi-text-secondary)' }}>
            Tổng số dư ròng ({wallets.length} ví)
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: 4 }}>
            {formatCurrency(totalBalance, currency)}
          </div>
        </div>
        <MochiMascot mood="rich" size={76} />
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
          <Tab label="Danh sách Ví" />
          <Tab icon={<Landmark size={15} />} iconPosition="start" label="Đồng bộ ngân hàng (SePay / Casso)" />
        </Tabs>
      </div>

      {tab === 1 ? (
        <BankSyncPanel
          wallets={wallets}
          onSynced={() => {
            bumpDataVersion();
            loadWallets();
          }}
        />
      ) : loading ? (
        <LoadingState cards={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadWallets} />
      ) : wallets.length === 0 ? (
        <EmptyState
          title="Chưa có ví nào"
          description="Hãy tạo ví Tiền mặt, Tài khoản ngân hàng hoặc Ví điện tử để bắt đầu theo dõi!"
          actionLabel="Thêm ví mới"
          onAction={() => openModal()}
        />
      ) : (
        <div className={styles.grid}>
          {wallets.map((w) => (
            <div key={w.id} className={styles.walletCard} style={{ borderTopColor: w.color }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      background: `${w.color}33`,
                      color: w.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <CategoryIcon name={w.icon} size={21} />
                  </div>
                  <div>
                    <strong style={{ fontSize: '1.05rem' }}>{w.name}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-muted)' }}>
                      {WALLET_TYPE_LABELS[w.type]}
                    </div>
                  </div>
                </div>
                {w.isDefault && <Chip label="Mặc định" size="small" color="primary" />}
              </div>

              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>Số dư hiện tại</div>
                <div
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 800,
                    color: w.balance >= 0 ? 'var(--mochi-text)' : 'var(--mochi-danger)',
                  }}
                >
                  {formatCurrency(w.balance, w.currency)}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                <IconButton size="small" onClick={() => openModal(w)}>
                  <Edit2 size={16} />
                </IconButton>
                <IconButton size="small" color="error" onClick={() => setDeleting(w)}>
                  <Trash2 size={16} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Wallet Create/Edit Modal */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {editing ? 'Chỉnh sửa ví' : 'Thêm ví / tài khoản mới'}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <TextField
              label="Tên ví"
              placeholder="VD: Vietcombank, Ví MoMo, Tiền mặt..."
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel>Loại ví</InputLabel>
              <Select
                label="Loại ví"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as WalletType })}
              >
                <MenuItem value="CASH">Tiền mặt</MenuItem>
                <MenuItem value="BANK">Tài khoản ngân hàng</MenuItem>
                <MenuItem value="E_WALLET">Ví điện tử</MenuItem>
                <MenuItem value="CREDIT_CARD">Thẻ tín dụng</MenuItem>
                <MenuItem value="CUSTOM">Ví tùy chỉnh</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label={editing ? 'Số dư hiện tại (VND)' : 'Số dư ban đầu (VND)'}
              type="number"
              value={form.initialBalance}
              onChange={(e) => setForm({ ...form, initialBalance: e.target.value })}
              required
              fullWidth
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {PASTEL_PALETTE.slice(0, 8).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm({ ...form, color: c })}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 9,
                    background: c,
                    border: form.color === c ? '2px solid var(--mochi-text)' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu ví
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Transfer Modal */}
      <Dialog open={transferOpen} onClose={() => setTransferOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleTransfer}>
          <DialogTitle sx={{ fontWeight: 800 }}>Chuyển tiền giữa các ví</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <FormControl fullWidth required>
              <InputLabel>Từ ví</InputLabel>
              <Select
                label="Từ ví"
                value={transferForm.fromWalletId}
                onChange={(e) => setTransferForm({ ...transferForm, fromWalletId: e.target.value })}
              >
                {wallets.map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name} ({formatCurrency(w.balance, currency)})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth required>
              <InputLabel>Đến ví</InputLabel>
              <Select
                label="Đến ví"
                value={transferForm.toWalletId}
                onChange={(e) => setTransferForm({ ...transferForm, toWalletId: e.target.value })}
              >
                {wallets.map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name} ({formatCurrency(w.balance, currency)})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Số tiền chuyển (VND)"
              type="number"
              value={transferForm.amount}
              onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
              required
              fullWidth
            />
            <TextField
              label="Ngày chuyển"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={transferForm.transactionDate}
              onChange={(e) => setTransferForm({ ...transferForm, transactionDate: e.target.value })}
              required
              fullWidth
            />
            <TextField
              label="Ghi chú"
              value={transferForm.note}
              onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setTransferOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Chuyển tiền
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Xóa ví này?"
        message={`Bạn có chắc muốn xóa ví "${deleting?.name}"? (Chỉ xóa được khi ví không có giao dịch liên kết)`}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
};
