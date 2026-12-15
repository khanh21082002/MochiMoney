import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ALL_DEFAULT_CATEGORIES } from '../src/utils/defaultCategories';

const prisma = new PrismaClient();

async function main() {
  console.log('🍡 Seeding Mochi Money database...');

  const demoEmail = 'mochi@mochimoney.vn';
  const passwordHash = await bcrypt.hash('Mochi@2026', 12);

  let user = await prisma.user.findUnique({ where: { email: demoEmail } });

  if (!user) {
    user = await prisma.user.create({
      data: {
        email: demoEmail,
        passwordHash,
        fullName: 'Minh Anh',
      },
    });
  } else {
    console.log('ℹ️ Demo user already exists, refreshing seed data...');
    await prisma.transaction.deleteMany({ where: { userId: user.id } });
    await prisma.recurringTransaction.deleteMany({ where: { userId: user.id } });
    await prisma.budget.deleteMany({ where: { userId: user.id } });
    await prisma.savingsGoal.deleteMany({ where: { userId: user.id } });
    await prisma.financialNote.deleteMany({ where: { userId: user.id } });
    await prisma.notification.deleteMany({ where: { userId: user.id } });
    await prisma.wallet.deleteMany({ where: { userId: user.id } });
    await prisma.category.deleteMany({ where: { userId: user.id } });
  }

  // 1. User Settings
  await prisma.userSetting.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      currency: 'VND',
      dateFormat: 'DD/MM/YYYY',
      theme: 'light',
      notifyBudget80: true,
      notifyBudget90: true,
      notifyBudget100: true,
      notifyRecurring: true,
      notifyWeeklySummary: true,
      notifyMonthlySummary: true,
    },
  });

  // 2. Categories
  await prisma.category.createMany({
    data: ALL_DEFAULT_CATEGORIES.map((c) => ({
      userId: user.id,
      name: c.name,
      type: c.type,
      icon: c.icon,
      color: c.color,
      isDefault: true,
    })),
  });

  const categories = await prisma.category.findMany({ where: { userId: user.id } });
  const catByName = (name: string, type: 'INCOME' | 'EXPENSE') =>
    categories.find((c) => c.name === name && c.type === type)!;

  // 3. Wallets
  const cashWallet = await prisma.wallet.create({
    data: {
      userId: user.id,
      name: 'Tiền mặt',
      type: 'CASH',
      initialBalance: new Prisma.Decimal('2500000'),
      balance: new Prisma.Decimal('2150000'),
      currency: 'VND',
      icon: 'banknote',
      color: '#98E2C6',
      isDefault: true,
    },
  });

  const bankWallet = await prisma.wallet.create({
    data: {
      userId: user.id,
      name: 'Vietcombank',
      type: 'BANK',
      initialBalance: new Prisma.Decimal('15000000'),
      balance: new Prisma.Decimal('24850000'),
      currency: 'VND',
      icon: 'landmark',
      color: '#A8D8EA',
    },
  });

  const momoWallet = await prisma.wallet.create({
    data: {
      userId: user.id,
      name: 'Ví MoMo',
      type: 'E_WALLET',
      initialBalance: new Prisma.Decimal('1800000'),
      balance: new Prisma.Decimal('1420000'),
      currency: 'VND',
      icon: 'smartphone',
      color: '#F7A8B8',
    },
  });

  const creditWallet = await prisma.wallet.create({
    data: {
      userId: user.id,
      name: 'Thẻ tín dụng Cake',
      type: 'CREDIT_CARD',
      initialBalance: new Prisma.Decimal('0'),
      balance: new Prisma.Decimal('-1250000'),
      currency: 'VND',
      icon: 'credit-card',
      color: '#C5B4E3',
    },
  });

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed

  const mkDate = (monthOffset: number, day: number) =>
    new Date(year, month + monthOffset, Math.min(day, 28), 10, 30, 0);

  // 4. Realistic Transactions across 3 months (for meaningful MoM comparisons & charts)
  const txData = [
    // Two months ago
    {
      walletId: bankWallet.id,
      categoryId: catByName('Lương', 'INCOME').id,
      title: 'Lương tháng trước nữa',
      amount: '18500000',
      type: 'INCOME' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(-2, 5),
      note: 'Lương chính thức',
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Nhà ở', 'EXPENSE').id,
      title: 'Tiền thuê căn hộ',
      amount: '5500000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(-2, 6),
      note: 'Bao gồm phí quản lý',
    },
    {
      walletId: momoWallet.id,
      categoryId: catByName('Ăn uống', 'EXPENSE').id,
      title: 'Chi tiêu ăn uống trong tháng',
      amount: '3200000',
      type: 'EXPENSE' as const,
      paymentMethod: 'E_WALLET' as const,
      transactionDate: mkDate(-2, 15),
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Hóa đơn', 'EXPENSE').id,
      title: 'Điện nước & Internet',
      amount: '1150000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(-2, 18),
    },

    // Last month
    {
      walletId: bankWallet.id,
      categoryId: catByName('Lương', 'INCOME').id,
      title: 'Lương tháng trước',
      amount: '19000000',
      type: 'INCOME' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(-1, 5),
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Làm thêm', 'INCOME').id,
      title: 'Dự án freelance UI Design',
      amount: '3500000',
      type: 'INCOME' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(-1, 20),
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Nhà ở', 'EXPENSE').id,
      title: 'Tiền thuê nhà tháng trước',
      amount: '5500000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(-1, 6),
    },
    {
      walletId: momoWallet.id,
      categoryId: catByName('Ăn uống', 'EXPENSE').id,
      title: 'Ăn uống & cà phê tháng trước',
      amount: '2400000',
      type: 'EXPENSE' as const,
      paymentMethod: 'E_WALLET' as const,
      transactionDate: mkDate(-1, 14),
    },
    {
      walletId: creditWallet.id,
      categoryId: catByName('Mua sắm', 'EXPENSE').id,
      title: 'Mua quần áo công sở',
      amount: '1650000',
      type: 'EXPENSE' as const,
      paymentMethod: 'CREDIT_CARD' as const,
      transactionDate: mkDate(-1, 17),
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Hóa đơn', 'EXPENSE').id,
      title: 'Tiền điện nước & Wi-Fi',
      amount: '1200000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(-1, 19),
    },
    {
      walletId: cashWallet.id,
      categoryId: catByName('Đi lại', 'EXPENSE').id,
      title: 'Xăng xe & gửi xe tháng trước',
      amount: '680000',
      type: 'EXPENSE' as const,
      paymentMethod: 'CASH' as const,
      transactionDate: mkDate(-1, 22),
    },

    // Current month
    {
      walletId: bankWallet.id,
      categoryId: catByName('Lương', 'INCOME').id,
      title: 'Lương chính thức tháng này',
      amount: '20000000',
      type: 'INCOME' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(0, 1),
      note: 'Đã nhận đủ lương tháng',
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Thưởng', 'INCOME').id,
      title: 'Thưởng hoàn thành sprint',
      amount: '2500000',
      type: 'INCOME' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(0, 4),
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Nhà ở', 'EXPENSE').id,
      title: 'Tiền thuê nhà tháng này',
      amount: '5500000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(0, 2),
      note: 'Chuyển khoản chủ nhà',
    },
    {
      walletId: momoWallet.id,
      categoryId: catByName('Ăn uống', 'EXPENSE').id,
      title: 'Đi siêu thị WinMart tuần 1',
      amount: '1150000',
      type: 'EXPENSE' as const,
      paymentMethod: 'E_WALLET' as const,
      transactionDate: mkDate(0, 3),
      note: 'Thực phẩm tươi sống và trái cây',
    },
    {
      walletId: cashWallet.id,
      categoryId: catByName('Ăn uống', 'EXPENSE').id,
      title: 'Cơm trưa văn phòng & Matcha Latte',
      amount: '780000',
      type: 'EXPENSE' as const,
      paymentMethod: 'CASH' as const,
      transactionDate: mkDate(0, 6),
    },
    {
      walletId: momoWallet.id,
      categoryId: catByName('Ăn uống', 'EXPENSE').id,
      title: 'Ăn lẩu cuối tuần cùng bạn bè',
      amount: '1050000',
      type: 'EXPENSE' as const,
      paymentMethod: 'E_WALLET' as const,
      transactionDate: mkDate(0, 8),
      note: 'Lẩu Hadilao chia bill',
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Hóa đơn', 'EXPENSE').id,
      title: 'Tiền điện, nước & Internet FPT',
      amount: '1280000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(0, 7),
    },
    {
      walletId: creditWallet.id,
      categoryId: catByName('Mua sắm', 'EXPENSE').id,
      title: 'Bàn phím cơ pastel & phụ kiện bàn làm việc',
      amount: '1250000',
      type: 'EXPENSE' as const,
      paymentMethod: 'CREDIT_CARD' as const,
      transactionDate: mkDate(0, 9),
      note: 'Mua trên Shopee Mall',
    },
    {
      walletId: cashWallet.id,
      categoryId: catByName('Đi lại', 'EXPENSE').id,
      title: 'Đổ xăng & đặt Grab đi họp',
      amount: '520000',
      type: 'EXPENSE' as const,
      paymentMethod: 'CASH' as const,
      transactionDate: mkDate(0, 10),
    },
    {
      walletId: momoWallet.id,
      categoryId: catByName('Giải trí', 'EXPENSE').id,
      title: 'Xem phim CGV & Spotify Premium',
      amount: '340000',
      type: 'EXPENSE' as const,
      paymentMethod: 'E_WALLET' as const,
      transactionDate: mkDate(0, 11),
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Làm đẹp', 'EXPENSE').id,
      title: 'Chăm sóc da & kem chống nắng',
      amount: '690000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(0, 12),
    },
    {
      walletId: bankWallet.id,
      categoryId: catByName('Giáo dục', 'EXPENSE').id,
      title: 'Sách tài chính cá nhân & khóa học',
      amount: '450000',
      type: 'EXPENSE' as const,
      paymentMethod: 'BANK_TRANSFER' as const,
      transactionDate: mkDate(0, 13),
    },
  ];

  await prisma.transaction.createMany({
    data: txData.map((t) => ({
      userId: user.id,
      walletId: t.walletId,
      categoryId: t.categoryId,
      title: t.title,
      amount: new Prisma.Decimal(t.amount),
      type: t.type,
      paymentMethod: t.paymentMethod,
      transactionDate: t.transactionDate,
      note: t.note ?? null,
    })),
  });

  // Wallet transfer sample (never counted as income/expense)
  await prisma.transaction.create({
    data: {
      userId: user.id,
      walletId: bankWallet.id,
      toWalletId: momoWallet.id,
      title: 'Nạp tiền từ Vietcombank sang Ví MoMo',
      amount: new Prisma.Decimal('2000000'),
      type: 'TRANSFER',
      paymentMethod: 'BANK_TRANSFER',
      transactionDate: mkDate(0, 5),
      note: 'Chuyển nội bộ dùng thanh toán hằng ngày',
    },
  });

  // 5. Monthly Budget + Category Budgets
  const startOfMonth = new Date(year, month, 1);
  const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59);

  const budget = await prisma.budget.create({
    data: {
      userId: user.id,
      name: `Ngân sách tháng ${month + 1}/${year}`,
      month: month + 1,
      year,
      totalLimit: new Prisma.Decimal('15000000'),
      startDate: startOfMonth,
      endDate: endOfMonth,
      alert80Sent: true,
    },
  });

  await prisma.budgetCategory.createMany({
    data: [
      {
        budgetId: budget.id,
        categoryId: catByName('Ăn uống', 'EXPENSE').id,
        limitAmount: new Prisma.Decimal('3200000'),
        alert80Sent: true,
        alert90Sent: true,
      },
      {
        budgetId: budget.id,
        categoryId: catByName('Nhà ở', 'EXPENSE').id,
        limitAmount: new Prisma.Decimal('5500000'),
        alert80Sent: true,
        alert90Sent: true,
        alert100Sent: true,
      },
      {
        budgetId: budget.id,
        categoryId: catByName('Mua sắm', 'EXPENSE').id,
        limitAmount: new Prisma.Decimal('1500000'),
        alert80Sent: true,
      },
      {
        budgetId: budget.id,
        categoryId: catByName('Hóa đơn', 'EXPENSE').id,
        limitAmount: new Prisma.Decimal('1500000'),
        alert80Sent: true,
      },
      {
        budgetId: budget.id,
        categoryId: catByName('Đi lại', 'EXPENSE').id,
        limitAmount: new Prisma.Decimal('1000000'),
      },
      {
        budgetId: budget.id,
        categoryId: catByName('Giải trí', 'EXPENSE').id,
        limitAmount: new Prisma.Decimal('800000'),
      },
    ],
  });

  // 6. Savings Goals
  await prisma.savingsGoal.createMany({
    data: [
      {
        userId: user.id,
        name: 'Quỹ dự phòng 6 tháng',
        targetAmount: new Prisma.Decimal('60000000'),
        currentAmount: new Prisma.Decimal('38500000'),
        targetDate: new Date(year + 1, 5, 30),
        icon: 'shield-check',
        color: '#98E2C6',
      },
      {
        userId: user.id,
        name: 'Du lịch Nhật Bản mùa hoa anh đào',
        targetAmount: new Prisma.Decimal('35000000'),
        currentAmount: new Prisma.Decimal('24200000'),
        targetDate: new Date(year + 1, 3, 1),
        icon: 'plane',
        color: '#F7A8B8',
      },
      {
        userId: user.id,
        name: 'Mua MacBook Air M4',
        targetAmount: new Prisma.Decimal('28000000'),
        currentAmount: new Prisma.Decimal('19600000'),
        targetDate: new Date(year + 1, 1, 15),
        icon: 'laptop',
        color: '#C5B4E3',
      },
      {
        userId: user.id,
        name: 'Mua iPhone mới',
        targetAmount: new Prisma.Decimal('24000000'),
        currentAmount: new Prisma.Decimal('24000000'),
        targetDate: new Date(year, month, 10),
        icon: 'smartphone',
        color: '#FFD3B6',
        isCompleted: true,
        completedAt: mkDate(0, 10),
      },
    ],
  });

  // 7. Recurring Transactions
  await prisma.recurringTransaction.createMany({
    data: [
      {
        userId: user.id,
        walletId: bankWallet.id,
        categoryId: catByName('Lương', 'INCOME').id,
        title: 'Lương hằng tháng',
        amount: new Prisma.Decimal('20000000'),
        type: 'INCOME',
        paymentMethod: 'BANK_TRANSFER',
        frequency: 'MONTHLY',
        startDate: new Date(year, 0, 1),
        nextRunDate: new Date(year, month + 1, 1),
        note: 'Lương cố định công ty',
        isActive: true,
      },
      {
        userId: user.id,
        walletId: bankWallet.id,
        categoryId: catByName('Nhà ở', 'EXPENSE').id,
        title: 'Tiền thuê nhà',
        amount: new Prisma.Decimal('5500000'),
        type: 'EXPENSE',
        paymentMethod: 'BANK_TRANSFER',
        frequency: 'MONTHLY',
        startDate: new Date(year, 0, 5),
        nextRunDate: new Date(year, month + 1, 5),
        note: 'Thanh toán ngày 5 hàng tháng',
        isActive: true,
      },
      {
        userId: user.id,
        walletId: bankWallet.id,
        categoryId: catByName('Hóa đơn', 'EXPENSE').id,
        title: 'Internet FPT Fiber',
        amount: new Prisma.Decimal('260000'),
        type: 'EXPENSE',
        paymentMethod: 'BANK_TRANSFER',
        frequency: 'MONTHLY',
        startDate: new Date(year, 0, 10),
        nextRunDate: new Date(year, month + 1, 10),
        isActive: true,
      },
      {
        userId: user.id,
        walletId: momoWallet.id,
        categoryId: catByName('Giải trí', 'EXPENSE').id,
        title: 'Gói Spotify & iCloud+',
        amount: new Prisma.Decimal('118000'),
        type: 'EXPENSE',
        paymentMethod: 'E_WALLET',
        frequency: 'MONTHLY',
        startDate: new Date(year, 0, 15),
        nextRunDate: new Date(year, month + 1, 15),
        isActive: true,
      },
    ],
  });

  // 8. Financial Notes (Journal)
  await prisma.financialNote.createMany({
    data: [
      {
        userId: user.id,
        entryDate: mkDate(0, 12),
        spentToday: 'Mua kem chống nắng 690.000đ và cà phê sáng 45.000đ.',
        unnecessaryExpense: 'Ly trà sữa thêm topping buổi chiều không thật sự cần.',
        savedToday: new Prisma.Decimal('300000'),
        financialPlan: 'Tuần này tự nấu ăn tối 4 bữa để giữ ngân sách ăn uống dưới 3.2 triệu.',
        mood: 'happy',
      },
      {
        userId: user.id,
        entryDate: mkDate(0, 9),
        spentToday: 'Đặt mua bàn phím cơ pastel 1.250.000đ cho góc làm việc.',
        unnecessaryExpense: 'Đã cân nhắc kỹ 2 tuần trước khi mua nên khá hợp lý.',
        savedToday: new Prisma.Decimal('500000'),
        financialPlan: 'Chuyển thêm 2 triệu vào quỹ du lịch Nhật Bản khi nhận thưởng.',
        mood: 'proud',
      },
      {
        userId: user.id,
        entryDate: mkDate(0, 6),
        spentToday: 'Cơm trưa văn phòng và gửi xe.',
        unnecessaryExpense: 'Không có khoản chi thừa hôm nay!',
        savedToday: new Prisma.Decimal('250000'),
        financialPlan: 'Duy trì thói quen ghi chép mỗi tối cùng Mochi Money.',
        mood: 'happy',
      },
    ],
  });

  // 9. Notifications
  await prisma.notification.createMany({
    data: [
      {
        userId: user.id,
        type: 'BUDGET_90',
        title: 'Cảnh báo ngân sách Ăn uống (93%)',
        message: 'Bạn đã sử dụng 93% ngân sách danh mục Ăn uống tháng này. Mochi nhắc bạn cân đối chi tiêu nhé!',
        isRead: false,
      },
      {
        userId: user.id,
        type: 'GOAL_COMPLETED',
        title: 'Chúc mừng hoàn thành mục tiêu!',
        message: 'Bạn đã chinh phục thành công mục tiêu "Mua iPhone mới" với 24.000.000đ!',
        isRead: false,
      },
      {
        userId: user.id,
        type: 'AI_INSIGHT',
        title: 'Mochi AI có gợi ý mới cho bạn',
        message: 'Chi tiêu Ăn uống tháng này tăng 24% so với tháng trước. Xem chi tiết tại mục Mochi AI nhé!',
        isRead: true,
      },
    ],
  });

  console.log('✅ Seed completed! Demo account: mochi@mochimoney.vn / Mochi@2026');
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
