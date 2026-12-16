import React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Skeleton,
} from '@mui/material';
import { RefreshCw } from 'lucide-react';
import { MochiMascot, MochiMood } from '../mascot/MochiMascot';
import styles from './Common.module.scss';

export { MochiDatePicker } from './MochiDatePicker';
export { VipBadge } from './VipBadge';
export { PurchaseCelebrationModal } from './PurchaseCelebrationModal';
export type { PurchaseCelebrationData } from './PurchaseCelebrationModal';

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  mood?: MochiMood;
}> = ({ title, description, actionLabel, onAction, mood = 'sleeping' }) => (
  <div className={styles.stateBox}>
    <MochiMascot mood={mood} size={86} />
    <h3 className={styles.title}>{title}</h3>
    <p className={styles.desc}>{description}</p>
    {actionLabel && onAction && (
      <Button variant="contained" onClick={onAction} sx={{ mt: 1 }}>
        {actionLabel}
      </Button>
    )}
  </div>
);

export const LoadingState: React.FC<{ cards?: number; message?: string }> = ({
  cards = 4,
  message = 'Mochi đang chuẩn bị dữ liệu tài chính cho bạn...',
}) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <MochiMascot mood="thinking" size={50} />
      <span style={{ color: 'var(--mochi-text-secondary)', fontWeight: 700 }}>
        {message}
      </span>
    </div>
    <div className={styles.skeletonGrid}>
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className={styles.skeletonCard}>
          <Skeleton variant="text" width="45%" height={22} />
          <Skeleton variant="text" width="75%" height={36} />
          <Skeleton variant="rounded" height={12} />
        </div>
      ))}
    </div>
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message?: string;
  onRetry?: () => void;
}> = ({
  title = 'Úi! Có chút trục trặc nhỏ',
  message = 'Không thể tải dữ liệu lúc này. Vui lòng thử lại nhé.',
  onRetry,
}) => (
  <div className={styles.stateBox}>
    <MochiMascot mood="worried" size={84} />
    <h3 className={styles.title}>{title}</h3>
    <p className={styles.desc}>{message}</p>
    {onRetry && (
      <Button
        variant="outlined"
        startIcon={<RefreshCw size={16} />}
        onClick={onRetry}
        sx={{ mt: 1 }}
      >
        Thử lại
      </Button>
    )}
  </div>
);

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  danger = true,
  loading = false,
  onConfirm,
  onClose,
}) => (
  <Dialog open={open} onClose={loading ? undefined : onClose} maxWidth="xs" fullWidth>
    <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1 }}>
      <MochiMascot mood={danger ? 'worried' : 'thinking'} size={44} animate={false} />
      <span style={{ fontWeight: 800 }}>{title}</span>
    </DialogTitle>
    <DialogContent>
      <p style={{ margin: 0, color: 'var(--mochi-text-secondary)', lineHeight: 1.6 }}>
        {message}
      </p>
    </DialogContent>
    <DialogActions sx={{ px: 3, pb: 2.5 }}>
      <Button onClick={onClose} disabled={loading} color="inherit">
        {cancelLabel}
      </Button>
      <Button
        variant="contained"
        color={danger ? 'error' : 'primary'}
        onClick={onConfirm}
        disabled={loading}
      >
        {loading ? 'Đang xử lý...' : confirmLabel}
      </Button>
    </DialogActions>
  </Dialog>
);

export const CuteProgressBar: React.FC<{
  percent: number;
  variant?: 'budget' | 'custom';
  color?: string;
  height?: number;
}> = ({ percent, variant = 'budget', color, height = 12 }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const statusClass =
    variant === 'custom'
      ? styles.custom
      : percent >= 100
      ? styles.exceeded
      : percent >= 80
      ? styles.warning
      : styles.safe;

  return (
    <div className={styles.progressWrapper}>
      <div className={styles.progressTrack} style={{ height }}>
        <div
          className={`${styles.progressFill} ${statusClass}`}
          style={{
            width: `${clamped}%`,
            ...(color && variant === 'custom'
              ? { background: `linear-gradient(90deg, ${color}bb 0%, ${color} 100%)` }
              : {}),
          }}
        />
      </div>
    </div>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  tintBg: string;
  tintColor: string;
}> = ({ label, value, subtitle, icon, tintBg, tintColor }) => (
  <div className={styles.statCard}>
    <div className={styles.statHeader}>
      <span className={styles.statLabel}>{label}</span>
      <div
        className={styles.statIconBadge}
        style={{ backgroundColor: tintBg, color: tintColor }}
      >
        {icon}
      </div>
    </div>
    <div className={styles.statValue}>{value}</div>
    {subtitle && <div className={styles.statSub}>{subtitle}</div>}
  </div>
);
