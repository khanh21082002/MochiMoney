import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  BellRing,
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
  UserPlus,
  UserCheck,
  UserX,
  Receipt,
  Camera,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Trophy,
  Repeat,
  Headphones,
  MessageSquareHeart,
} from 'lucide-react';
import { MochiMascot } from '../mascot/MochiMascot';
import { VipBadge } from '../common/VipBadge';
import { TransactionModal } from '../modals/TransactionModal';
import { useAuth } from '../../context/AuthContext';
import { useMochiTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { ACCESS_TOKEN_KEY, API_BASE_URL, api, getApiErrorMessage, resolveAssetUrl } from '../../services/api';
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
  { to: '/support', label: 'Hỗ trợ VIP', icon: Headphones },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

function cleanNotificationTitle(title: string): string {
  return title
    .replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\s]+/u, '')
    .trim() || title;
}

function getNotificationVisual(n: NotificationItem): {
  icon: React.ReactNode;
  bg: string;
  color: string;
} {
  const kind = typeof n.metadata?.kind === 'string' ? n.metadata.kind : '';
  if (kind === 'GROUP_INVITE') {
    return { icon: <UserPlus size={18} />, bg: 'rgba(155, 130, 232, 0.18)', color: '#7C5CE6' };
  }
  if (kind === 'GROUP_INVITE_ACCEPTED') {
    return { icon: <UserCheck size={18} />, bg: 'rgba(72, 199, 155, 0.18)', color: '#1F9D72' };
  }
  if (kind === 'GROUP_INVITE_DECLINED') {
    return { icon: <UserX size={18} />, bg: 'rgba(239, 107, 126, 0.16)', color: '#DC4C64' };
  }
  if (kind === 'GROUP_EXPENSE_ADDED') {
    return { icon: <Receipt size={18} />, bg: 'rgba(242, 139, 168, 0.2)', color: '#E05A82' };
  }
  if (kind === 'GROUP_SETTLEMENT_PROOF') {
    return { icon: <Camera size={18} />, bg: 'rgba(245, 158, 11, 0.18)', color: '#D97706' };
  }
  if (kind === 'GROUP_SETTLEMENT_CONFIRMED') {
    return { icon: <CheckCircle2 size={18} />, bg: 'rgba(72, 199, 155, 0.2)', color: '#1F9D72' };
  }
  if (kind === 'GROUP_SETTLEMENT_REJECTED') {
    return { icon: <AlertCircle size={18} />, bg: 'rgba(239, 107, 126, 0.18)', color: '#DC4C64' };
  }
  if (kind === 'VIP_SUPPORT_TICKET') {
    return { icon: <Crown size={18} />, bg: 'rgba(255, 212, 82, 0.28)', color: '#B4690E' };
  }
  if (kind === 'SUPPORT_TICKET') {
    return { icon: <Headphones size={18} />, bg: 'rgba(155, 130, 232, 0.18)', color: '#7C5CE6' };
  }
  if (kind === 'SUPPORT_REPLIED') {
    return { icon: <MessageSquareHeart size={18} />, bg: 'rgba(72, 199, 155, 0.2)', color: '#1F9D72' };
  }
  if (n.type === 'BUDGET_100') {
    return { icon: <AlertCircle size={18} />, bg: 'rgba(239, 107, 126, 0.18)', color: '#DC4C64' };
  }
  if (n.type === 'BUDGET_80' || n.type === 'BUDGET_90') {
    return { icon: <AlertTriangle size={18} />, bg: 'rgba(245, 158, 11, 0.18)', color: '#D97706' };
  }
  if (n.type === 'GOAL_COMPLETED') {
    return { icon: <Trophy size={18} />, bg: 'rgba(245, 166, 35, 0.2)', color: '#D48806' };
  }
  if (n.type === 'RECURRING_EXECUTED') {
    return { icon: <Repeat size={18} />, bg: 'rgba(116, 185, 224, 0.2)', color: '#2B85B8' };
  }
  if (n.type === 'AI_INSIGHT') {
    return { icon: <Sparkles size={18} />, bg: 'rgba(155, 130, 232, 0.18)', color: '#7C5CE6' };
  }
  return { icon: <Bell size={18} />, bg: 'rgba(242, 139, 168, 0.18)', color: '#E05A82' };
}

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
  const [browserNotifPerm, setBrowserNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported'
  );
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initializedNotifsRef = useRef(false);
  const sseConnectedRef = useRef(false);

  const pushBrowserNotification = useCallback((title: string, message: string) => {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted' &&
      document.hidden
    ) {
      try {
        new window.Notification(title, {
          body: message,
          icon: '/icons/icon-192.png',
        });
      } catch {
        // Ignore on platforms where Notification constructor is restricted
      }
    }
  }, []);

  const loadNotifications = useCallback(
    async (announceNew = false) => {
      try {
        const res = await api.get('/notifications');
        const items: NotificationItem[] = res.data.data.items || [];
        const nextUnread: number = res.data.data.unreadCount || 0;

        if (!initializedNotifsRef.current) {
          items.forEach((n) => seenNotifIdsRef.current.add(n.id));
          initializedNotifsRef.current = true;
        } else if (announceNew) {
          const freshUnread = items.filter((n) => !n.isRead && !seenNotifIdsRef.current.has(n.id));
          if (freshUnread.length > 0) {
            freshUnread.forEach((n) => seenNotifIdsRef.current.add(n.id));
            const newest = freshUnread[0];
            showToast(cleanNotificationTitle(newest.title), 'info');
            pushBrowserNotification(cleanNotificationTitle(newest.title), newest.message);
            bumpDataVersion();
            window.dispatchEvent(new CustomEvent('mochi-group-updated', { detail: { reason: 'POLL_SYNC' } }));
          }
        } else {
          items.forEach((n) => seenNotifIdsRef.current.add(n.id));
        }

        setNotifications(items);
        setUnreadCount(nextUnread);
      } catch {
        // silent
      }
    },
    [bumpDataVersion, pushBrowserNotification, showToast]
  );

  useEffect(() => {
    loadNotifications(false);
  }, [loadNotifications, dataVersion]);

  // Real-time SSE stream + automatic reconnect + tab focus sync + fallback poll
  useEffect(() => {
    if (!user?.id) return;

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connectSse = () => {
      if (disposed) return;
      const token = localStorage.getItem(ACCESS_TOKEN_KEY);
      if (!token) return;

      const streamUrl = `${API_BASE_URL}/notifications/stream?token=${encodeURIComponent(token)}`;
      es = new EventSource(streamUrl);

      es.addEventListener('connected', () => {
        sseConnectedRef.current = true;
      });

      es.addEventListener('notification', (ev: MessageEvent) => {
        try {
          const incoming: NotificationItem = JSON.parse(ev.data);
          if (!incoming?.id || seenNotifIdsRef.current.has(incoming.id)) return;
          seenNotifIdsRef.current.add(incoming.id);

          setNotifications((prev) => [incoming, ...prev.filter((n) => n.id !== incoming.id)].slice(0, 40));
          setUnreadCount((c) => c + 1);
          showToast(cleanNotificationTitle(incoming.title), 'info');
          pushBrowserNotification(cleanNotificationTitle(incoming.title), incoming.message);
          bumpDataVersion();
        } catch {
          // ignore malformed frame
        }
      });

      es.addEventListener('group_updated', (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          window.dispatchEvent(new CustomEvent('mochi-group-updated', { detail: payload }));
        } catch {
          window.dispatchEvent(new CustomEvent('mochi-group-updated'));
        }
      });

      es.addEventListener('support_updated', () => {
        window.dispatchEvent(new CustomEvent('mochi-support-updated'));
      });

      es.addEventListener('plan_upgraded', (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          window.dispatchEvent(new CustomEvent('mochi-plan-upgraded', { detail: payload }));
        } catch {
          window.dispatchEvent(new CustomEvent('mochi-plan-upgraded'));
        }
      });

      es.onerror = () => {
        sseConnectedRef.current = false;
        es?.close();
        es = null;
        if (disposed) return;
        // Refresh via axios (triggers refresh token if access token expired), then reconnect SSE
        loadNotifications(true).finally(() => {
          if (!disposed) {
            reconnectTimer = window.setTimeout(connectSse, 4000);
          }
        });
      };
    };

    connectSse();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        loadNotifications(true);
        window.dispatchEvent(new CustomEvent('mochi-group-updated', { detail: { reason: 'FOCUS' } }));
        if (!sseConnectedRef.current && !es) {
          connectSse();
        }
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // Lightweight backup sync every 20s only when SSE stream is not currently connected
    const fallbackInterval = window.setInterval(() => {
      if (!sseConnectedRef.current && document.visibilityState === 'visible') {
        loadNotifications(true);
      }
    }, 20_000);

    return () => {
      disposed = true;
      sseConnectedRef.current = false;
      es?.close();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.clearInterval(fallbackInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [user?.id, bumpDataVersion, loadNotifications, pushBrowserNotification, showToast]);

  const handleEnableBrowserNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await window.Notification.requestPermission();
      setBrowserNotifPerm(perm);
      if (perm === 'granted') {
        showToast('Đã bật thông báo đẩy trên trình duyệt! Bạn sẽ nhận tin ngay cả khi thu nhỏ app.');
      }
    } catch {
      // ignore
    }
  };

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
  const isVip = Boolean(user?.subscription?.isVip);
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

            {isVip ? (
              <div style={{ display: 'inline-flex', alignItems: 'center' }}>
                <VipBadge size="md" label="Mochi Pro VIP" onClick={() => navigate('/support')} />
              </div>
            ) : (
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
            )}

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
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              {browserNotifPerm === 'default' && (
                <Button size="small" startIcon={<BellRing size={14} />} onClick={handleEnableBrowserNotif}>
                  Bật đẩy
                </Button>
              )}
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
            notifications.map((n) => {
              const visual = getNotificationVisual(n);
              return (
                <div
                  key={n.id}
                  className={`${styles.notifItem} ${!n.isRead ? styles.unread : ''}`}
                  onClick={() => {
                    if (!n.isRead) handleMarkRead(n.id);
                    const groupId = typeof n.metadata?.groupId === 'string' ? n.metadata.groupId : '';
                    const kind = typeof n.metadata?.kind === 'string' ? n.metadata.kind : '';
                    if (groupId) {
                      setNotifAnchor(null);
                      navigate('/group-split');
                    } else if (kind === 'VIP_SUPPORT_TICKET' || kind === 'SUPPORT_TICKET') {
                      setNotifAnchor(null);
                      navigate('/admin');
                    } else if (kind === 'SUPPORT_REPLIED') {
                      setNotifAnchor(null);
                      navigate('/support');
                    }
                  }}
                >
                  <div
                    className={styles.notifIconBadge}
                    style={{ background: visual.bg, color: visual.color }}
                  >
                    {visual.icon}
                  </div>
                  <div className={styles.notifBody}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                      <div style={{ fontWeight: 800, fontSize: '0.86rem', flex: 1, lineHeight: 1.35 }}>
                        {cleanNotificationTitle(n.title)}
                      </div>
                      <Tooltip title="Xóa thông báo">
                        <IconButton
                          size="small"
                          color="error"
                          aria-label="Xóa thông báo"
                          onClick={(e) => handleDeleteNotification(e, n.id)}
                          sx={{ p: 0.35, mt: -0.35 }}
                        >
                          <Trash2 size={14} />
                        </IconButton>
                      </Tooltip>
                    </div>
                    <div style={{ fontSize: '0.81rem', color: 'var(--mochi-text-secondary)', marginTop: 3, lineHeight: 1.4 }}>
                      {n.message}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--mochi-text-muted)', marginTop: 5 }}>
                      {formatDateVN(n.createdAt, 'DD/MM/YYYY HH:mm')}
                    </div>
                  </div>
                </div>
              );
            })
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
