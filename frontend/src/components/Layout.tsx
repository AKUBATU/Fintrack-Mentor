import { Outlet, Link, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Wallet, 
  TrendingUp, 
  MessageSquare, 
  UserRound,
  Info,
  LogOut,
  Menu,
  X,
  CirclePlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useEffect, useState } from 'react';
import ThemeToggle from './ThemeToggle';
import LanguageSelect from './LanguageSelect';
import { useLanguage } from '../contexts/LanguageContext';

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { locale, t } = useLanguage();

  useEffect(() => { setSidebarOpen(false); }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [sidebarOpen]);

  const navigation = [
    { name: t('nav.dashboard'), href: '/dashboard', icon: LayoutDashboard },
    { name: t('nav.finance'), href: '/expenses', icon: Wallet },
    { name: t('nav.portfolio'), href: '/portfolio', icon: TrendingUp },
    { name: t('nav.chat'), href: '/chat', icon: MessageSquare },
    { name: t('nav.profile'), href: '/settings', icon: UserRound },
    { name: t('nav.about'), href: '/about', icon: Info },
  ];

  const isActive = (path: string) => location.pathname === path;
  const mobileNavigation = [
    navigation[0],
    navigation[1],
    { name: t('nav.addTransaction'), href: '/expenses?add=1', icon: CirclePlus, action: true },
    navigation[2],
    navigation[3],
  ];

  return (
    <div className="app-shell min-h-screen bg-gray-50">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="app-sidebar-backdrop fixed inset-0 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`
        app-sidebar fixed top-0 left-0 h-full w-64 max-w-[calc(100vw-3rem)] bg-white border-r border-gray-200 z-50
        transform transition-transform duration-300 ease-in-out
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        lg:translate-x-0
      `}>
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="app-brand flex items-center justify-between px-6 py-5 border-b border-gray-200">
            <div className="flex items-center gap-3">
              <img src="/fintrack-mark.svg" alt="" className="app-brand-mark" />
              <div>
                <h1 className="text-lg font-bold text-gray-900">FinTrack</h1>
                <p className="text-xs text-gray-500">{t('layout.tagline')}</p>
              </div>
            </div>
            <button 
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden"
              aria-label={t('layout.closeMenu')}
            >
              <X className="w-6 h-6 text-gray-600" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="app-navigation flex-1 px-4 py-6 space-y-1 overflow-y-auto">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`
                    app-nav-link flex items-center px-4 py-3 rounded-lg transition-colors
                    ${active 
                      ? 'app-nav-active bg-blue-50 text-blue-600 font-medium'
                      : 'text-gray-700 hover:bg-gray-100'
                    }
                  `}
                >
                  <Icon className="w-5 h-5 mr-3" />
                  {item.name}
                </Link>
              );
            })}
          </nav>

          {/* User info & logout */}
          <div className="app-user-panel p-4 border-t border-gray-200">
            <div className="flex items-center mb-3">
              <div className="app-user-avatar w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white font-semibold">
                {user?.name?.[0]?.toUpperCase() || 'U'}
              </div>
              <div className="ml-3 flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{user?.name}</p>
                <p className="text-xs text-gray-500 truncate" title={user?.email}>{user?.email}</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="w-full flex items-center justify-center px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors"
            >
              <LogOut className="w-4 h-4 mr-2" />
              {t('common.logout')}
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="app-content lg:pl-64">
        {/* Top bar */}
        <header className="app-topbar bg-white border-b border-gray-200 sticky top-0 z-30">
          <div className="app-topbar-inner flex items-center justify-between px-6 py-4">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden shrink-0"
              aria-label={t('layout.openMenu')}
            >
              <Menu className="w-6 h-6 text-gray-600" />
            </button>
            <div className="flex-1 min-w-0 lg:flex-none ml-3">
              <h2 className="text-lg font-semibold text-gray-900 truncate">
                {navigation.find(item => isActive(item.href))?.name || 'FinTrack Mentor'}
              </h2>
              <p className="app-topbar-subtitle text-xs text-gray-500">{t('layout.subtitle')}</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="app-topbar-meta">
                <div className="app-date-pill">{new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}</div>
              </div>
              <LanguageSelect compact />
              <ThemeToggle />
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="app-main p-6">
          <Outlet />
        </main>
      </div>

      <nav className="app-mobile-navigation" aria-label={t('layout.mobileNavigation')}>
        {mobileNavigation.map((item) => {
          const Icon = item.icon;
          const active = !('action' in item) && isActive(item.href);
          return (
            <Link
              key={item.href}
              to={item.href}
              className={`app-mobile-nav-link ${active ? 'is-active' : ''} ${'action' in item ? 'is-action' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon aria-hidden="true" />
              <span>{item.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
