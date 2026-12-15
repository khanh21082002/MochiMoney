import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from '@mui/material';
import { Copy, Landmark, Pause, Play, Plus, RefreshCw, Trash2, Zap } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Wallet } from '../../types';
import { ConfirmDialog, EmptyState, LoadingState } from '../../components/common';
import { formatCurrency, formatDateVN } from '../../utils/format';

interface BankConnection {
  id: string;
  walletId: string;
  provider: 'SEPAY' | 'CASSO';
  bankCode: string;
  accountNumber: string;
  webhookToken: string;
  webhookPath: string;
  isActive: boolean;
  lastSyncedAt?: string | null;
  totalSyncedCount: number;
  wallet: { id: string; name: string; balance: number; color: string };
}

interface BankSyncLogItem {
  id: string;
  externalRef: string;
  direction: 'IN' | 'OUT';
  amount: number;
  description: string;
  syncedAt: string;
  connection: { bankCode: string; provider: string; accountNumber: string };
}

const SUPPORTED_BANKS = [
  { code: 'VCB', name: 'Vietcombank (VCB)' },
  { code: 'MB', name: 'MB Bank (MB)' },
  { code: 'TCB', name: 'Techcombank (TCB)' },
  { code: 'ACB', name: 'ACB' },
  { code: 'BIDV', name: 'BIDV' },
  { code: 'TPB', name: 'TPBank (TPB)' },
  { code: 'VPB', name: 'VPBank (VPB)' },
  { code: 'VTB', name: 'VietinBank (VTB)' },
];

