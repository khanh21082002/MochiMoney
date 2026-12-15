import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { swaggerSpec } from './config/swagger';
import { errorHandler } from './middleware/errorHandler';

import authRoutes from './modules/auth/auth.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import walletsRoutes from './modules/wallets/wallets.routes';
import categoriesRoutes from './modules/categories/categories.routes';
import transactionsRoutes from './modules/transactions/transactions.routes';
import budgetsRoutes from './modules/budgets/budgets.routes';
import savingsRoutes from './modules/savings/savings.routes';
import recurringRoutes from './modules/recurring/recurring.routes';
import notesRoutes from './modules/notes/notes.routes';
import reportsRoutes from './modules/reports/reports.routes';
import notificationsRoutes from './modules/notifications/notifications.routes';
import settingsRoutes from './modules/settings/settings.routes';
import aiRoutes from './modules/ai/ai.routes';
import billingRoutes from './modules/billing/billing.routes';
import groupsRoutes from './modules/groups/groups.routes';
import adminRoutes from './modules/admin/admin.routes';
import bankSyncRoutes from './modules/bankSync/bankSync.routes';
import storeRoutes from './modules/store/store.routes';
import debtsRoutes from './modules/debts/debts.routes';
import supportRoutes from './modules/support/support.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  const allowedOrigins = Array.from(
    new Set([
      ...env.frontendUrl.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
      'https://localhost',
      'http://localhost',
      'capacitor://localhost',
    ])
  );

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: { success: false, message: 'Quá nhiều yêu cầu, vui lòng thử lại sau' },
  });

  // Static uploads (receipts & avatars)
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  // Root & Health check
  app.get('/', (_req, res) => {
    res.json({
      success: true,
      service: 'Mochi Money API',
      status: 'ok',
      health: '/api/health',
      docs: '/api-docs',
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, service: 'Mochi Money API', status: 'ok' });
  });

  // Swagger documentation
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  // Domain Routes
  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/wallets', walletsRoutes);
  app.use('/api/categories', categoriesRoutes);
  app.use('/api/transactions', transactionsRoutes);
  app.use('/api/budgets', budgetsRoutes);
  app.use('/api/savings', savingsRoutes);
  app.use('/api/recurring', recurringRoutes);
  app.use('/api/notes', notesRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/groups', groupsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/bank-sync', bankSyncRoutes);
  app.use('/api/store', storeRoutes);
  app.use('/api/debts', debtsRoutes);
  app.use('/api/support', supportRoutes);

  app.use((_req, res) => {
    res.status(404).json({ success: false, message: 'Endpoint không tồn tại' });
  });

  app.use(errorHandler);
  return app;
}
