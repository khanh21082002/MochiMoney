import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Chip, ToggleButton, ToggleButtonGroup } from '@mui/material';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Percent,
  PiggyBank,
  Scale,
  Wallet as WalletIcon,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { VipBadge } from '../../components/common/VipBadge';
import {
  CuteProgressBar,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
} from '../../components/common';
import { formatCurrency, formatDateVN, formatShortCurrency } from '../../utils/format';
import { CategoryIcon } from '../../utils/icons';
import { SavingsGoal, Transaction } from '../../types';
import styles from './DashboardPage.module.scss';

interface DashboardData {
  period: string;
  periodLabel: string;
  overview: {
    totalBalance: number;
    totalIncome: number;
    totalExpense: number;
    remainingAmount: number;
    expenseRatio: number;
    remainingBudget: number | null;
  };
  incomeExpenseChart: Array<{ label: string; income: number; expense: number }>;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    color: string;
    icon: string;
    amount: number;
    percent: number;
  }>;
  recentTransactions: Transaction[];
  largestExpenses: Array<{
    id: string;
    title: string;
    amount: number;
    transactionDate: string;
    category?: { name: string; color: string; icon: string } | null;
    wallet?: { name: string };
  }>;
  budgetOverview: {
    id: string;
    name: string;
    totalLimit: number;
    totalSpent: number;
    remaining: number;
    percent: number;
    categories: Array<{
      id: string;
      categoryName: string;
      categoryColor: string;
      limitAmount: number;
      spent: number;
      percent: number;
      status: string;
    }>;
  } | null;
  savingsGoals: SavingsGoal[];
}

