import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@mui/material';
import { ArrowLeft } from 'lucide-react';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import styles from './LegalPages.module.scss';

export const PrivacyPolicyPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className={styles.page}>
      <div className={styles.topNav}>
        <Button startIcon={<ArrowLeft size={16} />} onClick={() => navigate(-1)}>
          Quay lại
        </Button>
        <Link to="/terms" style={{ fontWeight: 700, color: 'var(--mochi-pink)' }}>
          Điều khoản sử dụng
        </Link>
      </div>

      <article className={styles.container}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <MochiMascot mood="happy" size={58} animate={false} interactive={false} />
          <div>
            <h1>Chính sách bảo mật – Mochi Money</h1>
            <p style={{ fontSize: '0.84rem' }}>Cập nhật lần cuối: 15/12/2026</p>
          </div>
        </div>

        <p>
          Mochi Money tôn trọng và cam kết bảo vệ quyền riêng tư cùng toàn bộ dữ liệu tài chính cá nhân của bạn. Chính sách này giải thích cách chúng tôi thu thập, lưu trữ, sử dụng và cho phép bạn kiểm soát hoặc xóa dữ liệu của mình.
        </p>

        <h2>1. Dữ liệu chúng tôi thu thập</h2>
        <ul>
          <li><strong>Thông tin tài khoản:</strong> Họ tên, địa chỉ email, mật khẩu (được băm an toàn bằng bcrypt) và ảnh đại diện bạn tự tải lên.</li>
          <li><strong>Dữ liệu tài chính bạn tự nhập:</strong> Danh sách ví, giao dịch thu chi, ảnh hóa đơn đính kèm, ngân sách, mục tiêu tiết kiệm, nhật ký tài chính, nhóm chia bill và sổ nợ cá nhân.</li>
          <li><strong>Đồng bộ ngân hàng tự động (tùy chọn):</strong> Nếu bạn tự kích hoạt Webhook SePay/Casso, hệ thống chỉ nhận nội dung biến động số dư mà bạn ủy quyền gửi tới URL Webhook riêng của mình.</li>
        </ul>

        <h2>2. Cách chúng tôi sử dụng dữ liệu</h2>
        <ul>
          <li>Hiển thị thống kê, biểu đồ, cảnh báo ngân sách 80/90/100% và xuất báo cáo Excel/PDF cho riêng tài khoản của bạn.</li>
          <li>Cung cấp tính năng Mochi AI (tách giao dịch, đọc hóa đơn OCR và phân tích chi tiêu) khi bạn chủ động yêu cầu.</li>
          <li><strong>Cam kết không bán dữ liệu:</strong> Chúng tôi tuyệt đối không bán, cho thuê hoặc chia sẻ dữ liệu tài chính cá nhân của bạn cho bên quảng cáo thứ ba.</li>
        </ul>

        <h2>3. Bảo mật & Cô lập dữ liệu</h2>
        <p>
          Mọi truy vấn dữ liệu đều được cô lập nghiêm ngặt theo mã tài khoản (<code>user_id</code>), truyền tải qua HTTPS/TLS và xác thực bằng JWT + Refresh Token có cơ chế thu hồi khi đăng xuất.
        </p>

        <h2>4. Quyền sao lưu & Xóa tài khoản vĩnh viễn</h2>
        <p>
          Bạn có toàn quyền xuất toàn bộ dữ liệu của mình dưới dạng tệp JSON hoặc <strong>xóa tài khoản vĩnh viễn</strong> bất cứ lúc nào ngay trong mục <strong>Cài đặt → Xóa tài khoản vĩnh viễn</strong>. Khi bạn xác nhận xóa, toàn bộ thông tin tài khoản, ví, giao dịch, ngân sách, mục tiêu, nhật ký, sổ nợ và lịch sử chia bill sẽ bị xóa khỏi hệ thống cơ sở dữ liệu.
        </p>

        <h2>5. Liên hệ hỗ trợ</h2>
        <p>
          Mọi thắc mắc về bảo mật hoặc yêu cầu hỗ trợ dữ liệu, vui lòng liên hệ qua email: <strong>nguyenkhanhduyenhai@gmail.com</strong>.
        </p>
      </article>
    </div>
  );
};

export const TermsOfServicePage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className={styles.page}>
      <div className={styles.topNav}>
        <Button startIcon={<ArrowLeft size={16} />} onClick={() => navigate(-1)}>
          Quay lại
        </Button>
        <Link to="/privacy" style={{ fontWeight: 700, color: 'var(--mochi-pink)' }}>
          Chính sách bảo mật
        </Link>
      </div>

      <article className={styles.container}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <MochiMascot mood="waving" size={58} animate={false} interactive={false} />
          <div>
            <h1>Điều khoản sử dụng – Mochi Money</h1>
            <p style={{ fontSize: '0.84rem' }}>Cập nhật lần cuối: 15/12/2026</p>
          </div>
        </div>

        <h2>1. Phạm vi dịch vụ</h2>
        <p>
          Mochi Money là công cụ hỗ trợ ghi chép, thống kê và lập kế hoạch tài chính cá nhân. Ứng dụng không phải là tổ chức tín dụng, ngân hàng hay đơn vị tư vấn đầu tư tài chính được cấp phép; các gợi ý từ Mochi AI chỉ mang tính chất tham khảo dựa trên dữ liệu bạn cung cấp.
        </p>

        <h2>2. Trách nhiệm của người dùng</h2>
        <ul>
          <li>Bảo mật thông tin đăng nhập, mật khẩu và URL Webhook đồng bộ ngân hàng của riêng bạn.</li>
          <li>Chịu trách nhiệm về tính chính xác của các khoản ghi chép, hóa đơn chia nhóm và sổ nợ cá nhân.</li>
          <li>Không sử dụng ứng dụng cho mục đích trái pháp luật hoặc xâm phạm dữ liệu của người dùng khác.</li>
        </ul>

        <h2>3. Gói dịch vụ Mochi Free, Mochi Pro & Mochi Store</h2>
        <ul>
          <li>Gói <strong>Mochi Free</strong> được cung cấp miễn phí với hạn mức tài nguyên tiêu chuẩn.</li>
          <li>Gói <strong>Mochi Pro</strong> mở rộng hạn mức AI, ví và mục tiêu theo chu kỳ tháng hoặc năm.</li>
          <li>Các vật phẩm trong <strong>Mochi Store</strong> (Skin Mascot, Theme Pastel) có thể mở khóa bằng Xu Mochi tích lũy từ chuỗi ngày ghi chép hoặc thanh toán một lần.</li>
        </ul>

        <h2>4. Chấm dứt & Xóa tài khoản</h2>
        <p>
          Bạn có thể ngừng sử dụng và xóa tài khoản vĩnh viễn bất kỳ lúc nào trong trang <strong>Cài đặt</strong>. Quản trị viên có quyền tạm khóa tài khoản nếu phát hiện hành vi lạm dụng hoặc tấn công hệ thống.
        </p>

        <h2>5. Liên hệ</h2>
        <p>
          Email hỗ trợ chính thức: <strong>nguyenkhanhduyenhai@gmail.com</strong>.
        </p>
      </article>
    </div>
  );
};
