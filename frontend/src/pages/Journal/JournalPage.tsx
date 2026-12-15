import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Pagination,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { FinancialNote } from '../../types';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '../../components/common';
import { formatCurrency, formatDateVN, toDateInputValue } from '../../utils/format';
import styles from './JournalPage.module.scss';

const MOOD_LABELS: Record<string, string> = {
  happy: 'Vui vẻ',
  proud: 'Tự hào',
  neutral: 'Bình thường',
  worried: 'Cần chú ý',
};

export const JournalPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';

  const [notes, setNotes] = useState<FinancialNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinancialNote | null>(null);
  const [deleting, setDeleting] = useState<FinancialNote | null>(null);

  const [form, setForm] = useState({
    entryDate: toDateInputValue(),
    spentToday: '',
    unnecessaryExpense: '',
    savedToday: '0',
    financialPlan: '',
    mood: 'happy' as FinancialNote['mood'],
  });

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/notes', { params: { page, limit: 10, search: search || undefined } });
      setNotes(res.data.data.items || []);
      setTotalPages(res.data.data.pagination.totalPages || 1);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const openModal = (note?: FinancialNote) => {
    if (note) {
      setEditing(note);
      setForm({
        entryDate: toDateInputValue(note.entryDate),
        spentToday: note.spentToday || '',
        unnecessaryExpense: note.unnecessaryExpense || '',
        savedToday: String(note.savedToday),
        financialPlan: note.financialPlan || '',
        mood: note.mood,
      });
    } else {
      setEditing(null);
      setForm({
        entryDate: toDateInputValue(),
        spentToday: '',
        unnecessaryExpense: '',
        savedToday: '0',
        financialPlan: '',
        mood: 'happy',
      });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        entryDate: new Date(`${form.entryDate}T18:00:00`).toISOString(),
        spentToday: form.spentToday.trim() || null,
        unnecessaryExpense: form.unnecessaryExpense.trim() || null,
        savedToday: Number(form.savedToday || 0),
        financialPlan: form.financialPlan.trim() || null,
        mood: form.mood,
      };
      if (editing) {
        await api.put(`/notes/${editing.id}`, payload);
        showToast('Đã cập nhật nhật ký tài chính!');
      } else {
        await api.post('/notes', payload);
        showToast('Đã lưu trang nhật ký hôm nay!');
      }
      setModalOpen(false);
      loadNotes();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/notes/${deleting.id}`);
      showToast('Đã xóa ghi chú');
      setDeleting(null);
      loadNotes();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h2 style={{ margin: 0, fontWeight: 800 }}>Nhật ký tài chính</h2>
          <span style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.92rem' }}>
            Ghi lại cảm nhận chi tiêu mỗi ngày theo dòng thời gian
          </span>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <TextField
            size="small"
            placeholder="Tìm trong nhật ký..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openModal()}>
            Viết nhật ký hôm nay
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState cards={2} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadNotes} />
      ) : notes.length === 0 ? (
        <EmptyState
          title="Nhật ký tài chính còn trống"
          description="Dành 2 phút mỗi tối cùng Mochi để tổng kết hôm nay bạn đã tiêu gì và tiết kiệm được bao nhiêu nhé!"
          actionLabel="Viết trang đầu tiên"
          onAction={() => openModal()}
          mood="happy"
        />
      ) : (
        <>
          <div className={styles.timeline}>
            {notes.map((n) => (
              <div key={n.id} className={styles.entry}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <strong style={{ fontSize: '1.05rem' }}>{formatDateVN(n.entryDate)}</strong>
                    <Chip label={MOOD_LABELS[n.mood] || n.mood} size="small" />
                    {n.savedToday > 0 && (
                      <Chip
                        label={`Tiết kiệm: ${formatCurrency(n.savedToday, currency)}`}
                        size="small"
                        color="success"
                      />
                    )}
                  </div>
                  <div>
                    <IconButton size="small" onClick={() => openModal(n)}>
                      <Edit2 size={16} />
                    </IconButton>
                    <IconButton size="small" color="error" onClick={() => setDeleting(n)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                </div>

                <div className={styles.gridFields}>
                  <div className={styles.fieldBox}>
                    <label>Hôm nay đã tiêu tiền vào đâu?</label>
                    <p>{n.spentToday || 'Chưa ghi chú'}</p>
                  </div>
                  <div className={styles.fieldBox}>
                    <label>Khoản chi nào không cần thiết?</label>
                    <p>{n.unnecessaryExpense || 'Không có khoản chi thừa'}</p>
                  </div>
                  <div className={styles.fieldBox}>
                    <label>Ghi chú kế hoạch tài chính</label>
                    <p>{n.financialPlan || 'Chưa ghi chú'}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <Pagination count={totalPages} page={page} onChange={(_, p) => setPage(p)} color="primary" />
            </div>
          )}
        </>
      )}

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            {editing ? 'Chỉnh sửa nhật ký' : 'Ghi chú nhật ký tài chính'}
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField
                label="Ngày"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={form.entryDate}
                onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
                required
              />
              <TextField
                label="Hôm nay tiết kiệm được (VND)"
                type="number"
                value={form.savedToday}
                onChange={(e) => setForm({ ...form, savedToday: e.target.value })}
              />
            </div>

            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 6 }}>Tâm trạng tài chính hôm nay:</div>
              <ToggleButtonGroup
                value={form.mood}
                exclusive
                size="small"
                onChange={(_, v) => v && setForm({ ...form, mood: v })}
              >
                <ToggleButton value="happy">Vui vẻ</ToggleButton>
                <ToggleButton value="proud">Tự hào</ToggleButton>
                <ToggleButton value="neutral">Bình thường</ToggleButton>
                <ToggleButton value="worried">Cần chú ý</ToggleButton>
              </ToggleButtonGroup>
            </div>

            <TextField
              label="Hôm nay đã tiêu tiền vào đâu?"
              value={form.spentToday}
              onChange={(e) => setForm({ ...form, spentToday: e.target.value })}
              multiline
              minRows={2}
              fullWidth
            />
            <TextField
              label="Khoản chi nào không cần thiết?"
              value={form.unnecessaryExpense}
              onChange={(e) => setForm({ ...form, unnecessaryExpense: e.target.value })}
              multiline
              minRows={2}
              fullWidth
            />
            <TextField
              label="Ghi chú kế hoạch tài chính"
              value={form.financialPlan}
              onChange={(e) => setForm({ ...form, financialPlan: e.target.value })}
              multiline
              minRows={2}
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setModalOpen(false)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu nhật ký
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Xóa trang nhật ký này?"
        message="Bạn có chắc chắn muốn xóa ghi chú tài chính này không?"
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
};
