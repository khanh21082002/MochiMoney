import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
import { AlertTriangle, CheckCircle2, Edit2, Plus, Trash2 } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Budget, Category } from '../../types';
import {
  ConfirmDialog,
  CuteProgressBar,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common';
import { formatCurrency, formatDateVN, toDateInputValue } from '../../utils/format';
import { CategoryIcon } from '../../utils/icons';
import styles from './BudgetsPage.module.scss';

export const BudgetsPage: React.FC = () => {
  const { user, dataVersion, bumpDataVersion } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [budget, setBudget] = useState<Budget | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState('');
  const [totalLimit, setTotalLimit] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [catRows, setCatRows] = useState<Array<{ categoryId: string; limitAmount: string }>>([]);

  const fetchBudgets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [bRes, cRes] = await Promise.all([
        api.get('/budgets', { params: { month, year } }),
        api.get('/categories', { params: { type: 'EXPENSE' } }),
      ]);
      const list: Budget[] = bRes.data.data || [];
      setBudget(list[0] || null);
      setCategories(cRes.data.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => {
    fetchBudgets();
  }, [fetchBudgets, dataVersion]);

  const openEditor = () => {
    const startDefault = toDateInputValue(new Date(year, month - 1, 1));
    const endDefault = toDateInputValue(new Date(year, month, 0));

    if (budget) {
      setName(budget.name);
      setTotalLimit(String(budget.totalLimit));
      setStartDate(toDateInputValue(budget.startDate));
      setEndDate(toDateInputValue(budget.endDate));
      setCatRows(
        budget.categories.map((bc) => ({
          categoryId: bc.categoryId,
          limitAmount: String(bc.limitAmount),
        }))
      );
    } else {
      setName(`Ngân sách tháng ${month}/${year}`);
      setTotalLimit('15000000');
      setStartDate(startDefault);
      setEndDate(endDefault);
      setCatRows(
        categories.slice(0, 3).map((c) => ({ categoryId: c.id, limitAmount: '2000000' }))
      );
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cleanCategories = catRows
        .filter((r) => r.categoryId && Number(r.limitAmount) > 0)
        .map((r) => ({ categoryId: r.categoryId, limitAmount: Number(r.limitAmount) }));

      await api.post('/budgets', {
        name: name.trim(),
        month,
        year,
        totalLimit: Number(totalLimit),
        startDate: new Date(`${startDate}T00:00:00`).toISOString(),
        endDate: new Date(`${endDate}T23:59:59`).toISOString(),
        categories: cleanCategories,
      });

      showToast('Đã lưu ngân sách thành công!');
      setModalOpen(false);
      bumpDataVersion();
      fetchBudgets();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!budget) return;
    try {
      await api.delete(`/budgets/${budget.id}`);
      showToast('Đã xóa ngân sách');
      setDeleting(false);
      bumpDataVersion();
      fetchBudgets();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const statusChip = (status: string, percent: number) => {
    if (status === 'exceeded') {
      return <Chip icon={<AlertTriangle size={14} />} label={`Đã vượt (${percent}%)`} color="error" size="small" />;
    }
    if (status === 'warning') {
      return <Chip icon={<AlertTriangle size={14} />} label={`Sắp vượt (${percent}%)`} color="warning" size="small" />;
    }
    return <Chip icon={<CheckCircle2 size={14} />} label={`An toàn (${percent}%)`} color="success" size="small" />;
  };

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <div style={{ display: 'flex', gap: 10 }}>
          <FormControl size="small" sx={{ minWidth: 120 }}>
            <InputLabel>Tháng</InputLabel>
            <Select label="Tháng" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <MenuItem key={m} value={m}>
                  Tháng {m}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 110 }}>
            <InputLabel>Năm</InputLabel>
            <Select label="Năm" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[year - 1, year, year + 1].map((y) => (
                <MenuItem key={y} value={y}>
                  {y}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {budget && (
            <Button variant="outlined" color="error" startIcon={<Trash2 size={16} />} onClick={() => setDeleting(true)}>
              Xóa
            </Button>
          )}
          <Button
            variant="contained"
            startIcon={budget ? <Edit2 size={16} /> : <Plus size={18} />}
            onClick={openEditor}
          >
            {budget ? 'Chỉnh sửa ngân sách' : 'Thiết lập ngân sách'}
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState cards={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchBudgets} />
      ) : !budget ? (
        <EmptyState
          title={`Chưa có ngân sách tháng ${month}/${year}`}
          description="Thiết lập hạn mức chi tiêu tổng và theo từng danh mục để Mochi tự động cảnh báo ở mức 80%, 90% và 100% nhé!"
          actionLabel="Tạo ngân sách ngay"
          onAction={openEditor}
          mood="thinking"
        />
      ) : (
        <>
          {budget.alertLevel >= 80 && (
            <Alert
              severity={budget.alertLevel >= 100 ? 'error' : 'warning'}
              sx={{ borderRadius: '16px', fontWeight: 700 }}
            >
              {budget.alertLevel >= 100
                ? `Cảnh báo 100%: Bạn đã vượt hạn mức ngân sách tổng (${budget.percent}%)!`
                : budget.alertLevel >= 90
                ? `Cảnh báo 90%: Bạn đã dùng ${budget.percent}% ngân sách tháng này. Chỉ còn ${formatCurrency(Math.max(0, budget.remaining), currency)}!`
                : `Cảnh báo 80%: Bạn đã dùng ${budget.percent}% ngân sách tháng này. Hãy cân đối chi tiêu nhé!`}
            </Alert>
          )}

          <div className={styles.heroCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{budget.name}</h2>
                <div style={{ color: 'var(--mochi-text-muted)', fontSize: '0.86rem', marginTop: 4 }}>
                  Kỳ áp dụng: {formatDateVN(budget.startDate)} – {formatDateVN(budget.endDate)}
                </div>
              </div>
              {statusChip(budget.status, budget.percent)}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ fontSize: '0.84rem', color: 'var(--mochi-text-muted)' }}>Đã chi tiêu</div>
                <strong style={{ fontSize: '1.5rem' }}>{formatCurrency(budget.totalSpent, currency)}</strong>
              </div>
              <div>
                <div style={{ fontSize: '0.84rem', color: 'var(--mochi-text-muted)' }}>Hạn mức tổng</div>
                <strong style={{ fontSize: '1.5rem' }}>{formatCurrency(budget.totalLimit, currency)}</strong>
              </div>
              <div>
                <div style={{ fontSize: '0.84rem', color: 'var(--mochi-text-muted)' }}>Còn lại</div>
                <strong
                  style={{
                    fontSize: '1.5rem',
                    color: budget.remaining >= 0 ? 'var(--mochi-mint)' : 'var(--mochi-danger)',
                  }}
                >
                  {formatCurrency(budget.remaining, currency)}
                </strong>
              </div>
            </div>

            <CuteProgressBar percent={budget.percent} height={16} />
          </div>

          <h3 style={{ margin: '4px 0 0', fontWeight: 800 }}>Ngân sách theo từng danh mục</h3>
          <div className={styles.grid}>
            {budget.categories.map((bc) => (
              <div key={bc.id} className={styles.catBudgetCard}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        background: `${bc.category.color}33`,
                        color: bc.category.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <CategoryIcon name={bc.category.icon} size={18} />
                    </div>
                    <strong>{bc.category.name}</strong>
                  </div>
                  {statusChip(bc.status, bc.percent)}
                </div>

                <CuteProgressBar percent={bc.percent} height={12} />

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', fontWeight: 700 }}>
                  <span>Đã chi: {formatCurrency(bc.spent, currency)}</span>
                  <span style={{ color: 'var(--mochi-text-secondary)' }}>
                    Hạn mức: {formatCurrency(bc.limitAmount, currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Create / Edit Budget Modal */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            Thiết lập ngân sách Tháng {month}/{year}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <TextField
              label="Tên ngân sách"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              fullWidth
            />
            <TextField
              label="Ngân sách tổng tháng (VND)"
              type="number"
              value={totalLimit}
              onChange={(e) => setTotalLimit(e.target.value)}
              required
              fullWidth
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField
                label="Ngày bắt đầu"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
              <TextField
                label="Ngày kết thúc"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
              <strong>Hạn mức theo danh mục</strong>
              <Button
                size="small"
                startIcon={<Plus size={14} />}
                onClick={() => setCatRows([...catRows, { categoryId: '', limitAmount: '1000000' }])}
              >
                Thêm danh mục
              </Button>
            </div>

            {catRows.map((row, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr auto', gap: 8, alignItems: 'center' }}>
                <FormControl size="small" fullWidth>
                  <InputLabel>Danh mục</InputLabel>
                  <Select
                    label="Danh mục"
                    value={row.categoryId}
                    onChange={(e) => {
                      const next = [...catRows];
                      next[idx].categoryId = e.target.value;
                      setCatRows(next);
                    }}
                  >
                    {categories.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  size="small"
                  label="Giới hạn (VND)"
                  type="number"
                  value={row.limitAmount}
                  onChange={(e) => {
                    const next = [...catRows];
                    next[idx].limitAmount = e.target.value;
                    setCatRows(next);
                  }}
                />
                <IconButton
                  size="small"
                  color="error"
                  onClick={() => setCatRows(catRows.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={16} />
                </IconButton>
              </div>
            ))}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu ngân sách
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleting}
        title="Xóa ngân sách này?"
        message="Bạn có chắc chắn muốn xóa kế hoạch ngân sách tháng này không?"
        onConfirm={handleDelete}
        onClose={() => setDeleting(false)}
      />
    </div>
  );
};
