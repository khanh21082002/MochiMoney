import React, { useCallback, useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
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
  TextField,
} from '@mui/material';
import { Edit2, PiggyBank, Plus, PlusCircle, Trash2, Trophy } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { SavingsGoal, Wallet } from '../../types';
import {
  ConfirmDialog,
  CuteProgressBar,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
} from '../../components/common';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { formatCurrency, formatDateVN, PASTEL_PALETTE, toDateInputValue } from '../../utils/format';
import { CategoryIcon } from '../../utils/icons';
import styles from './SavingsPage.module.scss';

const GOAL_PRESETS = [
  { name: 'Mua điện thoại', icon: 'smartphone', color: '#F7A8B8', amount: '24000000' },
  { name: 'Mua laptop', icon: 'laptop', color: '#C5B4E3', amount: '28000000' },
  { name: 'Du lịch', icon: 'plane', color: '#A8D8EA', amount: '20000000' },
  { name: 'Mua xe', icon: 'bike', color: '#FFD3B6', amount: '45000000' },
  { name: 'Quỹ dự phòng', icon: 'shield-check', color: '#98E2C6', amount: '50000000' },
];

export const SavingsPage: React.FC = () => {
  const { user, dataVersion, bumpDataVersion } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';

  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [summary, setSummary] = useState({ totalTarget: 0, totalSaved: 0, completedCount: 0, overallPercent: 0 });
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [deletingGoal, setDeletingGoal] = useState<SavingsGoal | null>(null);
  const [contributeGoal, setContributeGoal] = useState<SavingsGoal | null>(null);
  const [celebratingGoal, setCelebratingGoal] = useState<SavingsGoal | null>(null);

  const [form, setForm] = useState({
    name: '',
    targetAmount: '',
    currentAmount: '0',
    targetDate: '',
    imageUrl: '',
    icon: 'piggy-bank',
    color: PASTEL_PALETTE[2],
  });

  const [contribAmount, setContribAmount] = useState('');
  const [contribWalletId, setContribWalletId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sRes, wRes] = await Promise.all([api.get('/savings'), api.get('/wallets')]);
      setGoals(sRes.data.data.goals || []);
      setSummary(sRes.data.data.summary);
      setWallets(wRes.data.data.wallets || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, dataVersion]);

  const openModal = (goal?: SavingsGoal) => {
    if (goal) {
      setEditingGoal(goal);
      setForm({
        name: goal.name,
        targetAmount: String(goal.targetAmount),
        currentAmount: String(goal.currentAmount),
        targetDate: goal.targetDate ? toDateInputValue(goal.targetDate) : '',
        imageUrl: goal.imageUrl || '',
        icon: goal.icon,
        color: goal.color,
      });
    } else {
      setEditingGoal(null);
      setForm({
        name: '',
        targetAmount: '',
        currentAmount: '0',
        targetDate: '',
        imageUrl: '',
        icon: 'piggy-bank',
        color: '#98E2C6',
      });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: form.name.trim(),
        targetAmount: Number(form.targetAmount),
        currentAmount: Number(form.currentAmount || 0),
        targetDate: form.targetDate ? new Date(`${form.targetDate}T12:00:00`).toISOString() : null,
        imageUrl: form.imageUrl.trim() || null,
        icon: form.icon,
        color: form.color,
      };
      if (editingGoal) {
        await api.put(`/savings/${editingGoal.id}`, payload);
        showToast('Đã cập nhật mục tiêu tiết kiệm!');
      } else {
        await api.post('/savings', payload);
        showToast('Đã tạo mục tiêu tiết kiệm mới!');
      }
      setModalOpen(false);
      bumpDataVersion();
      loadData();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleContribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributeGoal) return;
    try {
      const res = await api.post(`/savings/${contributeGoal.id}/contribute`, {
        amount: Number(contribAmount),
        walletId: contribWalletId || null,
      });
      const { goal, justCompleted } = res.data.data;
      setContributeGoal(null);
      setContribAmount('');
      setContribWalletId('');
      bumpDataVersion();
      loadData();

      if (justCompleted) {
        confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
        setCelebratingGoal(goal);
      } else {
        showToast(`Đã nạp thêm tiền vào mục tiêu "${goal.name}"!`);
      }
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deletingGoal) return;
    try {
      await api.delete(`/savings/${deletingGoal.id}`);
      showToast('Đã xóa mục tiêu tiết kiệm');
      setDeletingGoal(null);
      bumpDataVersion();
      loadData();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h2 style={{ margin: 0, fontWeight: 800 }}>Mục tiêu tiết kiệm</h2>
          <span style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.92rem' }}>
            Tích tiểu thành đại — Mochi luôn cổ vũ cho từng bước tiến của bạn!
          </span>
        </div>
        <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openModal()}>
          Tạo mục tiêu mới
        </Button>
      </div>

      <div className={styles.summaryGrid}>
        <StatCard
          label="Tổng tiền đã tiết kiệm"
          value={formatCurrency(summary.totalSaved, currency)}
          subtitle={`Đạt ${summary.overallPercent}% tổng mục tiêu`}
          icon={<PiggyBank size={20} />}
          tintBg="var(--mochi-mint-soft)"
          tintColor="var(--mochi-mint)"
        />
        <StatCard
          label="Tổng mục tiêu cần đạt"
          value={formatCurrency(summary.totalTarget, currency)}
          subtitle={`${goals.length} mục tiêu đang theo dõi`}
          icon={<PlusCircle size={20} />}
          tintBg="var(--mochi-lavender-soft)"
          tintColor="var(--mochi-lavender)"
        />
        <StatCard
          label="Đã hoàn thành"
          value={`${summary.completedCount} mục tiêu`}
          subtitle="Tuyệt vời lắm!"
          icon={<Trophy size={20} />}
          tintBg="var(--mochi-peach-soft)"
          tintColor="var(--mochi-peach)"
        />
      </div>

      {loading ? (
        <LoadingState cards={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : goals.length === 0 ? (
        <EmptyState
          title="Chưa có mục tiêu tiết kiệm nào"
          description="Tạo mục tiêu mua điện thoại, laptop, du lịch hoặc quỹ dự phòng ngay nhé!"
          actionLabel="Tạo mục tiêu đầu tiên"
          onAction={() => openModal()}
          mood="happy"
        />
      ) : (
        <div className={styles.goalsGrid}>
          {goals.map((g) => (
            <div key={g.id} className={styles.goalCard}>
              {g.imageUrl && (
                <img
                  src={g.imageUrl}
                  alt={g.name}
                  style={{ width: '100%', height: 130, objectFit: 'cover', borderRadius: 14 }}
                />
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 14,
                      background: `${g.color}33`,
                      color: g.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <CategoryIcon name={g.icon} size={20} />
                  </div>
                  <div>
                    <strong style={{ fontSize: '1.02rem' }}>{g.name}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
                      {g.targetDate ? `Dự kiến: ${formatDateVN(g.targetDate)}` : 'Không giới hạn ngày'}
                    </div>
                  </div>
                </div>
                {g.isCompleted && <Chip label="Hoàn thành!" color="success" size="small" />}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontWeight: 800 }}>
                  <span>{formatCurrency(g.currentAmount, currency)}</span>
                  <span style={{ color: 'var(--mochi-text-secondary)' }}>
                    {formatCurrency(g.targetAmount, currency)} ({g.percent}%)
                  </span>
                </div>
                <CuteProgressBar percent={g.percent} variant="custom" color={g.color} height={13} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <Button
                  size="small"
                  variant="contained"
                  disabled={g.isCompleted}
                  onClick={() => {
                    setContributeGoal(g);
                    setContribAmount('500000');
                  }}
                >
                  {g.isCompleted ? 'Đã đạt 100%' : '+ Nạp tiết kiệm'}
                </Button>
                <div>
                  <IconButton size="small" onClick={() => openModal(g)}>
                    <Edit2 size={16} />
                  </IconButton>
                  <IconButton size="small" color="error" onClick={() => setDeletingGoal(g)}>
                    <Trash2 size={16} />
                  </IconButton>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {editingGoal ? 'Chỉnh sửa mục tiêu tiết kiệm' : 'Tạo mục tiêu tiết kiệm mới'}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            {!editingGoal && (
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 8 }}>Chọn nhanh mẫu có sẵn:</div>
                <div className={styles.presetRow}>
                  {GOAL_PRESETS.map((p) => (
                    <Chip
                      key={p.name}
                      label={p.name}
                      onClick={() =>
                        setForm({ ...form, name: p.name, icon: p.icon, color: p.color, targetAmount: p.amount })
                      }
                      clickable
                    />
                  ))}
                </div>
              </div>
            )}

            <TextField
              label="Tên mục tiêu"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              fullWidth
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField
                label="Số tiền cần đạt (VND)"
                type="number"
                value={form.targetAmount}
                onChange={(e) => setForm({ ...form, targetAmount: e.target.value })}
                required
                fullWidth
              />
              <TextField
                label="Số tiền hiện có (VND)"
                type="number"
                value={form.currentAmount}
                onChange={(e) => setForm({ ...form, currentAmount: e.target.value })}
                fullWidth
              />
            </div>
            <TextField
              label="Ngày dự kiến hoàn thành"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={form.targetDate}
              onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
              fullWidth
            />
            <TextField
              label="URL hình ảnh minh họa (tùy chọn)"
              placeholder="https://..."
              value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu mục tiêu
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Contribute Modal */}
      <Dialog open={Boolean(contributeGoal)} onClose={() => setContributeGoal(null)} maxWidth="xs" fullWidth>
        <form onSubmit={handleContribute}>
          <DialogTitle sx={{ fontWeight: 800 }}>Nạp thêm vào "{contributeGoal?.name}"</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <TextField
              label="Số tiền nạp thêm (VND)"
              type="number"
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              required
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel>Trừ từ ví (tùy chọn)</InputLabel>
              <Select
                label="Trừ từ ví (tùy chọn)"
                value={contribWalletId}
                onChange={(e) => setContribWalletId(e.target.value)}
              >
                <MenuItem value="">Không trừ từ ví</MenuItem>
                {wallets.map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name} ({formatCurrency(w.balance, currency)})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setContributeGoal(null)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Nạp tiền
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Celebration Modal */}
      <Dialog open={Boolean(celebratingGoal)} onClose={() => setCelebratingGoal(null)} maxWidth="xs" fullWidth>
        <DialogContent sx={{ textAlign: 'center', py: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
          <MochiMascot mood="celebrating" size={110} />
          <h2 style={{ margin: 0 }}>Chúc mừng bạn đã hoàn thành!</h2>
          <p style={{ margin: 0, color: 'var(--mochi-text-secondary)' }}>
            Mục tiêu <strong>"{celebratingGoal?.name}"</strong> đã đạt 100% ({formatCurrency(celebratingGoal?.targetAmount || 0, currency)})!
            Mochi siêu tự hào về kỷ luật tài chính của bạn!
          </p>
          <Button variant="contained" onClick={() => setCelebratingGoal(null)} sx={{ mt: 1 }}>
            Tuyệt vời quá!
          </Button>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingGoal)}
        title="Xóa mục tiêu tiết kiệm?"
        message={`Bạn có chắc muốn xóa mục tiêu "${deletingGoal?.name}" không?`}
        onConfirm={handleDelete}
        onClose={() => setDeletingGoal(null)}
      />
    </div>
  );
};
