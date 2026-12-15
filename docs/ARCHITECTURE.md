# Mochi Money – System Architecture & Technical Specification

## 1. Product Overview
**Mochi Money** is a cute, pastel, minimalist, and production-ready personal finance web application designed for daily money tracking, budgeting, savings goals, multi-wallet management, recurring transactions, financial journaling, interactive analytics, and AI financial coaching (**Mochi AI**).

## 2. High-Level Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                        CLIENT (React + Vite + TS)                    │
│  MUI v6 Theme + SCSS Modules + Lucide Icons + Recharts + Mochi SVG   │
│  AuthContext │ ThemeContext │ Toast/Confirm │ QuickAddModal          │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ REST JSON + Multipart + JWT Bearer
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   BACKEND API (Node.js + Express + TS)               │
│  Swagger (/api-docs) │ Helmet │ CORS │ Rate Limit │ Multer Uploads   │
│  Zod Validation │ JWT + Refresh Token Auth │ User-Scoped Services    │
├──────────────────────────────────┬───────────────────────────────────┤
│  Prisma ORM (Decimal(15,2))      │  Mochi AI Service (Gemini API +   │
│  Atomic Wallet/Transfer Txns     │  Real-Data Statistical Engine)    │
└──────────────┬───────────────────┴───────────────────────────────────┘
               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      PostgreSQL 16 (Docker Compose)                  │
│  users, refresh_tokens, wallets, categories, transactions, budgets,  │
│  budget_categories, savings_goals, recurring_transactions,           │
│  financial_notes, notifications, user_settings                       │
└──────────────────────────────────────────────────────────────────────┘
```

## 3. Repository Structure

```
d:\AppQuanLyChiTieu/
├── docker-compose.yml            # PostgreSQL 16 + optional pgAdmin
├── .env.example                  # Root environment template
├── README.md                     # Windows setup, local run, & production deploy guide
├── docs/
│   ├── ARCHITECTURE.md           # Phase 1 architecture & domain design
│   └── API_SPEC.md               # Phase 2 REST API contract
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   ├── prisma/
│   │   ├── schema.prisma         # 12 tables, Decimal(15,2), FKs, indexes
│   │   ├── migrations/           # SQL migrations
│   │   └── seed.ts               # Demo user + realistic Vietnamese financial data
│   ├── uploads/                  # Receipt images & user avatars
│   └── src/
│       ├── index.ts              # Express server entry
│       ├── app.ts                # Express app setup, middleware, Swagger, routes
│       ├── config/               # env, prisma, swagger, upload
│       ├── middleware/           # auth, validate, errorHandler, rateLimiter
│       ├── utils/                # jwt, password, decimal, defaultCategories, budgetAlerts
│       ├── modules/
│       │   ├── auth/
│       │   ├── dashboard/
│       │   ├── wallets/
│       │   ├── categories/
│       │   ├── transactions/
│       │   ├── budgets/
│       │   ├── savings/
│       │   ├── recurring/
│       │   ├── notes/
│       │   ├── reports/
│       │   ├── notifications/
│       │   ├── settings/
│       │   └── ai/
│       └── tests/                # Integration & security tests
└── frontend/
    ├── .env.example
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── styles/               # SCSS Design System tokens, mixins, animations, global
        ├── theme/                # MUI Pastel Light & Cozy Dark theme
        ├── types/                # TypeScript domain & API interfaces
        ├── services/             # Axios client (auto refresh token) & typed API modules
        ├── context/              # AuthContext, ThemeContext, NotificationContext
        ├── utils/                # VND currency format, VN date format, icon registry
        ├── components/
        │   ├── mascot/           # MochiMascot SVG with 7 cute expressions
        │   ├── common/           # EmptyState, LoadingState, ErrorState, ConfirmDialog, ProgressBar, StatCard
        │   ├── layout/           # AppLayout, Sidebar, TopBar, MobileNav, QuickAddFab
        │   └── modals/           # TransactionModal, WalletTransferModal
        └── pages/
            ├── LandingPage/
            ├── Auth/             # LoginPage, RegisterPage
            ├── Dashboard/
            ├── Transactions/     # Transactions + Recurring + Categories tabs
            ├── Budgets/
            ├── Savings/
            ├── Reports/
            ├── Wallets/
            ├── Journal/
            ├── MochiAI/
            └── Settings/
```

## 4. Security & Data Integrity Principles
1. **Strict Multi-Tenant Isolation**: Every query and mutation filters by `req.user.id` derived from the verified JWT. Ownership of related foreign keys (`walletId`, `categoryId`, `toWalletId`, `budgetId`) is verified before writing.
2. **Exact Monetary Arithmetic**: PostgreSQL `DECIMAL(15, 2)` and Prisma `Decimal` prevent IEEE-754 floating-point drift.
3. **Atomic Balance Updates**: Creating, editing, deleting transactions and transferring between wallets execute inside `prisma.$transaction(...)`.
4. **Transfer Neutrality**: Transfers use `type = 'TRANSFER'` with `walletId` (source) and `toWalletId` (destination) and are excluded from Income and Expense aggregations.
5. **JWT + Refresh Token Rotation**: Short-lived access tokens (`15m`) + hashed refresh tokens in PostgreSQL (`7d`) with revocation on logout.
6. **Input Validation & File Safety**: Zod schemas validate all inputs; Multer restricts uploads to image MIME types and size limits.
