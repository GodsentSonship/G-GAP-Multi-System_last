import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, type PublicSiteData, type SafeUser, type WorkspaceData } from '../lib/api';
import type { Business } from '../types/ggap';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  path: string;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
  user: SafeUser | null;
  authLoading: boolean;
  publicSite: PublicSiteData | null;
  workspace: WorkspaceData | null;
  workspaceLoading: boolean;
  activeBusinessId: string;
  setActiveBusinessId: (id: string) => void;
  activeBusiness: Business | null;
  isAdmin: boolean;
  canCreateBusiness: boolean;
  dark: boolean;
  toggleDark: () => void;
  refreshTick: number;
  loginSessionTick: number;
  refreshApp: () => Promise<void>;
  refreshPublic: () => Promise<void>;
  refreshWorkspace: (opts?: { silent?: boolean }) => Promise<void>;
  setAuthUser: (u: SafeUser | null) => void;
  signOut: () => Promise<void>;
  toast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [user, setUser] = useState<SafeUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [publicSite, setPublicSite] = useState<PublicSiteData | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [activeBusinessId, setActiveBusinessIdState] = useState<string>(() => {
    try {
      return localStorage.getItem('ggap_active_business') || '';
    } catch {
      return '';
    }
  });
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ggap_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loginSessionTick, setLoginSessionTick] = useState(0);
  const workspaceInFlightRef = useRef<Promise<void> | null>(null);
  const workspacePendingSilentRef = useRef(false);
  const sseRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('ggap_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [dark]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Keep browser title bar favicon, iOS/Android home-screen icon, and desktop shortcut manifest synced with Global Settings
  const globalSettings = workspace?.settings || publicSite?.settings;
  const globalLogoUrl = globalSettings?.logoUrl || '';
  const globalLogoVer = globalSettings?.logoUpdatedAt || (globalLogoUrl ? 'custom' : 'default');
  const globalGroupName = globalSettings?.groupName || "G'GAP Multi-System";

  useEffect(() => {
    const setLink = (rel: string, href: string, extra?: Record<string, string>) => {
      let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
      if (!el) {
        el = document.createElement('link');
        el.rel = rel;
        document.head.appendChild(el);
      }
      el.href = href;
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          el.setAttribute(k, v);
        }
      }
    };

    const serverIconUrl = `/api/public/global-logo?v=${encodeURIComponent(globalLogoVer)}`;
    const tabIconHref = globalLogoUrl.startsWith('data:image/') ? globalLogoUrl : serverIconUrl;
    setLink('icon', tabIconHref);
    setLink('shortcut icon', tabIconHref);
    setLink('apple-touch-icon', serverIconUrl, { sizes: '180x180' });
    setLink('manifest', `/manifest.webmanifest?v=${encodeURIComponent(globalLogoVer)}`);

    const shortTitle =
      globalGroupName.length > 16 ? globalGroupName.split(/\s+/)[0].slice(0, 16) : globalGroupName;
    const appleTitle = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.content = shortTitle || "G'GAP";
  }, [globalLogoUrl, globalLogoVer, globalGroupName]);

  const navigate = useCallback((to: string, opts?: { replace?: boolean }) => {
    if (opts?.replace) {
      window.history.replaceState({}, '', to);
    } else {
      window.history.pushState({}, '', to);
    }
    setPath(to.split('?')[0] || '/');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const toast = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev, { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const refreshPublic = useCallback(async () => {
    try {
      const data = await api.getPublicSite();
      setPublicSite(data);
    } catch {
      // Keep previous public state if network fails
    }
  }, []);

  const refreshWorkspace = useCallback(async (opts?: { silent?: boolean }) => {
    if (workspaceInFlightRef.current) {
      if (opts?.silent) {
        workspacePendingSilentRef.current = true;
      }
      return workspaceInFlightRef.current;
    }
    if (!opts?.silent) setWorkspaceLoading(true);
    const task = (async () => {
      try {
        const data = await api.getWorkspace();
        setWorkspace(data);
        setUser(data.user);
        setActiveBusinessIdState((curr) => {
          if (curr && data.businesses.some((b) => b.id === curr)) return curr;
          const preferred =
            data.user.businessId && data.businesses.some((b) => b.id === data.user.businessId)
              ? data.user.businessId
              : data.businesses[0]?.id || '';
          try {
            if (preferred) localStorage.setItem('ggap_active_business', preferred);
          } catch {
            // ignore
          }
          return preferred;
        });
      } catch (err) {
        if (!opts?.silent) {
          setWorkspace(null);
        }
        if ((err as Error).message.toLowerCase().includes('authentication')) {
          setUser(null);
        }
      } finally {
        if (!opts?.silent) setWorkspaceLoading(false);
        workspaceInFlightRef.current = null;
        if (workspacePendingSilentRef.current) {
          workspacePendingSilentRef.current = false;
          setTimeout(() => {
            void refreshWorkspace({ silent: true });
          }, 150);
        }
      }
    })();
    workspaceInFlightRef.current = task;
    return task;
  }, []);

  const scheduleSilentWorkspaceRefresh = useCallback(() => {
    if (sseRefreshTimerRef.current) return;
    sseRefreshTimerRef.current = setTimeout(() => {
      sseRefreshTimerRef.current = null;
      void refreshWorkspace({ silent: true });
    }, 450);
  }, [refreshWorkspace]);

  const refreshApp = useCallback(async () => {
    await Promise.all([refreshPublic(), refreshWorkspace({ silent: true })]);
    setRefreshTick((t) => t + 1);
  }, [refreshPublic, refreshWorkspace]);

  useEffect(() => {
    let active = true;
    // Start public site fetch and session check in parallel — no sequential waterfall.
    void refreshPublic();
    (async () => {
      try {
        const res = await api.getMe();
        if (!active) return;
        setUser(res.user);
        if (res.user) {
          await refreshWorkspace();
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshPublic, refreshWorkspace]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    let source: EventSource | null = null;

    (async () => {
      let url = '/api/workspace/events';
      try {
        const res = await api.getSseTicket();
        if (res?.ticket) {
          url = `/api/workspace/events?ticket=${encodeURIComponent(res.ticket)}`;
        }
      } catch {
        // Fallback to cookie-based auth when cross-site cookies are supported
      }
      if (!active) return;
      source = new EventSource(url, { withCredentials: true });
      source.addEventListener('payment:recorded', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as {
            receiptNumber?: string;
            invoiceNumber?: string;
            invoiceStatus?: string;
            amount?: number;
            source?: string;
          };
          scheduleSilentWorkspaceRefresh();
          if (data.source && data.source !== 'desk') {
            toast(
              `Online payment confirmed: ${data.receiptNumber || 'Receipt'} for ${data.invoiceNumber || 'invoice'} (${String(data.invoiceStatus || 'paid').toUpperCase()})`
            );
          }
        } catch {
          scheduleSilentWorkspaceRefresh();
        }
      });
      source.addEventListener('quotation:responded', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as {
            quoteNumber?: string;
            customerName?: string;
            decision?: 'accepted' | 'declined';
            total?: number;
            currency?: string;
          };
          scheduleSilentWorkspaceRefresh();
          if (data.decision === 'accepted') {
            toast(
              `${data.customerName || 'Customer'} accepted quotation ${data.quoteNumber || ''} (${data.currency || 'GHS'} ${Number(data.total || 0).toFixed(2)}). Convert it to an invoice now.`
            );
          } else if (data.decision === 'declined') {
            toast(`${data.customerName || 'Customer'} declined quotation ${data.quoteNumber || ''}.`, 'error');
          }
        } catch {
          scheduleSilentWorkspaceRefresh();
        }
      });
      source.addEventListener('workspace:updated', () => {
        scheduleSilentWorkspaceRefresh();
      });
    })();

    return () => {
      active = false;
      if (sseRefreshTimerRef.current) {
        clearTimeout(sseRefreshTimerRef.current);
        sseRefreshTimerRef.current = null;
      }
      source?.close();
    };
  }, [user?.id, scheduleSilentWorkspaceRefresh, toast]);

  const setActiveBusinessId = useCallback((id: string) => {
    setActiveBusinessIdState(id);
    try {
      localStorage.setItem('ggap_active_business', id);
    } catch {
      // ignore
    }
  }, []);

  const setAuthUser = useCallback(
    (u: SafeUser | null) => {
      setUser(u);
      if (u) {
        setLoginSessionTick((t) => t + 1);
        void refreshWorkspace();
      } else {
        setWorkspace(null);
      }
    },
    [refreshWorkspace]
  );

  const signOut = useCallback(async () => {
    await api.logout();
    setUser(null);
    setWorkspace(null);
    setLoginSessionTick(0);
    toast('Signed out of G’GAP Multi-System.', 'info');
    navigate('/auth', { replace: true });
  }, [navigate, toast]);

  const activeBusiness =
    workspace?.businesses.find((b) => b.id === activeBusinessId) ||
    workspace?.businesses[0] ||
    null;

  const isAdmin = user?.role === 'ceo';
  const canCreateBusiness = user?.role === 'ceo' || user?.role === 'business_manager';

  return (
    <AppContext.Provider
      value={{
        path,
        navigate,
        user,
        authLoading,
        publicSite,
        workspace,
        workspaceLoading,
        activeBusinessId,
        setActiveBusinessId,
        activeBusiness,
        isAdmin,
        canCreateBusiness,
        dark,
        toggleDark: () => setDark((d) => !d),
        refreshTick,
        loginSessionTick,
        refreshApp,
        refreshPublic,
        refreshWorkspace,
        setAuthUser,
        signOut,
        toast,
      }}
    >
      {children}
      {/* Toast Region */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg border px-4 py-3 text-sm font-medium shadow-lg transition-all ${
              t.tone === 'error'
                ? 'border-destructive/40 bg-destructive text-destructive-foreground'
                : t.tone === 'info'
                ? 'border-border bg-card text-foreground'
                : 'border-primary/30 bg-primary text-primary-foreground'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
