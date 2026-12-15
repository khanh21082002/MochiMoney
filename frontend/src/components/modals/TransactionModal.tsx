import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import { Camera, Crown, Sparkles, Upload, Wand2, X } from 'lucide-react';
import axios from 'axios';
import { api, getApiErrorMessage, resolveAssetUrl } from '../../services/api';
import { Category, PaymentMethod, Transaction, Wallet } from '../../types';
import { toDateInputValue } from '../../utils/format';
import { CategoryIcon } from '../../utils/icons';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';

interface TransactionModalProps {
  open: boolean;
  initialTransaction?: Transaction | null;
  defaultType?: 'INCOME' | 'EXPENSE';
  onClose: () => void;
  onSaved: () => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  initialTransaction,
  defaultType = 'EXPENSE',
  onClose,
  onSaved,
}) => {
  const { showToast } = useToast();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [type, setType] = useState<'INCOME' | 'EXPENSE'>(defaultType);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [transactionDate, setTransactionDate] = useState(toDateInputValue());
  const [note, setNote] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);

  const [aiInput, setAiInput] = useState('');
  const [aiParsing, setAiParsing] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [paywallMsg, setPaywallMsg] = useState('');

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPaywallMsg('');
    setAiInput('');
    Promise.all([api.get('/wallets'), api.get('/categories')])
      .then(([wRes, cRes]) => {
        const wList: Wallet[] = wRes.data.data.wallets || [];
        const cList: Category[] = cRes.data.data || [];
        setWallets(wList);
        setCategories(cList);

        if (initialTransaction) {
          const t = initialTransaction.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
          setType(t);
          setTitle(initialTransaction.title);
          setAmount(String(initialTransaction.amount));
          setCategoryId(initialTransaction.categoryId || '');
          setWalletId(initialTransaction.walletId);
          setPaymentMethod(initialTransaction.paymentMethod);
          setTransactionDate(toDateInputValue(initialTransaction.transactionDate));
          setNote(initialTransaction.note || '');
          setReceiptUrl(initialTransaction.receiptUrl || null);
        } else {
          setType(defaultType);
          setTitle('');
          setAmount('');
          const firstCat = cList.find((c) => c.type === defaultType);
          setCategoryId(firstCat?.id || '');
          const defWallet = wList.find((w) => w.isDefault) || wList[0];
          setWalletId(defWallet?.id || '');
          setPaymentMethod('CASH');
          setTransactionDate(toDateInputValue());
          setNote('');
          setReceiptUrl(null);
        }
      })
      .catch((err) => showToast(getApiErrorMessage(err), 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTransaction?.id, defaultType]);

  const filteredCategories = categories.filter((c) => c.type === type);
  const isPro = Boolean(user?.subscription?.isPro);
  const aiRemaining = user?.usage?.aiRemaining;
  const aiMonthlyLimit = user?.usage?.aiMonthlyLimit;

  const handleTypeChange = (_: React.MouseEvent, next: 'INCOME' | 'EXPENSE' | null) => {
    if (!next) return;
    setType(next);
    const matching = categories.find((c) => c.type === next);
    setCategoryId(matching?.id || '');
  };

  const handleAiParseText = async (customText?: string) => {
    const text = (customText ?? aiInput).trim();
    if (!text) return showToast('Nhập câu mô tả giao dịch trước nhé!', 'warning');

    setPaywallMsg('');
    setAiParsing(true);
    try {
      const res = await api.post('/ai/parse-text', { text });
      const p = res.data.data.parsed;
      setType(p.type === 'INCOME' ? 'INCOME' : 'EXPENSE');
      setTitle(p.title || '');
      if (p.amount > 0) setAmount(String(p.amount));
      if (p.categoryId) setCategoryId(p.categoryId);
      if (p.walletId) setWalletId(p.walletId);
      if (p.paymentMethod) setPaymentMethod(p.paymentMethod);
      if (p.transactionDate) setTransactionDate(p.transactionDate);
      if (p.note) setNote(p.note);
      showToast('Mochi AI đã tự động điền thông tin giao dịch! Kiểm tra lại rồi bấm Lưu nhé.');
      refreshUser().catch(() => {});
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 402) {
        setPaywallMsg(getApiErrorMessage(err));
      } else {
        showToast(getApiErrorMessage(err), 'error');
      }
    } finally {
      setAiParsing(false);
    }
  };

  const handleAiScanReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPaywallMsg('');
    setOcrScanning(true);
    const formData = new FormData();
    formData.append('receipt', file);
    try {
      const res = await api.post('/ai/scan-receipt', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const p = res.data.data.parsed;
      setType('EXPENSE');
      setTitle(p.title || '');
      if (p.amount > 0) setAmount(String(p.amount));
      if (p.categoryId) setCategoryId(p.categoryId);
      if (p.walletId) setWalletId(p.walletId);
      if (p.paymentMethod) setPaymentMethod(p.paymentMethod);
      if (p.transactionDate) setTransactionDate(p.transactionDate);
      if (p.note) setNote(p.note);
      if (p.receiptUrl) setReceiptUrl(p.receiptUrl);
      showToast(
        res.data.data.provider === 'gemini-vision'
          ? 'Mochi AI Vision đã đọc xong hóa đơn!'
          : 'Đã đính kèm ảnh hóa đơn! Bạn kiểm tra số tiền rồi bấm Lưu nhé.'
      );
      refreshUser().catch(() => {});
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 402) {
        setPaywallMsg(getApiErrorMessage(err));
      } else {
        showToast(getApiErrorMessage(err), 'error');
      }
    } finally {
      setOcrScanning(false);
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('receipt', file);
    setUploading(true);
    try {
      const res = await api.post('/transactions/upload-receipt', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setReceiptUrl(res.data.data.receiptUrl);
      showToast('Đã tải ảnh hóa đơn lên thành công!');
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount);
    if (!title.trim()) return showToast('Vui lòng nhập tên giao dịch', 'warning');
    if (!numAmount || numAmount <= 0) return showToast('Số tiền phải lớn hơn 0', 'warning');
    if (!walletId) return showToast('Vui lòng chọn ví thanh toán', 'warning');

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        amount: numAmount,
        type,
        categoryId: categoryId || null,
        walletId,
        paymentMethod,
        transactionDate: new Date(`${transactionDate}T12:00:00`).toISOString(),
        note: note.trim() || null,
        receiptUrl,
      };

      if (initialTransaction) {
        await api.put(`/transactions/${initialTransaction.id}`, payload);
        showToast('Đã cập nhật giao dịch thành công!');
      } else {
        await api.post('/transactions', payload);
        showToast(
          type === 'INCOME'
            ? 'Tuyệt vời! Đã ghi nhận khoản thu mới!'
            : 'Đã ghi nhận khoản chi tiêu mới!'
        );
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(getApiErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} maxWidth="sm" fullWidth>
      <form onSubmit={handleSubmit}>
        <DialogTitle sx={{ fontWeight: 800, pb: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{initialTransaction ? 'Chỉnh sửa giao dịch' : 'Thêm giao dịch nhanh'}</span>
          {!initialTransaction && (
            <Chip
              size="small"
              icon={isPro ? <Crown size={13} /> : <Sparkles size={13} />}
              color={isPro ? 'secondary' : 'default'}
              label={
                isPro
                  ? 'Mochi Pro • AI Không giới hạn'
                  : aiMonthlyLimit
                  ? `Còn ${aiRemaining ?? 0}/${aiMonthlyLimit} lượt AI`
                  : 'Mochi AI'
              }
              onClick={() => {
                onClose();
                navigate('/pricing');
              }}
              clickable
            />
          )}
        </DialogTitle>

        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '10px !important' }}>
          {/* AI Smart Capture Box (for creating new transactions) */}
          {!initialTransaction && (
            <div
              style={{
                padding: 14,
                borderRadius: 16,
                background: 'linear-gradient(135deg, var(--mochi-pink-soft) 0%, var(--mochi-lavender-soft) 100%)',
                border: '1px solid var(--mochi-border-hover)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Wand2 size={15} color="var(--mochi-pink)" />
                  Nhập siêu tốc với Mochi AI
                </strong>
                <Button
                  component="label"
                  size="small"
                  variant="outlined"
                  startIcon={<Camera size={14} />}
                  disabled={ocrScanning || aiParsing}
                  sx={{ bgcolor: 'var(--mochi-surface)', py: 0.4 }}
                >
                  {ocrScanning ? 'Đang quét bill...' : 'Quét hóa đơn OCR'}
                  <input type="file" accept="image/*" hidden onChange={handleAiScanReceipt} />
                </Button>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <TextField
                  size="small"
                  placeholder='VD: "Ăn bún bò 55k ví MoMo hôm nay" hoặc "Nhận thưởng 2tr Vietcombank"'
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAiParseText();
                    }
                  }}
                  fullWidth
                />
                <Button
                  variant="contained"
                  size="small"
                  disabled={aiParsing || !aiInput.trim()}
                  onClick={() => handleAiParseText()}
                  sx={{ whiteSpace: 'nowrap', px: 2 }}
                >
                  {aiParsing ? 'Đang tách...' : 'Tách AI'}
                </Button>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['Trà sữa 49k ví MoMo', 'Đổ xăng 80k tiền mặt', 'Freelance 1.5tr Vietcombank'].map((sample) => (
                  <Chip
                    key={sample}
                    label={sample}
                    size="small"
                    onClick={() => {
                      setAiInput(sample);
                      handleAiParseText(sample);
                    }}
                    clickable
                    sx={{ bgcolor: 'var(--mochi-surface)', fontSize: '0.74rem' }}
                  />
                ))}
              </div>
            </div>
          )}

          {paywallMsg && (
            <Alert
              severity="warning"
              sx={{ borderRadius: '14px' }}
              action={
                <Button
                  color="inherit"
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    onClose();
                    navigate('/pricing');
                  }}
                >
                  Nâng cấp Pro
                </Button>
              }
            >
              {paywallMsg}
            </Alert>
          )}

          <ToggleButtonGroup
            value={type}
            exclusive
            fullWidth
            onChange={handleTypeChange}
            sx={{
              '& .MuiToggleButton-root': {
                borderRadius: '14px !important',
                fontWeight: 800,
                py: 1.1,
              },
            }}
          >
            <ToggleButton
              value="EXPENSE"
              sx={{
                '&.Mui-selected': {
                  bgcolor: 'var(--mochi-danger-soft)',
                  color: 'var(--mochi-danger)',
                },
              }}
            >
              Chi tiêu
            </ToggleButton>
            <ToggleButton
              value="INCOME"
              sx={{
                '&.Mui-selected': {
                  bgcolor: 'var(--mochi-mint-soft)',
                  color: 'var(--mochi-mint)',
                },
              }}
            >
              Thu nhập
            </ToggleButton>
          </ToggleButtonGroup>

          <TextField
            label="Tên giao dịch"
            placeholder={type === 'EXPENSE' ? 'VD: Cà phê sáng, Tiền thuê nhà...' : 'VD: Lương tháng, Thưởng dự án...'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            fullWidth
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <TextField
              label="Số tiền (VND)"
              type="number"
              inputProps={{ min: 1, step: 'any' }}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              fullWidth
            />
            <TextField
              label="Ngày giao dịch"
              type="date"
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              required
              fullWidth
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <FormControl fullWidth>
              <InputLabel>Danh mục</InputLabel>
              <Select
                label="Danh mục"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {filteredCategories.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <CategoryIcon name={c.icon} size={16} color={c.color} />
                      <span>{c.name}</span>
                    </div>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl fullWidth required>
              <InputLabel>Ví / Tài khoản</InputLabel>
              <Select
                label="Ví / Tài khoản"
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
              >
                {wallets.map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </div>

          <FormControl fullWidth>
            <InputLabel>Phương thức thanh toán</InputLabel>
            <Select
              label="Phương thức thanh toán"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              <MenuItem value="CASH">Tiền mặt</MenuItem>
              <MenuItem value="BANK_TRANSFER">Chuyển khoản ngân hàng</MenuItem>
              <MenuItem value="E_WALLET">Ví điện tử</MenuItem>
              <MenuItem value="CREDIT_CARD">Thẻ tín dụng</MenuItem>
              <MenuItem value="OTHER">Khác</MenuItem>
            </Select>
          </FormControl>

          <TextField
            label="Ghi chú"
            placeholder="Thêm ghi chú chi tiết nếu cần..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            multiline
            minRows={2}
            fullWidth
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Button
              component="label"
              variant="outlined"
              startIcon={<Upload size={16} />}
              disabled={uploading}
              size="small"
            >
              {uploading ? 'Đang tải ảnh...' : 'Đính kèm hóa đơn'}
              <input type="file" accept="image/*" hidden onChange={handleReceiptUpload} />
            </Button>

            {receiptUrl && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <img
                  src={resolveAssetUrl(receiptUrl)}
                  alt="Hóa đơn"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    objectFit: 'cover',
                    border: '1px solid var(--mochi-border)',
                  }}
                />
                <Button
                  size="small"
                  color="error"
                  startIcon={<X size={14} />}
                  onClick={() => setReceiptUrl(null)}
                >
                  Gỡ ảnh
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose} color="inherit" disabled={submitting}>
            Hủy
          </Button>
          <Button type="submit" variant="contained" disabled={submitting}>
            {submitting ? 'Đang lưu...' : initialTransaction ? 'Lưu thay đổi' : 'Lưu giao dịch'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
