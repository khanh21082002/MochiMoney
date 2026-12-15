import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { api, ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY } from '../services/api';
import { User } from '../types';
import { useMochiTheme } from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataVersion, setDataVersion] = useState(0);
  const { setMode, setThemePack, setActiveSkin } = useMochiTheme();

  const bumpDataVersion = useCallback(() => setDataVersion((v) => v + 1), []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await api.get('/auth/me');
      const userData: User = res.data.data;
      setUser(userData);
      if (userData.settings?.theme === 'dark' || userData.settings?.theme === 'light') {
        setMode(userData.settings.theme);
      }
      if (userData.gamification?.activeThemePack) {
        setThemePack(userData.gamification.activeThemePack as never);
      }
      if (userData.gamification?.activeSkin) {
        setActiveSkin(userData.gamification.activeSkin);
      }
      // Process any due recurring rules silently on session load
      api.post('/recurring/process-due').catch(() => {});
    } catch (err) {
      // Only clear stored session when auth truly fails (401); ignore transient 5xx/network hiccups
      if (axios.isAxiosError(err) && err.response?.status === 401) {
        localStorage.removeItem(ACCESS_TOKEN_KEY);
        localStorage.removeItem(REFRESH_TOKEN_KEY);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, [setMode, setThemePack, setActiveSkin]);

  useEffect(() => {
    refreshUser();
    const onExpired = () => {
      setUser(null);
    };
    window.addEventListener('mochi-auth-expired', onExpired);
    return () => window.removeEventListener('mochi-auth-expired', onExpired);
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password });
    const { user: u, accessToken, refreshToken } = res.data.data;
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    setUser(u);
    if (u.settings?.theme === 'dark' || u.settings?.theme === 'light') {
      setMode(u.settings.theme);
    }
    api.post('/recurring/process-due').catch(() => {});
  };

  const register = async (fullName: string, email: string, password: string) => {
    const res = await api.post('/auth/register', { fullName, email, password });
    const { user: u, accessToken, refreshToken } = res.data.data;
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    setUser(u);
  };

  const logout = async () => {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    try {
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // Ignore logout network errors
    } finally {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout, refreshUser, dataVersion, bumpDataVersion }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
