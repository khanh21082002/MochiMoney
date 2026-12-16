import React, { useCallback, useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Button, Chip, Tab, Tabs } from '@mui/material';
import { Check, Coins, Flame, Gift, Palette, Sparkles, Trophy } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { MochiThemePack, useMochiTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import {
  ErrorState,
  LoadingState,
  PurchaseCelebrationData,
  PurchaseCelebrationModal,
  StatCard,
} from '../../components/common';
import { formatCurrency } from '../../utils/format';
import { UserGamification } from '../../types';
import styles from './MochiStorePage.module.scss';

interface StoreCatalogItem {
  id: string;
  type: 'SKIN' | 'THEME';
  name: string;
  description: string;
  coinPrice: number;
  vndPrice: number;
  previewColor: string;
  accentColor: string;
  badge?: string;
  owned: boolean;
  equipped: boolean;
}

export const MochiStorePage: React.FC = () => {
  const { refreshUser } = useAuth();
  const { setActiveSkin, setThemePack } = useMochiTheme();
  const { showToast } = useToast();

  const [profile, setProfile] = useState<UserGamification | null>(null);
  const [catalog, setCatalog] = useState<StoreCatalogItem[]>([]);
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<PurchaseCelebrationData | null>(null);

  const loadStore = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/store/status');
      setProfile(res.data.data.profile);
      setCatalog(res.data.data.catalog || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStore();
  }, [loadStore]);

  const handleCheckIn = async () => {
    setBusyId('CHECKIN');
    try {
      const res = await api.post('/store/check-in');
      confetti({ particleCount: 85, spread: 70, origin: { y: 0.6 } });
      showToast(res.data.message);
      setProfile(res.data.data.profile);
      await refreshUser();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBuy = async (item: StoreCatalogItem, method: 'COINS' | 'VIETQR') => {
    setBusyId(item.id);
    try {
      await api.post('/store/buy', { itemId: item.id, method });
      if (item.type === 'SKIN') setActiveSkin(item.id);
      else setThemePack(item.id as MochiThemePack);
      await Promise.all([loadStore(), refreshUser()]);
      setCelebration({
        tag: item.type === 'SKIN' ? 'Mở khóa Skin thành công' : 'Mở khóa Theme thành công',
        title: `Đã sở hữu ${item.name}!`,
        subtitle: item.description,
        previewSkin: item.type === 'SKIN' ? item.id : undefined,
        previewThemeColors:
          item.type === 'THEME'
            ? { primary: item.previewColor, accent: item.accentColor }
            : undefined,
        summary: [
          { label: 'Vật phẩm', value: item.name, highlight: true },
          {
            label: 'Thanh toán',
            value: method === 'COINS' ? `${item.coinPrice} xu Mochi` : formatCurrency(item.vndPrice),
          },
        ],
        perks: [
          item.type === 'SKIN'
            ? 'Mascot Mochi mới đã được mặc ngay trên toàn ứng dụng!'
            : 'Bảng màu Pastel mới đã được áp dụng ngay lập tức!',
          'Sở hữu vĩnh viễn — đổi qua lại bất cứ lúc nào trong Mochi Store',
        ],
        primaryLabel: 'Tuyệt vời! Dùng ngay',
      });
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (item: StoreCatalogItem) => {
    setBusyId(item.id);
    try {
      const res = await api.post('/store/equip', { itemId: item.id });
      showToast(res.data.message);
      if (item.type === 'SKIN') setActiveSkin(item.id);
      else setThemePack(item.id as MochiThemePack);
      await Promise.all([loadStore(), refreshUser()]);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !profile) return <LoadingState cards={4} />;
  if (error) return <ErrorState message={error} onRetry={loadStore} />;
  if (!profile) return null;

  const skins = catalog.filter((i) => i.type === 'SKIN');
  const themes = catalog.filter((i) => i.type === 'THEME');
  const visibleItems = tab === 0 ? skins : themes;

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <MochiMascot mood="celebrating" size={88} />
          <div>
            <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800 }}>
              Mochi Store & Chuỗi ngày ghi chép
            </h2>
            <p style={{ margin: '6px 0 0', color: 'var(--mochi-text-secondary)', maxWidth: 540, lineHeight: 1.55 }}>
              Điểm danh mỗi ngày (+25 xu), thêm giao dịch (+10 xu), đạt mốc 7 ngày thưởng thêm +50 xu để mở khóa Skin Mascot Mochi & bộ Theme Pastel cao cấp!
            </p>
          </div>
        </div>

        <Button
          variant="contained"
          size="large"
          startIcon={profile.checkedInToday ? <Check size={18} /> : <Gift size={18} />}
          disabled={profile.checkedInToday || busyId === 'CHECKIN'}
          onClick={handleCheckIn}
          sx={{ px: 3, py: 1.3 }}
        >
          {profile.checkedInToday
            ? 'Đã điểm danh hôm nay'
            : busyId === 'CHECKIN'
            ? 'Đang nhận xu...'
            : 'Điểm danh nhận +25 xu'}
        </Button>
      </section>

      <section className={styles.statsStrip}>
        <StatCard
          label="Xu Mochi hiện có"
          value={`${profile.coins} xu`}
          subtitle="Dùng đổi Skin & Theme miễn phí"
          icon={<Coins size={20} />}
          tintBg="var(--mochi-peach-soft)"
          tintColor="var(--mochi-peach)"
        />
        <StatCard
          label="Chuỗi ngày liên tiếp (Streak)"
          value={`${profile.currentStreak} ngày`}
          subtitle={profile.checkedInToday ? 'Hôm nay đã giữ chuỗi!' : 'Điểm danh hoặc ghi chi tiêu để giữ chuỗi'}
          icon={<Flame size={20} />}
          tintBg="var(--mochi-danger-soft)"
          tintColor="var(--mochi-danger)"
        />
        <StatCard
          label="Kỷ lục chuỗi dài nhất"
          value={`${profile.longestStreak} ngày`}
          subtitle="Mỗi 7 ngày thưởng thêm +50 xu"
          icon={<Trophy size={20} />}
          tintBg="var(--mochi-lavender-soft)"
          tintColor="var(--mochi-lavender)"
        />
      </section>

      <div
        style={{
          background: 'var(--mochi-surface)',
          border: '1px solid var(--mochi-border)',
          borderRadius: 18,
          padding: '4px 12px',
          alignSelf: 'flex-start',
        }}
      >
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab icon={<Sparkles size={15} />} iconPosition="start" label={`Skin Mascot Mochi (${skins.length})`} />
          <Tab icon={<Palette size={15} />} iconPosition="start" label={`Theme Pastel Cao Cấp (${themes.length})`} />
        </Tabs>
      </div>

      <section className={styles.grid}>
        {visibleItems.map((item) => (
          <div key={item.id} className={`${styles.itemCard} ${item.equipped ? styles.equipped : ''}`}>
            <div className={styles.previewStage} style={{ background: item.previewColor }}>
              {item.badge && (
                <Chip
                  size="small"
                  label={item.badge}
                  color={item.equipped ? 'primary' : 'default'}
                  sx={{ position: 'absolute', top: 10, right: 10 }}
                />
              )}
              {item.type === 'SKIN' ? (
                <MochiMascot skin={item.id} mood="happy" size={92} animate={true} />
              ) : (
                <div className={styles.themeSwatches}>
                  <div className={styles.swatchCircle} style={{ background: item.previewColor }} />
                  <div className={styles.swatchCircle} style={{ background: item.accentColor }} />
                  <div className={styles.swatchCircle} style={{ background: '#FFFFFF' }} />
                </div>
              )}
            </div>

            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: '1.04rem' }}>{item.name}</strong>
                {item.equipped && <Chip label="Đang dùng" size="small" color="success" />}
              </div>
              <p style={{ margin: '6px 0 0', fontSize: '0.86rem', color: 'var(--mochi-text-secondary)', lineHeight: 1.5 }}>
                {item.description}
              </p>
            </div>

            {item.owned ? (
              <Button
                variant={item.equipped ? 'outlined' : 'contained'}
                disabled={item.equipped || busyId === item.id}
                onClick={() => handleEquip(item)}
                fullWidth
              >
                {item.equipped ? 'Đang trang bị' : item.type === 'SKIN' ? 'Trang bị Skin' : 'Áp dụng Theme'}
              </Button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <Button
                  variant="contained"
                  size="small"
                  disabled={busyId === item.id}
                  onClick={() => handleBuy(item, 'COINS')}
                  sx={{ flex: 1 }}
                >
                  Đổi {item.coinPrice} xu
                </Button>
                <Button
                  variant="outlined"
                  size="small"
                  disabled={busyId === item.id}
                  onClick={() => handleBuy(item, 'VIETQR')}
                  sx={{ whiteSpace: 'nowrap' }}
                >
                  Mua {formatCurrency(item.vndPrice)}
                </Button>
              </div>
            )}
          </div>
        ))}
      </section>

      <PurchaseCelebrationModal data={celebration} onClose={() => setCelebration(null)} />
    </div>
  );
};
