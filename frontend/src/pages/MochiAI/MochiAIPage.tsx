import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Chip, TextField } from '@mui/material';
import { AlertTriangle, Send, Sparkles, TrendingUp } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { ErrorState, LoadingState } from '../../components/common';
import { formatCurrency } from '../../utils/format';
import styles from './MochiAIPage.module.scss';

interface InsightsData {
  monthLabel: string;
  totalBalance: number;
  thisMonth: { income: number; expense: number };
  prevMonth: { income: number; expense: number };
  savingsRate: number;
  anomalies: Array<{
    name: string;
    currentAmount: number;
    previousAmount: number;
    diff: number;
    changePercent: number;
  }>;
  savingsTips: string[];
  weeklySummaryText: string;
  monthlySummaryText: string;
  geminiConfigured: boolean;
}

interface ChatMessage {
  role: 'ai' | 'user';
  text: string;
  provider?: string;
}

const QUICK_PROMPTS: Array<{
  label: string;
  action: 'habits' | 'anomalies' | 'savings_tips' | 'weekly_summary' | 'monthly_summary';
  prompt: string;
}> = [
  { label: 'Phân tích thói quen', action: 'habits', prompt: 'Phân tích thói quen chi tiêu tháng này của tôi' },
  { label: 'Chi tiêu bất thường', action: 'anomalies', prompt: 'Có danh mục nào chi tiêu tăng bất thường không?' },
  { label: 'Gợi ý tiết kiệm', action: 'savings_tips', prompt: 'Gợi ý cách tiết kiệm cụ thể từ dữ liệu của tôi' },
  { label: 'Tổng kết cuối tuần', action: 'weekly_summary', prompt: 'Tổng kết tài chính 7 ngày gần nhất cho tôi' },
  { label: 'Tổng kết cuối tháng', action: 'monthly_summary', prompt: 'Tổng kết tài chính tháng này cho tôi' },
];

const renderFormattedText = (text: string) =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={idx}>{part.slice(2, -2)}</strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );

