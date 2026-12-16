import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from '@mui/material';
import { Check, Copy, Crown, Headphones, QrCode, Sparkles, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { VipBadge } from '../../components/common/VipBadge';
import {
  CuteProgressBar,
  ErrorState,
  LoadingState,
  PurchaseCelebrationData,
  PurchaseCelebrationModal,
} from '../../components/common';
import { formatCurrency, formatDateVN } from '../../utils/format';
import { isNativeMobileApp } from '../../utils/nativeMobile';
import { UserSubscription, UserUsage } from '../../types';
import styles from './PricingPage.module.scss';

interface PlanCatalogItem {
  id: 'FREE' | 'PRO_MONTHLY' | 'PRO_YEARLY';
  name: string;
  price: number;
  billingCycle: 'forever' | 'month' | 'year';
  badge?: string;
  features: string[];
}

interface PaymentOrder {
  id: string;
  orderCode: string;
  plan: string;
  amount: number;
  status: string;
  qrUrl?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

interface BillingStatusResponse {
  subscription: UserSubscription;
  usage: UserUsage;
  plans: PlanCatalogItem[];
  orders: PaymentOrder[];
  sandboxConfirmEnabled: boolean;
}

interface ActiveCheckout {
  order: PaymentOrder;
  bankInfo: {
    bankId: string;
    accountNo: string;
    accountName: string;
    transferContent: string;
  };
  sandboxConfirmEnabled: boolean;
}

export const PricingPage: React.FC = () => {
  const { refreshUser, bumpDataVersion } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<BillingStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<ActiveCheckout | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [celebration, setCelebration] = useState<PurchaseCelebrationData | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/billing/status');
      setData(res.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const openPlanCelebration = useCallback(
    (opts: {
      plan: 'PRO_MONTHLY' | 'PRO_YEARLY' | 'TRIAL';
      orderCode?: string;
      amount?: number;
    }) => {
      const isVip = opts.plan === 'PRO_YEARLY';
      const isTrial = opts.plan === 'TRIAL';
      setCelebration({
        tag: isTrial ? 'Kích hoạt thành công' : 'Thanh toán thành công',
        title: isVip
          ? 'Chào mừng đến với Mochi Pro VIP!'
          : isTrial
          ? 'Đã mở khóa 14 ngày Mochi Pro!'
          : 'Chào mừng đến với Mochi Pro!',
        subtitle: isVip
          ? 'Cảm ơn bạn đã đồng hành cả năm cùng Mochi. Toàn bộ đặc quyền VIP và hỗ trợ ưu tiên đã sẵn sàng!'
          : isTrial
          ? 'Bạn đang trải nghiệm miễn phí trọn bộ sức mạnh Mochi AI & quản lý không giới hạn trong 14 ngày.'
          : 'Gói Mochi Pro của bạn đã được kích hoạt ngay lập tức. Chúc bạn quản lý tài chính thật nhẹ nhàng!',
        isVip,
        summary: isTrial
          ? [
              { label: 'Gói kích hoạt', value: 'Pro Dùng thử', highlight: true },
              { label: 'Thời hạn', value: '14 ngày miễn phí' },
            ]
          : [
              ...(opts.orderCode ? [{ label: 'Mã đơn', value: opts.orderCode }] : []),
              {
                label: 'Gói đã mua',
                value: isVip ? 'Mochi Pro Năm' : 'Mochi Pro Tháng',
                highlight: true,
              },
              ...(opts.amount ? [{ label: 'Thanh toán', value: formatCurrency(opts.amount) }] : []),
            ],
        perks: isVip
          ? [
              'Huy hiệu Mochi Pro VIP ánh kim trên hồ sơ & nhóm chia bill',
              'Kênh Hỗ trợ ưu tiên VIP — phản hồi trong vòng 2 giờ',
              'Mochi AI, Nhập nhanh tự nhiên & Quét hóa đơn OCR không giới hạn',
              'Không giới hạn Ví, Ngân sách & Mục tiêu tiết kiệm trong 12 tháng',
            ]
          : [
              'Mochi AI, Nhập nhanh tự nhiên & Quét hóa đơn OCR không giới hạn',
              'Không giới hạn số lượng Ví, Ngân sách & Mục tiêu tiết kiệm',
              'Xuất báo cáo tài chính Excel & PDF chuyên nghiệp',
            ],
        primaryLabel: isVip ? 'Mở kênh Hỗ trợ ưu tiên VIP' : 'Khám phá Mochi AI ngay',
        onPrimaryAction: () => navigate(isVip ? '/support' : '/mochi-ai'),
        secondaryLabel: 'Ở lại trang này',
      });
    },
    [navigate]
  );

  useEffect(() => {
    loadBilling();
    const onPlanUpgraded = (ev: Event) => {
      const detail = (ev as CustomEvent<{ plan?: 'PRO_MONTHLY' | 'PRO_YEARLY'; orderCode?: string; amount?: number }>).detail;
      setCheckout(null);
      refreshUser().catch(() => {});
      bumpDataVersion();
      loadBilling();
      if (detail?.plan) {
        openPlanCelebration({
          plan: detail.plan,
          orderCode: detail.orderCode,
          amount: detail.amount,
        });
      }
    };
    window.addEventListener('mochi-plan-upgraded', onPlanUpgraded);
    return () => window.removeEventListener('mochi-plan-upgraded', onPlanUpgraded);
  }, [loadBilling, refreshUser, bumpDataVersion, openPlanCelebration]);

  const handleStartTrial = async () => {
    setBusyPlan('TRIAL');
    try {
      await api.post('/billing/start-trial');
      await refreshUser();
      bumpDataVersion();
      loadBilling();
      openPlanCelebration({ plan: 'TRIAL' });
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleChoosePlan = async (planId: 'PRO_MONTHLY' | 'PRO_YEARLY') => {
    setBusyPlan(planId);
    try {
      const res = await api.post('/billing/create-order', { plan: planId });
      setCheckout(res.data.data);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleConfirmSandbox = async () => {
    if (!checkout) return;
    const paidPlan = checkout.order.plan === 'PRO_YEARLY' ? 'PRO_YEARLY' : 'PRO_MONTHLY';
    const orderCode = checkout.order.orderCode;
    const amount = checkout.order.amount;
    setConfirming(true);
    try {
      await api.post(`/billing/orders/${orderCode}/confirm`);
      setCheckout(null);
      await refreshUser();
      bumpDataVersion();
      loadBilling();
      openPlanCelebration({ plan: paidPlan, orderCode, amount });
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setConfirming(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    showToast(`Đã sao chép ${label}: ${text}`);
  };

  if (loading && !data) return <LoadingState cards={3} />;
  if (error) return <ErrorState message={error} onRetry={loadBilling} />;
  if (!data) return null;

  const { subscription, usage, plans, orders } = data;
  const nativeApp = isNativeMobileApp();
  const aiPercent =
    usage.aiMonthlyLimit && usage.aiMonthlyLimit > 0
      ? Math.min(100, Math.round((usage.aiUsedThisMonth / usage.aiMonthlyLimit) * 100))
      : 100;

  return (
    <div className={styles.page}>
      {/* Hero Banner */}
      <section className={styles.hero}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <MochiMascot mood={subscription.isPro ? 'celebrating' : 'rich'} size={86} />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>
                {subscription.isPro ? `Bạn đang dùng ${subscription.planName}` : 'Nâng cấp Mochi Pro'}
              </h2>
              {subscription.isVip ? (
                <VipBadge size="md" label="MOCHI PRO VIP" onClick={() => navigate('/support')} />
              ) : (
                <Chip
                  icon={<Crown size={14} />}
                  label={subscription.isPro ? 'PRO ACTIVE' : 'GÓI MIỄN PHÍ'}
                  color={subscription.isPro ? 'secondary' : 'default'}
                  size="small"
                />
              )}
            </div>
            <p style={{ margin: '6px 0 0', color: 'var(--mochi-text-secondary)', maxWidth: 580, lineHeight: 1.55 }}>
              {subscription.isVip && subscription.currentPeriodEnd
                ? `Bạn đang sở hữu Huy hiệu Mochi Pro VIP, kênh Hỗ trợ ưu tiên phản hồi < 2 giờ và toàn bộ đặc quyền Mochi Pro không giới hạn đến ${formatDateVN(subscription.currentPeriodEnd)}.`
                : subscription.isPro && subscription.currentPeriodEnd
                ? `Toàn bộ tính năng Mochi AI (nhập câu tự nhiên, quét hóa đơn OCR, tư vấn AI) và số lượng ví/mục tiêu đang mở không giới hạn đến ${formatDateVN(subscription.currentPeriodEnd)}.`
                : 'Mở khóa Nhập chi tiêu siêu tốc bằng AI, Quét ảnh hóa đơn OCR, Mochi AI Coach không giới hạn và quản lý không giới hạn ví & mục tiêu.'}
            </p>
          </div>
        </div>

        {subscription.isVip ? (
          <Button
            variant="contained"
            color="secondary"
            size="large"
            startIcon={<Headphones size={18} />}
            onClick={() => navigate('/support')}
            sx={{ px: 3, py: 1.2 }}
          >
            Mở Hỗ trợ ưu tiên VIP
          </Button>
        ) : !subscription.isPro && !subscription.trialUsed ? (
          <Button
            variant="contained"
            size="large"
            startIcon={<Sparkles size={18} />}
            disabled={busyPlan !== null}
            onClick={handleStartTrial}
            sx={{ px: 3, py: 1.3 }}
          >
            {busyPlan === 'TRIAL' ? 'Đang kích hoạt...' : 'Dùng thử Pro 14 ngày miễn phí'}
          </Button>
        ) : null}
      </section>

      {/* Current Quota Status */}
      {nativeApp && !subscription.isPro && (
        <Alert severity="info" sx={{ borderRadius: 3 }}>
          Bạn đang sử dụng phiên bản ứng dụng di động Mochi Money. Bạn có thể kích hoạt <strong>Dùng thử Pro 14 ngày miễn phí</strong> ngay tại đây. Tính năng mua gói trực tiếp qua Google Play Billing đang được tích hợp cho bản phát hành chính thức.
        </Alert>
      )}
      <section className={styles.quotaGrid}>
        <div className={styles.quotaCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem' }}>
            <span>Lượt Mochi AI tháng này</span>
            <span>
              {usage.aiMonthlyLimit === null
                ? `${usage.aiUsedThisMonth} / Không giới hạn`
                : `${usage.aiUsedThisMonth} / ${usage.aiMonthlyLimit}`}
            </span>
          </div>
          <CuteProgressBar
            percent={usage.aiMonthlyLimit === null ? 100 : aiPercent}
            variant={usage.aiMonthlyLimit === null ? 'custom' : 'budget'}
            color="#9B82E8"
            height={10}
          />
          <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
            Bao gồm: Nhập nhanh AI, Quét hóa đơn OCR & Chat Mochi AI
          </span>
        </div>

        <div className={styles.quotaCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem' }}>
            <span>Ví & Tài khoản</span>
            <span>
              {usage.walletLimit === null
                ? `${usage.walletCount} / Không giới hạn`
                : `${usage.walletCount} / ${usage.walletLimit}`}
            </span>
          </div>
          <CuteProgressBar
            percent={
              usage.walletLimit ? Math.min(100, (usage.walletCount / usage.walletLimit) * 100) : 100
            }
            variant="custom"
            color="#48C79B"
            height={10}
          />
          <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
            Quản lý Tiền mặt, Ngân hàng, Ví điện tử, Thẻ tín dụng
          </span>
        </div>

        <div className={styles.quotaCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem' }}>
            <span>Mục tiêu tiết kiệm</span>
            <span>
              {usage.goalLimit === null
                ? `${usage.goalCount} / Không giới hạn`
                : `${usage.goalCount} / ${usage.goalLimit}`}
            </span>
          </div>
          <CuteProgressBar
            percent={usage.goalLimit ? Math.min(100, (usage.goalCount / usage.goalLimit) * 100) : 100}
            variant="custom"
            color="#F28BA8"
            height={10}
          />
          <span style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
            Theo dõi mục tiêu tích lũy với hiệu ứng chúc mừng
          </span>
        </div>
      </section>

      {/* Plans Grid */}
      <section className={styles.plansGrid}>
        {plans.map((plan) => {
          const isCurrent =
            (plan.id === 'FREE' && !subscription.isPro) ||
            (subscription.isPro && !subscription.isTrial && subscription.plan === plan.id);
          const isFeatured = plan.id === 'PRO_YEARLY';

          return (
            <div key={plan.id} className={`${styles.planCard} ${isFeatured ? styles.featured : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '1.15rem' }}>{plan.name}</strong>
                {plan.badge && (
                  <Chip
                    label={plan.badge}
                    size="small"
                    color={isFeatured ? 'primary' : 'secondary'}
                  />
                )}
              </div>

              <div className={styles.price}>
                {plan.price === 0 ? '0đ' : formatCurrency(plan.price)}
                <span>
                  {plan.billingCycle === 'forever'
                    ? ' / mãi mãi'
                    : plan.billingCycle === 'month'
                    ? ' / tháng'
                    : ' / năm'}
                </span>
              </div>

              <ul className={styles.featureList}>
                {plan.features.map((feat) => (
                  <li key={feat}>
                    <Check size={17} color="var(--mochi-mint)" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              {plan.id === 'FREE' ? (
                <Button variant="outlined" disabled fullWidth>
                  {isCurrent ? 'Gói hiện tại' : 'Gói cơ bản'}
                </Button>
              ) : nativeApp ? (
                <Button variant="outlined" size="large" fullWidth disabled>
                  {isCurrent ? 'Đang sử dụng gói này' : 'Sắp mở qua Google Play'}
                </Button>
              ) : (
                <Button
                  variant={isFeatured ? 'contained' : 'outlined'}
                  size="large"
                  fullWidth
                  startIcon={<QrCode size={17} />}
                  disabled={isCurrent || busyPlan !== null}
                  onClick={() => handleChoosePlan(plan.id as 'PRO_MONTHLY' | 'PRO_YEARLY')}
                >
                  {isCurrent
                    ? 'Đang sử dụng gói này'
                    : busyPlan === plan.id
                    ? 'Đang tạo mã VietQR...'
                    : 'Thanh toán VietQR ngay'}
                </Button>
              )}
            </div>
          );
        })}
      </section>

      {/* Order History */}
      {orders.length > 0 && (
        <section className={styles.ordersCard}>
          <h3 style={{ margin: 0, fontWeight: 800 }}>Lịch sử thanh toán</h3>
          {orders.map((o) => (
            <div key={o.id} className={styles.orderRow}>
              <div>
                <strong>{o.orderCode}</strong> •{' '}
                <span style={{ color: 'var(--mochi-text-secondary)' }}>
                  {o.plan === 'PRO_YEARLY' ? 'Mochi Pro Năm' : 'Mochi Pro Tháng'}
                </span>
                <div style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
                  Tạo lúc: {formatDateVN(o.createdAt, 'DD/MM/YYYY HH:mm')}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <strong>{formatCurrency(o.amount)}</strong>
                <Chip
                  size="small"
                  label={o.status === 'PAID' ? 'Đã thanh toán' : 'Chờ thanh toán'}
                  color={o.status === 'PAID' ? 'success' : 'warning'}
                />
              </div>
            </div>
          ))}
        </section>
      )}

      {/* VietQR Checkout Modal */}
      <Dialog open={Boolean(checkout)} onClose={() => !confirming && setCheckout(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
          <QrCode size={20} color="var(--mochi-pink)" />
          Thanh toán VietQR tự động
        </DialogTitle>
        {checkout && (
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div className={styles.qrBox}>
              {checkout.order.qrUrl && (
                <img
                  src={checkout.order.qrUrl}
                  alt="VietQR thanh toán Mochi Pro"
                  style={{ width: 220, height: 220, borderRadius: 14, background: '#fff', padding: 6 }}
                />
              )}
              <div className={styles.bankInfo}>
                <div>
                  <span>Ngân hàng:</span>
                  <strong>{checkout.bankInfo.bankId}</strong>
                </div>
                <div>
                  <span>Số tài khoản:</span>
                  <strong
                    style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => copyText(checkout.bankInfo.accountNo, 'Số tài khoản')}
                  >
                    {checkout.bankInfo.accountNo} <Copy size={13} />
                  </strong>
                </div>
                <div>
                  <span>Chủ tài khoản:</span>
                  <strong>{checkout.bankInfo.accountName}</strong>
                </div>
                <div>
                  <span>Số tiền:</span>
                  <strong style={{ color: 'var(--mochi-pink)' }}>
                    {formatCurrency(checkout.order.amount)}
                  </strong>
                </div>
                <div>
                  <span>Nội dung CK:</span>
                  <strong
                    style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => copyText(checkout.bankInfo.transferContent, 'Nội dung CK')}
                  >
                    {checkout.bankInfo.transferContent} <Copy size={13} />
                  </strong>
                </div>
              </div>
            </div>

            <Alert severity="info" sx={{ borderRadius: '14px', fontSize: '0.84rem' }}>
              Khi tích hợp Webhook SePay/PayOS trên Production, gói Mochi Pro sẽ tự động kích hoạt sau 3–5 giây ngay khi bạn chuyển khoản đúng nội dung.
            </Alert>
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 2.5, justifyContent: 'space-between' }}>
          <Button onClick={() => setCheckout(null)} color="inherit" disabled={confirming}>
            Đóng
          </Button>
          {checkout?.sandboxConfirmEnabled && (
            <Button
              variant="contained"
              startIcon={<Zap size={16} />}
              disabled={confirming}
              onClick={handleConfirmSandbox}
            >
              {confirming ? 'Đang kích hoạt...' : 'Xác nhận thanh toán (Demo)'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <PurchaseCelebrationModal data={celebration} onClose={() => setCelebration(null)} />
    </div>
  );
};
