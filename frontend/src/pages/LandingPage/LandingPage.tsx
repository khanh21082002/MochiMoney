import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@mui/material';
import {
  ArrowRight,
  BarChart3,
  BookHeart,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { useAuth } from '../../context/AuthContext';
import styles from './LandingPage.module.scss';

const FEATURES = [
  {
    icon: Wallet,
    bg: 'var(--mochi-mint-soft)',
    color: 'var(--mochi-mint)',
    title: 'Đa ví & Chuyển tiền chuẩn xác',
    desc: 'Quản lý Tiền mặt, Ngân hàng, Ví điện tử, Thẻ tín dụng. Chuyển tiền nội bộ không ghi nhận nhầm thu chi.',
  },
  {
    icon: ShieldCheck,
    bg: 'var(--mochi-pink-soft)',
    color: 'var(--mochi-pink)',
    title: 'Ngân sách & Cảnh báo 80/90/100%',
    desc: 'Đặt hạn mức tháng và từng danh mục với thanh tiến độ Xanh – Vàng – Đỏ cùng cảnh báo tự động.',
  },
  {
    icon: PiggyBank,
    bg: 'var(--mochi-lavender-soft)',
    color: 'var(--mochi-lavender)',
    title: 'Mục tiêu tiết kiệm đầy cảm hứng',
    desc: 'Theo dõi hành trình mua điện thoại, laptop, du lịch hay quỹ dự phòng cùng hiệu ứng chúc mừng rực rỡ.',
  },
  {
    icon: Sparkles,
    bg: 'var(--mochi-peach-soft)',
    color: 'var(--mochi-peach)',
    title: 'Trợ lý tài chính Mochi AI',
    desc: 'Phân tích thói quen từ số liệu thực tế của bạn, phát hiện chi tiêu bất thường và gợi ý tiết kiệm cụ thể.',
  },
  {
    icon: BarChart3,
    bg: 'var(--mochi-sky-soft)',
    color: 'var(--mochi-sky)',
    title: 'Báo cáo trực quan & Xuất Excel/PDF',
    desc: 'So sánh chi tiêu giữa các tháng, tỷ lệ tiết kiệm, top danh mục và xuất file báo cáo chỉ với 1 chạm.',
  },
  {
    icon: BookHeart,
    bg: 'var(--mochi-pink-soft)',
    color: 'var(--mochi-pink)',
    title: 'Nhật ký tài chính Timeline',
    desc: 'Ghi chú mỗi ngày: đã chi gì, khoản nào không cần thiết, hôm nay tiết kiệm được bao nhiêu.',
  },
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  return (
    <div className={styles.page}>
      <nav className={styles.navbar}>
        <div className={styles.brand}>
          <MochiMascot mood="waving" size={44} animate={false} />
          <span>Mochi Money</span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {user ? (
            <Button variant="contained" onClick={() => navigate('/dashboard')}>
              Vào Dashboard
            </Button>
          ) : (
            <>
              <Button variant="text" onClick={() => navigate('/login')}>
                Đăng nhập
              </Button>
              <Button variant="contained" onClick={() => navigate('/register')}>
                Dùng miễn phí
              </Button>
            </>
          )}
        </div>
      </nav>

      <section className={styles.hero}>
        <div>
          <div className={styles.pill}>
            <Sparkles size={15} />
            Quản lý chi tiêu dễ thương & thông minh mỗi ngày
          </div>
          <h1 className={styles.heroTitle}>
            Chăm sóc tài chính cá nhân thật{' '}
            <span className={styles.gradientText}>nhẹ nhàng cùng Mochi</span>
          </h1>
          <p className={styles.heroDesc}>
            Biết rõ bạn đang có bao nhiêu tiền, hôm nay đã tiêu vào đâu, kiểm soát ngân sách
            an toàn và đạt mục tiêu tiết kiệm nhanh hơn — tất cả trong một không gian pastel ấm áp.
          </p>
          <div className={styles.heroActions}>
            <Button
              variant="contained"
              size="large"
              endIcon={<ArrowRight size={18} />}
              onClick={() => navigate(user ? '/dashboard' : '/register')}
              sx={{ px: 3.5, py: 1.4, fontSize: '1rem' }}
            >
              {user ? 'Mở ứng dụng ngay' : 'Bắt đầu ngay miễn phí'}
            </Button>
            {!user && (
              <Button
                variant="outlined"
                size="large"
                onClick={() => navigate('/login')}
                sx={{ px: 3, py: 1.4, fontSize: '1rem' }}
              >
                Đăng nhập tài khoản
              </Button>
            )}
          </div>
        </div>

        <div className={styles.showcaseCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <MochiMascot mood="rich" size={88} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>Chào buổi sáng cùng Mochi!</div>
              <div style={{ color: 'var(--mochi-text-secondary)', fontSize: '0.9rem', marginTop: 4 }}>
                Tất cả ví, ngân sách, tiết kiệm và Mochi AI đều đồng bộ theo dữ liệu thật của bạn.
              </div>
            </div>
          </div>

          <div className={styles.previewMetric}>
            <div>
              <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-muted)', fontWeight: 700 }}>
                Kiểm soát ngân sách
              </div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem', marginTop: 2 }}>
                Tự động cảnh báo 80% • 90% • 100%
              </div>
            </div>
            <span
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                background: 'var(--mochi-mint-soft)',
                color: 'var(--mochi-mint)',
                fontWeight: 800,
                fontSize: '0.82rem',
              }}
            >
              An toàn
            </span>
          </div>

          <div className={styles.previewMetric}>
            <div>
              <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-muted)', fontWeight: 700 }}>
                Mochi AI Assistant
              </div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem', marginTop: 2 }}>
                Phân tích dữ liệu thật bằng Gemini AI
              </div>
            </div>
            <Sparkles size={22} color="var(--mochi-lavender)" />
          </div>
        </div>
      </section>

      <section className={styles.featuresSection}>
        <h2 style={{ textAlign: 'center', fontSize: '1.85rem', margin: 0 }}>
          Mọi công cụ tài chính bạn cần trong một ứng dụng
        </h2>
        <div className={styles.featuresGrid}>
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className={styles.featureCard}>
                <div className={styles.featureIcon} style={{ background: f.bg, color: f.color }}>
                  <Icon size={22} />
                </div>
                <h3 style={{ margin: '4px 0 0', fontSize: '1.05rem', fontWeight: 800 }}>
                  {f.title}
                </h3>
                <p style={{ margin: 0, color: 'var(--mochi-text-secondary)', fontSize: '0.92rem', lineHeight: 1.6 }}>
                  {f.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <footer className={styles.footer}>
        <div>Mochi Money • Quản lý chi tiêu cá nhân pastel ấm áp & chuyên nghiệp</div>
        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'center', gap: 16 }}>
          <a href="/privacy" style={{ color: 'var(--mochi-pink)', fontWeight: 700 }}>Chính sách bảo mật</a>
          <span>•</span>
          <a href="/terms" style={{ color: 'var(--mochi-pink)', fontWeight: 700 }}>Điều khoản sử dụng</a>
        </div>
      </footer>
    </div>
  );
};