export const MochiAIPage: React.FC = () => {
  const { user, dataVersion } = useAuth();
  const currency = user?.settings?.currency || 'VND';

  const [insights, setInsights] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'ai',
      text: 'Chào bạn! Mình là Mochi AI. Toàn bộ câu trả lời của mình đều dựa 100% trên dữ liệu giao dịch thật trong tài khoản của bạn. Bạn muốn mình phân tích điều gì hôm nay?',
    },
  ]);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/ai/insights');
      setInsights(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInsights();
  }, [loadInsights, dataVersion]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (
    text: string,
    action: 'custom' | 'habits' | 'anomalies' | 'savings_tips' | 'weekly_summary' | 'monthly_summary' = 'custom'
  ) => {
    if (!text.trim() || sending) return;
    const clean = text.trim();
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setInput('');
    setSending(true);
    try {
      const res = await api.post('/ai/chat', { message: clean, action });
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: res.data.data.reply, provider: res.data.data.provider },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: `Xin lỗi, Mochi gặp chút sự cố: ${getApiErrorMessage(err)}` },
      ]);
    } finally {
      setSending(false);
    }
  };

  if (loading && !insights) return <LoadingState cards={3} />;
  if (error) return <ErrorState message={error} onRetry={loadInsights} />;
  if (!insights) return null;

  return (
    <div className={styles.page}>
      <div className={styles.insightsCol}>
        <div className={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '1.04rem' }}>Ảnh chụp thực tế ({insights.monthLabel})</strong>
            <Chip
              size="small"
              icon={<Sparkles size={13} />}
              label={insights.geminiConfigured ? 'Gemini AI Live' : 'Real-Data Engine'}
              color={insights.geminiConfigured ? 'secondary' : 'default'}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ padding: 12, borderRadius: 14, background: 'var(--mochi-mint-soft)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>Thu tháng này</div>
              <strong style={{ fontSize: '1.08rem' }}>{formatCurrency(insights.thisMonth.income, currency)}</strong>
            </div>
            <div style={{ padding: 12, borderRadius: 14, background: 'var(--mochi-danger-soft)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>Chi tháng này</div>
              <strong style={{ fontSize: '1.08rem' }}>{formatCurrency(insights.thisMonth.expense, currency)}</strong>
            </div>
          </div>
          <div style={{ fontSize: '0.88rem', color: 'var(--mochi-text-secondary)' }}>
            Tỷ lệ tiết kiệm hiện tại: <strong>{insights.savingsRate}%</strong> • Tổng số dư:{' '}
            <strong>{formatCurrency(insights.totalBalance, currency)}</strong>
          </div>
        </div>

        {/* Anomalies */}
        <div className={styles.card}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} color="var(--mochi-warning)" />
            <strong style={{ fontSize: '1.02rem' }}>Phát hiện chi tiêu tăng bất thường</strong>
          </div>
          {insights.anomalies.length === 0 ? (
            <Alert severity="success" sx={{ borderRadius: '14px' }}>
              Không có danh mục nào tăng đột biến so với tháng trước!
            </Alert>
          ) : (
            insights.anomalies.map((a) => (
              <Alert key={a.name} severity="warning" sx={{ borderRadius: '14px' }}>
                <strong>{a.name}</strong>: {formatCurrency(a.currentAmount, currency)} (tăng{' '}
                <strong>+{a.changePercent}%</strong> so với tháng trước)
              </Alert>
            ))
          )}
        </div>

        {/* Personalized Tips */}
        <div className={styles.card}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={18} color="var(--mochi-mint)" />
            <strong style={{ fontSize: '1.02rem' }}>Gợi ý tiết kiệm từ số liệu thật</strong>
          </div>
          {insights.savingsTips.length === 0 ? (
            <div style={{ color: 'var(--mochi-text-muted)', fontSize: '0.9rem' }}>
              Thêm giao dịch để Mochi tạo gợi ý tiết kiệm cá nhân hóa cho bạn nhé!
            </div>
          ) : (
            insights.savingsTips.map((tip, idx) => (
              <div
                key={idx}
                style={{
                  padding: '11px 13px',
                  borderRadius: 14,
                  background: 'var(--mochi-surface-soft)',
                  border: '1px solid var(--mochi-border)',
                  fontSize: '0.9rem',
                  lineHeight: 1.55,
                }}
              >
                {tip}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Chat Column */}
      <div className={styles.chatCard}>
        <div className={styles.chatHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <MochiMascot mood={sending ? 'thinking' : 'waving'} size={54} animate={true} />
            <div>
              <strong style={{ fontSize: '1.06rem', display: 'block' }}>Trợ lý tài chính Mochi AI</strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--mochi-text-secondary)' }}>
                Phân tích dựa trên giao dịch thật của bạn
              </span>
            </div>
          </div>
        </div>

        <div className={styles.quickChips}>
          {QUICK_PROMPTS.map((q) => (
            <Chip
              key={q.action}
              label={q.label}
              onClick={() => sendMessage(q.prompt, q.action)}
              disabled={sending}
              clickable
              color="primary"
              variant="outlined"
              size="small"
            />
          ))}
        </div>

        <div className={styles.messages}>
          {messages.map((m, idx) => (
            <div key={idx} className={`${styles.bubble} ${m.role === 'ai' ? styles.ai : styles.user}`}>
              {renderFormattedText(m.text)}
            </div>
          ))}
          {sending && (
            <div className={`${styles.bubble} ${styles.ai}`}>
              Mochi đang phân tích số liệu thật của bạn...
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          className={styles.inputRow}
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input, 'custom');
          }}
        >
          <TextField
            size="small"
            placeholder="Hỏi Mochi AI về chi tiêu, ngân sách, tiết kiệm của bạn..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            fullWidth
          />
          <Button type="submit" variant="contained" disabled={sending || !input.trim()} endIcon={<Send size={16} />}>
            Gửi
          </Button>
        </form>
      </div>
    </div>
  );
};
