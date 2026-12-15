import React from 'react';
import { Tooltip } from '@mui/material';
import { Crown } from 'lucide-react';
import styles from './VipBadge.module.scss';

interface VipBadgeProps {
  size?: 'xs' | 'sm' | 'md';
  label?: string;
  onClick?: () => void;
}

export const VipBadge: React.FC<VipBadgeProps> = ({
  size = 'sm',
  label = 'PRO VIP',
  onClick,
}) => {
  const iconSize = size === 'xs' ? 11 : size === 'sm' ? 13 : 15;
  return (
    <Tooltip title="Huy hiệu Mochi Pro VIP (Gói Năm) — Đặc quyền hỗ trợ ưu tiên">
      <span
        className={`${styles.vipBadge} ${styles[size]} ${onClick ? styles.clickable : ''}`}
        onClick={onClick}
        role={onClick ? 'button' : undefined}
      >
        <Crown size={iconSize} strokeWidth={2.5} />
        <span>{label}</span>
      </span>
    </Tooltip>
  );
};
