import { Router, Response, NextFunction } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import { prisma } from '../../config/prisma';
import { authenticate, AuthRequest } from '../../middleware/auth';
import { decimalToNumber, formatVND } from '../../utils/decimal';
import { getPeriodRange, PeriodType } from '../../utils/dateRange';

const router = Router();
router.use(authenticate);

function findVietnameseFontPath(): string | null {
  const candidates = [
    'C:\\Windows\\Fonts\\arial.ttf',
    'C:\\Windows\\Fonts\\segoeui.ttf',
    'C:\\Windows\\Fonts\\tahoma.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function buildReportData(userId: string, period: PeriodType, refDateStr?: string) {
  const { start, end, label } = getPeriodRange(period, refDateStr);
  const baseDate = refDateStr && !Number.isNaN(new Date(refDateStr).getTime())
    ? new Date(refDateStr)
    : new Date();

  // Fetch period transactions + 6-month history for MoM comparison
  const sixMonthsAgo = new Date(baseDate.getFullYear(), baseDate.getMonth() - 5, 1, 0, 0, 0);
  const endOfCurrentMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0, 23, 59, 59);

  const [periodTx, sixMonthTx] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        userId,
        type: { in: ['INCOME', 'EXPENSE'] },
        transactionDate: { gte: start, lte: end },
      },
      include: {
        category: true,
        wallet: { select: { id: true, name: true } },
      },
      orderBy: { transactionDate: 'asc' },
    }),
    prisma.transaction.findMany({
      where: {
        userId,
        type: { in: ['INCOME', 'EXPENSE'] },
        transactionDate: { gte: sixMonthsAgo, lte: endOfCurrentMonth },
      },
      select: {
        amount: true,
        type: true,
        transactionDate: true,
      },
    }),
  ]);

  let totalIncome = 0;
  let totalExpense = 0;

  const trendMap = new Map<string, { label: string; income: number; expense: number; net: number }>();
  const catMap = new Map<
    string,
    { categoryId: string; name: string; color: string; icon: string; amount: number; count: number }
  >();

  for (const tx of periodTx) {
    const amt = decimalToNumber(tx.amount);
    if (tx.type === 'INCOME') totalIncome += amt;
    if (tx.type === 'EXPENSE') {
      totalExpense += amt;
      const cid = tx.categoryId || 'other';
      const entry = catMap.get(cid) || {
        categoryId: cid,
        name: tx.category?.name || 'Khác',
        color: tx.category?.color || '#D3C5E5',
        icon: tx.category?.icon || 'tag',
        amount: 0,
        count: 0,
      };
      entry.amount += amt;
      entry.count += 1;
      catMap.set(cid, entry);
    }

    const d = new Date(tx.transactionDate);
    let key = '';
    if (period === 'year' || period === 'quarter') {
      key = `T${d.getMonth() + 1}/${d.getFullYear()}`;
    } else if (period === 'day') {
      key = `${String(d.getHours()).padStart(2, '0')}:00`;
    } else {
      key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    }

    const point = trendMap.get(key) || { label: key, income: 0, expense: 0, net: 0 };
    if (tx.type === 'INCOME') point.income += amt;
    if (tx.type === 'EXPENSE') point.expense += amt;
    point.net = point.income - point.expense;
    trendMap.set(key, point);
  }

  // Month-over-month comparison (last 6 months)
  const monthlyComparison: Array<{
    monthKey: string;
    label: string;
    income: number;
    expense: number;
    savings: number;
    savingsRate: number;
  }> = [];

  for (let i = 5; i >= 0; i--) {
    const dt = new Date(baseDate.getFullYear(), baseDate.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    monthlyComparison.push({
      monthKey: key,
      label: `T${dt.getMonth() + 1}/${dt.getFullYear()}`,
      income: 0,
      expense: 0,
      savings: 0,
      savingsRate: 0,
    });
  }

  const monthIdx = new Map(monthlyComparison.map((m) => [m.monthKey, m]));
  for (const tx of sixMonthTx) {
    const dt = new Date(tx.transactionDate);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const bucket = monthIdx.get(key);
    if (!bucket) continue;
    const amt = decimalToNumber(tx.amount);
    if (tx.type === 'INCOME') bucket.income += amt;
    if (tx.type === 'EXPENSE') bucket.expense += amt;
  }

  for (const m of monthlyComparison) {
    m.savings = m.income - m.expense;
    m.savingsRate = m.income > 0 ? Math.round((m.savings / m.income) * 1000) / 10 : 0;
  }

  const netSavings = totalIncome - totalExpense;
  const savingsRate =
    totalIncome > 0 ? Math.round((netSavings / totalIncome) * 1000) / 10 : 0;

  const categoryBreakdown = Array.from(catMap.values())
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({
      ...c,
      percent: totalExpense > 0 ? Math.round((c.amount / totalExpense) * 1000) / 10 : 0,
    }));

  return {
    period,
    periodLabel: label,
    range: { start, end },
    summary: {
      totalIncome,
      totalExpense,
      netSavings,
      savingsRate,
      transactionCount: periodTx.length,
    },
    spendingTrend: Array.from(trendMap.values()),
    categoryBreakdown,
    topCategories: categoryBreakdown.slice(0, 5),
    monthlyComparison,
    transactions: periodTx.map((t) => ({
      id: t.id,
      title: t.title,
      amount: decimalToNumber(t.amount),
      type: t.type,
      categoryName: t.category?.name || 'Khác',
      walletName: t.wallet.name,
      paymentMethod: t.paymentMethod,
      transactionDate: t.transactionDate,
      note: t.note || '',
    })),
  };
}

