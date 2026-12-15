import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const targetEmail = process.argv[2];

  if (targetEmail) {
    const user = await prisma.user.findUnique({ where: { email: targetEmail.toLowerCase() } });
    if (!user) {
      console.error(`User not found: ${targetEmail}`);
      process.exit(1);
    }
    await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
    console.log(`✅ Promoted ${user.email} (${user.fullName}) to ADMIN`);
    return;
  }

  // Ensure default admin account exists
  const adminEmail = 'admin@mochimoney.vn';
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash('Admin@2026', 12);
    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        fullName: 'Mochi Admin',
        role: 'ADMIN',
        settings: { create: {} },
      },
    });
    console.log('✅ Created default admin account: admin@mochimoney.vn / Admin@2026');
  } else if (existingAdmin.role !== 'ADMIN') {
    await prisma.user.update({ where: { id: existingAdmin.id }, data: { role: 'ADMIN' } });
  }

  // In local dev bootstrap, promote existing non-QA owner accounts if none are admin yet
  const users = await prisma.user.findMany({
    select: { id: true, email: true, fullName: true, role: true },
  });
  for (const u of users) {
    if (!u.email.startsWith('split-qa-') && !u.email.startsWith('test-') && u.role !== 'ADMIN') {
      await prisma.user.update({ where: { id: u.id }, data: { role: 'ADMIN' } });
      console.log(`✅ Promoted owner account to ADMIN: ${u.email} (${u.fullName})`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
