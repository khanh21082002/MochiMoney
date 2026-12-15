import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Switch,
  TextField,
} from '@mui/material';
import { Download, LogOut, Trash2, Upload } from 'lucide-react';
import { api, getApiErrorMessage, resolveAssetUrl } from '../../services/api';
import { VipBadge } from '../../components/common/VipBadge';
import { useAuth } from '../../context/AuthContext';
import { useMochiTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import styles from './SettingsPage.module.scss';

export const SettingsPage: React.FC = () => {
  const { user, refreshUser, logout, bumpDataVersion } = useAuth();
  const { mode, setMode } = useMochiTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [prefs, setPrefs] = useState({
    currency: user?.settings?.currency || 'VND',
    dateFormat: user?.settings?.dateFormat || 'DD/MM/YYYY',
    theme: mode,
    notifyBudget80: user?.settings?.notifyBudget80 ?? true,
    notifyBudget90: user?.settings?.notifyBudget90 ?? true,
    notifyBudget100: user?.settings?.notifyBudget100 ?? true,
    notifyRecurring: user?.settings?.notifyRecurring ?? true,
    notifyWeeklySummary: user?.settings?.notifyWeeklySummary ?? true,
    notifyMonthlySummary: user?.settings?.notifyMonthlySummary ?? true,
  });

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setEmail(user.email);
      if (user.settings) {
        setPrefs({
          currency: user.settings.currency,
          dateFormat: user.settings.dateFormat,
          theme: user.settings.theme,
          notifyBudget80: user.settings.notifyBudget80,
          notifyBudget90: user.settings.notifyBudget90,
          notifyBudget100: user.settings.notifyBudget100,
          notifyRecurring: user.settings.notifyRecurring,
          notifyWeeklySummary: user.settings.notifyWeeklySummary,
          notifyMonthlySummary: user.settings.notifyMonthlySummary,
        });
      }
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/settings/profile', { fullName, email });
      await refreshUser();
      showToast('Đã cập nhật thông tin cá nhân!');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('avatar', file);
    try {
      await api.post('/settings/avatar', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      await refreshUser();
      showToast('Đã cập nhật ảnh đại diện!');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/settings/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      showToast('Đổi mật khẩu thành công!');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleSavePrefs = async () => {
    try {
      await api.put('/settings/preferences', prefs);
      setMode(prefs.theme);
      await refreshUser();
      showToast('Đã lưu cài đặt ứng dụng!');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleBackup = async () => {
    try {
      const res = await api.get('/settings/backup', { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mochi-money-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã tải tệp sao lưu JSON thành công!');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await api.post('/settings/restore', parsed);
      bumpDataVersion();
      showToast('Khôi phục toàn bộ dữ liệu thành công!');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Tệp JSON khôi phục không hợp lệ'), 'error');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) return showToast('Vui lòng nhập mật khẩu để xác nhận', 'warning');
    setDeletingAccount(true);
    try {
      const res = await api.delete('/settings/account', { data: { password: deletePassword } });
      showToast(res.data.message || 'Đã xóa tài khoản vĩnh viễn');
      setDeleteDialogOpen(false);
      await logout();
      navigate('/');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className={styles.page}>
      {/* Profile */}
      <form className={styles.card} onSubmit={handleSaveProfile}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h3 className={styles.title} style={{ margin: 0 }}>Thông tin cá nhân</h3>
          {user?.subscription?.isVip && (
            <VipBadge size="sm" label="MOCHI PRO VIP" onClick={() => navigate('/support')} />
          )}
        </div>
        <div className={styles.avatarRow}>
          <Avatar
            src={resolveAssetUrl(user?.avatarUrl)}
            sx={{
              width: 68,
              height: 68,
              bgcolor: 'var(--mochi-pink)',
              fontSize: '1.5rem',
              fontWeight: 800,
              ...(user?.subscription?.isVip
                ? { boxShadow: '0 0 0 3px #FFE484, 0 0 0 5px rgba(245,166,35,0.45)' }
                : {}),
            }}
          >
            {user?.fullName?.[0]?.toUpperCase() || 'M'}
          </Avatar>
          <Button component="label" variant="outlined" size="small" startIcon={<Upload size={15} />}>
            Đổi ảnh đại diện
            <input type="file" accept="image/*" hidden onChange={handleAvatarUpload} />
          </Button>
        </div>
        <TextField label="Họ và tên" value={fullName} onChange={(e) => setFullName(e.target.value)} required fullWidth />
        <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required fullWidth />
        <Button type="submit" variant="contained">
          Lưu thông tin
        </Button>
      </form>

      {/* Preferences & Theme */}
      <div className={styles.card}>
        <h3 className={styles.title}>Tùy chỉnh & Thông báo</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <FormControl fullWidth size="small">
            <InputLabel>Tiền tệ mặc định</InputLabel>
            <Select
              label="Tiền tệ mặc định"
              value={prefs.currency}
              onChange={(e) => setPrefs({ ...prefs, currency: e.target.value as 'VND' })}
            >
              <MenuItem value="VND">VND (₫)</MenuItem>
              <MenuItem value="USD">USD ($)</MenuItem>
              <MenuItem value="JPY">JPY (¥)</MenuItem>
              <MenuItem value="EUR">EUR (€)</MenuItem>
            </Select>
          </FormControl>
          <FormControl fullWidth size="small">
            <InputLabel>Định dạng ngày</InputLabel>
            <Select
              label="Định dạng ngày"
              value={prefs.dateFormat}
              onChange={(e) => setPrefs({ ...prefs, dateFormat: e.target.value })}
            >
              <MenuItem value="DD/MM/YYYY">DD/MM/YYYY (Việt Nam)</MenuItem>
              <MenuItem value="YYYY-MM-DD">YYYY-MM-DD</MenuItem>
            </Select>
          </FormControl>
        </div>

        <FormControlLabel
          control={
            <Switch
              checked={prefs.theme === 'dark'}
              onChange={(e) => setPrefs({ ...prefs, theme: e.target.checked ? 'dark' : 'light' })}
            />
          }
          label="Chế độ giao diện tối (Cozy Dark Mode)"
        />
        <FormControlLabel
          control={
            <Switch
              checked={prefs.notifyBudget80}
              onChange={(e) => setPrefs({ ...prefs, notifyBudget80: e.target.checked })}
            />
          }
          label="Cảnh báo ngân sách khi đạt 80%"
        />
        <FormControlLabel
          control={
            <Switch
              checked={prefs.notifyBudget90}
              onChange={(e) => setPrefs({ ...prefs, notifyBudget90: e.target.checked })}
            />
          }
          label="Cảnh báo ngân sách khi đạt 90%"
        />
        <FormControlLabel
          control={
            <Switch
              checked={prefs.notifyBudget100}
              onChange={(e) => setPrefs({ ...prefs, notifyBudget100: e.target.checked })}
            />
          }
          label="Cảnh báo khi vượt 100% ngân sách"
        />

        <Button variant="contained" onClick={handleSavePrefs}>
          Lưu tùy chỉnh
        </Button>
      </div>

      {/* Password */}
      <form className={styles.card} onSubmit={handleChangePassword}>
        <h3 className={styles.title}>Bảo mật & Đổi mật khẩu</h3>
        <TextField
          label="Mật khẩu hiện tại"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          fullWidth
        />
        <TextField
          label="Mật khẩu mới (tối thiểu 6 ký tự)"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          fullWidth
        />
        <Button type="submit" variant="outlined">
          Đổi mật khẩu
        </Button>
      </form>

      {/* Backup, Restore & Logout */}
      <div className={styles.card}>
        <h3 className={styles.title}>Sao lưu, Khôi phục & Tài khoản</h3>
        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--mochi-text-secondary)', lineHeight: 1.6 }}>
          Xuất toàn bộ ví, danh mục, giao dịch, mục tiêu tiết kiệm và nhật ký ra tệp JSON an toàn, hoặc khôi phục lại bất cứ lúc nào.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Button variant="outlined" startIcon={<Download size={16} />} onClick={handleBackup}>
            Sao lưu dữ liệu (JSON)
          </Button>
          <Button component="label" variant="outlined" startIcon={<Upload size={16} />}>
            Khôi phục từ JSON
            <input type="file" accept=".json,application/json" hidden onChange={handleRestore} />
          </Button>
        </div>
        <div style={{ display: 'flex', gap: 14, fontSize: '0.86rem', fontWeight: 700, color: 'var(--mochi-pink)' }}>
          <Link to="/privacy">Chính sách bảo mật</Link>
          <span>•</span>
          <Link to="/terms">Điều khoản sử dụng</Link>
        </div>

        <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px dashed var(--mochi-border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Button variant="contained" color="error" startIcon={<LogOut size={16} />} onClick={handleLogout} fullWidth>
            Đăng xuất tài khoản
          </Button>
          <Button
            variant="text"
            color="error"
            size="small"
            startIcon={<Trash2 size={15} />}
            onClick={() => {
              setDeletePassword('');
              setDeleteDialogOpen(true);
            }}
            fullWidth
          >
            Xóa tài khoản vĩnh viễn
          </Button>
        </div>
      </div>

      {/* Permanent Self-Service Account Deletion Dialog */}
      <Dialog open={deleteDialogOpen} onClose={() => !deletingAccount && setDeleteDialogOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleDeleteAccount}>
          <DialogTitle sx={{ fontWeight: 800, color: 'var(--mochi-danger)' }}>
            Xóa tài khoản vĩnh viễn?
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
            <Alert severity="error" sx={{ borderRadius: '14px' }}>
              Hành động này không thể hoàn tác. Toàn bộ ví, giao dịch, ngân sách, mục tiêu, nhật ký, sổ nợ và chia bill nhóm sẽ bị xóa sạch.
            </Alert>
            <TextField
              label="Nhập mật khẩu hiện tại để xác nhận"
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              required
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setDeleteDialogOpen(false)} color="inherit" disabled={deletingAccount}>
              Hủy
            </Button>
            <Button type="submit" variant="contained" color="error" disabled={deletingAccount}>
              {deletingAccount ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </div>
  );
};
