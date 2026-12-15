import { prisma } from '../config/prisma';

export interface StoreCatalogItem {
  id: string;
  type: 'SKIN' | 'THEME';
  name: string;
  description: string;
  coinPrice: number;
  vndPrice: number;
  previewColor: string;
  accentColor: string;
  badge?: string;
}

export const STORE_CATALOG: StoreCatalogItem[] = [
  // Skins
  {
    id: 'classic',
    type: 'SKIN',
    name: 'Mochi Nguyên Bản',
    description: 'Bé Mochi bánh dày kem sữa với mầm xanh dịu dàng.',
    coinPrice: 0,
    vndPrice: 0,
    previewColor: '#FFFDFB',
    accentColor: '#F7A8B8',
    badge: 'Mặc định',
  },
  {
    id: 'matcha',
    type: 'SKIN',
    name: 'Mochi Matcha',
    description: 'Mochi trà xanh Uji Nhật Bản phủ bột matcha thơm mát.',
    coinPrice: 120,
    vndPrice: 19000,
    previewColor: '#E5F7E8',
    accentColor: '#66BB6A',
    badge: 'Bán chạy',
  },
  {
    id: 'sakura',
    type: 'SKIN',
    name: 'Mochi Sakura',
    description: 'Mochi hồng phấn mùa hoa anh đào kèm nơ ruy băng xinh xắn.',
    coinPrice: 150,
    vndPrice: 25000,
    previewColor: '#FFEBF2',
    accentColor: '#F06292',
    badge: 'Dễ thương',
  },
  {
    id: 'tet',
    type: 'SKIN',
    name: 'Mochi Tết May Mắn',
    description: 'Đội khăn đóng đỏ vàng, ôm bao lì xì cầu tài lộc cả năm!',
    coinPrice: 200,
    vndPrice: 29000,
    previewColor: '#FFF0EC',
    accentColor: '#EF5350',
    badge: 'Giới hạn',
  },
  {
    id: 'noel',
    type: 'SKIN',
    name: 'Mochi Noel Ấm Áp',
    description: 'Đội mũ ông già Noel & quàng khăn đỏ mùa đông cực cozy.',
    coinPrice: 200,
    vndPrice: 29000,
    previewColor: '#F2FAFF',
    accentColor: '#E53935',
    badge: 'Mùa lễ hội',
  },
  {
    id: 'astronaut',
    type: 'SKIN',
    name: 'Mochi Phi Hành Gia',
    description: 'Mũ kính vũ trụ đưa mục tiêu tài chính bay thẳng lên mặt trăng!',
    coinPrice: 280,
    vndPrice: 39000,
    previewColor: '#EFE9FE',
    accentColor: '#7C4DFF',
    badge: 'VIP',
  },

  // Theme Packs
  {
    id: 'default',
    type: 'THEME',
    name: 'Kem Hồng Pastel',
    description: 'Tông kem sữa, hồng phấn và tím lavender dịu mắt nguyên bản.',
    coinPrice: 0,
    vndPrice: 0,
    previewColor: '#FFF9F5',
    accentColor: '#F28BA8',
    badge: 'Mặc định',
  },
  {
    id: 'matcha-latte',
    type: 'THEME',
    name: 'Matcha Latte',
    description: 'Xanh trà matcha nhẹ nhàng pha kem sữa, cực dịu khi dùng lâu.',
    coinPrice: 140,
    vndPrice: 25000,
    previewColor: '#F3FAF4',
    accentColor: '#52B788',
    badge: 'Yêu thích',
  },
  {
    id: 'sakura-blossom',
    type: 'THEME',
    name: 'Sakura Blossom',
    description: 'Sắc hồng anh đào tinh tế pha trắng sứ chuẩn phong cách Nhật.',
    coinPrice: 140,
    vndPrice: 25000,
    previewColor: '#FFF4F8',
    accentColor: '#EC6A96',
  },
  {
    id: 'lavender-dream',
    type: 'THEME',
    name: 'Lavender Dream',
    description: 'Tím oải hương mộng mơ phối xanh mây thanh lịch, hiện đại.',
    coinPrice: 180,
    vndPrice: 29000,
    previewColor: '#F6F3FF',
    accentColor: '#8B6FE8',
    badge: 'Cao cấp',
  },
  {
    id: 'peach-sunset',
    type: 'THEME',
    name: 'Peach Sunset',
    description: 'Cam đào hoàng hôn ấm áp pha kem vani tạo cảm giác thư giãn.',
    coinPrice: 180,
    vndPrice: 29000,
    previewColor: '#FFF7F0',
    accentColor: '#F28F5E',
  },
];

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export async function getOrCreateGamification(userId: string) {
  let g = await prisma.userGamification.findUnique({ where: { userId } });
  if (!g) {
    g = await prisma.userGamification.create({
      data: {
        userId,
        coins: 50,
        currentStreak: 0,
        longestStreak: 0,
        activeSkin: 'classic',
        activeThemePack: 'default',
      },
    });
  }

  const ownedRows = await prisma.userStoreItem.findMany({ where: { userId } });
  const ownedIds = new Set<string>(['classic', 'default', ...ownedRows.map((r) => r.itemId)]);

  const today = startOfLocalDay(new Date());
  const checkedInToday = Boolean(
    g.lastCheckInDate && startOfLocalDay(g.lastCheckInDate).getTime() === today.getTime()
  );

  return {
    coins: g.coins,
    currentStreak: g.currentStreak,
    longestStreak: g.longestStreak,
    lastCheckInDate: g.lastCheckInDate,
    checkedInToday,
    activeSkin: g.activeSkin,
    activeThemePack: g.activeThemePack,
    ownedItemIds: Array.from(ownedIds),
  };
}

export async function awardActivityAndStreak(
  userId: string,
  baseCoins: number,
  isExplicitCheckIn = false
): Promise<{
  coinsAdded: number;
  streakUpdated: boolean;
  currentStreak: number;
  totalCoins: number;
  alreadyCheckedIn: boolean;
}> {
  const existing = await prisma.userGamification.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      coins: 50,
      currentStreak: 0,
      longestStreak: 0,
      activeSkin: 'classic',
      activeThemePack: 'default',
    },
  });

  const now = new Date();
  const today = startOfLocalDay(now);
  const lastDay = existing.lastCheckInDate ? startOfLocalDay(existing.lastCheckInDate) : null;
  const diffDays = lastDay
    ? Math.round((today.getTime() - lastDay.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  if (isExplicitCheckIn && diffDays === 0) {
    return {
      coinsAdded: 0,
      streakUpdated: false,
      currentStreak: existing.currentStreak,
      totalCoins: existing.coins,
      alreadyCheckedIn: true,
    };
  }

  let nextStreak = existing.currentStreak;
  let streakUpdated = false;
  let bonusCoins = 0;

  if (diffDays === null || diffDays > 1) {
    nextStreak = 1;
    streakUpdated = true;
  } else if (diffDays === 1) {
    nextStreak = existing.currentStreak + 1;
    streakUpdated = true;
    if (nextStreak % 7 === 0) bonusCoins = 50; // 7-day milestone bonus!
  }

  const coinsAdded = baseCoins + bonusCoins;
  const longestStreak = Math.max(existing.longestStreak, nextStreak);

  const updated = await prisma.userGamification.update({
    where: { userId },
    data: {
      coins: { increment: coinsAdded },
      currentStreak: nextStreak,
      longestStreak,
      lastCheckInDate: now,
    },
  });

  return {
    coinsAdded,
    streakUpdated,
    currentStreak: updated.currentStreak,
    totalCoins: updated.coins,
    alreadyCheckedIn: false,
  };
}
