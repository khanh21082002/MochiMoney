import React, { useCallback, useEffect, useState } from 'react';
import {
  Avatar,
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
  Banknote,
  CheckCircle2,
  Crown,
  Headphones,
  Lock,
  MessageSquareReply,
  Percent,
  Receipt,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, getApiErrorMessage, resolveAssetUrl } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
} from '../../components/common';
import { formatCurrency, formatDateVN, formatShortCurrency } from '../../utils/format';
import { VipBadge } from '../../components/common/VipBadge';
import styles from './AdminPage.module.scss';

interface AdminSupportTicket {
  id: string;
  subject: string;
  message: string;
  category: 'BILLING' | 'BUG' | 'FEATURE' | 'ACCOUNT' | 'OTHER';
  priority: 'NORMAL' | 'VIP';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  adminReply?: string | null;
  repliedAt?: string | null;
  createdAt: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    avatarUrl?: string | null;
    plan: string;
    isVip: boolean;
  };
}

interface AdminOverview {
  selectedYear: number;
  availableYears: number[];
  kpis: {
    totalUsers: number;
    activeUsers: number;
    lockedUsers: number;
    newUsersThisMonth: number;
    freeUsers: number;
    trialUsers: number;
    proMonthlyUsers: number;
    proYearlyUsers: number;
    totalProUsers: number;
    conversionRate: number;
    totalRevenue: number;
    revenueThisMonth: number;
    revenueProMonthly: number;
    revenueProYearly: number;
    totalPaidOrders: number;
    pendingOrdersCount: number;
  };
  monthlyBreakdown: Array<{
    month: number;
    label: string;
    proMonthlyOrders: number;
    proYearlyOrders: number;
    totalProOrders: number;
    proMonthlyRevenue: number;
    proYearlyRevenue: number;
    totalRevenue: number;
    newUsers: number;
  }>;
  yearlyBreakdown: Array<{
    year: number;
    proMonthlyOrders: number;
    proYearlyOrders: number;
    totalProOrders: number;
    uniqueProBuyers: number;
    proMonthlyRevenue: number;
    proYearlyRevenue: number;
    totalRevenue: number;
    newUsers: number;
  }>;
  planDistribution: Array<{ name: string; value: number; color: string }>;
}

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  role: 'USER' | 'ADMIN';
  isActive: boolean;
  createdAt: string;
  plan: 'FREE' | 'PRO_MONTHLY' | 'PRO_YEARLY';
  subscriptionStatus: string;
  currentPeriodEnd?: string | null;
  walletCount: number;
  transactionCount: number;
  splitGroupCount: number;
  aiUsedThisMonth: number;
  totalPaidRevenue: number;
}

interface AdminOrderRow {
  id: string;
  orderCode: string;
  plan: 'PRO_MONTHLY' | 'PRO_YEARLY';
  amount: number;
  status: string;
  paidAt?: string | null;
  createdAt: string;
  user: { id: string; fullName: string; email: string };
}

