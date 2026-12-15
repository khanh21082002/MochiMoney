import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ThemeProvider as MuiThemeProvider, CssBaseline } from '@mui/material';
import { buildMochiTheme } from '../theme/mochiTheme';

export type MochiThemePack =
  | 'default'
  | 'matcha-latte'
  | 'sakura-blossom'
  | 'lavender-dream'
  | 'peach-sunset';

interface ThemeContextValue {
  mode: 'light' | 'dark';
  toggleTheme: () => void;
  setMode: (mode: 'light' | 'dark') => void;
  themePack: MochiThemePack;
  setThemePack: (pack: MochiThemePack) => void;
  activeSkin: string;
  setActiveSkin: (skin: string) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const MochiThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('mochi_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [themePack, setThemePackState] = useState<MochiThemePack>(() => {
    const saved = localStorage.getItem('mochi_theme_pack') as MochiThemePack | null;
    return saved || 'default';
  });

  const [activeSkin, setActiveSkinState] = useState<string>(() => {
    return localStorage.getItem('mochi_active_skin') || 'classic';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', mode);
    localStorage.setItem('mochi_theme', mode);
  }, [mode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme-pack', themePack);
    localStorage.setItem('mochi_theme_pack', themePack);
  }, [themePack]);

  useEffect(() => {
    localStorage.setItem('mochi_active_skin', activeSkin);
  }, [activeSkin]);

  const setMode = useCallback((next: 'light' | 'dark') => setModeState(next), []);
  const toggleTheme = useCallback(
    () => setModeState((prev) => (prev === 'light' ? 'dark' : 'light')),
    []
  );
  const setThemePack = useCallback((pack: MochiThemePack) => setThemePackState(pack), []);
  const setActiveSkin = useCallback((skin: string) => setActiveSkinState(skin), []);

  const muiTheme = useMemo(() => buildMochiTheme(mode), [mode]);

  const value = useMemo(
    () => ({ mode, toggleTheme, setMode, themePack, setThemePack, activeSkin, setActiveSkin }),
    [mode, toggleTheme, setMode, themePack, setThemePack, activeSkin, setActiveSkin]
  );

  return (
    <ThemeContext.Provider value={value}>
      <MuiThemeProvider theme={muiTheme}>
        <CssBaseline />
        {children}
      </MuiThemeProvider>
    </ThemeContext.Provider>
  );
};

export function useMochiTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useMochiTheme must be used inside MochiThemeProvider');
  return ctx;
}
