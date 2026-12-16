import { useCallback, useEffect, useState } from 'react';
import { AboutPage } from './components/AboutPage';
import { AdminPortal } from './components/AdminPortal';
import { AppBottomNav } from './components/AppBottomNav';
import { BlogPage } from './components/BlogPage';
import { CategoryPage } from './components/CategoryPage';
import { ConsultantPortal } from './components/ConsultantPortal';
import { ContactPage } from './components/ContactPage';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { LandingPage } from './components/LandingPage';
import { PropertyDetailPage } from './components/PropertyDetailPage';
import { ToastNotification, type ToastData } from './components/ToastNotification';
import type { AuthUser, PropertyCategory, PropertyItem } from './types';
import { apiFetch } from './utils/format';

function normalizePath(rawPath: string): string {
  const clean = rawPath.split('?')[0].replace(/\/+$/, '');
  return clean || '/';
}

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizePath(window.location.pathname),
  );
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [loadingProperties, setLoadingProperties] = useState(true);

  // In-memory session state (secure SPA Bearer token)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);

  // Global toast notification & portal quick actions
  const [toast, setToast] = useState<ToastData | null>(null);
  const [quickActionSignal, setQuickActionSignal] = useState<{
    action: string;
    seq: number;
  } | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return window.localStorage.getItem('sepanta-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('sepanta-theme', theme);
    } catch {
      // Ignore storage failures in restricted contexts
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#141A1C' : '#009F9B');
    }
  }, [theme]);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const notify = useCallback((title: string, description?: string) => {
    const id = Date.now();
    setToast({ id, title, description });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigate = useCallback((targetPath: string) => {
    const normalized = normalizePath(targetPath);
    if (normalized !== normalizePath(window.location.pathname)) {
      window.history.pushState({}, '', normalized);
    }
    setCurrentPath(normalized);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadPublicProperties = useCallback(async () => {
    setLoadingProperties(true);
    try {
      const res = await apiFetch<{ properties: PropertyItem[] }>('/api/properties');
      setProperties(res.properties);
    } catch {
      // Keep previous list if offline
    } finally {
      setLoadingProperties(false);
    }
  }, []);

  useEffect(() => {
    loadPublicProperties();
  }, [loadPublicProperties]);

  const handleAuthSuccess = (user: AuthUser, newToken: string) => {
    setAuthUser(user);
    setToken(newToken);
  };

  const handleLogout = () => {
    setAuthUser(null);
    setToken(null);
  };

  const renderPage = () => {
    if (currentPath === '/about') {
      return (
        <AboutPage
          totalApprovedCount={properties.length}
          onNavigate={navigate}
        />
      );
    }

    if (currentPath === '/contact') {
      return <ContactPage onNavigate={navigate} onNotify={notify} />;
    }

    if (currentPath === '/blog') {
      return <BlogPage onNavigate={navigate} />;
    }

    if (currentPath.startsWith('/blog/')) {
      const slug = decodeURIComponent(currentPath.replace('/blog/', '').trim());
      return <BlogPage selectedSlug={slug} onNavigate={navigate} />;
    }

    if (currentPath === '/consultant') {
      return (
        <ConsultantPortal
          authUser={authUser}
          token={token}
          quickActionSignal={quickActionSignal}
          onAuthSuccess={handleAuthSuccess}
          onLogout={handleLogout}
          onNavigate={navigate}
          onPublicDataChanged={loadPublicProperties}
        />
      );
    }

    if (currentPath === '/admin') {
      return (
        <AdminPortal
          authUser={authUser}
          token={token}
          quickActionSignal={quickActionSignal}
          onAuthSuccess={handleAuthSuccess}
          onLogout={handleLogout}
          onNavigate={navigate}
          onPublicDataChanged={loadPublicProperties}
        />
      );
    }

    if (currentPath.startsWith('/property/')) {
      const id = currentPath.replace('/property/', '').trim();
      return (
        <PropertyDetailPage
          propertyId={id}
          onNavigate={navigate}
          onNotify={notify}
        />
      );
    }

    const categoryRoutes: Record<string, PropertyCategory> = {
      '/sale': 'sale',
      '/rent': 'rent',
      '/land': 'land',
      '/other': 'other',
    };

    if (currentPath in categoryRoutes) {
      return (
        <CategoryPage
          category={categoryRoutes[currentPath]}
          properties={properties}
          loading={loadingProperties}
          onSelectProperty={(id) => navigate(`/property/${id}`)}
          onNavigate={navigate}
        />
      );
    }

    return (
      <LandingPage
        properties={properties}
        loading={loadingProperties}
        onNavigate={navigate}
        onSelectProperty={(id) => navigate(`/property/${id}`)}
        onNotify={notify}
      />
    );
  };

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-white text-[#454545]">
      {gmpQuotaExceeded && (
        <div
          dir="ltr"
          className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <Header
        currentPath={currentPath}
        onNavigate={navigate}
        authUser={authUser}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />
      <ToastNotification toast={toast} onDismiss={() => setToast(null)} />
      <main className="flex-1">{renderPage()}</main>
      <Footer onNavigate={navigate} />
      <AppBottomNav
        currentPath={currentPath}
        authUser={authUser}
        onNavigate={navigate}
        onQuickAction={(action) =>
          setQuickActionSignal((prev) => ({ action, seq: (prev?.seq ?? 0) + 1 }))
        }
      />
    </div>
  );
}
