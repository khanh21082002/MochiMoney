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
  Pagination,
  Select,
  Tab,
  Tabs,
  TextField,
  Tooltip,
} from '@mui/material';
import {
  Edit2,
  Image as ImageIcon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Tag,
  Trash2,
  Zap,
} from 'lucide-react';
import { api, getApiErrorMessage, resolveAssetUrl } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Category,
  CategoryType,
  PaymentMethod,
  RecurringFrequency,
  RecurringTransaction,
  Transaction,
  Wallet,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
} from '../../components/common';
import { TransactionModal } from '../../components/modals/TransactionModal';
import {
  formatCurrency,
  formatDateVN,
  FREQUENCY_LABELS,
  PASTEL_PALETTE,
  PAYMENT_METHOD_LABELS,
  toDateInputValue,
} from '../../utils/format';
import { CategoryIcon, ICON_NAMES } from '../../utils/icons';
import styles from './TransactionsPage.module.scss';

export const TransactionsPage: React.FC<{ initialTab?: number }> = ({ initialTab = 0 }) => {
  const { user, dataVersion, bumpDataVersion } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';

  const [tab, setTab] = useState(initialTab);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  // Transactions state
  const [txList, setTxList] = useState<Transaction[]>([]);
  const [txLoading, setTxLoading] = useState(true);
  const [txError, setTxError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState({ totalIncome: 0, totalExpense: 0 });
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [walletFilter, setWalletFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);

  // Recurring state
  const [recurringList, setRecurringList] = useState<RecurringTransaction[]>([]);
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<RecurringTransaction | null>(null);
  const [deletingRec, setDeletingRec] = useState<RecurringTransaction | null>(null);
  const [recForm, setRecForm] = useState({
    title: '',
    amount: '',
    type: 'EXPENSE' as CategoryType,
    walletId: '',
    categoryId: '',
    paymentMethod: 'BANK_TRANSFER' as PaymentMethod,
    frequency: 'MONTHLY' as RecurringFrequency,
    startDate: toDateInputValue(),
    note: '',
  });

  // Categories state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [deletingCat, setDeletingCat] = useState<Category | null>(null);
  const [catForm, setCatForm] = useState({
    name: '',
    type: 'EXPENSE' as CategoryType,
    icon: 'utensils',
    color: PASTEL_PALETTE[0],
  });

  const loadMeta = useCallback(async () => {
    try {
      const [wRes, cRes] = await Promise.all([api.get('/wallets'), api.get('/categories')]);
      setWallets(wRes.data.data.wallets || []);
      setCategories(cRes.data.data || []);
    } catch {
      // handled per tab
    }
  }, []);

  const loadTransactions = useCallback(async () => {
    setTxLoading(true);
    setTxError('');
    try {
      const res = await api.get('/transactions', {
        params: {
          page,
          limit: 12,
          search: search || undefined,
          type: typeFilter || undefined,
          categoryId: catFilter || undefined,
          walletId: walletFilter || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        },
      });
      setTxList(res.data.data.items || []);
      setTotalPages(res.data.data.pagination.totalPages || 1);
      setSummary(res.data.data.summary);
    } catch (err) {
      setTxError(getApiErrorMessage(err));
    } finally {
      setTxLoading(false);
    }
  }, [page, search, typeFilter, catFilter, walletFilter, startDate, endDate]);

  const loadRecurring = useCallback(async () => {
    try {
      const res = await api.get('/recurring');
      setRecurringList(res.data.data || []);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta, dataVersion]);

  useEffect(() => {
    if (tab === 0) loadTransactions();
    if (tab === 1) loadRecurring();
  }, [tab, loadTransactions, loadRecurring, dataVersion]);

  const handleDeleteTx = async () => {
    if (!deletingTx) return;
    try {
      await api.delete(`/transactions/${deletingTx.id}`);
      showToast('Đã xóa giao dịch và hoàn lại số dư ví!');
      setDeletingTx(null);
      bumpDataVersion();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  // Recurring handlers
  const openRecModal = (rec?: RecurringTransaction) => {
    if (rec) {
      setEditingRec(rec);
      setRecForm({
        title: rec.title,
        amount: String(rec.amount),
        type: rec.type,
        walletId: rec.walletId,
        categoryId: rec.categoryId || '',
        paymentMethod: rec.paymentMethod,
        frequency: rec.frequency,
        startDate: toDateInputValue(rec.startDate),
        note: rec.note || '',
      });
    } else {
      setEditingRec(null);
      const defWallet = wallets.find((w) => w.isDefault) || wallets[0];
      const defCat = categories.find((c) => c.type === 'EXPENSE');
      setRecForm({
        title: '',
        amount: '',
        type: 'EXPENSE',
        walletId: defWallet?.id || '',
        categoryId: defCat?.id || '',
        paymentMethod: 'BANK_TRANSFER',
        frequency: 'MONTHLY',
        startDate: toDateInputValue(),
        note: '',
      });
    }
    setRecModalOpen(true);
  };

  const handleSaveRec = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...recForm,
        amount: Number(recForm.amount),
        categoryId: recForm.categoryId || null,
        startDate: new Date(`${recForm.startDate}T09:00:00`).toISOString(),
      };
      if (editingRec) {
        await api.put(`/recurring/${editingRec.id}`, payload);
        showToast('Đã cập nhật giao dịch định kỳ!');
      } else {
        await api.post('/recurring', payload);
        showToast('Đã tạo giao dịch định kỳ mới!');
      }
      setRecModalOpen(false);
      loadRecurring();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleToggleRec = async (rec: RecurringTransaction) => {
    try {
      await api.patch(`/recurring/${rec.id}/toggle`);
      showToast(rec.isActive ? 'Đã tạm dừng giao dịch định kỳ' : 'Đã kích hoạt lại giao dịch định kỳ');
      loadRecurring();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleRunRecNow = async (rec: RecurringTransaction) => {
    try {
      await api.post(`/recurring/${rec.id}/run`);
      showToast(`Đã ghi nhận giao dịch "${rec.title}" thành công!`);
      bumpDataVersion();
      loadRecurring();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleProcessDue = async () => {
    try {
      const res = await api.post('/recurring/process-due');
      showToast(res.data.message);
      bumpDataVersion();
      loadRecurring();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDeleteRec = async () => {
    if (!deletingRec) return;
    try {
      await api.delete(`/recurring/${deletingRec.id}`);
      showToast('Đã xóa giao dịch định kỳ');
      setDeletingRec(null);
      loadRecurring();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  // Category handlers
  const openCatModal = (cat?: Category) => {
    if (cat) {
      setEditingCat(cat);
      setCatForm({ name: cat.name, type: cat.type, icon: cat.icon, color: cat.color });
    } else {
      setEditingCat(null);
      setCatForm({ name: '', type: 'EXPENSE', icon: 'utensils', color: PASTEL_PALETTE[0] });
    }
    setCatModalOpen(true);
  };

  const handleSaveCat = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingCat) {
        await api.put(`/categories/${editingCat.id}`, {
          name: catForm.name,
          icon: catForm.icon,
          color: catForm.color,
        });
        showToast('Đã cập nhật danh mục!');
      } else {
        await api.post('/categories', catForm);
        showToast('Đã tạo danh mục mới!');
      }
      setCatModalOpen(false);
      loadMeta();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDeleteCat = async () => {
    if (!deletingCat) return;
    try {
      await api.delete(`/categories/${deletingCat.id}`);
      showToast('Đã xóa danh mục');
      setDeletingCat(null);
      loadMeta();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div className={styles.tabsCard}>
          <Tabs value={tab} onChange={(_, v) => setTab(v)}>
            <Tab label="Lịch sử giao dịch" />
            <Tab icon={<Repeat size={16} />} iconPosition="start" label="Giao dịch định kỳ" />
            <Tab icon={<Tag size={16} />} iconPosition="start" label="Danh mục thu chi" />
          </Tabs>
        </div>

        {tab === 0 && (
          <Button
            variant="contained"
            startIcon={<Plus size={18} />}
            onClick={() => {
              setEditingTx(null);
              setTxModalOpen(true);
            }}
          >
            Thêm giao dịch
          </Button>
        )}
        {tab === 1 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Button variant="outlined" startIcon={<RefreshCw size={16} />} onClick={handleProcessDue}>
              Đồng bộ đến hạn
            </Button>
            <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openRecModal()}>
              Tạo định kỳ
            </Button>
          </div>
        )}
        {tab === 2 && (
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openCatModal()}>
            Tạo danh mục mới
          </Button>
        )}
      </div>

      {/* TAB 0: TRANSACTIONS */}
      {tab === 0 && (
        <>
          <div className={styles.filterCard}>
            <TextField
              size="small"
              label="Tìm tên giao dịch hoặc ghi chú"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <FormControl size="small">
              <InputLabel>Loại</InputLabel>
              <Select
                label="Loại"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
              >
                <MenuItem value="">Tất cả</MenuItem>
                <MenuItem value="EXPENSE">Chi tiêu</MenuItem>
                <MenuItem value="INCOME">Thu nhập</MenuItem>
                <MenuItem value="TRANSFER">Chuyển ví</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small">
              <InputLabel>Danh mục</InputLabel>
              <Select
                label="Danh mục"
                value={catFilter}
                onChange={(e) => {
                  setCatFilter(e.target.value);
                  setPage(1);
                }}
              >
                <MenuItem value="">Tất cả</MenuItem>
                {categories.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              size="small"
              label="Từ ngày"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
            />
            <TextField
              size="small"
              label="Đến ngày"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className={styles.summaryStrip}>
            <StatCard
              label="Tổng thu (theo bộ lọc)"
              value={formatCurrency(summary.totalIncome, currency)}
              icon={<Plus size={18} />}
              tintBg="var(--mochi-mint-soft)"
              tintColor="var(--mochi-mint)"
            />
            <StatCard
              label="Tổng chi (theo bộ lọc)"
              value={formatCurrency(summary.totalExpense, currency)}
              icon={<Trash2 size={18} />}
              tintBg="var(--mochi-danger-soft)"
              tintColor="var(--mochi-danger)"
            />
          </div>

          {txLoading ? (
            <LoadingState cards={3} />
          ) : txError ? (
            <ErrorState message={txError} onRetry={loadTransactions} />
          ) : txList.length === 0 ? (
            <EmptyState
              title="Không tìm thấy giao dịch nào"
              description="Thử thay đổi bộ lọc hoặc nhấn Thêm giao dịch để bắt đầu ghi chép nhé!"
              actionLabel="Thêm giao dịch"
              onAction={() => {
                setEditingTx(null);
                setTxModalOpen(true);
              }}
            />
          ) : (
            <div className={styles.listCard}>
              {txList.map((tx) => (
                <div key={tx.id} className={styles.txRow}>
                  <div className={styles.txLeft}>
                    <div
                      className={styles.iconBox}
                      style={{
                        background: `${tx.category?.color || '#C5B4E3'}33`,
                        color: tx.category?.color || '#8B6FE0',
                      }}
                    >
                      <CategoryIcon name={tx.category?.icon || 'wallet'} size={20} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>{tx.title}</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-muted)' }}>
                        {tx.category?.name || (tx.type === 'TRANSFER' ? 'Chuyển ví nội bộ' : 'Khác')} •{' '}
                        {tx.wallet?.name}
                        {tx.toWallet ? ` → ${tx.toWallet.name}` : ''} •{' '}
                        {PAYMENT_METHOD_LABELS[tx.paymentMethod]} • {formatDateVN(tx.transactionDate)}
                      </div>
                      {tx.note && (
                        <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-secondary)', marginTop: 3 }}>
                          {tx.note}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={styles.txRight}>
                    <strong
                      style={{
                        fontSize: '1.02rem',
                        color:
                          tx.type === 'INCOME'
                            ? 'var(--mochi-mint)'
                            : tx.type === 'TRANSFER'
                            ? 'var(--mochi-lavender)'
                            : 'var(--mochi-danger)',
                      }}
                    >
                      {tx.type === 'INCOME' ? '+' : tx.type === 'TRANSFER' ? '⇄ ' : '-'}
                      {formatCurrency(tx.amount, currency)}
                    </strong>
                    {tx.receiptUrl && (
                      <Tooltip title="Xem hóa đơn">
                        <IconButton size="small" onClick={() => setPreviewReceipt(tx.receiptUrl!)}>
                          <ImageIcon size={17} />
                        </IconButton>
                      </Tooltip>
                    )}
                    {tx.type !== 'TRANSFER' && (
                      <Tooltip title="Chỉnh sửa">
                        <IconButton
                          size="small"
                          onClick={() => {
                            setEditingTx(tx);
                            setTxModalOpen(true);
                          }}
                        >
                          <Edit2 size={17} />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title="Xóa">
                      <IconButton size="small" color="error" onClick={() => setDeletingTx(tx)}>
                        <Trash2 size={17} />
                      </IconButton>
                    </Tooltip>
                  </div>
                </div>
              ))}

              {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 10 }}>
                  <Pagination
                    count={totalPages}
                    page={page}
                    onChange={(_, p) => setPage(p)}
                    color="primary"
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* TAB 1: RECURRING TRANSACTIONS */}
      {tab === 1 && (
        <div className={styles.listCard}>
          {recurringList.length === 0 ? (
            <EmptyState
              title="Chưa có giao dịch định kỳ"
              description="Thiết lập tiền thuê nhà, điện nước, Internet hoặc tiền lương để tự động ghi nhận đúng hẹn!"
              actionLabel="Tạo giao dịch định kỳ"
              onAction={() => openRecModal()}
            />
          ) : (
            recurringList.map((rec) => (
              <div key={rec.id} className={styles.txRow}>
                <div className={styles.txLeft}>
                  <div
                    className={styles.iconBox}
                    style={{
                      background: `${rec.category?.color || '#A8D8EA'}33`,
                      color: rec.category?.color || '#6EC3E6',
                    }}
                  >
                    <CategoryIcon name={rec.category?.icon || 'repeat'} size={20} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>{rec.title}</strong>
                      <Chip label={FREQUENCY_LABELS[rec.frequency]} size="small" />
                      <Chip
                        label={rec.isActive ? 'Đang chạy' : 'Tạm dừng'}
                        size="small"
                        color={rec.isActive ? 'success' : 'default'}
                      />
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-muted)', marginTop: 4 }}>
                      {rec.wallet?.name} • Kỳ tiếp theo: {formatDateVN(rec.nextRunDate)}
                      {rec.lastRunAt ? ` • Chạy gần nhất: ${formatDateVN(rec.lastRunAt)}` : ''}
                    </div>
                  </div>
                </div>

                <div className={styles.txRight}>
                  <strong
                    style={{
                      color: rec.type === 'INCOME' ? 'var(--mochi-mint)' : 'var(--mochi-danger)',
                    }}
                  >
                    {rec.type === 'INCOME' ? '+' : '-'}
                    {formatCurrency(rec.amount, currency)}
                  </strong>
                  <Tooltip title="Thực thi ngay">
                    <IconButton size="small" color="primary" onClick={() => handleRunRecNow(rec)}>
                      <Zap size={17} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={rec.isActive ? 'Tạm dừng' : 'Tiếp tục'}>
                    <IconButton size="small" onClick={() => handleToggleRec(rec)}>
                      {rec.isActive ? <Pause size={17} /> : <Play size={17} />}
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Sửa">
                    <IconButton size="small" onClick={() => openRecModal(rec)}>
                      <Edit2 size={17} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Xóa">
                    <IconButton size="small" color="error" onClick={() => setDeletingRec(rec)}>
                      <Trash2 size={17} />
                    </IconButton>
                  </Tooltip>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: CATEGORIES */}
      {tab === 2 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div>
            <h3 style={{ margin: '0 0 12px', fontWeight: 800 }}>Danh mục Chi tiêu</h3>
            <div className={styles.catGrid}>
              {categories
                .filter((c) => c.type === 'EXPENSE')
                .map((c) => (
                  <div key={c.id} className={styles.catCard}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <div
                        className={styles.iconBox}
                        style={{ background: `${c.color}33`, color: c.color }}
                      >
                        <CategoryIcon name={c.icon} size={19} />
                      </div>
                      <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {c.name}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', flexShrink: 0 }}>
                      <IconButton size="small" onClick={() => openCatModal(c)}>
                        <Edit2 size={15} />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => setDeletingCat(c)}>
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 12px', fontWeight: 800 }}>Danh mục Thu nhập</h3>
            <div className={styles.catGrid}>
              {categories
                .filter((c) => c.type === 'INCOME')
                .map((c) => (
                  <div key={c.id} className={styles.catCard}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <div
                        className={styles.iconBox}
                        style={{ background: `${c.color}33`, color: c.color }}
                      >
                        <CategoryIcon name={c.icon} size={19} />
                      </div>
                      <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {c.name}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', flexShrink: 0 }}>
                      <IconButton size="small" onClick={() => openCatModal(c)}>
                        <Edit2 size={15} />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => setDeletingCat(c)}>
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <TransactionModal
        open={txModalOpen}
        initialTransaction={editingTx}
        onClose={() => setTxModalOpen(false)}
        onSaved={() => {
          bumpDataVersion();
          loadTransactions();
        }}
      />

      <Dialog open={Boolean(previewReceipt)} onClose={() => setPreviewReceipt(null)} maxWidth="sm">
        <DialogTitle>Ảnh hóa đơn đính kèm</DialogTitle>
        <DialogContent>
          {previewReceipt && (
            <img
              src={resolveAssetUrl(previewReceipt)}
              alt="Hóa đơn"
              style={{ maxWidth: '100%', borderRadius: 14 }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Recurring Modal */}
      <Dialog open={recModalOpen} onClose={() => setRecModalOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSaveRec}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {editingRec ? 'Chỉnh sửa giao dịch định kỳ' : 'Tạo giao dịch định kỳ'}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <TextField
              label="Tên khoản thu/chi định kỳ"
              placeholder="VD: Tiền thuê nhà, Internet FPT, Lương..."
              value={recForm.title}
              onChange={(e) => setRecForm({ ...recForm, title: e.target.value })}
              required
              fullWidth
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <FormControl fullWidth>
                <InputLabel>Loại</InputLabel>
                <Select
                  label="Loại"
                  value={recForm.type}
                  onChange={(e) =>
                    setRecForm({ ...recForm, type: e.target.value as CategoryType, categoryId: '' })
                  }
                >
                  <MenuItem value="EXPENSE">Chi tiêu</MenuItem>
                  <MenuItem value="INCOME">Thu nhập</MenuItem>
                </Select>
              </FormControl>
              <TextField
                label="Số tiền (VND)"
                type="number"
                value={recForm.amount}
                onChange={(e) => setRecForm({ ...recForm, amount: e.target.value })}
                required
                fullWidth
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <FormControl fullWidth>
                <InputLabel>Chu kỳ lặp</InputLabel>
                <Select
                  label="Chu kỳ lặp"
                  value={recForm.frequency}
                  onChange={(e) =>
                    setRecForm({ ...recForm, frequency: e.target.value as RecurringFrequency })
                  }
                >
                  <MenuItem value="DAILY">Hằng ngày</MenuItem>
                  <MenuItem value="WEEKLY">Hằng tuần</MenuItem>
                  <MenuItem value="MONTHLY">Hằng tháng</MenuItem>
                  <MenuItem value="YEARLY">Hằng năm</MenuItem>
                </Select>
              </FormControl>
              <TextField
                label="Ngày bắt đầu"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={recForm.startDate}
                onChange={(e) => setRecForm({ ...recForm, startDate: e.target.value })}
                required
                fullWidth
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <FormControl fullWidth required>
                <InputLabel>Ví áp dụng</InputLabel>
                <Select
                  label="Ví áp dụng"
                  value={recForm.walletId}
                  onChange={(e) => setRecForm({ ...recForm, walletId: e.target.value })}
                >
                  {wallets.map((w) => (
                    <MenuItem key={w.id} value={w.id}>
                      {w.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>Danh mục</InputLabel>
                <Select
                  label="Danh mục"
                  value={recForm.categoryId}
                  onChange={(e) => setRecForm({ ...recForm, categoryId: e.target.value })}
                >
                  {categories
                    .filter((c) => c.type === recForm.type)
                    .map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.name}
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
            </div>
            <TextField
              label="Ghi chú"
              value={recForm.note}
              onChange={(e) => setRecForm({ ...recForm, note: e.target.value })}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setRecModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu định kỳ
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Category Modal */}
      <Dialog open={catModalOpen} onClose={() => setCatModalOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleSaveCat}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {editingCat ? 'Sửa danh mục' : 'Tạo danh mục mới'}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <TextField
              label="Tên danh mục"
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              required
              fullWidth
            />
            {!editingCat && (
              <FormControl fullWidth>
                <InputLabel>Loại danh mục</InputLabel>
                <Select
                  label="Loại danh mục"
                  value={catForm.type}
                  onChange={(e) => setCatForm({ ...catForm, type: e.target.value as CategoryType })}
                >
                  <MenuItem value="EXPENSE">Chi tiêu</MenuItem>
                  <MenuItem value="INCOME">Thu nhập</MenuItem>
                </Select>
              </FormControl>
            )}
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: 8 }}>Chọn màu pastel</div>
              <div className={styles.pickerGrid}>
                {PASTEL_PALETTE.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className={`${styles.colorSwatch} ${catForm.color === col ? styles.selected : ''}`}
                    style={{ background: col }}
                    onClick={() => setCatForm({ ...catForm, color: col })}
                  />
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: 8 }}>Chọn icon</div>
              <div className={styles.pickerGrid}>
                {ICON_NAMES.slice(0, 18).map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    className={`${styles.iconBtn} ${catForm.icon === ic ? styles.selected : ''}`}
                    onClick={() => setCatForm({ ...catForm, icon: ic })}
                  >
                    <CategoryIcon name={ic} size={17} />
                  </button>
                ))}
              </div>
            </div>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setCatModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu danh mục
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Confirm Dialogs */}
      <ConfirmDialog
        open={Boolean(deletingTx)}
        title="Xóa giao dịch này?"
        message={`Bạn chắc chắn muốn xóa "${deletingTx?.title}"? Số dư ví sẽ được tự động cập nhật lại.`}
        onConfirm={handleDeleteTx}
        onClose={() => setDeletingTx(null)}
      />
      <ConfirmDialog
        open={Boolean(deletingRec)}
        title="Xóa giao dịch định kỳ?"
        message={`Bạn có chắc muốn xóa quy tắc định kỳ "${deletingRec?.title}"?`}
        onConfirm={handleDeleteRec}
        onClose={() => setDeletingRec(null)}
      />
      <ConfirmDialog
        open={Boolean(deletingCat)}
        title="Xóa danh mục?"
        message={`Xóa danh mục "${deletingCat?.name}"? Các giao dịch cũ vẫn được giữ nguyên.`}
        onConfirm={handleDeleteCat}
        onClose={() => setDeletingCat(null)}
      />
    </div>
  );
};
