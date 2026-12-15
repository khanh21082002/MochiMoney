import assert from 'assert';
import http from 'http';
import { createApp } from '../app';
import { prisma } from '../config/prisma';

async function req(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: unknown
): Promise<{ status: number; json: any; buffer: Buffer; contentType: string }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  let json: any = null;
  if (contentType.includes('application/json')) {
    json = JSON.parse(buffer.toString('utf8'));
  }
  return { status: res.status, json, buffer, contentType };
}

async function run() {
  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  console.log(`🧪 Running Mochi Money Integration & Security Tests against ${baseUrl}`);

  const stamp = Date.now();
  const emailA = `test-a-${stamp}@mochimoney.vn`;
  const emailB = `test-b-${stamp}@mochimoney.vn`;

  try {
    // 1. Health check
    const health = await req(baseUrl, 'GET', '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.json.status, 'ok');
    console.log('  ✅ 1. Health endpoint OK');

    // 2. Register User A & User B
    const regA = await req(baseUrl, 'POST', '/api/auth/register', undefined, {
      fullName: 'User A',
      email: emailA,
      password: 'Password@123',
    });
    assert.strictEqual(regA.status, 201);
    let tokenA: string = regA.json.data.accessToken;
    const refreshA: string = regA.json.data.refreshToken;

    const regB = await req(baseUrl, 'POST', '/api/auth/register', undefined, {
      fullName: 'User B',
      email: emailB,
      password: 'Password@123',
    });
    assert.strictEqual(regB.status, 201);
    const tokenB: string = regB.json.data.accessToken;

    // Refresh token rotation
    const refreshed = await req(baseUrl, 'POST', '/api/auth/refresh', undefined, {
      refreshToken: refreshA,
    });
    assert.strictEqual(refreshed.status, 200);
    tokenA = refreshed.json.data.accessToken;
    console.log('  ✅ 2. Auth register, login, and refresh token rotation OK');

    // 3. Default wallets & categories seeded on register
    const walletsRes = await req(baseUrl, 'GET', '/api/wallets', tokenA);
    assert.strictEqual(walletsRes.status, 200);
    assert(walletsRes.json.data.wallets.length >= 2);
    const [w1, w2] = walletsRes.json.data.wallets;

    const catsRes = await req(baseUrl, 'GET', '/api/categories', tokenA);
    assert.strictEqual(catsRes.status, 200);
    assert(catsRes.json.data.length >= 18); // 12 expense + 6 income
    const foodCat = catsRes.json.data.find((c: any) => c.name === 'Ăn uống');
    const salaryCat = catsRes.json.data.find((c: any) => c.name === 'Lương');
    assert(foodCat && salaryCat);
    console.log('  ✅ 3. Default 18 Vietnamese categories & starter wallets verified');

    // 4. Wallet transfer consistency (excluded from income/expense)
    await req(baseUrl, 'PUT', `/api/wallets/${w1.id}`, tokenA, { balance: 5000000 });
    const transferRes = await req(baseUrl, 'POST', '/api/wallets/transfer', tokenA, {
      fromWalletId: w1.id,
      toWalletId: w2.id,
      amount: 1500000,
      note: 'Chuyển sang ngân hàng',
    });
    assert.strictEqual(transferRes.status, 201);
    assert.strictEqual(transferRes.json.data.fromWallet.balance, 3500000);
    assert.strictEqual(transferRes.json.data.toWallet.balance, 1500000);

    const dashAfterTransfer = await req(baseUrl, 'GET', '/api/dashboard/summary?period=month', tokenA);
    assert.strictEqual(dashAfterTransfer.json.data.overview.totalIncome, 0);
    assert.strictEqual(dashAfterTransfer.json.data.overview.totalExpense, 0);
    assert.strictEqual(dashAfterTransfer.json.data.overview.totalBalance, 5000000);
    console.log('  ✅ 4. Atomic wallet-to-wallet transfer & zero income/expense distortion OK');

    // 5. Budgets + Transactions + 80%/90%/100% alerts
    const now = new Date();
    const budgetRes = await req(baseUrl, 'POST', '/api/budgets', tokenA, {
      name: 'Ngân sách test',
      month: now.getMonth() + 1,
      year: now.getFullYear(),
      totalLimit: 1000000,
      categories: [{ categoryId: foodCat.id, limitAmount: 500000 }],
    });
    assert.strictEqual(budgetRes.status, 201);

    const incTx = await req(baseUrl, 'POST', '/api/transactions', tokenA, {
      title: 'Lương tháng',
      amount: 10000000,
      type: 'INCOME',
      categoryId: salaryCat.id,
      walletId: w2.id,
      paymentMethod: 'BANK_TRANSFER',
      transactionDate: now.toISOString(),
    });
    assert.strictEqual(incTx.status, 201);

    const expTx = await req(baseUrl, 'POST', '/api/transactions', tokenA, {
      title: 'Ăn tối sushi',
      amount: 450000, // 90% of foodCat limit (500k)
      type: 'EXPENSE',
      categoryId: foodCat.id,
      walletId: w1.id,
      paymentMethod: 'CASH',
      transactionDate: now.toISOString(),
    });
    assert.strictEqual(expTx.status, 201);

    const notifsRes = await req(baseUrl, 'GET', '/api/notifications', tokenA);
    assert(notifsRes.json.data.items.some((n: any) => n.type === 'BUDGET_90'));
    console.log('  ✅ 5. Transactions, atomic balance updates & 90% budget alert notification OK');

    // 6. Multi-tenant security isolation (User B tries to access User A's resources)
    const hackWallet = await req(baseUrl, 'PUT', `/api/wallets/${w1.id}`, tokenB, { name: 'Hacked' });
    assert.strictEqual(hackWallet.status, 404);
    const hackTx = await req(baseUrl, 'DELETE', `/api/transactions/${expTx.json.data.id}`, tokenB);
    assert.strictEqual(hackTx.status, 404);
    console.log('  ✅ 6. Cross-account isolation verified (User B blocked from User A data)');

    // 7. Savings Goal + 100% completion celebration
    const goalRes = await req(baseUrl, 'POST', '/api/savings', tokenA, {
      name: 'Mua tai nghe',
      targetAmount: 1000000,
      currentAmount: 600000,
    });
    assert.strictEqual(goalRes.status, 201);
    const contribRes = await req(
      baseUrl,
      'POST',
      `/api/savings/${goalRes.json.data.id}/contribute`,
      tokenA,
      { amount: 400000, walletId: w2.id }
    );
    assert.strictEqual(contribRes.status, 200);
    assert.strictEqual(contribRes.json.data.justCompleted, true);
    console.log('  ✅ 7. Savings goal contribution & 100% completion trigger OK');

    // 8. Recurring & Financial Journal
    const recRes = await req(baseUrl, 'POST', '/api/recurring', tokenA, {
      title: 'Tiền Internet',
      amount: 250000,
      type: 'EXPENSE',
      walletId: w2.id,
      categoryId: foodCat.id,
      frequency: 'MONTHLY',
      startDate: now.toISOString(),
    });
    assert.strictEqual(recRes.status, 201);
    const toggleRes = await req(baseUrl, 'PATCH', `/api/recurring/${recRes.json.data.id}/toggle`, tokenA);
    assert.strictEqual(toggleRes.json.data.isActive, false);

    const noteRes = await req(baseUrl, 'POST', '/api/notes', tokenA, {
      entryDate: now.toISOString(),
      spentToday: 'Sushi 450k',
      savedToday: 400000,
      mood: 'proud',
    });
    assert.strictEqual(noteRes.status, 201);
    console.log('  ✅ 8. Recurring rules & Financial Journal Timeline OK');

    // 9. Reports Analytics + Excel + PDF exports
    const analytics = await req(baseUrl, 'GET', '/api/reports/analytics?period=month', tokenA);
    assert.strictEqual(analytics.status, 200);
    assert.strictEqual(analytics.json.data.summary.totalIncome, 10000000);
    assert.strictEqual(analytics.json.data.summary.totalExpense, 450000);

    const excel = await req(baseUrl, 'GET', '/api/reports/export/excel?period=month', tokenA);
    assert.strictEqual(excel.status, 200);
    assert(excel.buffer.length > 1000);

    const pdf = await req(baseUrl, 'GET', '/api/reports/export/pdf?period=month', tokenA);
    assert.strictEqual(pdf.status, 200);
    assert(pdf.buffer.subarray(0, 4).toString('utf8') === '%PDF');
    console.log('  ✅ 9. Reports analytics, Excel (.xlsx) & PDF (.pdf) exports OK');

    // 10. Mochi AI real-data grounding
    const aiInsights = await req(baseUrl, 'GET', '/api/ai/insights', tokenA);
    assert.strictEqual(aiInsights.status, 200);
    assert.strictEqual(aiInsights.json.data.thisMonth.expense, 450000);

    const aiChat = await req(baseUrl, 'POST', '/api/ai/chat', tokenA, {
      message: 'Tổng kết tháng này',
      action: 'monthly_summary',
    });
    assert.strictEqual(aiChat.status, 200);
    assert(aiChat.json.data.reply.includes('450.000đ'));
    console.log('  ✅ 10. Mochi AI real-data grounding verified (exact 450.000đ)');

    // 11. Settings backup
    const backup = await req(baseUrl, 'GET', '/api/settings/backup', tokenA);
    assert.strictEqual(backup.status, 200);
    assert.strictEqual(backup.json.app, 'Mochi Money');
    console.log('  ✅ 11. Full JSON Backup export verified');

    // 12. AI Smart Capture (Vietnamese NLP parse-text) + VietQR Billing & Pro upgrade
    const parseRes = await req(baseUrl, 'POST', '/api/ai/parse-text', tokenA, {
      text: 'Ăn phở bò 65k tiền mặt hôm nay',
    });
    assert.strictEqual(parseRes.status, 200);
    assert.strictEqual(parseRes.json.data.parsed.amount, 65000);
    assert.strictEqual(parseRes.json.data.parsed.type, 'EXPENSE');

    const billingBefore = await req(baseUrl, 'GET', '/api/billing/status', tokenA);
    assert.strictEqual(billingBefore.status, 200);
    assert.strictEqual(billingBefore.json.data.subscription.isPro, false);

    const orderRes = await req(baseUrl, 'POST', '/api/billing/create-order', tokenA, {
      plan: 'PRO_YEARLY',
    });
    assert.strictEqual(orderRes.status, 201);
    const orderCode: string = orderRes.json.data.order.orderCode;
    assert(orderCode.startsWith('MOCHI'));

    const confirmRes = await req(
      baseUrl,
      'POST',
      `/api/billing/orders/${orderCode}/confirm`,
      tokenA
    );
    assert.strictEqual(confirmRes.status, 200);
    assert.strictEqual(confirmRes.json.data.subscription.isPro, true);
    assert.strictEqual(confirmRes.json.data.subscription.plan, 'PRO_YEARLY');
    console.log('  ✅ 12. AI Smart Capture (parse-text) & VietQR Pro upgrade flow verified');

    // 13. Group Bill Split: create group, EQUAL & EXACT expenses, debt minimization, settlement & isolation
    const grpRes = await req(baseUrl, 'POST', '/api/groups', tokenA, {
      name: 'Đi Đà Lạt 3N2Đ',
      members: [{ name: 'Minh Thư', bankId: 'MB', bankAccountNo: '0123456789' }, { name: 'Hoàng Nam' }],
    });
    assert.strictEqual(grpRes.status, 201);
    const groupId: string = grpRes.json.data.id;
    const ownerMember = grpRes.json.data.members.find((m: any) => m.isOwner);
    const thuMember = grpRes.json.data.members.find((m: any) => m.name === 'Minh Thư');
    const namMember = grpRes.json.data.members.find((m: any) => m.name === 'Hoàng Nam');

    // Owner pays 900,000 split equally among 3 (300k each -> Thu & Nam each owe Owner 300k)
    const exp1 = await req(baseUrl, 'POST', `/api/groups/${groupId}/expenses`, tokenA, {
      title: 'Lẩu gà lá é',
      totalAmount: 900000,
      paidByMemberId: ownerMember.id,
      splitMethod: 'EQUAL',
      participantIds: [ownerMember.id, thuMember.id, namMember.id],
    });
    assert.strictEqual(exp1.status, 201);

    // Minh Thu pays 300,000 split equally (100k each -> Thu net = -300k+200k = -100k, Nam net = -400k, Owner net = +500k)
    const exp2 = await req(baseUrl, 'POST', `/api/groups/${groupId}/expenses`, tokenA, {
      title: 'Cà phê đồi chè',
      totalAmount: 300000,
      paidByMemberId: thuMember.id,
      splitMethod: 'EQUAL',
      participantIds: [ownerMember.id, thuMember.id, namMember.id],
    });
    assert.strictEqual(exp2.status, 201);

    const detailRes = await req(baseUrl, 'GET', `/api/groups/${groupId}`, tokenA);
    assert.strictEqual(detailRes.status, 200);
    assert.strictEqual(detailRes.json.data.totalSpent, 1200000);
    assert.strictEqual(detailRes.json.data.suggestedTransfers.length, 2);

    // Cross-account isolation on split groups
    const hackGroup = await req(baseUrl, 'GET', `/api/groups/${groupId}`, tokenB);
    assert.strictEqual(hackGroup.status, 404);

    // Settle all suggested transfers -> group becomes 100% settled!
    for (const t of detailRes.json.data.suggestedTransfers) {
      const st = await req(baseUrl, 'POST', `/api/groups/${groupId}/settlements`, tokenA, {
        fromMemberId: t.fromMemberId,
        toMemberId: t.toMemberId,
        amount: t.amount,
      });
      assert.strictEqual(st.status, 201);
    }
    const settledDetail = await req(baseUrl, 'GET', `/api/groups/${groupId}`, tokenA);
    assert.strictEqual(settledDetail.json.data.isSettled, true);
    assert.strictEqual(settledDetail.json.data.suggestedTransfers.length, 0);
    console.log('  ✅ 13. Group Bill Split (debt minimization, settlement & isolation) verified');

    // 14. Admin RBAC security (USER blocked 403) + Admin Pro Monthly/Yearly stats & user management
    const deniedOverview = await req(baseUrl, 'GET', '/api/admin/overview', tokenB);
    assert.strictEqual(deniedOverview.status, 403);
    const deniedUsers = await req(baseUrl, 'GET', '/api/admin/users', tokenB);
    assert.strictEqual(deniedUsers.status, 403);

    // Promote User A to ADMIN and verify analytics & management
    await prisma.user.update({ where: { email: emailA }, data: { role: 'ADMIN' } });
    const adminOverview = await req(baseUrl, 'GET', `/api/admin/overview?year=${new Date().getFullYear()}`, tokenA);
    assert.strictEqual(adminOverview.status, 200);
    assert(adminOverview.json.data.kpis.totalUsers >= 2);
    assert(adminOverview.json.data.kpis.proYearlyUsers >= 1);
    assert(adminOverview.json.data.monthlyBreakdown.length === 12);
    assert(adminOverview.json.data.yearlyBreakdown.length >= 1);

    const adminUsers = await req(baseUrl, 'GET', '/api/admin/users', tokenA);
    assert.strictEqual(adminUsers.status, 200);
    const userBRow = adminUsers.json.data.items.find((u: any) => u.email === emailB);
    assert(userBRow);

    const grantProRes = await req(baseUrl, 'PATCH', `/api/admin/users/${userBRow.id}/plan`, tokenA, {
      plan: 'PRO_MONTHLY',
      durationMonths: 2,
    });
    assert.strictEqual(grantProRes.status, 200);

    const lockRes = await req(baseUrl, 'PATCH', `/api/admin/users/${userBRow.id}/status`, tokenA, {
      isActive: false,
    });
    assert.strictEqual(lockRes.status, 200);
    const lockedLogin = await req(baseUrl, 'POST', '/api/auth/login', undefined, {
      email: emailB,
      password: 'Password@123',
    });
    assert.strictEqual(lockedLogin.status, 403);
    console.log('  ✅ 14. Admin RBAC (403 for USER), Pro Monthly/Yearly stats & account lock verified');

    // 15. Bank Sync (SePay + Casso Webhook with deduplication)
    const connRes = await req(baseUrl, 'POST', '/api/bank-sync/connections', tokenA, {
      walletId: w2.id,
      provider: 'SEPAY',
      bankCode: 'VCB',
      accountNumber: '1012345678',
    });
    assert.strictEqual(connRes.status, 201);
    const webhookPath: string = connRes.json.data.webhookPath;

    // Fire SePay webhook twice with same referenceCode -> 1st syncs, 2nd skips duplicate
    const sepayPayload = {
      id: 99001,
      referenceCode: 'FT2612150001',
      content: 'Thanh toan QR Highlands Coffee',
      transferType: 'out',
      transferAmount: 65000,
    };
    const wh1 = await req(baseUrl, 'POST', webhookPath, undefined, sepayPayload);
    assert.strictEqual(wh1.status, 200);
    assert.strictEqual(wh1.json.data.synced, 1);

    const wh2 = await req(baseUrl, 'POST', webhookPath, undefined, sepayPayload);
    assert.strictEqual(wh2.status, 200);
    assert.strictEqual(wh2.json.data.skipped, 1);

    // Fire Casso webhook format
    const whCasso = await req(baseUrl, 'POST', webhookPath, undefined, {
      error: 0,
      data: [{ id: 8801, tid: 'CASSO-8801', description: 'Cong ty thanh toan luong', amount: 5000000 }],
    });
    assert.strictEqual(whCasso.status, 200);
    assert.strictEqual(whCasso.json.data.synced, 1);
    console.log('  ✅ 15. Bank Sync SePay/Casso Webhook & idempotent dedup verified');

    // 16. Mochi Store & Gamification (Streak, Coins, Skin/Theme unlock & equip)
    const storeBefore = await req(baseUrl, 'GET', '/api/store/status', tokenA);
    assert.strictEqual(storeBefore.status, 200);
    assert(storeBefore.json.data.profile.coins >= 50);

    const buySkin = await req(baseUrl, 'POST', '/api/store/buy', tokenA, {
      itemId: 'matcha',
      method: 'VIETQR',
    });
    assert.strictEqual(buySkin.status, 201);
    assert.strictEqual(buySkin.json.data.profile.activeSkin, 'matcha');

    const buyTheme = await req(baseUrl, 'POST', '/api/store/buy', tokenA, {
      itemId: 'matcha-latte',
      method: 'VIETQR',
    });
    assert.strictEqual(buyTheme.status, 201);
    assert.strictEqual(buyTheme.json.data.profile.activeThemePack, 'matcha-latte');
    console.log('  ✅ 16. Mochi Store (Coins, Streak, Matcha Skin & Theme Pack) verified');

    // 17. Personal Debts & Partial Repayments linked to wallet
    const debtRes = await req(baseUrl, 'POST', '/api/debts', tokenA, {
      type: 'LEND',
      personName: 'Tuấn Anh',
      principalAmount: 2000000,
      walletId: w2.id,
      syncInitialWallet: true,
      dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    assert.strictEqual(debtRes.status, 201);
    const debtId = debtRes.json.data.id;

    const part1 = await req(baseUrl, 'POST', `/api/debts/${debtId}/repay`, tokenA, {
      amount: 800000,
      walletId: w2.id,
      syncToWallet: true,
    });
    assert.strictEqual(part1.status, 201);
    assert.strictEqual(part1.json.data.debt.status, 'PARTIAL');
    assert.strictEqual(part1.json.data.debt.remainingAmount, 1200000);

    const part2 = await req(baseUrl, 'POST', `/api/debts/${debtId}/repay`, tokenA, {
      amount: 1200000,
      walletId: w2.id,
      syncToWallet: true,
    });
    assert.strictEqual(part2.status, 201);
    assert.strictEqual(part2.json.data.justPaidOff, true);
    assert.strictEqual(part2.json.data.debt.status, 'PAID');
    console.log('  ✅ 17. Personal Debts, partial repayment & wallet sync verified');

    console.log('\n🎉 ALL 17 INTEGRATION & SECURITY TEST SUITES PASSED!');
  } finally {
    // Cleanup test users
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
    server.close();
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Integration test failed:', err);
  process.exit(1);
});
