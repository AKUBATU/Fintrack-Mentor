import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';

type FinancialPrivacyContextValue = {
  hidden: boolean;
  toggle: () => void;
  amount: (formattedValue: string, currency?: string) => string;
  percentage: (formattedValue: string) => string;
  text: (value: string) => string;
};

const FinancialPrivacyContext = createContext<FinancialPrivacyContextValue | null>(null);

const storageKey = (userId?: number | string) => `fintrack-financial-privacy:${userId ?? 'guest'}`;

export function FinancialPrivacyProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(storageKey(user?.id)) === 'hidden'; }
    catch { return false; }
  });

  useLayoutEffect(() => {
    try { setHidden(localStorage.getItem(storageKey(user?.id)) === 'hidden'); }
    catch { setHidden(false); }
  }, [user?.id]);

  const toggle = useCallback(() => {
    setHidden((current) => {
      const next = !current;
      try { localStorage.setItem(storageKey(user?.id), next ? 'hidden' : 'visible'); }
      catch { /* Privacy mode remains active for the current session. */ }
      return next;
    });
  }, [user?.id]);

  const amount = useCallback((formattedValue: string, currency = 'IDR') => {
    if (!hidden) return formattedValue;
    const trimmed = formattedValue.trim();
    const sign = trimmed.startsWith('-') ? '-' : trimmed.startsWith('+') ? '+' : '';
    return `${sign}${currency === 'IDR' ? 'Rp' : currency} ••••••`;
  }, [hidden]);

  const percentage = useCallback((formattedValue: string) => hidden ? '••••%' : formattedValue, [hidden]);
  const text = useCallback((value: string) => {
    if (!hidden) return value;
    return value
      .replace(/\b(Rp|IDR|USD|EUR)\s*[+-]?[\d.,]+/gi, '$1 ••••••')
      .replace(/\$\s*[+-]?[\d.,]+/g, '$ ••••••')
      .replace(/[+-]?[\d.,]+\s*%/g, '••••%');
  }, [hidden]);
  const contextValue = useMemo(() => ({ hidden, toggle, amount, percentage, text }), [amount, hidden, percentage, text, toggle]);

  return <FinancialPrivacyContext.Provider value={contextValue}>{children}</FinancialPrivacyContext.Provider>;
}

export function useFinancialPrivacy() {
  const context = useContext(FinancialPrivacyContext);
  if (!context) throw new Error('useFinancialPrivacy must be used inside FinancialPrivacyProvider');
  return context;
}
