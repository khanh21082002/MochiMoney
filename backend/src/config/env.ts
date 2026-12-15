import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'mochi-dev-access-secret-do-not-use-in-prod',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'mochi-dev-refresh-secret-do-not-use-in-prod',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  vietqrBankId: process.env.VIETQR_BANK_ID || 'MB',
  vietqrAccountNo: process.env.VIETQR_ACCOUNT_NO || '0987654321000',
  vietqrAccountName: process.env.VIETQR_ACCOUNT_NAME || 'MOCHI MONEY VN',
  billingWebhookSecret: process.env.BILLING_WEBHOOK_SECRET || 'mochi-webhook-dev-secret',
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminFullName: process.env.ADMIN_FULL_NAME || 'Mochi Admin',
};
