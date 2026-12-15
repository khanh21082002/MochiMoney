import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

export function isNativeMobileApp(): boolean {
  return Capacitor.isNativePlatform();
}

export async function initNativeMobile(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await StatusBar.setStyle({ style: Style.Light });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#FFF9F5' });
    }
  } catch {
    // Ignore on platforms where StatusBar plugin is unavailable
  }

  try {
    await SplashScreen.hide();
  } catch {
    // Ignore
  }

  // Handle Android hardware back button gracefully
  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack && window.location.pathname !== '/dashboard' && window.location.pathname !== '/') {
      window.history.back();
    } else {
      CapApp.exitApp();
    }
  });
}