export const DashboardPage: React.FC = () => {
  const { user, dataVersion } = useAuth();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/dashboard/summary', { params: { period } });
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard, dataVersion]);

  if (loading && !data) return <LoadingState cards={5} />;
  if (error) return <ErrorState message={error} onRetry={fetchDashboard} />;
  if (!data) return null;

  const { overview } = data;
  const currency = user?.settings?.currency || 'VND';
  const mascotMood =
    overview.expenseRatio >= 95
      ? 'worried'
      : overview.remainingAmount > 0
      ? 'happy'
      : 'waving';

  return (
    <div className={styles.page}>
      {/* Greeting Banner */}
      <section className={styles.heroBanner}>
        <div className={styles.greetingGroup}>
          <MochiMascot mood={mascotMood} size={76} />
          <div>
            <h2 className={styles.greetingTitle} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span>Xin chào, {user?.fullName || 'bạn thân'}!</span>
              {user?.subscription?.isVip && (
                <VipBadge size="sm" label="PRO VIP" onClick={() => navigate('/support')} />
              )}
            </h2>
            <p className={styles.greetingSub}>
              Đang xem tổng quan tài chính: <strong>{data.periodLabel}</strong>
            </p>
          </div>
        </div>

        <ToggleButtonGroup
          value={period}
          exclusive
          size="small"
          onChange={(_, val) => val && setPeriod(val)}
          sx={{
            bgcolor: 'var(--mochi-surface)',
            p: 0.5,
            borderRadius: '14px',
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
          <ToggleButton value="year">Năm</ToggleButton>
        </ToggleButtonGroup>
      </section>

      {/* KPI Cards */}
      <section className={styles.kpiGrid}>
        <StatCard
          label="Tổng số dư hiện tại"
          value={formatCurrency(overview.totalBalance, currency)}
          subtitle="Tổng hợp tất cả các ví"
          icon={<WalletIcon size={20} />}
          tintBg="var(--mochi-lavender-soft)"
          tintColor="var(--mochi-lavender)"
        />
        <StatCard
          label="Tổng thu nhập"
          value={formatCurrency(overview.totalIncome, currency)}
          subtitle={data.periodLabel}
          icon={<ArrowDownLeft size={20} />}
          tintBg="var(--mochi-mint-soft)"
          tintColor="var(--mochi-mint)"
        />
        <StatCard
          label="Tổng chi tiêu"
          value={formatCurrency(overview.totalExpense, currency)}
          subtitle={data.periodLabel}
          icon={<ArrowUpRight size={20} />}
          tintBg="var(--mochi-danger-soft)"
          tintColor="var(--mochi-danger)"
        />
        <StatCard
          label="Số tiền còn lại"
          value={formatCurrency(overview.remainingAmount, currency)}
          subtitle={
            overview.remainingBudget !== null
              ? `Ngân sách tháng còn: ${formatCurrency(overview.remainingBudget, currency)}`
              : 'Chưa đặt ngân sách tháng'
          }
          icon={<Scale size={20} />}
          tintBg="var(--mochi-sky-soft)"
          tintColor="var(--mochi-sky)"
        />
        <StatCard
          label="Tỷ lệ chi / thu"
          value={`${overview.expenseRatio}%`}
          subtitle={overview.expenseRatio <= 70 ? 'Chi tiêu cân bằng tốt' : 'Cần chú ý kiểm soát chi'}
          icon={<Percent size={20} />}
          tintBg="var(--mochi-peach-soft)"
          tintColor="var(--mochi-peach)"
        />
      </section>

      {/* Charts */}
      <section className={styles.chartsGrid}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>Biểu đồ Thu nhập & Chi tiêu</h3>
            <Chip label={data.periodLabel} size="small" />
          </div>
          {data.incomeExpenseChart.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu biểu đồ"
              description="Thêm giao dịch thu nhập hoặc chi tiêu để Mochi vẽ biểu đồ cho bạn nhé!"
            />
          ) : (
            <div style={{ width: '100%', height: 290 }}>
              <ResponsiveContainer>
                <BarChart data={data.incomeExpenseChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--mochi-border)" />
                  <XAxis dataKey="label" stroke="var(--mochi-text-muted)" fontSize={12} />
                  <YAxis
                    stroke="var(--mochi-text-muted)"
                    fontSize={12}
                    tickFormatter={(v) => formatShortCurrency(v)}
                  />
                  <RechartsTooltip
                    formatter={(val: number) => formatCurrency(val, currency)}
                    contentStyle={{
                      borderRadius: 14,
                      border: '1px solid var(--mochi-border)',
                      background: 'var(--mochi-surface)',
                    }}
                  />
                  <Bar dataKey="income" name="Thu nhập" fill="#59D3A6" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="expense" name="Chi tiêu" fill="#F28BA8" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>Phân bổ chi tiêu theo danh mục</h3>
          </div>
          {data.categoryBreakdown.length === 0 ? (
            <EmptyState
              title="Chưa có khoản chi nào"
              description="Chi tiêu trong kỳ này sẽ được phân bổ theo danh mục tại đây."
              mood="happy"
            />
          ) : (
            <>
              <div style={{ width: '100%', height: 210 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={data.categoryBreakdown}
                      dataKey="amount"
                      nameKey="name"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={3}
                    >
                      {data.categoryBreakdown.map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(val: number) => formatCurrency(val, currency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.categoryBreakdown.slice(0, 5).map((cat) => (
                  <div
                    key={cat.categoryId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.88rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: cat.color,
                        }}
                      />
                      <span style={{ fontWeight: 700 }}>{cat.name}</span>
                    </div>
                    <span style={{ fontWeight: 800 }}>
                      {formatCurrency(cat.amount, currency)} ({cat.percent}%)
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Lower Sections: Recent Transactions + Largest Expenses + Budget + Savings */}
      <section className={styles.lowerGrid}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>Giao dịch gần đây</h3>
            <Button size="small" onClick={() => navigate('/transactions')}>
              Xem tất cả
            </Button>
          </div>
          {data.recentTransactions.length === 0 ? (
            <EmptyState
              title="Chưa có giao dịch"
              description="Nhấn nút '+' ở góc dưới để thêm giao dịch đầu tiên nhé!"
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.recentTransactions.map((tx) => (
                <div key={tx.id} className={styles.txRow}>
                  <div className={styles.txLeft}>
                    <div
                      className={styles.catDot}
                      style={{
                        background: `${tx.category?.color || '#C5B4E3'}33`,
                        color: tx.category?.color || '#8B6FE0',
                      }}
                    >
                      <CategoryIcon name={tx.category?.icon || 'arrow-left-right'} size={18} />
                    </div>
                    <div className={styles.txMeta}>
                      <strong>{tx.title}</strong>
                      <span>
                        {tx.category?.name || (tx.type === 'TRANSFER' ? 'Chuyển ví' : 'Khác')} •{' '}
                        {tx.wallet?.name} • {formatDateVN(tx.transactionDate)}
                      </span>
                    </div>
                  </div>
                  <div
                    className={styles.txAmount}
                    style={{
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
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Largest Expenses */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Khoản chi tiêu lớn nhất</h3>
            </div>
            {data.largestExpenses.length === 0 ? (
              <div style={{ color: 'var(--mochi-text-muted)', fontSize: '0.9rem' }}>
                Chưa có khoản chi trong kỳ này.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.largestExpenses.map((tx, idx) => (
                  <div key={tx.id} className={styles.txRow}>
                    <div className={styles.txLeft}>
                      <Chip label={`#${idx + 1}`} size="small" />
                      <div className={styles.txMeta}>
                        <strong>{tx.title}</strong>
                        <span>
                          {tx.category?.name || 'Khác'} • {formatDateVN(tx.transactionDate)}
                        </span>
                      </div>
                    </div>
                    <div className={styles.txAmount} style={{ color: 'var(--mochi-danger)' }}>
                      -{formatCurrency(tx.amount, currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Budget by Category */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Ngân sách tháng này</h3>
              <Button size="small" onClick={() => navigate('/budgets')}>
                Quản lý
              </Button>
            </div>
            {!data.budgetOverview ? (
              <div style={{ color: 'var(--mochi-text-muted)', fontSize: '0.9rem' }}>
                Bạn chưa thiết lập ngân sách cho tháng này.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className={styles.budgetItem}>
                  <div className={styles.budgetTop}>
                    <span>Tổng ngân sách ({data.budgetOverview.percent}%)</span>
                    <span>
                      {formatCurrency(data.budgetOverview.totalSpent, currency)} /{' '}
                      {formatCurrency(data.budgetOverview.totalLimit, currency)}
                    </span>
                  </div>
                  <CuteProgressBar percent={data.budgetOverview.percent} />
                </div>
                {data.budgetOverview.categories.slice(0, 4).map((bc) => (
                  <div key={bc.id} className={styles.budgetItem}>
                    <div className={styles.budgetTop}>
                      <span>{bc.categoryName}</span>
                      <span style={{ color: 'var(--mochi-text-secondary)' }}>
                        {formatCurrency(bc.spent, currency)} / {formatCurrency(bc.limitAmount, currency)}
                      </span>
                    </div>
                    <CuteProgressBar percent={bc.percent} height={9} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Savings Goals Preview */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Mục tiêu tiết kiệm</h3>
              <Button size="small" startIcon={<PiggyBank size={15} />} onClick={() => navigate('/savings')}>
                Chi tiết
              </Button>
            </div>
            {data.savingsGoals.length === 0 ? (
              <div style={{ color: 'var(--mochi-text-muted)', fontSize: '0.9rem' }}>
                Hãy tạo mục tiêu tiết kiệm đầu tiên của bạn!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {data.savingsGoals.map((g) => (
                  <div key={g.id} className={styles.budgetItem}>
                    <div className={styles.budgetTop}>
                      <span>{g.name}</span>
                      <span>{g.percent}%</span>
                    </div>
                    <CuteProgressBar percent={g.percent} variant="custom" color={g.color} height={10} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
