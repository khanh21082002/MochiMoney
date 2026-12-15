import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, TextField } from '@mui/material';
import { MochiMascot } from '../../components/mascot/MochiMascot';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../services/api';
import styles from './AuthPages.module.scss';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      showToast('Chào mừng bạn quay lại Mochi Money!');
      navigate('/dashboard');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Đăng nhập thất bại'));
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setEmail('mochi@mochimoney.vn');
    setPassword('Mochi@2026');
  };

  return (
    <div className={styles.wrapper}>
      <div className={`${styles.card} mochi-page-enter`}>
        <div className={styles.header}>
          <MochiMascot mood="waving" size={82} />
          <h1 className={styles.title}>Đăng nhập Mochi Money</h1>
          <p className={styles.subtitle}>Quản lý chi tiêu nhẹ nhàng mỗi ngày</p>
        </div>

        {error && <Alert severity="error" sx={{ borderRadius: '14px' }}>{error}</Alert>}

        <form onSubmit={handleSubmit} className={styles.form}>
          <TextField
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            fullWidth
          />
          <TextField
            label="Mật khẩu"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            fullWidth
          />
          <Button type="submit" variant="contained" size="large" disabled={loading} sx={{ py: 1.3 }}>
            {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </Button>
        </form>

        <div className={styles.demoHint}>
          <strong>Tài khoản mẫu (sau khi chạy seed):</strong>
          <div>mochi@mochimoney.vn / Mochi@2026</div>
          <Button size="small" onClick={fillDemo} sx={{ mt: 0.5, p: 0, minWidth: 0 }}>
            Điền nhanh tài khoản mẫu
          </Button>
        </div>

        <div className={styles.footer}>
          Chưa có tài khoản? <Link to="/register">Đăng ký ngay</Link>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      return setError('Mật khẩu cần tối thiểu 6 ký tự');
    }
    if (password !== confirmPassword) {
      return setError('Mật khẩu xác nhận chưa khớp');
    }

    setLoading(true);
    try {
      await register(fullName, email, password);
      showToast('Tạo tài khoản thành công! Mochi đã khởi tạo sẵn ví và danh mục cho bạn.');
      navigate('/dashboard');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Đăng ký thất bại'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={`${styles.card} mochi-page-enter`}>
        <div className={styles.header}>
          <MochiMascot mood="happy" size={82} />
          <h1 className={styles.title}>Tạo tài khoản Mochi</h1>
          <p className={styles.subtitle}>Bắt đầu hành trình tài chính rõ ràng hôm nay</p>
        </div>

        {error && <Alert severity="error" sx={{ borderRadius: '14px' }}>{error}</Alert>}

        <form onSubmit={handleSubmit} className={styles.form}>
          <TextField
            label="Họ và tên"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            fullWidth
          />
          <TextField
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            fullWidth
          />
          <TextField
            label="Mật khẩu"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            fullWidth
          />
          <TextField
            label="Xác nhận mật khẩu"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            fullWidth
          />
          <Button type="submit" variant="contained" size="large" disabled={loading} sx={{ py: 1.3 }}>
            {loading ? 'Đang khởi tạo...' : 'Đăng ký miễn phí'}
          </Button>
        </form>

        <div className={styles.footer}>
          Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
        </div>
      </div>
    </div>
  );
};