router.get('/analytics', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const rawPeriod = (req.query.period as string) || 'month';
    const period: PeriodType = ['day', 'week', 'month', 'quarter', 'year'].includes(rawPeriod)
      ? (rawPeriod as PeriodType)
      : 'month';
    const data = await buildReportData(req.user!.id, period, req.query.date as string | undefined);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/export/excel', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const rawPeriod = (req.query.period as string) || 'month';
    const period: PeriodType = ['day', 'week', 'month', 'quarter', 'year'].includes(rawPeriod)
      ? (rawPeriod as PeriodType)
      : 'month';
    const report = await buildReportData(req.user!.id, period, req.query.date as string | undefined);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Mochi Money';
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet('Tổng quan');
    summarySheet.columns = [
      { header: 'Chỉ số', key: 'metric', width: 32 },
      { header: 'Giá trị', key: 'value', width: 28 },
    ];
    summarySheet.addRows([
      { metric: 'Kỳ báo cáo', value: report.periodLabel },
      { metric: 'Tổng thu nhập', value: formatVND(report.summary.totalIncome) },
      { metric: 'Tổng chi tiêu', value: formatVND(report.summary.totalExpense) },
      { metric: 'Tiết kiệm ròng', value: formatVND(report.summary.netSavings) },
      { metric: 'Tỷ lệ tiết kiệm (%)', value: `${report.summary.savingsRate}%` },
      { metric: 'Tổng số giao dịch', value: report.summary.transactionCount },
    ]);

    summarySheet.addRow({});
    summarySheet.addRow({ metric: 'PHÂN BỔ CHI TIÊU THEO DANH MỤC', value: 'SỐ TIỀN (%)' });
    for (const c of report.categoryBreakdown) {
      summarySheet.addRow({
        metric: c.name,
        value: `${formatVND(c.amount)} (${c.percent}%)`,
      });
    }

    const txSheet = workbook.addWorksheet('Chi tiết giao dịch');
    txSheet.columns = [
      { header: 'Ngày', key: 'date', width: 15 },
      { header: 'Tên giao dịch', key: 'title', width: 34 },
      { header: 'Loại', key: 'type', width: 12 },
      { header: 'Danh mục', key: 'category', width: 18 },
      { header: 'Ví', key: 'wallet', width: 18 },
      { header: 'Số tiền (VND)', key: 'amount', width: 18 },
      { header: 'Ghi chú', key: 'note', width: 32 },
    ];

    for (const tx of report.transactions) {
      const dt = new Date(tx.transactionDate);
      txSheet.addRow({
        date: `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`,
        title: tx.title,
        type: tx.type === 'INCOME' ? 'Thu nhập' : 'Chi tiêu',
        category: tx.categoryName,
        wallet: tx.walletName,
        amount: tx.amount,
        note: tx.note,
      });
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mochi-money-report-${period}.xlsx"`
    );
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
});

router.get('/export/pdf', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const rawPeriod = (req.query.period as string) || 'month';
    const period: PeriodType = ['day', 'week', 'month', 'quarter', 'year'].includes(rawPeriod)
      ? (rawPeriod as PeriodType)
      : 'month';
    const report = await buildReportData(req.user!.id, period, req.query.date as string | undefined);

    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mochi-money-report-${period}.pdf"`
    );
    doc.pipe(res);

    const fontPath = findVietnameseFontPath();
    if (fontPath) {
      doc.registerFont('MochiVN', fontPath);
      doc.font('MochiVN');
    }

    doc.fillColor('#EE7B9B').fontSize(22).text('MOCHI MONEY – BÁO CÁO TÀI CHÍNH');
    doc.fillColor('#756887').fontSize(11).text(`Kỳ báo cáo: ${report.periodLabel}`);
    doc.moveDown(1);

    doc.fillColor('#3B3049').fontSize(13).text('1. Tổng quan tài chính');
    doc.moveDown(0.4);
    doc.fontSize(11);
    doc.text(`• Tổng thu nhập: ${formatVND(report.summary.totalIncome)}`);
    doc.text(`• Tổng chi tiêu: ${formatVND(report.summary.totalExpense)}`);
    doc.text(`• Tiết kiệm ròng: ${formatVND(report.summary.netSavings)}`);
    doc.text(`• Tỷ lệ tiết kiệm: ${report.summary.savingsRate}%`);
    doc.moveDown(1);

    doc.fontSize(13).text('2. Top danh mục chi tiêu');
    doc.moveDown(0.4);
    doc.fontSize(11);
    if (report.categoryBreakdown.length === 0) {
      doc.text('Chưa có giao dịch chi tiêu trong kỳ này.');
    } else {
      for (const c of report.categoryBreakdown.slice(0, 8)) {
        doc.text(`• ${c.name}: ${formatVND(c.amount)} (${c.percent}%) – ${c.count} giao dịch`);
      }
    }
    doc.moveDown(1);

    doc.fontSize(13).text('3. Danh sách giao dịch gần nhất trong kỳ');
    doc.moveDown(0.4);
    doc.fontSize(10);
    for (const tx of report.transactions.slice(0, 25)) {
      const dt = new Date(tx.transactionDate);
      const dateStr = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
      const sign = tx.type === 'INCOME' ? '+' : '-';
      doc.text(`${dateStr} | ${tx.title} (${tx.categoryName}) | ${sign}${formatVND(tx.amount)}`);
    }

    doc.end();
  } catch (err) {
    next(err);
  }
});

export default router;
