import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Button, Dialog, IconButton } from '@mui/material';
import { Check, CheckCircle2, Palette, Sparkles, Star, X } from 'lucide-react';
import { MochiMascot } from '../mascot/MochiMascot';
import { VipBadge } from './VipBadge';
import styles from './PurchaseCelebrationModal.module.scss';

export interface CelebrationSummaryItem {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface PurchaseCelebrationData {
  tag?: string;
  title: string;
  subtitle: string;
  isVip?: boolean;
  previewSkin?: string;
  previewThemeColors?: { primary: string; accent: string };
  summary?: CelebrationSummaryItem[];
  perks?: string[];
  primaryLabel?: string;
  onPrimaryAction?: () => void;
  secondaryLabel?: string;
}

interface PurchaseCelebrationModalProps {
  data: PurchaseCelebrationData | null;
  onClose: () => void;
}

const MOCHI_CONFETTI_COLORS = ['#F28BA8', '#A78BFA', '#48C79B', '#FFE484', '#74B9E0', '#FFD3B6'];

export const PurchaseCelebrationModal: React.FC<PurchaseCelebrationModalProps> = ({
  data,
  onClose,
}) => {
  useEffect(() => {
    if (!data) return;

    const fire = (originX: number, angle: number) => {
      confetti({
        particleCount: data.isVip ? 55 : 42,
        angle,
        spread: 62,
        origin: { x: originX, y: 0.65 },
        colors: MOCHI_CONFETTI_COLORS,
        ticks: 220,
        scalar: 0.95,
      });
    };

    fire(0.18, 60);
    fire(0.82, 120);
    const timer = window.setTimeout(() => {
      confetti({
        particleCount: 45,
        spread: 85,
        origin: { x: 0.5, y: 0.48 },
        colors: MOCHI_CONFETTI_COLORS,
        scalar: 0.9,
      });
    }, 260);

    return () => window.clearTimeout(timer);
  }, [data]);

  return (
    <Dialog
      open={Boolean(data)}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{ className: styles.dialogPaper }}
    >
      {data && (
        <>
          <div className={`${styles.hero} ${data.isVip ? styles.heroVip : ''}`}>
            <IconButton
              size="small"
              aria-label="Đóng"
              className={styles.closeBtn}
              onClick={onClose}
            >
              <X size={17} />
            </IconButton>

            <div className={styles.sparkleLayer} aria-hidden="true">
              <Sparkles size={18} className={`${styles.sparkleDot} ${styles.sparkle1}`} />
              <Star size={15} className={`${styles.sparkleDot} ${styles.sparkle2}`} />
              <Star size={14} className={`${styles.sparkleDot} ${styles.sparkle3}`} />
              <Sparkles size={17} className={`${styles.sparkleDot} ${styles.sparkle4}`} />
            </div>

            <div className={`${styles.mascotStage} ${data.isVip ? styles.mascotStageVip : ''}`}>
              {data.previewThemeColors ? (
                <div
                  className={styles.themePreviewOrb}
                  style={{
                    background: `linear-gradient(135deg, ${data.previewThemeColors.primary} 0%, ${data.previewThemeColors.accent} 100%)`,
                  }}
                >
                  <Palette size={42} color="#FFFFFF" strokeWidth={2.2} />
                </div>
              ) : (
                <MochiMascot
                  mood="celebrating"
                  size={108}
                  skin={data.previewSkin}
                  animate={true}
                  interactive={false}
                />
              )}
            </div>

            <div className={styles.successTag}>
              <CheckCircle2 size={14} />
              <span>{data.tag || 'Mua thành công'}</span>
            </div>

            <h3 className={styles.title}>{data.title}</h3>
            {data.isVip && <VipBadge size="md" label="MOCHI PRO VIP" />}
            <p className={styles.subtitle}>{data.subtitle}</p>
          </div>

          <div className={styles.body}>
            {data.summary && data.summary.length > 0 && (
              <div className={styles.summaryStrip}>
                {data.summary.map((item) => (
                  <div key={item.label} className={styles.summaryCell}>
                    <span>{item.label}</span>
                    <strong style={item.highlight ? { color: 'var(--mochi-pink)' } : undefined}>
                      {item.value}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            {data.perks && data.perks.length > 0 && (
              <div className={styles.perksBox}>
                <div className={styles.perksTitle}>Đặc quyền đã mở khóa</div>
                <ul className={styles.perkList}>
                  {data.perks.map((perk) => (
                    <li key={perk}>
                      <span className={styles.perkCheck}>
                        <Check size={12} strokeWidth={3} />
                      </span>
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className={styles.actions}>
              <Button
                variant="contained"
                size="large"
                fullWidth
                onClick={() => {
                  if (data.onPrimaryAction) {
                    data.onPrimaryAction();
                  }
                  onClose();
                }}
                sx={{
                  py: 1.25,
                  borderRadius: '15px',
                  fontWeight: 800,
                  background: data.isVip
                    ? 'linear-gradient(135deg, #F5A623 0%, #F28BA8 55%, #A78BFA 100%)'
                    : 'linear-gradient(135deg, #F28BA8 0%, #A78BFA 100%)',
                  boxShadow: '0 8px 22px rgba(242, 139, 168, 0.35)',
                }}
              >
                {data.primaryLabel || 'Trải nghiệm ngay'}
              </Button>
              {data.secondaryLabel && (
                <Button variant="text" color="inherit" size="small" onClick={onClose}>
                  {data.secondaryLabel}
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
};
