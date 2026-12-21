import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import * as RDialog from '@radix-ui/react-dialog';
import { Menu, PanelLeftClose, PanelLeftOpen, WifiOff, X } from 'lucide-react';
import { NAV, MOBILE_TABS } from './nav';
import { usePrefs } from '@/state/prefs';
import { useToasts } from '@/state/toast';
import { useOnline } from './hooks';
import { cx, IconButton, Loading } from '@/ui/primitives';
import { Logo } from './Logo';
import { FxLayer } from '@/fx/FxLayer';
import { LevelUp } from '@/fx/LevelUp';
import { ProgressBadge, ProgressPill } from '@/fx/ProgressBadge';

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-3 px-2 py-3">
      {NAV.map((g, i) => (
        <div key={i}>
          {g.label && !collapsed && <div className="px-2 pb-1 text-2xs font-medium text-ink-3">{g.label}</div>}
          {g.label && collapsed && <div className="mx-2 mb-2 border-t border-rule" />}
          <ul className="flex flex-col">
            {g.items.map((it) => (
              <li key={it.to}>
                <NavLink
                  to={it.to}
                  end={it.to === '/'}
                  onClick={onNavigate}
                  title={collapsed ? it.label : undefined}
                  className={({ isActive }) =>
                    cx(
                      'flex h-8 items-center gap-2.5 rounded-sm px-2 text-sm transition-colors',
                      isActive ? 'nav-active bg-surface-3 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                      collapsed && 'justify-center px-0',
                    )
                  }
                >
                  <it.icon className="h-4 w-4 shrink-0" aria-hidden strokeWidth={1.75} />
                  {!collapsed && <span className="truncate">{it.label}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed right-3 bottom-16 z-50 flex w-[min(380px,calc(100vw-24px))] flex-col gap-2 md:bottom-4" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={cx('pointer-events-auto flex items-start gap-3 rounded-sm border bg-surface px-3 py-2 text-sm shadow-lg', t.tone === 'error' ? 'border-blunder' : 'border-rule-strong')}>
          <p className="flex-1">{t.text}</p>
          {t.action && (
            <button
              type="button"
              className="font-medium text-accent hover:underline"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button type="button" aria-label="Dismiss" className="text-ink-3 hover:text-ink" onClick={() => dismiss(t.id)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Layout() {
  const collapsed = usePrefs((s) => s.prefs.sidebarCollapsed);
  const update = usePrefs((s) => s.update);
  const online = useOnline();
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  useEffect(() => setDrawer(false), [loc.pathname]);
  const flat = NAV.flatMap((g) => g.items);

  return (
    <div className="flex h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className={cx('hidden shrink-0 flex-col border-r border-rule bg-bg md:flex', collapsed ? 'w-14' : 'w-52')}>
        <div className={cx('flex h-12 items-center border-b border-rule', collapsed ? 'justify-center' : 'justify-between pr-1 pl-3')}>
          {!collapsed && (
            <NavLink to="/" className="flex items-center gap-2">
              <Logo className="h-5 w-5" />
              <span className="logo-word font-serif text-md font-semibold">ChessLab</span>
            </NavLink>
          )}
          <IconButton label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} size="sm" onClick={() => update({ sidebarCollapsed: !collapsed })}>
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NavList collapsed={collapsed} />
        </div>
        <ProgressBadge collapsed={collapsed} />
        {!online && (
          <div className={cx('flex items-center gap-2 border-t border-rule px-3 py-2 text-xs text-ink-2', collapsed && 'justify-center px-0')} title="Offline: online imports and the cloud explorer are unavailable">
            <WifiOff className="h-3.5 w-3.5" aria-hidden />
            {!collapsed && 'Offline'}
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-rule px-3 md:hidden">
          <NavLink to="/" className="flex items-center gap-2">
            <Logo className="h-5 w-5" />
            <span className="logo-word font-serif text-md font-semibold">ChessLab</span>
          </NavLink>
          <div className="flex items-center gap-1">
            <ProgressPill />
            {!online && <WifiOff className="h-4 w-4 text-ink-3" aria-label="Offline" />}
            <IconButton label="Open menu" onClick={() => setDrawer(true)}>
              <Menu className="h-5 w-5" />
            </IconButton>
          </div>
        </header>
        <main id="main" className="min-h-0 flex-1 overflow-y-auto pb-14 md:pb-0">
          <Suspense fallback={<div className="px-6"><Loading /></div>}>
            <Outlet />
          </Suspense>
        </main>
        <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 flex h-14 border-t border-rule bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
          {MOBILE_TABS.map((to) => {
            const it = flat.find((x) => x.to === to)!;
            return (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('flex flex-1 flex-col items-center justify-center gap-0.5 text-2xs', isActive ? 'text-ink' : 'text-ink-3')}>
                <it.icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                {it.label === 'Training plan' ? 'Train' : it.label}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <RDialog.Root open={drawer} onOpenChange={setDrawer}>
        <RDialog.Portal>
          <RDialog.Overlay className="fixed inset-0 z-40 bg-black/40 md:hidden" />
          <RDialog.Content className="fixed inset-y-0 right-0 z-50 w-64 overflow-y-auto border-l border-rule bg-bg md:hidden">
            <RDialog.Title className="sr-only">Navigation</RDialog.Title>
            <RDialog.Description className="sr-only">All sections of ChessLab</RDialog.Description>
            <div className="flex h-11 items-center justify-end border-b border-rule px-2">
              <IconButton label="Close menu" onClick={() => setDrawer(false)}>
                <X className="h-5 w-5" />
              </IconButton>
            </div>
            <ProgressBadge collapsed={false} />
            <NavList collapsed={false} onNavigate={() => setDrawer(false)} />
          </RDialog.Content>
        </RDialog.Portal>
      </RDialog.Root>
      <Toaster />
      <LevelUp />
      <FxLayer />
    </div>
  );
}
