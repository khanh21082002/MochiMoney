import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
} from '@mui/material';
import {
  CheckCircle2,
  Clock,
  Crown,
  Headphones,
  MessageSquareHeart,
  Send,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { VipBadge } from '../../components/common/VipBadge';
import { EmptyState, ErrorState, LoadingState } from '../../components/common';
import { formatDateVN } from '../../utils/format';
import styles from './SupportPage.module.scss';

interface SupportTicketItem {
  id: string;
  subject: string;
  message: string;
  category: 'BILLING' | 'BUG' | 'FEATURE' | 'ACCOUNT' | 'OTHER';
  priority: 'NORMAL' | 'VIP';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  adminReply?: string | null;
  repliedAt?: string | null;
  createdAt: string;
}

interface SupportResponse {
  isVip: boolean;
  plan: string;
  planName: string;
  slaLabel: string;
  stats: {
    total: number;
    openCount: number;
    resolvedCount: number;
  };
  tickets: SupportTicketItem[];
}

const CATEGORY_LABELS: Record<SupportTicketItem['category'], string> = {
  BILLING: 'Thanh toán & Gói Pro',
  BUG: 'Báo lỗi ứng dụng',
  FEATURE: 'Góp ý tính năng',
  ACCOUNT: 'Tài khoản & Bảo mật',
  OTHER: 'Khác',
};

const STATUS_META: Record<
  SupportTicketItem['status'],
  { label: string; color: 'warning' | 'info' | 'success' | 'default' }
> = {
  OPEN: { label: 'Đã tiếp nhận', color: 'warning' },
  IN_PROGRESS: { label: 'Đang xử lý', color: 'info' },
  RESOLVED: { label: 'Đã giải quyết', color: 'success' },
  CLOSED: { label: 'Đã đóng', color: 'default' },
};

export const SupportPage: React.FC = () => {
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<SupportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketItem['category']>('OTHER');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTickets = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await api.get('/support/tickets');
      setData(res.data.data);
    } catch (err) {
      if (!silent) setError(getApiErrorMessage(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
    const onSupportUpdate = () => loadTickets(true);
    window.addEventListener('mochi-support-updated', onSupportUpdate);
    return () => window.removeEventListener('mochi-support-updated', onSupportUpdate);
  }, [loadTickets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/support/tickets', {
        subject: subject.trim(),
        category,
        message: message.trim(),
      });
      showToast(res.data.message || 'Đã gửi yêu cầu hỗ trợ thành công!');
      setSubject('');
      setMessage('');
      setCategory('OTHER');
      await loadTickets(true);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) return <LoadingState cards={2} />;
  if (error) return <ErrorState message={error} onRetry={() => loadTickets()} />;
  if (!data) return null;

  return (
    <div className={styles.page}>
      {/* Hero Banner */}
      <section className={`${styles.hero} ${data.isVip ? styles.heroVip : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <MochiMascot mood={data.isVip ? 'celebrating' : 'waving'} size={76} animate={true} />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1.42rem', fontWeight: 900 }}>
                {data.isVip ? 'Kênh Hỗ trợ Ưu tiên Mochi Pro VIP' : 'Trung tâm Hỗ trợ Mochi Money'}
              </h2>
              {data.isVip && <VipBadge size="md" label="MOCHI PRO VIP" />}
            </div>
            <p style={{ margin: '6px 0 0', color: 'var(--mochi-text-secondary)', fontSize: '0.92rem' }}>
              {data.slaLabel}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <Chip
                size="small"
                icon={data.isVip ? <Zap size={14} /> : <Clock size={14} />}
                color={data.isVip ? 'warning' : 'default'}
                label={data.isVip ? 'Ghim lên đầu hàng chờ Admin' : `Gói hiện tại: ${data.planName}`}
              />
              <Chip
                size="small"
                icon={<ShieldCheck size={14} />}
                color="success"
                variant="outlined"
                label={`${data.stats.resolvedCount} yêu cầu đã giải quyết`}
              />
            </div>
          </div>
        </div>

        {!data.isVip && (
          <Button
            variant="contained"
            color="secondary"
            startIcon={<Crown size={16} />}
            onClick={() => navigate('/pricing')}
          >
            Lên Pro Năm nhận VIP & Hỗ trợ ưu tiên
          </Button>
        )}
      </section>

      {!data.isVip && (
        <Alert
          severity="info"
          icon={<Crown size={20} />}
          sx={{ borderRadius: '16px' }}
          action={
            <Button size="small" variant="outlined" onClick={() => navigate('/pricing')}>
              Xem gói Pro Năm
            </Button>
          }
        >
          Thành viên <strong>Mochi Pro Năm</strong> sở hữu <strong>Huy hiệu Mochi Pro VIP ánh kim</strong> hiển thị trên hồ sơ & nhóm chia bill, đồng thời mọi yêu cầu hỗ trợ đều được <strong>ghim ưu tiên trên cùng và phản hồi trong vòng 2 giờ</strong>.
        </Alert>
      )}

      <div className={styles.grid}>
        {/* Left: Create Support Ticket Form */}
        <form className={styles.card} onSubmit={handleSubmit}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <strong style={{ fontSize: '1.06rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Headphones size={19} color="var(--mochi-pink)" />
              Gửi yêu cầu hỗ trợ
            </strong>
            {data.isVip && <VipBadge size="xs" label="ƯU TIÊN VIP" />}
          </div>

          <FormControl fullWidth size="small">
            <InputLabel>Chủ đề cần hỗ trợ</InputLabel>
            <Select
              label="Chủ đề cần hỗ trợ"
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportTicketItem['category'])}
            >
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Tiêu đề ngắn gọn"
            placeholder="VD: Hỗ trợ đồng bộ biến động số dư Vietcombank..."
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            fullWidth
          />

          <TextField
            label="Mô tả chi tiết vấn đề / yêu cầu của bạn"
            placeholder="Mô tả rõ tình huống bạn đang gặp để đội ngũ Mochi hỗ trợ nhanh nhất nhé..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            multiline
            minRows={4}
            required
            fullWidth
          />

          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={submitting}
            startIcon={data.isVip ? <Sparkles size={17} /> : <Send size={17} />}
          >
            {submitting
              ? 'Đang gửi yêu cầu...'
              : data.isVip
              ? 'Gửi yêu cầu ưu tiên VIP'
              : 'Gửi yêu cầu hỗ trợ'}
          </Button>
        </form>

        {/* Right: Ticket History */}
        <div className={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '1.06rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <MessageSquareHeart size={19} color="var(--mochi-lavender)" />
              Lịch sử yêu cầu của bạn ({data.tickets.length})
            </strong>
            {data.stats.openCount > 0 && (
              <Chip size="small" color="warning" label={`${data.stats.openCount} đang mở`} />
            )}
          </div>

          {data.tickets.length === 0 ? (
            <EmptyState
              title="Bạn chưa có yêu cầu hỗ trợ nào"
              description="Nếu cần hỗ trợ kỹ thuật, thanh toán hoặc góp ý tính năng mới, hãy gửi tin nhắn cho Mochi ở khung bên cạnh nhé!"
              mood="happy"
            />
          ) : (
            <div className={styles.ticketList}>
              {data.tickets.map((t) => {
                const st = STATUS_META[t.status];
                return (
                  <div
                    key={t.id}
                    className={`${styles.ticketItem} ${t.priority === 'VIP' ? styles.ticketItemVip : ''}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{t.subject}</strong>
                        {t.priority === 'VIP' && <VipBadge size="xs" label="VIP ƯU TIÊN" />}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <Chip size="small" variant="outlined" label={CATEGORY_LABELS[t.category]} />
                        <Chip size="small" color={st.color} label={st.label} />
                      </div>
                    </div>

                    <div style={{ fontSize: '0.88rem', color: 'var(--mochi-text-secondary)', whiteSpace: 'pre-wrap' }}>
                      {t.message}
                    </div>

                    {t.adminReply && (
                      <div className={styles.replyBox}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, marginBottom: 4 }}>
                          <CheckCircle2 size={15} color="var(--mochi-mint)" />
                          <span>Phản hồi từ Đội ngũ Mochi Money</span>
                          {t.repliedAt && (
                            <span style={{ fontWeight: 500, fontSize: '0.76rem', color: 'var(--mochi-text-muted)' }}>
                              • {formatDateVN(t.repliedAt, 'DD/MM/YYYY HH:mm')}
                            </span>
                          )}
                        </div>
                        <div style={{ whiteSpace: 'pre-wrap' }}>{t.adminReply}</div>
                      </div>
                    )}

                    <div style={{ fontSize: '0.75rem', color: 'var(--mochi-text-muted)' }}>
                      Gửi lúc {formatDateVN(t.createdAt, 'DD/MM/YYYY HH:mm')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
