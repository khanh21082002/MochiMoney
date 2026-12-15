import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { ALL_DEFAULT_CATEGORIES } from './defaultCategories';

/**
 * Automatically ensures an ADMIN account exists when ADMIN_EMAIL is configured
 * via environment variables (safe for cloud hosts like Render Free Tier without SSH shell).
 * - If the email already exists, promotes it to ADMIN (preserving its password).
 * - If the email does not exist and ADMIN_PASSWORD (>= 6 chars) is set, creates
 *   a complete ADMIN user with default settings, wallets, and categories.
 */
export async function ensureAdminFromEnv(): Promise<void> {
  const email = env.adminEmail.trim().toLowerCase();
  if (!email) return;

  try {
    const existing = await prisma.user.findUnique({ where: { email } });

    if (existing) {
      if (existing.role !== 'ADMIN' || !existing.isActive) {
        await prisma.user.update({
          where: { id: existing.id },
          data: { role: 'ADMIN', isActive: true },
        });
        console.log(`👑 Promoted existing account to ADMIN: ${email}`);
      }
      return;
    }

    const password = env.adminPassword.trim();
    if (password.length < 6) {
      console.warn(
        `⚠️ ADMIN_EMAIL (${email}) not found in database. Set ADMIN_PASSWORD (>= 6 chars) to auto-create it.`
      );
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const fullName = env.adminFullName.trim() || 'Mochi Admin';

    await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          fullName,
          email,
          passwordHash,
          role: 'ADMIN',
          isActive: true,
          settings: {
            create: {
              currency: 'VND',
              dateFormat: 'DD/MM/YYYY',
              theme: 'light',
            },
          },
          wallets: {
            create: [
              {
                name: 'Tiền mặt',
                type: 'CASH',
                balance: new Prisma.Decimal('0'),
                initialBalance: new Prisma.Decimal('0'),
                currency: 'VND',
                icon: 'banknote',
                color: '#98E2C6',
                isDefault: true,
              },
              {
                name: 'Tài khoản ngân hàng',
                type: 'BANK',
                balance: new Prisma.Decimal('0'),
                initialBalance: new Prisma.Decimal('0'),
                currency: 'VND',
                icon: 'landmark',
                color: '#A8D8EA',
              },
            ],
          },
        },
      });

      await tx.category.createMany({
        data: ALL_DEFAULT_CATEGORIES.map((c) => ({
          userId: createdUser.id,
          name: c.name,
          type: c.type,
          icon: c.icon,
          color: c.color,
          isDefault: true,
        })),
      });
    });

    console.log(`👑 Auto-created ADMIN account from environment: ${email}`);
  } catch (err) {
    console.error('⚠️ Failed to bootstrap admin from environment:', err);
  }
}
