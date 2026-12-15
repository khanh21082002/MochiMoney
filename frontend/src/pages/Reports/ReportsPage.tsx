import React, { useCallback, useEffect, useState } from 'react';
import { Button, ToggleButton, ToggleButtonGroup } from '@mui/material';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileSpreadsheet,
  FileText,
  Percent,
  PiggyBank,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  CuteProgressBar,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
} from '../../components/common';
import { formatCurrency, formatShortCurrency } from '../../utils/format';
import styles from './ReportsPage.module.scss';

type ReportPeriod = 'day' | 'week' | 'month' | 'quarter' | 'year';

interface ReportAnalytics {
  period: ReportPeriod;
  periodLabel: string;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netSavings: number;
    savingsRate: number;
    transactionCount: number;
  };
  spendingTrend: Array<{ label: string; income: number; expense: number; net: number }>;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    color: string;
    amount: number;
    count: number;
    percent: number;
  }>;
  topCategories: Array<{
    categoryId: string;
    name: string;
    color: string;
    amount: number;
    count: number;
    percent: number;
  }>;
  monthlyComparison: Array<{
    monthKey: string;
    label: string;
    income: number;
    expense: number;
    savings: number;
    savingsRate: number;
  }>;
}

export const ReportsPage: React.FC = () => {
  const { user, dataVersion } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';

  const [period, setPeriod] = useState<ReportPeriod>('month');
  const [data, setData] = useState<ReportAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/reports/analytics', { params: { period } });
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics, dataVersion]);

  const handleExport = async (format: 'excel' | 'pdf') => {
    setExporting(format);
    try {
      const res = await api.get(`/reports/export/${format}`, {
        params: { period },
        responseType: 'blob',
      });
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mochi-money-report-${period}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Đã xuất báo cáo ${ext.toUpperCase()} thành công!`);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <ToggleButtonGroup
          value={period}
          exclusive
          size="small"
          onChange={(_, v) => v && setPeriod(v)}
          sx={{
            bgcolor: 'var(--mochi-surface)',
            p: 0.5,
            borderRadius: '14px',
            border: '1px solid var(--mochi-border)',
            '& .MuiToggleButton-root': {
              border: 'none',
              borderRadius: '10px !important',
              px: 1.8,
              fontWeight: 700,
            },
          }}
        >
          <ToggleButton value="day">Ngày</ToggleButton>
          <ToggleButton value="week">Tuần</ToggleButton>
          <ToggleButton value="month">Tháng</ToggleButton>
          <ToggleButton value="quarter">Quý</ToggleButton>
          <ToggleButton value="year">Năm</ToggleButton>
        </ToggleButtonGroup>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            startIcon={<FileSpreadsheet size={17} />}
            disabled={exporting !== null}
            onClick={() => handleExport('excel')}
          >
            {exporting === 'excel' ? 'Đang xuất...' : 'Xuất Excel'}
          </Button>
          <Button
            variant="contained"
            startIcon={<FileText size={17} />}
            disabled={exporting !== null}
            onClick={() => handleExport('pdf')}
          >
            {exporting === 'pdf' ? 'Đang xuất...' : 'Xuất PDF'}
          </Button>
        </div>
      </div>

      {loading && !data ? (
        <LoadingState cards={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAnalytics} />
      ) : !data ? null : (
        <>
          <div className={styles.kpiGrid}>
            <StatCard
              label="Tổng thu nhập"
              value={formatCurrency(data.summary.totalIncome, currency)}
              subtitle={data.periodLabel}
              icon={<ArrowDownLeft size={20} />}
              tintBg="var(--mochi-mint-soft)"
              tintColor="var(--mochi-mint)"
            />
            <StatCard
              label="Tổng chi tiêu"
              value={formatCurrency(data.summary.totalExpense, currency)}
              subtitle={`${data.summary.transactionCount} giao dịch`}
              icon={<ArrowUpRight size={20} />}
              tintBg="var(--mochi-danger-soft)"
              tintColor="var(--mochi-danger)"
            />
            <StatCard
              label="Tiết kiệm ròng"
              value={formatCurrency(data.summary.netSavings, currency)}
              subtitle="Thu nhập trừ chi tiêu"
              icon={<PiggyBank size={20} />}
              tintBg="var(--mochi-lavender-soft)"
              tintColor="var(--mochi-lavender)"
            />
            <StatCard
              label="Tỷ lệ tiết kiệm"
              value={`${data.summary.savingsRate}%`}
              subtitle={data.summary.savingsRate >= 20 ? 'Rất lý tưởng (>=20%)' : 'Mục tiêu gợi ý: >=20%'}
              icon={<Percent size={20} />}
              tintBg="var(--mochi-peach-soft)"
              tintColor="var(--mochi-peach)"
            />
          </div>

          <div className={styles.chartsGrid}>
            {/* Spending Trend */}
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>Xu hướng Thu nhập & Chi tiêu ({data.periodLabel})</h3>
              {data.spendingTrend.length === 0 ? (
                <EmptyState title="Chưa có dữ liệu xu hướng" description="Thêm giao dịch để xem xu hướng chi tiêu." />
              ) : (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer>
                    <AreaChart data={data.spendingTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--mochi-border)" />
                      <XAxis dataKey="label" stroke="var(--mochi-text-muted)" fontSize={12} />
                      <YAxis stroke="var(--mochi-text-muted)" fontSize={12} tickFormatter={formatShortCurrency} />
                      <RechartsTooltip formatter={(v: number) => formatCurrency(v, currency)} />
                      <Area type="monotone" dataKey="income" name="Thu nhập" stroke="#48C79B" fill="#98E2C666" strokeWidth={2.5} />
                      <Area type="monotone" dataKey="expense" name="Chi tiêu" stroke="#EE7B9B" fill="#F7A8B866" strokeWidth={2.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Category Pie */}
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>Chi tiêu theo danh mục</h3>
              {data.categoryBreakdown.length === 0 ? (
                <EmptyState title="Chưa có chi tiêu" description="Chi tiêu theo danh mục sẽ hiển thị tại đây." />
              ) : (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie
                        data={data.categoryBreakdown}
                        dataKey="amount"
                        nameKey="name"
                        innerRadius={58}
                        outerRadius={96}
                        paddingAngle={3}
                      >
                        {data.categoryBreakdown.map((c) => (
                          <Cell key={c.categoryId} fill={c.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip formatter={(v: number) => formatCurrency(v, currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Month-over-Month Comparison */}
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>So sánh thu chi 6 tháng gần nhất</h3>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={data.monthlyComparison}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--mochi-border)" />
                    <XAxis dataKey="label" stroke="var(--mochi-text-muted)" fontSize={12} />
                    <YAxis stroke="var(--mochi-text-muted)" fontSize={12} tickFormatter={formatShortCurrency} />
                    <RechartsTooltip formatter={(v: number) => formatCurrency(v, currency)} />
                    <Bar dataKey="income" name="Thu nhập" fill="#59D3A6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="expense" name="Chi tiêu" fill="#F28BA8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Savings Rate Trend */}
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>Biến động Tỷ lệ tiết kiệm (%)</h3>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={data.monthlyComparison}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--mochi-border)" />
                    <XAxis dataKey="label" stroke="var(--mochi-text-muted)" fontSize={12} />
                    <YAxis stroke="var(--mochi-text-muted)" fontSize={12} unit="%" />
                    <RechartsTooltip formatter={(v: number) => `${v}%`} />
                    <Line
                      type="monotone"
                      dataKey="savingsRate"
                      name="Tỷ lệ tiết kiệm"
                      stroke="#9B82E8"
                      strokeWidth={3}
                      dot={{ r: 5, fill: '#9B82E8' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Top Spending Categories */}
          <div className={styles.card}>
            <h3 className={styles.cardTitle}>Top danh mục tiêu tiền nhiều nhất ({data.periodLabel})</h3>
            {data.topCategories.length === 0 ? (
              <div style={{ color: 'var(--mochi-text-muted)' }}>Chưa có dữ liệu chi tiêu trong kỳ này.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {data.topCategories.map((cat, idx) => (
                  <div key={cat.categoryId} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '0.94rem' }}>
                      <span>
                        #{idx + 1} {cat.name} ({cat.count} giao dịch)
                      </span>
                      <span>
                        {formatCurrency(cat.amount, currency)} ({cat.percent}%)
                      </span>
                    </div>
                    <CuteProgressBar percent={cat.percent} variant="custom" color={cat.color} height={11} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
