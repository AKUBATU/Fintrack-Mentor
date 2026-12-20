import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

// Keep the override across client-side navigation, but reset it on reload.
let manualTheme: boolean | null = null;

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [darkMode, setDarkMode] = useState(() => document.documentElement.classList.contains('dark'));
  const [usesManualTheme, setUsesManualTheme] = useState(manualTheme !== null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (usesManualTheme) return;

    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
    const followSystemTheme = (event: MediaQueryListEvent) => setDarkMode(event.matches);

    setDarkMode(systemTheme.matches);
    systemTheme.addEventListener('change', followSystemTheme);
    return () => systemTheme.removeEventListener('change', followSystemTheme);
  }, [usesManualTheme]);

  const toggleTheme = () => {
    manualTheme = !darkMode;
    setDarkMode(manualTheme);
    setUsesManualTheme(true);
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`app-icon-button theme-toggle ${className}`}
      aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
      title={darkMode ? 'Mode terang' : 'Mode gelap'}
    >
      {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
    </button>
  );
}