export const BankSyncPanel: React.FC<{ wallets: Wallet[]; onSynced: () => void }> = ({
  wallets,
  onSynced,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const currency = user?.settings?.currency || 'VND';

  const [connections, setConnections] = useState<BankConnection[]>([]);
  const [logs, setLogs] = useState<BankSyncLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    walletId: '',
    provider: 'SEPAY' as 'SEPAY' | 'CASSO',
    bankCode: 'VCB',
    accountNumber: '',
  });

  const [simTarget, setSimTarget] = useState<BankConnection | null>(null);
  const [simForm, setSimForm] = useState({
    direction: 'OUT' as 'IN' | 'OUT',
    amount: '65000',
    description: 'Thanh toan QR Highlands Coffee',
  });
  const [simRunning, setSimRunning] = useState(false);
  const [deleting, setDeleting] = useState<BankConnection | null>(null);

  const loadSync = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/bank-sync/connections');
      setConnections(res.data.data.connections || []);
      setLogs(res.data.data.logs || []);
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSync();
  }, [loadSync]);

  const openAdd = () => {
    const bankWallet = wallets.find((w) => w.type === 'BANK') || wallets[0];
    setForm({
      walletId: bankWallet?.id || '',
      provider: 'SEPAY',
      bankCode: 'VCB',
      accountNumber: '',
    });
    setAddOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/bank-sync/connections', form);
      showToast('Đã tạo kết nối Webhook đồng bộ ngân hàng!');
      setAddOpen(false);
      loadSync();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleToggle = async (c: BankConnection) => {
    try {
      await api.patch(`/bank-sync/connections/${c.id}/toggle`);
      showToast(c.isActive ? 'Đã tạm dừng đồng bộ ngân hàng' : 'Đã bật lại đồng bộ tự động');
      loadSync();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simTarget) return;
    setSimRunning(true);
    try {
      const res = await api.post(`/bank-sync/connections/${simTarget.id}/simulate`, {
        direction: simForm.direction,
        amount: Number(simForm.amount),
        description: simForm.description.trim(),
      });
      showToast(res.data.message);
      setSimTarget(null);
      onSynced();
      loadSync();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setSimRunning(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/bank-sync/connections/${deleting.id}`);
      showToast('Đã ngắt kết nối đồng bộ ngân hàng');
      setDeleting(null);
      loadSync();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    }
  };

  const copyWebhookUrl = (path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    navigator.clipboard.writeText(fullUrl);
    showToast('Đã sao chép URL Webhook để dán vào SePay / Casso!');
  };

  if (loading) return <LoadingState cards={2} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Alert severity="info" sx={{ borderRadius: '16px' }}>
        <strong>Cách hoạt động:</strong> Kết nối ví ngân hàng (Vietcombank, MB, Techcombank...) và dán URL Webhook vào trang quản trị <strong>SePay</strong> hoặc <strong>Casso</strong>. Mỗi khi tiền ra/vào tài khoản, Mochi Money sẽ <strong>tự động tạo giao dịch, phân loại danh mục, cập nhật số dư ví & chống trùng lặp</strong>. Bạn cũng có thể bấm <strong>Giả lập biến động</strong> để test ngay!
      </Alert>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <strong style={{ fontSize: '1.05rem' }}>
          Kết nối ngân hàng ({connections.length})
        </strong>
        <Button variant="contained" startIcon={<Plus size={17} />} onClick={openAdd} disabled={wallets.length === 0}>
          Kết nối ngân hàng mới
        </Button>
      </div>

      {connections.length === 0 ? (
        <EmptyState
          title="Chưa có kết nối SePay / Casso nào"
          description="Tạo kết nối với tài khoản Vietcombank, MB hoặc Techcombank để tự động ghi nhận mọi biến động số dư mà không cần nhập tay!"
          actionLabel="Kết nối ngân hàng đầu tiên"
          onAction={openAdd}
          mood="thinking"
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          {connections.map((c) => (
            <div
              key={c.id}
              style={{
                background: 'var(--mochi-surface)',
                border: '1px solid var(--mochi-border)',
                borderRadius: 20,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                boxShadow: 'var(--mochi-shadow-card)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: 'var(--mochi-sky-soft)',
                      color: 'var(--mochi-sky)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Landmark size={20} />
                  </div>
                  <div>
                    <strong>{c.bankCode} • {c.accountNumber}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--mochi-text-muted)' }}>
                      Ví nhận: {c.wallet.name} • {c.provider}
                    </div>
                  </div>
                </div>
                <Chip
                  size="small"
                  label={c.isActive ? 'Đang lắng nghe' : 'Tạm dừng'}
                  color={c.isActive ? 'success' : 'default'}
                />
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--mochi-surface-soft)',
                  border: '1px dashed var(--mochi-border-hover)',
                  fontSize: '0.78rem',
                  wordBreak: 'break-all',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span>Webhook: <code>{c.webhookPath}</code></span>
                <Tooltip title="Sao chép Webhook URL">
                  <IconButton size="small" onClick={() => copyWebhookUrl(c.webhookPath)}>
                    <Copy size={14} />
                  </IconButton>
                </Tooltip>
              </div>

              <div style={{ fontSize: '0.82rem', color: 'var(--mochi-text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                <span>Đã đồng bộ: <strong>{c.totalSyncedCount}</strong> GD</span>
                <span>{c.lastSyncedAt ? `Gần nhất: ${formatDateVN(c.lastSyncedAt, 'DD/MM HH:mm')}` : 'Chưa có biến động'}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<Zap size={14} />}
                  disabled={!c.isActive}
                  onClick={() => {
                    setSimTarget(c);
                    setSimForm({ direction: 'OUT', amount: '65000', description: 'Thanh toan QR Highlands Coffee' });
                  }}
                >
                  Giả lập biến động
                </Button>
                <div>
                  <Tooltip title={c.isActive ? 'Tạm dừng' : 'Bật lại'}>
                    <IconButton size="small" onClick={() => handleToggle(c)}>
                      {c.isActive ? <Pause size={16} /> : <Play size={16} />}
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Ngắt kết nối">
                    <IconButton size="small" color="error" onClick={() => setDeleting(c)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </Tooltip>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recent Sync Logs */}
      {logs.length > 0 && (
        <div
          style={{
            background: 'var(--mochi-surface)',
            border: '1px solid var(--mochi-border)',
            borderRadius: 20,
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <RefreshCw size={17} color="var(--mochi-mint)" />
            <strong>Lịch sử biến động đã tự động đồng bộ ({logs.length})</strong>
          </div>
          {logs.map((l) => (
            <div
              key={l.id}
              style={{
                padding: '11px 14px',
                borderRadius: 14,
                background: 'var(--mochi-surface-soft)',
                border: '1px solid var(--mochi-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>[{l.connection.bankCode}] {l.description}</strong>
                <div style={{ fontSize: '0.78rem', color: 'var(--mochi-text-muted)' }}>
                  {l.connection.provider} • Mã tham chiếu: {l.externalRef} • {formatDateVN(l.syncedAt, 'DD/MM/YYYY HH:mm')}
                </div>
              </div>
              <strong style={{ color: l.direction === 'IN' ? 'var(--mochi-mint)' : 'var(--mochi-danger)' }}>
                {l.direction === 'IN' ? '+' : '-'}{formatCurrency(l.amount, currency)}
              </strong>
            </div>
          ))}
        </div>
      )}

      {/* Add Connection Modal */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleCreate}>
          <DialogTitle sx={{ fontWeight: 800 }}>Kết nối đồng bộ ngân hàng</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <ToggleButtonGroup
              value={form.provider}
              exclusive
              fullWidth
              size="small"
              onChange={(_, v) => v && setForm({ ...form, provider: v })}
            >
              <ToggleButton value="SEPAY">SePay Webhook</ToggleButton>
              <ToggleButton value="CASSO">Casso Webhook</ToggleButton>
            </ToggleButtonGroup>

            <FormControl fullWidth required>
              <InputLabel>Ngân hàng</InputLabel>
              <Select
                label="Ngân hàng"
                value={form.bankCode}
                onChange={(e) => setForm({ ...form, bankCode: e.target.value })}
              >
                {SUPPORTED_BANKS.map((b) => (
                  <MenuItem key={b.code} value={b.code}>{b.name}</MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              label="Số tài khoản ngân hàng"
              placeholder="VD: 1012345678"
              value={form.accountNumber}
              onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
              required
              fullWidth
            />

            <FormControl fullWidth required>
              <InputLabel>Ghi tự động vào Ví</InputLabel>
              <Select
                label="Ghi tự động vào Ví"
                value={form.walletId}
                onChange={(e) => setForm({ ...form, walletId: e.target.value })}
              >
                {wallets.map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name} ({formatCurrency(w.balance, currency)})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setAddOpen(false)} color="inherit">Hủy</Button>
            <Button type="submit" variant="contained">Tạo Webhook</Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Simulate Bank Event Modal */}
      <Dialog open={Boolean(simTarget)} onClose={() => setSimTarget(null)} maxWidth="xs" fullWidth>
        <form onSubmit={handleSimulate}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            Giả lập biến động {simTarget?.bankCode} ({simTarget?.provider})
          </DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { dir: 'OUT' as const, amt: '65000', desc: 'Thanh toan QR Highlands Coffee' },
                { dir: 'OUT' as const, amt: '320000', desc: 'Mua sam Shopee Mall' },
                { dir: 'IN' as const, amt: '18500000', desc: 'Cong ty thanh toan luong thang' },
              ].map((s) => (
                <Chip
                  key={s.desc}
                  size="small"
                  clickable
                  label={`${s.dir === 'IN' ? '+' : '-'}${Number(s.amt).toLocaleString('vi-VN')}đ`}
                  onClick={() => setSimForm({ direction: s.dir, amount: s.amt, description: s.desc })}
                />
              ))}
            </div>

            <ToggleButtonGroup
              value={simForm.direction}
              exclusive
              fullWidth
              size="small"
              onChange={(_, v) => v && setSimForm({ ...simForm, direction: v })}
            >
              <ToggleButton value="OUT">Tiền ra (Chi tiêu)</ToggleButton>
              <ToggleButton value="IN">Tiền vào (Thu nhập)</ToggleButton>
            </ToggleButtonGroup>

            <TextField
              label="Số tiền biến động (VND)"
              type="number"
              value={simForm.amount}
              onChange={(e) => setSimForm({ ...simForm, amount: e.target.value })}
              required
              fullWidth
            />

            <TextField
              label="Nội dung chuyển khoản ngân hàng"
              value={simForm.description}
              onChange={(e) => setSimForm({ ...simForm, description: e.target.value })}
              required
              fullWidth
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setSimTarget(null)} color="inherit" disabled={simRunning}>Hủy</Button>
            <Button type="submit" variant="contained" disabled={simRunning}>
              {simRunning ? 'Đang đồng bộ...' : 'Bắn Webhook ngay'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Ngắt kết nối đồng bộ ngân hàng?"
        message={`Ngắt Webhook ${deleting?.bankCode} (${deleting?.accountNumber})? Các giao dịch đã đồng bộ trước đó vẫn được giữ nguyên.`}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
};
