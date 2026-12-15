import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Mochi Money API',
      version: '1.0.0',
      description:
        'Cute Personal Finance Manager REST API with JWT auth, multi-wallet accounting, budgets, savings goals, recurring rules, financial journal, reports, and Mochi AI.',
    },
    servers: [{ url: '/api', description: 'Mochi Money API' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
    tags: [
      { name: 'Auth', description: 'Authentication & JWT Refresh' },
      { name: 'Dashboard', description: 'Financial Overview' },
      { name: 'Wallets', description: 'Wallets & Transfers' },
      { name: 'Categories', description: 'Income & Expense Categories' },
      { name: 'Transactions', description: 'Transactions & Receipts' },
      { name: 'Budgets', description: 'Monthly & Category Budgets' },
      { name: 'Savings', description: 'Savings Goals' },
      { name: 'Recurring', description: 'Recurring Transactions' },
      { name: 'Notes', description: 'Financial Journal Timeline' },
      { name: 'Reports', description: 'Analytics, Excel & PDF Exports' },
      { name: 'Notifications', description: 'Budget & Goal Alerts' },
      { name: 'Settings', description: 'Profile, Preferences & Backup/Restore' },
      { name: 'AI', description: 'Mochi AI Financial Assistant' },
    ],
    paths: {
      '/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Register a new user',
          security: [],
          responses: { '201': { description: 'User registered' } },
        },
      },
      '/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Login with email and password',
          security: [],
          responses: { '200': { description: 'Authenticated' } },
        },
      },
      '/auth/refresh': {
        post: {
          tags: ['Auth'],
          summary: 'Rotate refresh token and issue new access token',
          security: [],
          responses: { '200': { description: 'Tokens refreshed' } },
        },
      },
      '/dashboard/summary': {
        get: {
          tags: ['Dashboard'],
          summary: 'Get Dashboard overview with period filter (day|week|month|year)',
          responses: { '200': { description: 'Dashboard data' } },
        },
      },
      '/transactions': {
        get: { tags: ['Transactions'], summary: 'Paginated filtered transactions', responses: { '200': { description: 'OK' } } },
        post: { tags: ['Transactions'], summary: 'Create transaction', responses: { '201': { description: 'Created' } } },
      },
      '/wallets': {
        get: { tags: ['Wallets'], summary: 'List wallets', responses: { '200': { description: 'OK' } } },
        post: { tags: ['Wallets'], summary: 'Create wallet', responses: { '201': { description: 'Created' } } },
      },
      '/wallets/transfer': {
        post: { tags: ['Wallets'], summary: 'Transfer money between wallets', responses: { '201': { description: 'Transferred' } } },
      },
      '/budgets': {
        get: { tags: ['Budgets'], summary: 'Get monthly & category budgets', responses: { '200': { description: 'OK' } } },
        post: { tags: ['Budgets'], summary: 'Create or upsert budget', responses: { '201': { description: 'Created' } } },
      },
      '/savings': {
        get: { tags: ['Savings'], summary: 'List savings goals', responses: { '200': { description: 'OK' } } },
        post: { tags: ['Savings'], summary: 'Create savings goal', responses: { '201': { description: 'Created' } } },
      },
      '/recurring': {
        get: { tags: ['Recurring'], summary: 'List recurring transactions', responses: { '200': { description: 'OK' } } },
        post: { tags: ['Recurring'], summary: 'Create recurring transaction', responses: { '201': { description: 'Created' } } },
      },
      '/notes': {
        get: { tags: ['Notes'], summary: 'List financial journal entries', responses: { '200': { description: 'OK' } } },
        post: { tags: ['Notes'], summary: 'Create journal entry', responses: { '201': { description: 'Created' } } },
      },
      '/reports/analytics': {
        get: { tags: ['Reports'], summary: 'Detailed reports (day|week|month|quarter|year)', responses: { '200': { description: 'OK' } } },
      },
      '/reports/export/excel': {
        get: { tags: ['Reports'], summary: 'Export report as XLSX', responses: { '200': { description: 'Excel stream' } } },
      },
      '/reports/export/pdf': {
        get: { tags: ['Reports'], summary: 'Export report as PDF', responses: { '200': { description: 'PDF stream' } } },
      },
      '/ai/insights': {
        get: { tags: ['AI'], summary: 'Real-data Mochi AI financial insights', responses: { '200': { description: 'OK' } } },
      },
      '/ai/chat': {
        post: { tags: ['AI'], summary: 'Chat with Mochi AI using real account data', responses: { '200': { description: 'OK' } } },
      },
    },
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);
