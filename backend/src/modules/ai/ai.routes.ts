import { Router, Response, NextFunction } from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';
import fs from 'fs';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { imageUpload } from '../../config/upload';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { decimalToNumber, formatVND } from '../../utils/decimal';
import { consumeAiQuota } from '../../utils/planLimits';

const router = Router();
router.use(authenticate);

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Vui lòng nhập câu hỏi cho Mochi AI').max(1000),
  action: z
    .enum(['custom', 'habits', 'anomalies', 'savings_tips', 'weekly_summary', 'monthly_summary'])
    .optional()
    .default('custom'),
});

const parseTextSchema = z.object({
  text: z.string().trim().min(2, 'Hãy nhập nội dung chi tiêu (VD: Ăn phở 55k momo)').max(300),
});

const parseGroupExpenseSchema = z.object({
  groupId: z.string().uuid('Nhóm chia bill không hợp lệ'),
  text: z.string().trim().min(2, 'Hãy nhập nội dung chia bill (VD: Lẩu 600k Nam trả chia đều)').max(400),
});

function normalizeVN(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function parseVietnameseAmount(rawText: string): { amount: number; matchedRaw: string } {
  const norm = normalizeVN(rawText);

  // Pattern A: Shorthand with fractional suffix e.g. "1tr5", "1 trieu 5", "1tr500", "55k5"
  const compoundRegex = /(\d+)\s*(tr|trieu|cu)\s*(\d{1,3})(?!\d)/gi;
  let bestAmount = 0;
  let bestStart = -1;
  let bestEnd = -1;

  let m: RegExpExecArray | null;
  while ((m = compoundRegex.exec(norm)) !== null) {
    const whole = parseInt(m[1], 10);
    const fracStr = m[3];
    const fracMultiplier = fracStr.length === 1 ? 100_000 : fracStr.length === 2 ? 10_000 : 1_000;
    const val = whole * 1_000_000 + parseInt(fracStr, 10) * fracMultiplier;
    if (val > bestAmount) {
      bestAmount = val;
      bestStart = m.index;
      bestEnd = m.index + m[0].length;
    }
  }

  const compoundKRegex = /(\d+)\s*k\s*(\d{1,2})(?!\d)/gi;
  while ((m = compoundKRegex.exec(norm)) !== null) {
    const whole = parseInt(m[1], 10);
    const fracStr = m[2];
    const fracMultiplier = fracStr.length === 1 ? 100 : 10;
    const val = whole * 1_000 + parseInt(fracStr, 10) * fracMultiplier;
    if (val > bestAmount) {
      bestAmount = val;
      bestStart = m.index;
      bestEnd = m.index + m[0].length;
    }
  }

  // Pattern B: Thousands-separated numbers e.g. "55.000", "1.250.000đ", "120,000 vnd"
  const groupedRegex = /(\d{1,3}(?:[.,]\d{3})+)\s*(d|vnd)?/gi;
  while ((m = groupedRegex.exec(norm)) !== null) {
    const digits = m[1].replace(/[.,]/g, '');
    const val = parseInt(digits, 10);
    if (Number.isFinite(val) && val > bestAmount) {
      bestAmount = val;
      bestStart = m.index;
      bestEnd = m.index + m[0].length;
    }
  }

  // Pattern C: Standard decimal + unit or plain integer >= 1000 e.g. "1.5tr", "49k", "80 nghin", "50000"
  const unitRegex = /(\d+(?:[.,]\d+)?)\s*(tr|trieu|cu|k|nghin|ngan|d|vnd)?(?![a-z0-9])/gi;
  while ((m = unitRegex.exec(norm)) !== null) {
    const numStr = m[1].replace(',', '.');
    const unit = (m[2] || '').toLowerCase();
    let val = parseFloat(numStr);
    if (!Number.isFinite(val)) continue;

    if (unit === 'tr' || unit === 'trieu' || unit === 'cu') {
      val *= 1_000_000;
    } else if (unit === 'k' || unit === 'nghin' || unit === 'ngan') {
      val *= 1_000;
    } else if (!unit && val < 1000) {
      continue;
    } else if (unit === 'd' && val < 100) {
      continue;
    }

    const rounded = Math.round(val);
    if (rounded > bestAmount) {
      bestAmount = rounded;
      bestStart = m.index;
      bestEnd = m.index + m[0].length;
    }
  }

  const matchedRaw = bestStart >= 0 ? rawText.slice(bestStart, bestEnd) : '';
  return { amount: bestAmount, matchedRaw };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseVietnameseTransactionLocally(
  rawText: string,
  categories: Array<{ id: string; name: string; type: 'INCOME' | 'EXPENSE' }>,
  wallets: Array<{ id: string; name: string; type: string; isDefault: boolean }>
) {
  const norm = normalizeVN(rawText);

  // 1. Parse Vietnamese currency expressions accurately
  const { amount, matchedRaw } = parseVietnameseAmount(rawText);

  // 2. Detect INCOME vs EXPENSE
  const incomeKeywords = ['luong', 'thuong', 'nhan tien', 'ban hang', 'freelance', 'lai suat', 'co tuc', 'hoan tien', 'thu nhap', 'lam them'];
  const type: 'INCOME' | 'EXPENSE' = incomeKeywords.some((kw) => norm.includes(kw))
    ? 'INCOME'
    : 'EXPENSE';

  // 3. Match Category from user's real categories
  const keywordCatMap: Record<string, string[]> = {
    'an uong': ['an', 'pho', 'com', 'bun', 'tra sua', 'ca phe', 'coffee', 'cafe', 'matcha', 'lau', 'nuong', 'banh', 'sieu thi', 'thuc pham', 'nhau', 'grabfood', 'shopeefood', 'pizza', 'sushi'],
    'mua sam': ['mua', 'shopee', 'lazada', 'tiki', 'quan ao', 'giay', 'ao', 'vay', 'tui', 'phu kien', 'ban phim'],
    'di lai': ['xang', 'grab', 'be ', 'xanh sm', 'taxi', 'gui xe', 'xe buyt', 've xe', 'sua xe'],
    'nha o': ['thue nha', 'tien phong', 'chung cu', 'noi that', 'sua nha'],
    'hoa don': ['dien', 'nuoc', 'internet', 'wifi', 'wi-fi', 'dien thoai', '4g', 'fpt', 'viettel'],
    'giai tri': ['phim', 'cgv', 'spotify', 'netflix', 'game', 'karaoke', 'concert'],
    'suc khoe': ['thuoc', 'kham', 'benh vien', 'gym', 'nha khoa', 'vitamin'],
    'giao duc': ['sach', 'khoa hoc', 'hoc phi', 'tieng anh', 'udemy'],
    'du lich': ['ve may bay', 'khach san', 'homestay', 'du lich', 'resort'],
    'lam dep': ['skincare', 'my pham', 'cat toc', 'spa', 'son', 'kem chong nang', 'nail'],
    'gia dinh': ['bo me', 'gia dinh', 'bieu', 'qua', 'mung cuoi'],
    'luong': ['luong'],
    'thuong': ['thuong', 'bonus'],
    'lam them': ['freelance', 'lam them', 'part time', 'du an'],
    'dau tu': ['co tuc', 'chung khoan', 'lai', 'dau tu'],
    'kinh doanh': ['ban hang', 'kinh doanh', 'doanh thu'],
  };

  const typedCats = categories.filter((c) => c.type === type);
  let matchedCat = typedCats.find((c) => norm.includes(normalizeVN(c.name)));
  if (!matchedCat) {
    for (const c of typedCats) {
      const kws = keywordCatMap[normalizeVN(c.name)] || [];
      if (kws.some((kw) => norm.includes(kw))) {
        matchedCat = c;
        break;
      }
    }
  }
  if (!matchedCat) {
    matchedCat = typedCats.find((c) => normalizeVN(c.name) === 'khac') || typedCats[0];
  }

  // 4. Match Wallet & Payment Method from user's real wallets
  let matchedWallet = wallets.find((w) => norm.includes(normalizeVN(w.name)));
  let paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'E_WALLET' | 'CREDIT_CARD' | 'OTHER' = 'CASH';

  if (!matchedWallet) {
    if (/momo|zalopay|vnpay|vi dien tu/i.test(norm)) {
      matchedWallet = wallets.find((w) => w.type === 'E_WALLET');
      paymentMethod = 'E_WALLET';
    } else if (/the tin dung|credit|visa|mastercard|cake/i.test(norm)) {
      matchedWallet = wallets.find((w) => w.type === 'CREDIT_CARD');
      paymentMethod = 'CREDIT_CARD';
    } else if (/ck|chuyen khoan|ngan hang|vcb|vietcombank|mb|techcombank|tpbank|acb/i.test(norm)) {
      matchedWallet = wallets.find((w) => w.type === 'BANK');
      paymentMethod = 'BANK_TRANSFER';
    } else if (/tien mat/i.test(norm)) {
      matchedWallet = wallets.find((w) => w.type === 'CASH');
      paymentMethod = 'CASH';
    }
  } else {
    paymentMethod =
      matchedWallet.type === 'BANK'
        ? 'BANK_TRANSFER'
        : matchedWallet.type === 'E_WALLET'
        ? 'E_WALLET'
        : matchedWallet.type === 'CREDIT_CARD'
        ? 'CREDIT_CARD'
        : 'CASH';
  }

  if (!matchedWallet) {
    matchedWallet = wallets.find((w) => w.isDefault) || wallets[0];
  }

  // 5. Parse relative date
  const txDate = new Date();
  if (norm.includes('hom qua')) {
    txDate.setDate(txDate.getDate() - 1);
  } else if (norm.includes('hom kia')) {
    txDate.setDate(txDate.getDate() - 2);
  }

  // 6. Clean title safely for Vietnamese Unicode (avoid ASCII \b on accented characters)
  let cleanTitle = rawText;
  if (matchedRaw) {
    cleanTitle = cleanTitle.replace(new RegExp(escapeRegExp(matchedRaw), 'i'), ' ');
  }
  const stripPhrases = [
    ...(matchedWallet ? [matchedWallet.name] : []),
    'hôm nay',
    'hom nay',
    'hôm qua',
    'hom qua',
    'hôm kia',
    'hom kia',
    'ví momo',
    'vi momo',
    'momo',
    'zalopay',
    'vnpay',
    'tiền mặt',
    'tien mat',
    'chuyển khoản',
    'chuyen khoan',
    'vietcombank',
    'techcombank',
    'thẻ tín dụng',
    'bằng ví',
    'qua ví',
    'ví',
  ];
  for (const phrase of stripPhrases) {
    cleanTitle = cleanTitle.replace(
      new RegExp(`(^|\\s)${escapeRegExp(phrase)}(?=\\s|$|[.,!?;:])`, 'gi'),
      ' '
    );
  }
  cleanTitle = cleanTitle
    .replace(/\s+/g, ' ')
    .replace(/^[-–—,:;\s]+|[-–—,:;\s]+$/g, '')
    .trim();

  if (!cleanTitle) {
    cleanTitle = matchedCat ? `${type === 'INCOME' ? 'Thu' : 'Chi'} ${matchedCat.name}` : rawText.trim();
  } else {
    cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
  }

  return {
    title: cleanTitle,
    amount,
    type,
    categoryId: matchedCat?.id || null,
    categoryName: matchedCat?.name || 'Khác',
    walletId: matchedWallet?.id || null,
    walletName: matchedWallet?.name || '',
    paymentMethod,
    transactionDate: txDate.toISOString().slice(0, 10),
    note: `Nhập nhanh từ: "${rawText}"`,
    confidence: amount > 0 ? 0.92 : 0.6,
  };
}

async function gatherRealFinancialSnapshot(userId: string) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  const thisMonthStart = new Date(y, m, 1, 0, 0, 0);
  const thisMonthEnd = new Date(y, m + 1, 0, 23, 59, 59);
  const prevMonthStart = new Date(y, m - 1, 1, 0, 0, 0);
  const prevMonthEnd = new Date(y, m, 0, 23, 59, 59);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [wallets, thisMonthTx, prevMonthTx, weeklyTx, budget, goals] = await Promise.all([
    prisma.wallet.findMany({ where: { userId } }),
    prisma.transaction.findMany({
      where: {
        userId,
        type: { in: ['INCOME', 'EXPENSE'] },
        transactionDate: { gte: thisMonthStart, lte: thisMonthEnd },
      },
      include: { category: true },
    }),
    prisma.transaction.findMany({
      where: {
        userId,
        type: { in: ['INCOME', 'EXPENSE'] },
        transactionDate: { gte: prevMonthStart, lte: prevMonthEnd },
      },
      include: { category: true },
    }),
    prisma.transaction.findMany({
      where: {
        userId,
        type: { in: ['INCOME', 'EXPENSE'] },
        transactionDate: { gte: weekAgo, lte: now },
      },
      include: { category: true },
    }),
    prisma.budget.findFirst({
      where: { userId, month: m + 1, year: y },
      include: { budgetCategories: { include: { category: true } } },
    }),
    prisma.savingsGoal.findMany({ where: { userId } }),
  ]);

  const totalBalance = wallets.reduce((s, w) => s + decimalToNumber(w.balance), 0);

  const sumByType = (list: typeof thisMonthTx) => {
    let income = 0;
    let expense = 0;
    for (const tx of list) {
      const a = decimalToNumber(tx.amount);
      if (tx.type === 'INCOME') income += a;
      if (tx.type === 'EXPENSE') expense += a;
    }
    return { income, expense };
  };

  const thisMonth = sumByType(thisMonthTx);
  const prevMonth = sumByType(prevMonthTx);
  const thisWeek = sumByType(weeklyTx);

  const groupExpenses = (list: typeof thisMonthTx) => {
    const map = new Map<string, number>();
    for (const tx of list) {
      if (tx.type !== 'EXPENSE') continue;
      const name = tx.category?.name || 'Khác';
      map.set(name, (map.get(name) || 0) + decimalToNumber(tx.amount));
    }
    return map;
  };

  const thisCatMap = groupExpenses(thisMonthTx);
  const prevCatMap = groupExpenses(prevMonthTx);

  const categoryComparison = Array.from(thisCatMap.entries())
    .map(([name, currentAmount]) => {
      const previousAmount = prevCatMap.get(name) || 0;
      const diff = currentAmount - previousAmount;
      const changePercent =
        previousAmount > 0 ? Math.round((diff / previousAmount) * 100) : null;
      return { name, currentAmount, previousAmount, diff, changePercent };
    })
    .sort((a, b) => b.currentAmount - a.currentAmount);

  const anomalies = categoryComparison.filter(
    (c) => c.changePercent !== null && c.changePercent >= 15 && c.diff >= 100000
  );

  const savingsTips = categoryComparison.slice(0, 3).map((c) => {
    const suggestedCut = Math.round((c.currentAmount * 0.12) / 50000) * 50000 || 50000;
    if (c.changePercent !== null && c.changePercent > 0) {
      return `Tháng này bạn đã chi ${formatVND(c.currentAmount)} cho ${c.name}, tăng ${c.changePercent}% so với tháng trước (${formatVND(c.previousAmount)}). Hãy thử giảm khoảng ${formatVND(suggestedCut)} trong tháng tới nhé!`;
    }
    return `Danh mục ${c.name} đang chiếm ${formatVND(c.currentAmount)} tháng này. Nếu tối ưu khoảng 10-12%, bạn có thể tiết kiệm thêm ${formatVND(suggestedCut)}/tháng.`;
  });

  const budgetLimit = budget ? decimalToNumber(budget.totalLimit) : null;
  const budgetPercent =
    budgetLimit && budgetLimit > 0 ? Math.round((thisMonth.expense / budgetLimit) * 100) : null;

  return {
    monthLabel: `Tháng ${m + 1}/${y}`,
    totalBalance,
    thisMonth,
    prevMonth,
    thisWeek,
    savingsRate:
      thisMonth.income > 0
        ? Math.round(((thisMonth.income - thisMonth.expense) / thisMonth.income) * 1000) / 10
        : 0,
    categoryComparison,
    anomalies,
    savingsTips,
    budget: budgetLimit
      ? {
          totalLimit: budgetLimit,
          spent: thisMonth.expense,
          remaining: budgetLimit - thisMonth.expense,
          percent: budgetPercent,
        }
      : null,
    goals: goals.map((g) => ({
      name: g.name,
      current: decimalToNumber(g.currentAmount),
      target: decimalToNumber(g.targetAmount),
      isCompleted: g.isCompleted,
    })),
    transactionCountThisMonth: thisMonthTx.length,
  };
}

function buildDeterministicResponse(
  action: string,
  message: string,
  snap: Awaited<ReturnType<typeof gatherRealFinancialSnapshot>>
): string {
  if (snap.transactionCountThisMonth === 0 && snap.totalBalance === 0) {
    return 'Mochi thấy bạn chưa có giao dịch nào trong tháng này. Hãy thêm vài khoản thu chi đầu tiên để Mochi phân tích dữ liệu thực tế cho bạn nhé!';
  }

  if (action === 'anomalies' || /bất thường|tăng|đột biến/i.test(message)) {
    if (snap.anomalies.length === 0) {
      return `Tin vui nè! Trong ${snap.monthLabel}, Mochi chưa phát hiện danh mục chi tiêu nào tăng đột biến (>=15%) so với tháng trước. Tổng chi hiện tại của bạn là ${formatVND(snap.thisMonth.expense)}.`;
    }
    const lines = snap.anomalies.map(
      (a) =>
        `• **${a.name}**: ${formatVND(a.currentAmount)} (tăng **${a.changePercent}%**, tương đương +${formatVND(a.diff)} so với tháng trước).`
    );
    return `Mochi phát hiện ${snap.anomalies.length} danh mục tăng bất thường trong ${snap.monthLabel}:\n${lines.join('\n')}\n\nGợi ý: Hãy đặt hạn mức riêng cho nhóm này trong mục Ngân sách để dễ kiểm soát nhé!`;
  }

  if (action === 'weekly_summary' || /cuối tuần|tuần này/i.test(message)) {
    return `Tổng kết 7 ngày gần nhất của bạn:\n• Thu nhập: **${formatVND(snap.thisWeek.income)}**\n• Chi tiêu: **${formatVND(snap.thisWeek.expense)}**\n• Chênh lệch tuần: **${formatVND(snap.thisWeek.income - snap.thisWeek.expense)}**\n• Tổng số dư tất cả ví hiện tại: **${formatVND(snap.totalBalance)}**\n\nMochi khuyên bạn dành 2 phút ghi lại Nhật ký tài chính cuối tuần để giữ nhịp chi tiêu thật tốt nhé!`;
  }

  if (action === 'monthly_summary' || /cuối tháng|tháng này/i.test(message)) {
    const top = snap.categoryComparison[0];
    const budgetText = snap.budget
      ? `\n• Tiến độ ngân sách tháng: đã dùng **${snap.budget.percent}%** (${formatVND(snap.budget.spent)} / ${formatVND(snap.budget.totalLimit)}).`
      : '';
    return `Tổng kết tài chính ${snap.monthLabel}:\n• Tổng thu nhập: **${formatVND(snap.thisMonth.income)}**\n• Tổng chi tiêu: **${formatVND(snap.thisMonth.expense)}**\n• Còn lại: **${formatVND(snap.thisMonth.income - snap.thisMonth.expense)}** (Tỷ lệ tiết kiệm: **${snap.savingsRate}%**)${budgetText}${top ? `\n• Danh mục chi nhiều nhất: **${top.name}** (${formatVND(top.currentAmount)}).` : ''}`;
  }

  if (action === 'savings_tips' || /tiết kiệm|gợi ý/i.test(message)) {
    const tips = snap.savingsTips.length > 0
      ? snap.savingsTips.map((t, i) => `${i + 1}. ${t}`).join('\n')
      : 'Bạn đang kiểm soát chi tiêu rất tốt. Hãy thiết lập mục tiêu tiết kiệm định kỳ để tiền sinh lời đều đặn nhé!';
    return `Gợi ý tiết kiệm cá nhân hóa từ dữ liệu thực tế của bạn:\n${tips}`;
  }

  const top3 = snap.categoryComparison
    .slice(0, 3)
    .map((c) => `**${c.name}** (${formatVND(c.currentAmount)})`)
    .join(', ');

  return `Dựa trên dữ liệu thực tế của bạn trong ${snap.monthLabel}:\n• Tổng số dư hiện tại: **${formatVND(snap.totalBalance)}**\n• Thu nhập: **${formatVND(snap.thisMonth.income)}** | Chi tiêu: **${formatVND(snap.thisMonth.expense)}** (Tỷ lệ tiết kiệm **${snap.savingsRate}%**)\n• Top danh mục chi tiêu: ${top3 || 'Chưa có chi tiêu'}.\n${snap.savingsTips[0] ? `\nLời khuyên từ Mochi: ${snap.savingsTips[0]}` : ''}`;
}

router.get('/insights', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const snap = await gatherRealFinancialSnapshot(req.user!.id);
    res.json({
      success: true,
      data: {
        ...snap,
        geminiConfigured: Boolean(env.geminiApiKey),
        weeklySummaryText: buildDeterministicResponse('weekly_summary', '', snap),
        monthlySummaryText: buildDeterministicResponse('monthly_summary', '', snap),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/chat', validateBody(chatSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const entitlements = await consumeAiQuota(userId, 'AI_CHAT');

    const { message, action } = req.body;
    const snap = await gatherRealFinancialSnapshot(userId);

    let reply = '';
    let provider: 'gemini' | 'mochi-analytics' = 'mochi-analytics';

    if (env.geminiApiKey) {
      try {
        const genAI = new GoogleGenerativeAI(env.geminiApiKey);
        const model = genAI.getGenerativeModel({ model: env.geminiModel });

        const prompt = `Bạn là Mochi AI – trợ lý tài chính cá nhân thân thiện, dễ thương nhưng chuyên nghiệp trong ứng dụng Mochi Money.
QUY TẮC BẮT BUỘC:
1. CHỈ sử dụng số liệu thực tế trong JSON bên dưới. TUYỆT ĐỐI KHÔNG tự bịa số liệu.
2. Trả lời bằng tiếng Việt tự nhiên, ngắn gọn, rõ ràng, định dạng tiền tệ kiểu Việt Nam (VD: 2.500.000đ).
3. Đưa ra lời khuyên thực tế, tích cực và có con số cụ thể.

DỮ LIỆU TÀI CHÍNH THỰC TẾ CỦA NGƯỜI DÙNG:
${JSON.stringify(snap, null, 2)}

YÊU CẦU CỦA NGƯỜI DÙNG (chế độ: ${action}):
${message}`;

        const result = await model.generateContent(prompt);
        const text = result.response.text();
        if (text && text.trim().length > 0) {
          reply = text.trim();
          provider = 'gemini';
        }
      } catch (aiErr) {
        console.warn('[Mochi AI] Gemini API fallback to local real-data engine:', aiErr);
      }
    }

    if (!reply) {
      reply = buildDeterministicResponse(action, message, snap);
    }

    res.json({
      success: true,
      data: {
        reply,
        provider,
        entitlements,
        snapshot: {
          monthLabel: snap.monthLabel,
          totalBalance: snap.totalBalance,
          income: snap.thisMonth.income,
          expense: snap.thisMonth.expense,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// AI Smart Capture #1: Natural language Vietnamese text -> Structured Transaction
router.post(
  '/parse-text',
  validateBody(parseTextSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const entitlements = await consumeAiQuota(userId, 'QUICK_PARSE');
      const { text } = req.body;

      const [categories, wallets] = await Promise.all([
        prisma.category.findMany({ where: { userId }, select: { id: true, name: true, type: true } }),
        prisma.wallet.findMany({ where: { userId }, select: { id: true, name: true, type: true, isDefault: true } }),
      ]);

      let parsed = parseVietnameseTransactionLocally(text, categories, wallets);
      let provider: 'gemini' | 'mochi-nlp' = 'mochi-nlp';

      if (env.geminiApiKey) {
        try {
          const genAI = new GoogleGenerativeAI(env.geminiApiKey);
          const model = genAI.getGenerativeModel({ model: env.geminiModel });
          const today = new Date().toISOString().slice(0, 10);

          const prompt = `Phân tích câu ghi chép thu chi tiếng Việt sau thành JSON chuẩn (CHỈ trả về JSON, không markdown):
Câu: "${text}"
Ngày hôm nay: ${today}
Danh sách danh mục hợp lệ: ${JSON.stringify(categories)}
Danh sách ví hợp lệ: ${JSON.stringify(wallets)}

Trả về JSON đúng các trường:
{
  "title": "tên giao dịch ngắn gọn",
  "amount": 55000,
  "type": "EXPENSE" hoặc "INCOME",
  "categoryId": "id từ danh sách danh mục",
  "walletId": "id từ danh sách ví",
  "paymentMethod": "CASH" | "BANK_TRANSFER" | "E_WALLET" | "CREDIT_CARD" | "OTHER",
  "transactionDate": "YYYY-MM-DD",
  "note": "ghi chú ngắn"
}`;

          const result = await model.generateContent(prompt);
          const raw = result.response.text().replace(/```json|```/g, '').trim();
          const aiJson = JSON.parse(raw);
          if (aiJson && Number(aiJson.amount) > 0) {
            const validCat = categories.find((c) => c.id === aiJson.categoryId);
            const validWallet = wallets.find((w) => w.id === aiJson.walletId);
            parsed = {
              title: String(aiJson.title || parsed.title),
              amount: Math.round(Number(aiJson.amount)),
              type: aiJson.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
              categoryId: validCat?.id || parsed.categoryId,
              categoryName: validCat?.name || parsed.categoryName,
              walletId: validWallet?.id || parsed.walletId,
              walletName: validWallet?.name || parsed.walletName,
              paymentMethod: ['CASH', 'BANK_TRANSFER', 'E_WALLET', 'CREDIT_CARD', 'OTHER'].includes(aiJson.paymentMethod)
                ? aiJson.paymentMethod
                : parsed.paymentMethod,
              transactionDate: /^\d{4}-\d{2}-\d{2}$/.test(aiJson.transactionDate)
                ? aiJson.transactionDate
                : parsed.transactionDate,
              note: aiJson.note ? String(aiJson.note) : parsed.note,
              confidence: 0.98,
            };
            provider = 'gemini';
          }
        } catch (aiErr) {
          console.warn('[Mochi AI] Parse text fallback to local Vietnamese NLP:', aiErr);
        }
      }

      res.json({
        success: true,
        data: {
          parsed,
          provider,
          entitlements,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// AI Smart Capture #1B: Natural language Vietnamese text -> Group Split Expense
router.post(
  '/parse-group-expense',
  validateBody(parseGroupExpenseSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const { groupId, text } = req.body;

      const group = await prisma.splitGroup.findFirst({
        where: {
          id: groupId,
          OR: [{ userId }, { members: { some: { linkedUserId: userId, inviteStatus: 'ACCEPTED' } } }],
        },
        include: {
          members: {
            where: { inviteStatus: 'ACCEPTED' },
            orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
          },
        },
      });
      if (!group) throw new AppError('Không tìm thấy nhóm chia bill', 404);

      const entitlements = await consumeAiQuota(userId, 'QUICK_PARSE');
      const members = group.members.map((m) => ({
        id: m.id,
        name: m.name,
        isOwner: m.linkedUserId === userId || (group.userId === userId && m.isOwner),
      }));
      const ownerMember = members.find((m) => m.isOwner) || members[0];
      const norm = normalizeVN(text);

      // Local deterministic fallback parser for Vietnamese group bill
      const { amount, matchedRaw } = parseVietnameseAmount(text);

      // Detect payer ("Minh Thư trả", "Nam thanh toán", "tôi trả", "mình trả")
      let paidBy = ownerMember;
      if (!/\b(toi|minh|ban)\s*(tra|thanh toan|ung)/i.test(norm)) {
        for (const m of members) {
          const cleanM = normalizeVN(m.name.replace(/\(.*?\)/g, '')).trim();
          const lastWord = cleanM.split(/\s+/).pop() || cleanM;
          const payerPattern = new RegExp(`(${escapeRegExp(cleanM)}|${escapeRegExp(lastWord)})\\s*(tra|thanh toan|ung|chi)`, 'i');
          if (payerPattern.test(norm)) {
            paidBy = m;
            break;
          }
        }
      }

      const txDate = new Date();
      if (norm.includes('hom qua')) txDate.setDate(txDate.getDate() - 1);
      else if (norm.includes('hom kia')) txDate.setDate(txDate.getDate() - 2);

      let cleanTitle = text;
      if (matchedRaw) {
        cleanTitle = cleanTitle.replace(new RegExp(escapeRegExp(matchedRaw), 'i'), ' ');
      }
      const stripWords = [
        ...members.map((m) => m.name.replace(/\(.*?\)/g, '').trim()),
        ...members.map((m) => m.name.replace(/\(.*?\)/g, '').trim().split(/\s+/).pop() || ''),
        'chia đều cả nhóm',
        'chia deu ca nhom',
        'chia đều',
        'chia deu',
        'cả nhóm',
        'ca nhom',
        'thanh toán',
        'thanh toan',
        'tôi trả',
        'mình trả',
        'trả tiền',
        'trả',
        'ứng',
        'hôm nay',
        'hom nay',
        'hôm qua',
        'hom qua',
      ].filter(Boolean);
      for (const w of stripWords) {
        cleanTitle = cleanTitle.replace(new RegExp(`(^|\\s)${escapeRegExp(w)}(?=\\s|$|[.,!?;:])`, 'gi'), ' ');
      }
      cleanTitle = cleanTitle.replace(/\s+/g, ' ').replace(/^[-–—,:;\s]+|[-–—,:;\s]+$/g, '').trim();
      cleanTitle = cleanTitle ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1) : 'Khoản chi nhóm';

      let parsed: {
        title: string;
        totalAmount: number;
        paidByMemberId: string;
        splitMethod: 'EQUAL' | 'EXACT' | 'PERCENT';
        participantIds: string[];
        customValues: Record<string, string>;
        expenseDate: string;
        note: string;
      } = {
        title: cleanTitle,
        totalAmount: amount,
        paidByMemberId: paidBy?.id || '',
        splitMethod: 'EQUAL',
        participantIds: members.map((m) => m.id),
        customValues: {},
        expenseDate: txDate.toISOString().slice(0, 10),
        note: `Nhập nhanh từ: "${text}"`,
      };
      let provider: 'gemini' | 'mochi-nlp' = 'mochi-nlp';

      if (env.geminiApiKey) {
        try {
          const genAI = new GoogleGenerativeAI(env.geminiApiKey);
          const model = genAI.getGenerativeModel({ model: env.geminiModel });
          const today = new Date().toISOString().slice(0, 10);

          const prompt = `Phân tích câu chia bill nhóm bạn bè tiếng Việt sau thành JSON chuẩn (CHỈ trả về JSON, không markdown):
Câu: "${text}"
Ngày hôm nay: ${today}
Danh sách thành viên trong nhóm: ${JSON.stringify(members)}

Quy tắc:
- "tôi", "mình", "bạn" tương ứng với thành viên có "isOwner": true.
- Nếu không nói rõ ai tham gia chia, mặc định chia đều cho tất cả thành viên.
- Nếu câu có ghi số tiền cụ thể cho từng người -> splitMethod = "EXACT" và điền shares [{ "memberId": "...", "amount": 200000 }].
- Nếu câu có ghi phần trăm từng người -> splitMethod = "PERCENT" và điền shares [{ "memberId": "...", "percentage": 50 }].
- Nếu chia đều -> splitMethod = "EQUAL" và điền participantIds.

Trả về JSON:
{
  "title": "tên khoản chi ngắn gọn",
  "totalAmount": 600000,
  "paidByMemberId": "id thành viên đã trả tiền",
  "splitMethod": "EQUAL" | "EXACT" | "PERCENT",
  "participantIds": ["id1", "id2"],
  "shares": [{ "memberId": "id1", "amount": 300000, "percentage": 50 }],
  "expenseDate": "YYYY-MM-DD",
  "note": "ghi chú ngắn"
}`;

          const result = await model.generateContent(prompt);
          const raw = result.response.text().replace(/```json|```/g, '').trim();
          const aiJson = JSON.parse(raw);

          if (aiJson && Number(aiJson.totalAmount) > 0) {
            const validIds = new Set(members.map((m) => m.id));
            const validPayer = validIds.has(aiJson.paidByMemberId)
              ? aiJson.paidByMemberId
              : parsed.paidByMemberId;
            const splitMethod: 'EQUAL' | 'EXACT' | 'PERCENT' = ['EQUAL', 'EXACT', 'PERCENT'].includes(aiJson.splitMethod)
              ? aiJson.splitMethod
              : 'EQUAL';

            const validParticipants = Array.isArray(aiJson.participantIds)
              ? aiJson.participantIds.filter((id: string) => validIds.has(id))
              : [];

            const customValues: Record<string, string> = {};
            if (Array.isArray(aiJson.shares)) {
              for (const s of aiJson.shares) {
                if (!validIds.has(s.memberId)) continue;
                if (splitMethod === 'EXACT' && Number(s.amount) >= 0) {
                  customValues[s.memberId] = String(Math.round(Number(s.amount)));
                } else if (splitMethod === 'PERCENT' && Number(s.percentage) >= 0) {
                  customValues[s.memberId] = String(Number(s.percentage));
                }
              }
            }

            parsed = {
              title: String(aiJson.title || parsed.title),
              totalAmount: Math.round(Number(aiJson.totalAmount)),
              paidByMemberId: validPayer,
              splitMethod,
              participantIds: validParticipants.length > 0 ? validParticipants : parsed.participantIds,
              customValues,
              expenseDate: /^\d{4}-\d{2}-\d{2}$/.test(aiJson.expenseDate)
                ? aiJson.expenseDate
                : parsed.expenseDate,
              note: aiJson.note ? String(aiJson.note) : parsed.note,
            };
            provider = 'gemini';
          }
        } catch (aiErr) {
          console.warn('[Mochi AI] Group expense parse fallback to local Vietnamese NLP:', aiErr);
        }
      }

      res.json({
        success: true,
        data: { parsed, provider, entitlements },
      });
    } catch (err) {
      next(err);
    }
  }
);

// AI Smart Capture #2: Receipt Image OCR (Gemini Vision + structured receipt attachment)
router.post(
  '/scan-receipt',
  imageUpload.single('receipt'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        throw new AppError('Vui lòng chọn hình ảnh hóa đơn để quét', 400);
      }

      const userId = req.user!.id;
      const entitlements = await consumeAiQuota(userId, 'RECEIPT_OCR');
      const receiptUrl = `/uploads/${req.file.filename}`;

      const [categories, wallets] = await Promise.all([
        prisma.category.findMany({ where: { userId, type: 'EXPENSE' }, select: { id: true, name: true, type: true } }),
        prisma.wallet.findMany({ where: { userId }, select: { id: true, name: true, type: true, isDefault: true } }),
      ]);

      const defaultCat = categories.find((c) => c.name === 'Ăn uống') || categories[0];
      const defaultWallet = wallets.find((w) => w.isDefault) || wallets[0];

      let parsed = {
        title: `Hóa đơn ${req.file.originalname.replace(/\.[^.]+$/, '')}`,
        amount: 0,
        type: 'EXPENSE' as const,
        categoryId: defaultCat?.id || null,
        walletId: defaultWallet?.id || null,
        paymentMethod: 'E_WALLET' as 'CASH' | 'BANK_TRANSFER' | 'E_WALLET' | 'CREDIT_CARD' | 'OTHER',
        transactionDate: new Date().toISOString().slice(0, 10),
        note: env.geminiApiKey
          ? 'Đã quét tự động từ ảnh hóa đơn bằng Mochi AI Vision'
          : 'Đã đính kèm ảnh hóa đơn (thêm GEMINI_API_KEY vào backend/.env để bật đọc chữ tự động OCR)',
        receiptUrl,
      };
      let provider: 'gemini-vision' | 'receipt-attach' = 'receipt-attach';

      if (env.geminiApiKey) {
        try {
          const genAI = new GoogleGenerativeAI(env.geminiApiKey);
          const model = genAI.getGenerativeModel({ model: env.geminiModel });
          const imageBytes = fs.readFileSync(req.file.path);

          const prompt = `Đọc ảnh hóa đơn/biên lai thanh toán này và trích xuất JSON (CHỈ JSON, không markdown):
Danh mục chi tiêu hợp lệ: ${JSON.stringify(categories)}
Trả về JSON:
{
  "title": "Tên cửa hàng hoặc nội dung ngắn gọn",
  "amount": 125000,
  "categoryId": "id danh mục phù hợp nhất",
  "paymentMethod": "CASH" | "BANK_TRANSFER" | "E_WALLET" | "CREDIT_CARD" | "OTHER",
  "transactionDate": "YYYY-MM-DD",
  "note": "tóm tắt các món chính trên hóa đơn"
}`;

          const result = await model.generateContent([
            prompt,
            {
              inlineData: {
                data: imageBytes.toString('base64'),
                mimeType: req.file.mimetype,
              },
            },
          ]);

          const raw = result.response.text().replace(/```json|```/g, '').trim();
          const aiJson = JSON.parse(raw);
          if (aiJson) {
            const validCat = categories.find((c) => c.id === aiJson.categoryId);
            parsed = {
              ...parsed,
              title: aiJson.title ? String(aiJson.title) : parsed.title,
              amount: Number(aiJson.amount) > 0 ? Math.round(Number(aiJson.amount)) : 0,
              categoryId: validCat?.id || parsed.categoryId,
              paymentMethod: ['CASH', 'BANK_TRANSFER', 'E_WALLET', 'CREDIT_CARD', 'OTHER'].includes(aiJson.paymentMethod)
                ? aiJson.paymentMethod
                : parsed.paymentMethod,
              transactionDate: /^\d{4}-\d{2}-\d{2}$/.test(aiJson.transactionDate)
                ? aiJson.transactionDate
                : parsed.transactionDate,
              note: aiJson.note ? String(aiJson.note) : parsed.note,
            };
            provider = 'gemini-vision';
          }
        } catch (ocrErr) {
          console.warn('[Mochi AI] Receipt Vision OCR fallback:', ocrErr);
        }
      }

      res.status(201).json({
        success: true,
        data: {
          parsed,
          provider,
          entitlements,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
