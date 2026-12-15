import React, { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Avatar,
  Badge,
  Button,
  Drawer,
  IconButton,
  Popover,
  Tooltip,
} from '@mui/material';
import {
  LayoutDashboard,
  ArrowLeftRight,
  PieChart,
  PiggyBank,
  BarChart3,
  Wallet as WalletIcon,
  BookHeart,
  Sparkles,
  Settings,
  Bell,
  Moon,
  Sun,
  Menu,
  Plus,
  CheckCheck,
  Crown,
  Users,
  Trash2,
  ShieldCheck,
  Store,
  HandCoins,
  Flame,
  Coins,
} from 'lucide-react';
import { MochiMascot } from '../mascot/MochiMascot';
import { TransactionModal } from '../modals/TransactionModal';
import { useAuth } from '../../context/AuthContext';
import { useMochiTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { api, getApiErrorMessage, resolveAssetUrl } from '../../services/api';
import { NotificationItem } from '../../types';
import { formatDateVN } from '../../utils/format';
import styles from './AppLayout.module.scss';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/transactions', label: 'Giao dịch', icon: ArrowLeftRight },
  { to: '/budgets', label: 'Ngân sách', icon: PieChart },
  { to: '/savings', label: 'Tiết kiệm', icon: PiggyBank },
  { to: '/reports', label: 'Báo cáo', icon: BarChart3 },
  { to: '/wallets', label: 'Ví của tôi', icon: WalletIcon },
  { to: '/group-split', label: 'Chia bill nhóm', icon: Users },
  { to: '/debts', label: 'Sổ Nợ & Cho vay', icon: HandCoins },
  { to: '/journal', label: 'Nhật ký', icon: BookHeart },
  { to: '/mochi-ai', label: 'Mochi AI', icon: Sparkles },
  { to: '/store', label: 'Mochi Store', icon: Store },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

export const AppLayout: React.FC = () => {
  const { user, bumpDataVersion, dataVersion } = useAuth();
  const { mode, toggleTheme } = useMochiTheme();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [notifAnchor, setNotifAnchor] = useState<HTMLElement | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.data.items || []);
      setUnreadCount(res.data.data.unreadCount || 0);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, dataVersion]);

  const handleMarkRead = async (id: string) => {
    await api.patch(`/notifications/${id}/read`);
    loadNotifications();
  };

  const handleMarkAllRead = async () => {
    await api.patch('/notifications/read-all');
    loadNotifications();
  };

  const handleDeleteNotification = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await api.delete(`/notifications/${id}`);
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        if (target && !target.isRead) {
          setUnreadCount((c) => Math.max(0, c - 1));
        }
        return prev.filter((n) => n.id !== id);
      });
      showToast('Đã xóa thông báo');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDeleteAllNotifications = async () => {
    try {
      await api.delete('/notifications');
      setNotifications([]);
      setUnreadCount(0);
      showToast('Đã xóa tất cả thông báo');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const currentNav =
    location.pathname.startsWith('/pricing')
      ? { label: 'Mochi Pro' }
      : location.pathname.startsWith('/admin')
      ? { label: 'Quản trị Admin' }
      : NAV_ITEMS.find((n) => location.pathname.startsWith(n.to));
  const isPro = Boolean(user?.subscription?.isPro);
  const isAdmin = user?.role === 'ADMIN';

  const SidebarContent = (
    <>
      <div className={styles.brand} onClick={() => navigate('/dashboard')} style={{ cursor: 'pointer' }}>
        <MochiMascot mood="waving" size={44} animate={true} interactive={false} />
        <div>
          <div className={styles.brandName}>Mochi Money</div>
          <div className={styles.brandSub}>Quản lý chi tiêu dễ thương</div>
        </div>
      </div>

      <nav className={styles.navList}>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `${styles.navItem} ${isActive ? styles.active : ''}`
              }
            >
              <Icon size={20} strokeWidth={2.2} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {isAdmin && (
          <NavLink
            to="/admin"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.active : ''}`
            }
          >
            <ShieldCheck size={20} strokeWidth={2.2} />
            <span>Quản trị Admin</span>
          </NavLink>
        )}
      </nav>

      <div
        className={styles.sidebarFooter}
        onClick={() => {
          setMobileOpen(false);
          navigate('/pricing');
        }}
        style={{ cursor: 'pointer' }}
      >
        <MochiMascot mood={isPro ? 'celebrating' : 'rich'} size={44} animate={true} interactive={false} />
        <div style={{ fontSize: '0.8rem', lineHeight: 1.4 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--mochi-text)' }}>
            <Crown size={14} color="var(--mochi-pink)" />
            {isPro ? 'Mochi Pro Active' : 'Nâng cấp Mochi Pro'}
          </strong>
          <span style={{ color: 'var(--mochi-text-secondary)' }}>
            {isPro
              ? 'AI & Quét hóa đơn không giới hạn'
              : 'Mở khóa AI nhập nhanh & Quét bill'}
          </span>
        </div>
      </div>
    </>
  );

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>{SidebarContent}</aside>

      <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        <div className={styles.drawerSidebar}>{SidebarContent}</div>
      </Drawer>

      <div className={styles.mainColumn}>
        <header className={styles.topBar}>
          <div className={styles.topBarLeft}>
            <IconButton
              className={styles.menuBtn}
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu"
            >
              <Menu size={22} />
            </IconButton>
            <h1 className={styles.topBarTitle}>{currentNav?.label || 'Mochi Money'}</h1>
          </div>

          <div className={styles.topBarActions}>
            <Tooltip title="Chuỗi ngày & Xu Mochi (vào Mochi Store)">
              <Button
                variant="outlined"
                size="small"
                onClick={() => navigate('/store')}
                sx={{
                  display: { xs: 'none', sm: 'inline-flex' },
                  gap: 0.8,
                  px: 1.4,
                  borderColor: 'var(--mochi-border-hover)',
                  color: 'var(--mochi-text)',
                }}
              >
                <Flame size={15} color="#EF6B7E" />
                <span>{user?.gamification?.currentStreak ?? 0}d</span>
                <Coins size={15} color="#F5A623" />
                <span>{user?.gamification?.coins ?? 0}</span>
              </Button>
            </Tooltip>

            <Button
              variant={isPro ? 'outlined' : 'contained'}
              color="secondary"
              size="small"
              startIcon={<Crown size={15} />}
              onClick={() => navigate('/pricing')}
              sx={{ display: { xs: 'none', md: 'inline-flex' } }}
            >
              {isPro ? 'Mochi Pro' : 'Nâng cấp Pro'}
            </Button>

            <Button
              variant="contained"
              size="small"
              startIcon={<Plus size={16} />}
              onClick={() => setQuickAddOpen(true)}
              sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
            >
              Thêm giao dịch
            </Button>

            <Tooltip title={mode === 'light' ? 'Chế độ tối' : 'Chế độ sáng'}>
              <IconButton
                onClick={() => {
                  const next = mode === 'light' ? 'dark' : 'light';
                  toggleTheme();
                  api.put('/settings/preferences', { theme: next }).catch(() => {});
                }}
                aria-label="Đổi giao diện sáng tối"
              >
                {mode === 'light' ? <Moon size={20} /> : <Sun size={20} />}
              </IconButton>
            </Tooltip>

            <Tooltip title="Thông báo">
              <IconButton
                onClick={(e) => setNotifAnchor(e.currentTarget)}
                aria-label="Thông báo"
              >
                <Badge badgeContent={unreadCount} color="error">
                  <Bell size={20} />
                </Badge>
              </IconButton>
            </Tooltip>

            <Tooltip title={user?.fullName || 'Tài khoản'}>
              <Avatar
                src={resolveAssetUrl(user?.avatarUrl)}
                onClick={() => navigate('/settings')}
                sx={{
                  width: 38,
                  height: 38,
                  cursor: 'pointer',
                  bgcolor: 'var(--mochi-pink)',
                  fontWeight: 800,
                  fontSize: '0.95rem',
                }}
              >
                {user?.fullName?.[0]?.toUpperCase() || 'M'}
              </Avatar>
            </Tooltip>
          </div>
        </header>

        <main className={`${styles.content} mochi-page-enter`} key={location.pathname}>
          <Outlet />
        </main>
      </div>

      {/* Prominent Floating Quick-Add Button (Desktop/Tablet) */}
      <Tooltip title="Thêm giao dịch nhanh" placement="left">
        <button
          type="button"
          className={styles.fab}
          onClick={() => setQuickAddOpen(true)}
          aria-label="Thêm giao dịch nhanh"
        >
          <Plus size={26} strokeWidth={2.8} />
        </button>
      </Tooltip>

      {/* Native-feel Mobile Bottom Tab Bar (< 768px) */}
      <nav className={styles.bottomNav} aria-label="Điều hướng nhanh trên điện thoại">
        <NavLink
          to="/dashboard"
          className={({ isActive }) => `${styles.bottomTab} ${isActive ? styles.active : ''}`}
        >
          <LayoutDashboard size={20} />
          <span>Tổng quan</span>
        </NavLink>
        <NavLink
          to="/transactions"
          className={({ isActive }) => `${styles.bottomTab} ${isActive ? styles.active : ''}`}
        >
          <ArrowLeftRight size={20} />
          <span>Giao dịch</span>
        </NavLink>
        <button
          type="button"
          className={styles.bottomAddBtn}
          onClick={() => setQuickAddOpen(true)}
          aria-label="Thêm giao dịch"
        >
          <Plus size={24} strokeWidth={2.8} />
        </button>
        <NavLink
          to="/group-split"
          className={({ isActive }) => `${styles.bottomTab} ${isActive ? styles.active : ''}`}
        >
          <Users size={20} />
          <span>Chia bill</span>
        </NavLink>
        <button
          type="button"
          className={styles.bottomTab}
          onClick={() => setMobileOpen(true)}
          aria-label="Mở tất cả tính năng"
        >
          <Menu size={20} />
          <span>Thêm</span>
        </button>
      </nav>

      {/* Notifications Popover */}
      <Popover
        open={Boolean(notifAnchor)}
        anchorEl={notifAnchor}
        onClose={() => setNotifAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <div className={styles.notifList}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong>Thông báo ({unreadCount})</strong>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {unreadCount > 0 && (
                <Button size="small" startIcon={<CheckCheck size={14} />} onClick={handleMarkAllRead}>
                  Đọc tất cả
                </Button>
              )}
              {notifications.length > 0 && (
                <Button
                  size="small"
                  color="error"
                  startIcon={<Trash2 size={14} />}
                  onClick={handleDeleteAllNotifications}
                >
                  Xóa tất cả
                </Button>
              )}
            </div>
          </div>
          {notifications.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '18px 8px', color: 'var(--mochi-text-muted)' }}>
              Chưa có thông báo mới nào
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`${styles.notifItem} ${!n.isRead ? styles.unread : ''}`}
                onClick={() => {
                  if (!n.isRead) handleMarkRead(n.id);
                  const meta = (n as unknown as { metadata?: { groupId?: string } }).metadata;
                  if (meta?.groupId) {
                    setNotifAnchor(null);
                    navigate('/group-split');
                  }
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.88rem', flex: 1 }}>{n.title}</div>
                  <Tooltip title="Xóa thông báo">
                    <IconButton
                      size="small"
                      color="error"
                      aria-label="Xóa thông báo"
                      onClick={(e) => handleDeleteNotification(e, n.id)}
                      sx={{ p: 0.4, mt: -0.3 }}
                    >
                      <Trash2 size={15} />
                    </IconButton>
                  </Tooltip>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-secondary)', marginTop: 4 }}>
                  {n.message}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--mochi-text-muted)', marginTop: 6 }}>
                  {formatDateVN(n.createdAt, 'DD/MM/YYYY HH:mm')}
                </div>
              </div>
            ))
          )}
        </div>
      </Popover>

      <TransactionModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onSaved={() => {
          bumpDataVersion();
          loadNotifications();
        }}
      />
    </div>
  );
};
