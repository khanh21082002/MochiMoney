import React from 'react';
import {
  Utensils,
  ShoppingBag,
  Car,
  Home,
  Receipt,
  Gamepad2,
  HeartPulse,
  GraduationCap,
  Plane,
  Sparkles,
  Users,
  CircleEllipsis,
  Banknote,
  Gift,
  Store,
  TrendingUp,
  Briefcase,
  Wallet,
  Landmark,
  Smartphone,
  CreditCard,
  PiggyBank,
  Laptop,
  ShieldCheck,
  Tag,
  Coffee,
  Music,
  BookOpen,
  Heart,
  Star,
  Bike,
  LucideIcon,
} from 'lucide-react';

export const ICON_MAP: Record<string, LucideIcon> = {
  utensils: Utensils,
  'shopping-bag': ShoppingBag,
  car: Car,
  home: Home,
  receipt: Receipt,
  'gamepad-2': Gamepad2,
  'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap,
  plane: Plane,
  sparkles: Sparkles,
  users: Users,
  'circle-ellipsis': CircleEllipsis,
  banknote: Banknote,
  gift: Gift,
  store: Store,
  'trending-up': TrendingUp,
  briefcase: Briefcase,
  wallet: Wallet,
  landmark: Landmark,
  smartphone: Smartphone,
  'credit-card': CreditCard,
  'piggy-bank': PiggyBank,
  laptop: Laptop,
  'shield-check': ShieldCheck,
  tag: Tag,
  coffee: Coffee,
  music: Music,
  'book-open': BookOpen,
  heart: Heart,
  star: Star,
  bike: Bike,
};

export const ICON_NAMES = Object.keys(ICON_MAP);

export const CategoryIcon: React.FC<{
  name?: string | null;
  size?: number;
  color?: string;
}> = ({ name, size = 18, color }) => {
  const Icon = (name && ICON_MAP[name]) || Tag;
  return <Icon size={size} color={color} strokeWidth={2.2} />;
};