export const AdminPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState(0);
  const [year, setYear] = useState(new Date().getFullYear());

  // Overview state
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');

  // Users state
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [userSearch, setUserSearch] = useState('');
  const [userPlanFilter, setUserPlanFilter] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('');

  // Modals for user management
  const [planTarget, setPlanTarget] = useState<AdminUserRow | null>(null);
  const [planForm, setPlanForm] = useState<{ plan: 'FREE' | 'PRO_MONTHLY' | 'PRO_YEARLY'; durationMonths: string }>({
    plan: 'PRO_MONTHLY',
    durationMonths: '1',
  });
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRow | null>(null);

  // Orders state
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotalPages, setOrderTotalPages] = useState(1);
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [orderPlanFilter, setOrderPlanFilter] = useState('');

  // Priority Support Queue state
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [ticketStats, setTicketStats] = useState({ total: 0, openVipCount: 0, openNormalCount: 0, resolvedCount: 0 });
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketPriorityFilter, setTicketPriorityFilter] = useState('ALL');
  const [ticketStatusFilter, setTicketStatusFilter] = useState('ALL');
  const [replyTarget, setReplyTarget] = useState<AdminSupportTicket | null>(null);
  const [replyForm, setReplyForm] = useState<{ status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'; adminReply: string }>({
    status: 'RESOLVED',
    adminReply: '',
  });
  const [replySaving, setReplySaving] = useState(false);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError('');
    try {
      const res = await api.get('/admin/overview', { params: { year } });
      setOverview(res.data.data);
    } catch (err) {
      setOverviewError(getApiErrorMessage(err));
    } finally {
      setOverviewLoading(false);
    }
  }, [year]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await api.get('/admin/users', {
        params: {
          page: userPage,
          limit: 12,
          search: userSearch || undefined,
          plan: userPlanFilter || undefined,
          role: userRoleFilter || undefined,
          status: userStatusFilter || undefined,
        },
      });
      setUsers(res.data.data.items || []);
      setUserTotalPages(res.data.data.pagination.totalPages || 1);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setUsersLoading(false);
    }
  }, [userPage, userSearch, userPlanFilter, userRoleFilter, userStatusFilter, showToast]);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const res = await api.get('/admin/orders', {
        params: {
          page: orderPage,
          limit: 12,
          status: orderStatusFilter || undefined,
          plan: orderPlanFilter || undefined,
        },
      });
      setOrders(res.data.data.items || []);
      setOrderTotalPages(res.data.data.pagination.totalPages || 1);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setOrdersLoading(false);
    }
  }, [orderPage, orderStatusFilter, orderPlanFilter, showToast]);

  const loadTickets = useCallback(async () => {
    setTicketsLoading(true);
    try {
      const res = await api.get('/admin/support-tickets', {
        params: {
          priority: ticketPriorityFilter,
          status: ticketStatusFilter,
        },
      });
      setTickets(res.data.data.tickets || []);
      setTicketStats(res.data.data.stats || { total: 0, openVipCount: 0, openNormalCount: 0, resolvedCount: 0 });
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setTicketsLoading(false);
    }
  }, [ticketPriorityFilter, ticketStatusFilter, showToast]);

  useEffect(() => {
    loadOverview();
    loadTickets();
  }, [loadOverview, loadTickets]);

  useEffect(() => {
    if (tab === 1) loadUsers();
    if (tab === 2) loadOrders();
    if (tab === 3) loadTickets();
  }, [tab, loadUsers, loadOrders, loadTickets]);

  const handleSaveUserPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTarget) return;
    try {
      const res = await api.patch(`/admin/users/${planTarget.id}/plan`, {
        plan: planForm.plan,
        durationMonths: planForm.plan === 'FREE' ? undefined : Number(planForm.durationMonths || 1),
      });
      showToast(res.data.message);
      setPlanTarget(null);
      loadUsers();
      loadOverview();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleToggleLock = async (u: AdminUserRow) => {
    try {
      const res = await api.patch(`/admin/users/${u.id}/status`, { isActive: !u.isActive });
      showToast(res.data.message);
      loadUsers();
      loadOverview();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleToggleRole = async (u: AdminUserRow) => {
    const nextRole = u.role === 'ADMIN' ? 'USER' : 'ADMIN';
    try {
      const res = await api.patch(`/admin/users/${u.id}/role`, { role: nextRole });
      showToast(res.data.message);
      loadUsers();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      const res = await api.delete(`/admin/users/${deleteTarget.id}`);
      showToast(res.data.message);
      setDeleteTarget(null);
      loadUsers();
      loadOverview();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleApproveOrder = async (orderCode: string) => {
    try {
      const res = await api.post(`/admin/orders/${orderCode}/approve`);
      showToast(res.data.message);
      loadOrders();
      loadOverview();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleReplyTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget) return;
    setReplySaving(true);
    try {
      const res = await api.patch(`/admin/support-tickets/${replyTarget.id}/reply`, replyForm);
      showToast(res.data.message || 'Đã gửi phản hồi hỗ trợ!');
      setReplyTarget(null);
      loadTickets();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setReplySaving(false);
    }
  };

  const renderPlanChip = (plan: string, status: string) => {
    if (status === 'TRIALING') return <Chip size="small" label="Dùng thử 14 ngày" color="info" />;
    if (plan === 'PRO_YEARLY' && status === 'ACTIVE') return <VipBadge size="xs" label="PRO VIP NĂM" />;
    if (plan === 'PRO_MONTHLY' && status === 'ACTIVE') return <Chip size="small" label="Pro Tháng" color="primary" />;
    return <Chip size="small" label="Miễn phí" />;
  };

  return (
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div>
          <h2 style={{ margin: 0, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={24} color="var(--mochi-pink)" />
            Quản trị hệ thống Mochi Admin
          </h2>
          <span style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.92rem' }}>
            Quản lý tài khoản người dùng, duyệt đơn VietQR & thống kê gói Pro theo Tháng / Năm
          </span>
        </div>

        <div className={styles.tabsCard}>
          <Tabs value={tab} onChange={(_, v) => setTab(v)}>
            <Tab label="Thống kê Pro & Doanh thu" />
            <Tab icon={<Users size={15} />} iconPosition="start" label="Quản lý tài khoản" />
            <Tab
              icon={<Receipt size={15} />}
              iconPosition="start"
              label={`Đơn VietQR${overview?.kpis.pendingOrdersCount ? ` (${overview.kpis.pendingOrdersCount})` : ''}`}
            />
            <Tab
              icon={<Headphones size={15} />}
              iconPosition="start"
              label={`Hỗ trợ VIP${ticketStats.openVipCount ? ` (${ticketStats.openVipCount} VIP)` : ''}`}
            />
          </Tabs>
        </div>
      </div>

      {/* TAB 0: PRO & REVENUE ANALYTICS */}
      {tab === 0 && (
        overviewLoading && !overview ? (
          <LoadingState cards={4} />
        ) : overviewError ? (
          <ErrorState message={overviewError} onRetry={loadOverview} />
        ) : overview ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <FormControl size="small" sx={{ minWidth: 140 }}>
                <InputLabel>Năm thống kê</InputLabel>
                <Select
                  label="Năm thống kê"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                >
                  {overview.availableYears.map((y) => (
                    <MenuItem key={y} value={y}>
                      Năm {y}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </div>

            <div className={styles.kpiGrid}>
              <StatCard
                label="Tổng tài khoản"
                value={String(overview.kpis.totalUsers)}
                subtitle={`+${overview.kpis.newUsersThisMonth} mới tháng này • ${overview.kpis.lockedUsers} bị khóa`}
                icon={<Users size={20} />}
                tintBg="var(--mochi-lavender-soft)"
                tintColor="var(--mochi-lavender)"
              />
              <StatCard
                label="Pro Tháng đang hoạt động"
                value={`${overview.kpis.proMonthlyUsers} tài khoản`}
                subtitle={`Doanh thu gói tháng: ${formatCurrency(overview.kpis.revenueProMonthly)}`}
                icon={<Crown size={20} />}
                tintBg="var(--mochi-pink-soft)"
                tintColor="var(--mochi-pink)"
              />
              <StatCard
                label="Pro Năm đang hoạt động"
                value={`${overview.kpis.proYearlyUsers} tài khoản`}
                subtitle={`Doanh thu gói năm: ${formatCurrency(overview.kpis.revenueProYearly)}`}
                icon={<Crown size={20} />}
                tintBg="var(--mochi-mint-soft)"
                tintColor="var(--mochi-mint)"
              />
              <StatCard
                label="Tỷ lệ chuyển đổi Pro"
                value={`${overview.kpis.conversionRate}%`}
                subtitle={`${overview.kpis.totalProUsers} Pro trả phí • ${overview.kpis.trialUsers} dùng thử`}
                icon={<Percent size={20} />}
                tintBg="var(--mochi-sky-soft)"
                tintColor="var(--mochi-sky)"
              />
              <StatCard
                label="Tổng doanh thu thực thu"
                value={formatCurrency(overview.kpis.totalRevenue)}
                subtitle={`Tháng này: ${formatCurrency(overview.kpis.revenueThisMonth)} (${overview.kpis.totalPaidOrders} đơn)`}
                icon={<Banknote size={20} />}
                tintBg="var(--mochi-peach-soft)"
                tintColor="var(--mochi-peach)"
              />
            </div>

            <div className={styles.chartsGrid}>
              {/* Monthly Pro Monthly vs Pro Yearly Purchases */}
              <div className={styles.card}>
                <h3 className={styles.cardTitle}>
                  Số lượt mua Pro Tháng & Pro Năm theo từng tháng (Năm {overview.selectedYear})
                </h3>
                <div style={{ width: '100%', height: 290 }}>
                  <ResponsiveContainer>
                    <BarChart data={overview.monthlyBreakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--mochi-border)" />
                      <XAxis dataKey="label" stroke="var(--mochi-text-muted)" fontSize={12} />
                      <YAxis allowDecimals={false} stroke="var(--mochi-text-muted)" fontSize={12} />
                      <RechartsTooltip />
                      <Legend />
                      <Bar dataKey="proMonthlyOrders" name="Mua Pro Tháng" stackId="pro" fill="#F28BA8" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="proYearlyOrders" name="Mua Pro Năm" stackId="pro" fill="#48C79B" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Plan Distribution Donut */}
              <div className={styles.card}>
                <h3 className={styles.cardTitle}>Cơ cấu gói tài khoản hiện tại</h3>
                <div style={{ width: '100%', height: 210 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie
                        data={overview.planDistribution.filter((d) => d.value > 0)}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={54}
                        outerRadius={84}
                        paddingAngle={3}
                      >
                        {overview.planDistribution
                          .filter((d) => d.value > 0)
                          .map((d) => (
                            <Cell key={d.name} fill={d.color} />
                          ))}
                      </Pie>
                      <RechartsTooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {overview.planDistribution.map((d) => (
                    <div key={d.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 10, height: 10, borderRadius: '50%', background: d.color }} />
                        <strong>{d.name}</strong>
                      </div>
                      <span>{d.value} tài khoản</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Monthly Revenue Area Chart */}
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>Doanh thu Pro theo tháng (Năm {overview.selectedYear})</h3>
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer>
                  <AreaChart data={overview.monthlyBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--mochi-border)" />
                    <XAxis dataKey="label" stroke="var(--mochi-text-muted)" fontSize={12} />
                    <YAxis stroke="var(--mochi-text-muted)" fontSize={12} tickFormatter={formatShortCurrency} />
                    <RechartsTooltip formatter={(v: number) => formatCurrency(v)} />
                    <Legend />
                    <Area type="monotone" dataKey="proMonthlyRevenue" name="Doanh thu Pro Tháng" stroke="#EE7B9B" fill="#F7A8B855" strokeWidth={2.5} />
                    <Area type="monotone" dataKey="proYearlyRevenue" name="Doanh thu Pro Năm" stroke="#3EBC8F" fill="#98E2C666" strokeWidth={2.5} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Yearly Comparison Table */}
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>Thống kê tổng hợp mua Pro & Doanh thu theo Năm</h3>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Năm</th>
                      <th>User đăng ký mới</th>
                      <th>Đơn Pro Tháng</th>
                      <th>Đơn Pro Năm</th>
                      <th>Khách mua Pro</th>
                      <th>Doanh thu Pro Tháng</th>
                      <th>Doanh thu Pro Năm</th>
                      <th>Tổng doanh thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.yearlyBreakdown.map((row) => (
                      <tr key={row.year}>
                        <td><strong>Năm {row.year}</strong></td>
                        <td>{row.newUsers}</td>
                        <td><Chip size="small" label={`${row.proMonthlyOrders} đơn`} color="primary" variant="outlined" /></td>
                        <td><Chip size="small" label={`${row.proYearlyOrders} đơn`} color="success" variant="outlined" /></td>
                        <td><strong>{row.uniqueProBuyers}</strong> tài khoản</td>
                        <td>{formatCurrency(row.proMonthlyRevenue)}</td>
                        <td>{formatCurrency(row.proYearlyRevenue)}</td>
                        <td><strong style={{ color: 'var(--mochi-pink)' }}>{formatCurrency(row.totalRevenue)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : null
      )}

      {/* TAB 1: USER MANAGEMENT */}
      {tab === 1 && (
        <>
          <div className={styles.filterRow}>
            <TextField
              size="small"
              label="Tìm tên hoặc email người dùng"
              value={userSearch}
              onChange={(e) => {
                setUserSearch(e.target.value);
                setUserPage(1);
              }}
            />
            <FormControl size="small">
              <InputLabel>Gói cước</InputLabel>
              <Select
                label="Gói cước"
                value={userPlanFilter}
                onChange={(e) => {
                  setUserPlanFilter(e.target.value);
                  setUserPage(1);
                }}
              >
                <MenuItem value="">Tất cả gói</MenuItem>
                <MenuItem value="PRO_YEARLY">Pro Năm</MenuItem>
                <MenuItem value="PRO_MONTHLY">Pro Tháng</MenuItem>
                <MenuItem value="TRIAL">Dùng thử 14 ngày</MenuItem>
                <MenuItem value="FREE">Miễn phí</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small">
              <InputLabel>Quyền</InputLabel>
              <Select
                label="Quyền"
                value={userRoleFilter}
                onChange={(e) => {
                  setUserRoleFilter(e.target.value);
                  setUserPage(1);
                }}
              >
                <MenuItem value="">Tất cả quyền</MenuItem>
                <MenuItem value="ADMIN">Admin</MenuItem>
                <MenuItem value="USER">User</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small">
              <InputLabel>Trạng thái</InputLabel>
              <Select
                label="Trạng thái"
                value={userStatusFilter}
                onChange={(e) => {
                  setUserStatusFilter(e.target.value);
                  setUserPage(1);
                }}
              >
                <MenuItem value="">Tất cả</MenuItem>
                <MenuItem value="active">Đang hoạt động</MenuItem>
                <MenuItem value="locked">Đang bị khóa</MenuItem>
              </Select>
            </FormControl>
          </div>

          <div className={styles.card}>
            {usersLoading ? (
              <LoadingState cards={2} />
            ) : users.length === 0 ? (
              <EmptyState title="Không tìm thấy tài khoản nào" description="Thử thay đổi từ khóa hoặc bộ lọc tìm kiếm." />
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Người dùng</th>
                        <th>Quyền</th>
                        <th>Gói hiện tại</th>
                        <th>Trạng thái</th>
                        <th>Hoạt động</th>
                        <th>Tổng đã chi trả</th>
                        <th>Ngày tạo</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => {
                        const isSelf = u.id === currentUser?.id;
                        return (
                          <tr key={u.id}>
                            <td>
                              <div className={styles.userCell}>
                                <Avatar
                                  src={resolveAssetUrl(u.avatarUrl)}
                                  sx={{ width: 34, height: 34, bgcolor: 'var(--mochi-pink)', fontSize: '0.85rem', fontWeight: 800 }}
                                >
                                  {u.fullName[0]?.toUpperCase()}
                                </Avatar>
                                <div>
                                  <strong>{u.fullName} {isSelf ? '(Bạn)' : ''}</strong>
                                  <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)' }}>{u.email}</div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <Chip
                                size="small"
                                label={u.role}
                                color={u.role === 'ADMIN' ? 'secondary' : 'default'}
                                variant={u.role === 'ADMIN' ? 'filled' : 'outlined'}
                              />
                            </td>
                            <td>
                              {renderPlanChip(u.plan, u.subscriptionStatus)}
                              {u.currentPeriodEnd && u.plan !== 'FREE' && (
                                <div style={{ fontSize: '0.72rem', color: 'var(--mochi-text-muted)', marginTop: 2 }}>
                                  Hạn: {formatDateVN(u.currentPeriodEnd)}
                                </div>
                              )}
                            </td>
                            <td>
                              <Chip
                                size="small"
                                label={u.isActive ? 'Hoạt động' : 'Đã khóa'}
                                color={u.isActive ? 'success' : 'error'}
                              />
                            </td>
                            <td style={{ fontSize: '0.8rem', color: 'var(--mochi-text-secondary)' }}>
                              {u.walletCount} ví • {u.transactionCount} GD • {u.aiUsedThisMonth} AI
                            </td>
                            <td><strong>{formatCurrency(u.totalPaidRevenue)}</strong></td>
                            <td style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{formatDateVN(u.createdAt)}</td>
                            <td>
                              <div className={styles.actionsCell}>
                                <Tooltip title="Cấp / Đổi gói Pro">
                                  <IconButton
                                    size="small"
                                    color="primary"
                                    onClick={() => {
                                      setPlanTarget(u);
                                      setPlanForm({
                                        plan: u.plan === 'FREE' ? 'PRO_MONTHLY' : u.plan,
                                        durationMonths: u.plan === 'PRO_YEARLY' ? '12' : '1',
                                      });
                                    }}
                                  >
                                    <Crown size={16} />
                                  </IconButton>
                                </Tooltip>
                                {!isSelf && (
                                  <>
                                    <Tooltip title={u.role === 'ADMIN' ? 'Hạ xuống USER' : 'Cấp quyền ADMIN'}>
                                      <IconButton size="small" color="secondary" onClick={() => handleToggleRole(u)}>
                                        <Shield size={16} />
                                      </IconButton>
                                    </Tooltip>
                                    <Tooltip title={u.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}>
                                      <IconButton
                                        size="small"
                                        color={u.isActive ? 'warning' : 'success'}
                                        onClick={() => handleToggleLock(u)}
                                      >
                                        {u.isActive ? <Lock size={16} /> : <Unlock size={16} />}
                                      </IconButton>
                                    </Tooltip>
                                    <Tooltip title="Xóa tài khoản">
                                      <IconButton size="small" color="error" onClick={() => setDeleteTarget(u)}>
                                        <Trash2 size={16} />
                                      </IconButton>
                                    </Tooltip>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {userTotalPages > 1 && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <Pagination count={userTotalPages} page={userPage} onChange={(_, p) => setUserPage(p)} color="primary" />
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {/* TAB 2: VIETQR PAYMENT ORDERS */}
      {tab === 2 && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>Trạng thái đơn</InputLabel>
              <Select
                label="Trạng thái đơn"
                value={orderStatusFilter}
                onChange={(e) => {
                  setOrderStatusFilter(e.target.value);
                  setOrderPage(1);
                }}
              >
                <MenuItem value="">Tất cả</MenuItem>
                <MenuItem value="PAID">Đã thanh toán</MenuItem>
                <MenuItem value="PENDING">Chờ thanh toán</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>Gói mua</InputLabel>
              <Select
                label="Gói mua"
                value={orderPlanFilter}
                onChange={(e) => {
                  setOrderPlanFilter(e.target.value);
                  setOrderPage(1);
                }}
              >
                <MenuItem value="">Tất cả gói</MenuItem>
                <MenuItem value="PRO_MONTHLY">Pro Tháng</MenuItem>
                <MenuItem value="PRO_YEARLY">Pro Năm</MenuItem>
              </Select>
            </FormControl>
          </div>

          <div className={styles.card}>
            {ordersLoading ? (
              <LoadingState cards={2} />
            ) : orders.length === 0 ? (
              <EmptyState title="Chưa có đơn thanh toán nào" description="Các đơn nâng cấp Mochi Pro qua VietQR sẽ hiển thị tại đây." />
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Mã đơn</th>
                        <th>Khách hàng</th>
                        <th>Gói</th>
                        <th>Số tiền</th>
                        <th>Trạng thái</th>
                        <th>Thời gian</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id}>
                          <td><strong>{o.orderCode}</strong></td>
                          <td>
                            <strong>{o.user.fullName}</strong>
                            <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)' }}>{o.user.email}</div>
                          </td>
                          <td>
                            <Chip
                              size="small"
                              label={o.plan === 'PRO_YEARLY' ? 'Pro Năm' : 'Pro Tháng'}
                              color={o.plan === 'PRO_YEARLY' ? 'success' : 'primary'}
                              variant="outlined"
                            />
                          </td>
                          <td><strong>{formatCurrency(o.amount)}</strong></td>
                          <td>
                            <Chip
                              size="small"
                              label={o.status === 'PAID' ? 'Đã thanh toán' : 'Chờ duyệt'}
                              color={o.status === 'PAID' ? 'success' : 'warning'}
                            />
                          </td>
                          <td style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                            {formatDateVN(o.paidAt || o.createdAt, 'DD/MM/YYYY HH:mm')}
                          </td>
                          <td>
                            {o.status === 'PENDING' ? (
                              <Button
                                size="small"
                                variant="contained"
                                color="success"
                                startIcon={<CheckCircle2 size={14} />}
                                onClick={() => handleApproveOrder(o.orderCode)}
                              >
                                Duyệt Pro
                              </Button>
                            ) : (
                              <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>Hoàn tất</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {orderTotalPages > 1 && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <Pagination count={orderTotalPages} page={orderPage} onChange={(_, p) => setOrderPage(p)} color="primary" />
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {/* TAB 3: PRIORITY SUPPORT & VIP CARE */}
      {tab === 3 && (
        <div className={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Chip
                icon={<Crown size={14} />}
                color="warning"
                label={`VIP đang chờ: ${ticketStats.openVipCount}`}
              />
              <Chip
                variant="outlined"
                label={`Thường đang chờ: ${ticketStats.openNormalCount}`}
              />
              <Chip
                color="success"
                variant="outlined"
                label={`Đã giải quyết: ${ticketStats.resolvedCount}`}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Mức ưu tiên</InputLabel>
                <Select
                  label="Mức ưu tiên"
                  value={ticketPriorityFilter}
                  onChange={(e) => setTicketPriorityFilter(e.target.value)}
                >
                  <MenuItem value="ALL">Tất cả (VIP lên đầu)</MenuItem>
                  <MenuItem value="VIP">Chỉ Pro VIP ưu tiên</MenuItem>
                  <MenuItem value="NORMAL">Tiêu chuẩn</MenuItem>
                </Select>
              </FormControl>

              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Trạng thái</InputLabel>
                <Select
                  label="Trạng thái"
                  value={ticketStatusFilter}
                  onChange={(e) => setTicketStatusFilter(e.target.value)}
                >
                  <MenuItem value="ALL">Tất cả trạng thái</MenuItem>
                  <MenuItem value="OPEN">Chờ xử lý</MenuItem>
                  <MenuItem value="IN_PROGRESS">Đang xử lý</MenuItem>
                  <MenuItem value="RESOLVED">Đã giải quyết</MenuItem>
                  <MenuItem value="CLOSED">Đã đóng</MenuItem>
                </Select>
              </FormControl>
            </div>
          </div>

          {ticketsLoading ? (
            <LoadingState cards={2} />
          ) : tickets.length === 0 ? (
            <EmptyState
              title="Chưa có yêu cầu hỗ trợ nào"
              description="Các yêu cầu từ thành viên Mochi Pro VIP sẽ tự động được ghim lên trên cùng kèm thông báo real-time."
              mood="happy"
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Ưu tiên</th>
                    <th>Người gửi</th>
                    <th>Nội dung yêu cầu</th>
                    <th>Trạng thái</th>
                    <th>Thời gian</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((t) => (
                    <tr
                      key={t.id}
                      style={
                        t.priority === 'VIP'
                          ? { background: 'rgba(255, 228, 132, 0.14)' }
                          : undefined
                      }
                    >
                      <td>
                        {t.priority === 'VIP' ? (
                          <VipBadge size="xs" label="VIP ƯU TIÊN" />
                        ) : (
                          <Chip size="small" label="Tiêu chuẩn" variant="outlined" />
                        )}
                      </td>
                      <td>
                        <strong>{t.user.fullName}</strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)' }}>{t.user.email}</div>
                      </td>
                      <td style={{ maxWidth: 360 }}>
                        <strong>{t.subject}</strong>
                        <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-secondary)', marginTop: 2 }}>
                          {t.message}
                        </div>
                        {t.adminReply && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--mochi-mint)', marginTop: 4 }}>
                            Đã trả lời: {t.adminReply}
                          </div>
                        )}
                      </td>
                      <td>
                        <Chip
                          size="small"
                          color={
                            t.status === 'RESOLVED'
                              ? 'success'
                              : t.status === 'IN_PROGRESS'
                              ? 'info'
                              : t.status === 'OPEN'
                              ? 'warning'
                              : 'default'
                          }
                          label={
                            t.status === 'OPEN'
                              ? 'Chờ xử lý'
                              : t.status === 'IN_PROGRESS'
                              ? 'Đang xử lý'
                              : t.status === 'RESOLVED'
                              ? 'Đã giải quyết'
                              : 'Đã đóng'
                          }
                        />
                      </td>
                      <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                        {formatDateVN(t.createdAt, 'DD/MM/YYYY HH:mm')}
                      </td>
                      <td>
                        <Button
                          size="small"
                          variant={t.priority === 'VIP' ? 'contained' : 'outlined'}
                          color={t.priority === 'VIP' ? 'secondary' : 'primary'}
                          startIcon={<MessageSquareReply size={14} />}
                          onClick={() => {
                            setReplyTarget(t);
                            setReplyForm({
                              status: t.status === 'OPEN' ? 'RESOLVED' : t.status,
                              adminReply: t.adminReply || '',
                            });
                          }}
                        >
                          Phản hồi
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Admin Reply Support Ticket Modal */}
      <Dialog open={Boolean(replyTarget)} onClose={() => setReplyTarget(null)} maxWidth="sm" fullWidth>
        <form onSubmit={handleReplyTicket}>
          <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <span>Phản hồi yêu cầu hỗ trợ</span>
            {replyTarget?.priority === 'VIP' && <VipBadge size="xs" label="VIP ƯU TIÊN" />}
          </DialogTitle>
          {replyTarget && (
            <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
              <div style={{ padding: 12, borderRadius: 12, background: 'var(--mochi-surface-soft)' }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 800 }}>{replyTarget.subject}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-secondary)', marginTop: 4 }}>
                  {replyTarget.message}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--mochi-text-muted)', marginTop: 6 }}>
                  Người gửi: {replyTarget.user.fullName} ({replyTarget.user.email})
                </div>
              </div>

              <FormControl fullWidth size="small">
                <InputLabel>Trạng thái xử lý</InputLabel>
                <Select
                  label="Trạng thái xử lý"
                  value={replyForm.status}
                  onChange={(e) =>
                    setReplyForm({
                      ...replyForm,
                      status: e.target.value as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED',
                    })
                  }
                >
                  <MenuItem value="IN_PROGRESS">Đang xử lý</MenuItem>
                  <MenuItem value="RESOLVED">Đã giải quyết</MenuItem>
                  <MenuItem value="CLOSED">Đã đóng</MenuItem>
                </Select>
              </FormControl>

              <TextField
                label="Nội dung phản hồi gửi khách hàng"
                placeholder="Nhập câu trả lời chi tiết — khách hàng sẽ nhận thông báo real-time ngay lập tức..."
                value={replyForm.adminReply}
                onChange={(e) => setReplyForm({ ...replyForm, adminReply: e.target.value })}
                multiline
                minRows={4}
                required
                fullWidth
              />
            </DialogContent>
          )}
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setReplyTarget(null)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained" disabled={replySaving}>
              {replySaving ? 'Đang gửi...' : 'Gửi phản hồi'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Change User Plan Modal */}
      <Dialog open={Boolean(planTarget)} onClose={() => setPlanTarget(null)} maxWidth="xs" fullWidth>
        <form onSubmit={handleSaveUserPlan}>
          <DialogTitle sx={{ fontWeight: 800 }}>Cấp / Đổi gói cho {planTarget?.fullName}</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <FormControl fullWidth>
              <InputLabel>Gói tài khoản</InputLabel>
              <Select
                label="Gói tài khoản"
                value={planForm.plan}
                onChange={(e) => {
                  const next = e.target.value as 'FREE' | 'PRO_MONTHLY' | 'PRO_YEARLY';
                  setPlanForm({ plan: next, durationMonths: next === 'PRO_YEARLY' ? '12' : '1' });
                }}
              >
                <MenuItem value="FREE">Mochi Free (0đ)</MenuItem>
                <MenuItem value="PRO_MONTHLY">Mochi Pro Tháng (39.000đ/tháng)</MenuItem>
                <MenuItem value="PRO_YEARLY">Mochi Pro Năm (299.000đ/năm)</MenuItem>
              </Select>
            </FormControl>

            {planForm.plan !== 'FREE' && (
              <TextField
                label="Thời hạn kích hoạt (số tháng)"
                type="number"
                inputProps={{ min: 1, max: 60 }}
                value={planForm.durationMonths}
                onChange={(e) => setPlanForm({ ...planForm, durationMonths: e.target.value })}
                required
                fullWidth
              />
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setPlanTarget(null)} color="inherit">
              Hủy
            </Button>
            <Button type="submit" variant="contained">
              Lưu gói cước
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa vĩnh viễn tài khoản này?"
        message={`Tài khoản ${deleteTarget?.fullName} (${deleteTarget?.email}) cùng toàn bộ dữ liệu giao dịch sẽ bị xóa vĩnh viễn.`}
        onConfirm={handleDeleteUser}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
