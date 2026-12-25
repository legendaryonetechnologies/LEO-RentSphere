import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Boxes,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSignature,
  LayoutDashboard,
  Menu,
  Moon,
  ReceiptIndianRupee,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  UserCircle2,
  Wrench,
  X,
} from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { ToastStack } from '../ui/Primitives';
import { useRentSphereStore } from '../../store/useRentSphereStore';
import { canPerform, ROLE_DEFINITIONS, ROLE_LIST } from '../../lib/permissions';
import { cn, formatINR, getTodayISO } from '../../lib/format';
import type { ModuleKey } from '../../types/domain';

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    module: ModuleKey;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', module: 'dashboard', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/bookings', label: 'Availability & Bookings', module: 'bookings', icon: CalendarClock },
      { to: '/agreements', label: 'Agreements & Checkout', module: 'agreements', icon: FileSignature },
      { to: '/returns', label: 'Returns & Inspection', module: 'returns', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Fleet & Care',
    items: [
      { to: '/assets', label: 'Asset Catalogue', module: 'assets', icon: Boxes },
      { to: '/maintenance', label: 'Maintenance & Stock', module: 'maintenance', icon: Wrench },
    ],
  },
  {
    label: 'Finance & Admin',
    items: [
      { to: '/invoices', label: 'Invoices & Deposits', module: 'invoices', icon: ReceiptIndianRupee },
      { to: '/reports', label: 'Report Center', module: 'reports', icon: BarChart3 },
      { to: '/settings', label: 'Settings', module: 'settings', icon: Settings },
    ],
  },
];

const ROUTE_LABELS: Record<string, string> = {
  '': 'Dashboard',
  assets: 'Asset Catalogue',
  bookings: 'Availability & Bookings',
  agreements: 'Rental Agreement & Checkout',
  returns: 'Returns & Inspection',
  maintenance: 'Maintenance & Stock',
  invoices: 'Invoices & Deposits',
  reports: 'Report Center',
  settings: 'Settings',
};

export const AppShell: React.FC = () => {
  const {
    settings,
    branches,
    assets,
    bookings,
    agreements,
    returns,
    maintenance,
    invoices,
    toasts,
    dismissToast,
    setRole,
    setBranchFilter,
    toggleTheme,
  } = useRentSphereStore();

  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    Overview: true,
    Operations: true,
    'Fleet & Care': true,
    'Finance & Admin': true,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const todayISO = getTodayISO();
  const activeRoleDef = ROLE_DEFINITIONS[settings.activeRole];

  const notifications = useMemo(() => {
    const list: Array<{ id: string; title: string; detail: string; to: string; tone: 'danger' | 'amber' | 'info' }> = [];
    const overdue = bookings.filter((b) => !b.archived && b.stage === 'Checked Out' && b.returnDate < todayISO);
    if (overdue.length > 0) {
      list.push({
        id: 'n-overdue',
        title: `${overdue.length} Overdue Return${overdue.length > 1 ? 's' : ''}`,
        detail: `${overdue.map((b) => b.referenceId).slice(0, 3).join(', ')} past scheduled date`,
        to: '/bookings?filter=overdue',
        tone: 'danger',
      });
    }
    const pendingInspections = returns.filter((r) => !r.archived && r.status === 'Pending Review');
    if (pendingInspections.length > 0) {
      list.push({
        id: 'n-ret',
        title: `${pendingInspections.length} Inspection${pendingInspections.length > 1 ? 's' : ''} Pending Review`,
        detail: 'Manual review required before final billing',
        to: '/returns',
        tone: 'amber',
      });
    }
    const activeHolds = maintenance.filter(
      (m) => !m.archived && m.blocksAvailability && m.status !== 'Completed' && m.status !== 'Cancelled'
    );
    if (activeHolds.length > 0) {
      list.push({
        id: 'n-mnt',
        title: `${activeHolds.length} Maintenance Hold${activeHolds.length > 1 ? 's' : ''}`,
        detail: 'Assets blocked from new overlapping bookings',
        to: '/maintenance',
        tone: 'amber',
      });
    }
    const pendingRefunds = invoices.filter(
      (i) => !i.archived && i.status !== 'Voided' && (i.refundStatus === 'Pending' || i.refundStatus === 'Approved') && i.refundAmount > 0
    );
    if (pendingRefunds.length > 0) {
      const total = pendingRefunds.reduce((s, i) => s + i.refundAmount, 0);
      list.push({
        id: 'n-ref',
        title: `${pendingRefunds.length} Deposit Refund${pendingRefunds.length > 1 ? 's' : ''} Open`,
        detail: `${formatINR(total, settings.currencySymbol)} refundable balance tracked`,
        to: '/invoices',
        tone: 'info',
      });
    }
    return list;
  }, [bookings, returns, maintenance, invoices, todayISO, settings.currencySymbol]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ id: string; type: string; title: string; subtitle: string; to: string }> = [];

    assets
      .filter((a) => !a.archived && (a.name.toLowerCase().includes(q) || a.referenceId.toLowerCase().includes(q) || a.assetCode.toLowerCase().includes(q) || a.serial.toLowerCase().includes(q)))
      .slice(0, 4)
      .forEach((a) =>
        results.push({ id: a.id, type: 'Asset', title: a.name, subtitle: `${a.referenceId} · ${a.assetCode}`, to: '/assets' })
      );

    bookings
      .filter((b) => !b.archived && (b.referenceId.toLowerCase().includes(q) || b.customerNameSnapshot.toLowerCase().includes(q) || b.purpose.toLowerCase().includes(q)))
      .slice(0, 4)
      .forEach((b) =>
        results.push({ id: b.id, type: 'Booking', title: b.referenceId, subtitle: `${b.customerNameSnapshot} · ${b.stage}`, to: '/bookings' })
      );

    agreements
      .filter((a) => !a.archived && a.referenceId.toLowerCase().includes(q))
      .slice(0, 2)
      .forEach((a) =>
        results.push({ id: a.id, type: 'Agreement', title: a.referenceId, subtitle: a.status, to: '/agreements' })
      );

    invoices
      .filter((i) => !i.archived && (i.referenceId.toLowerCase().includes(q) || i.customerNameSnapshot.toLowerCase().includes(q)))
      .slice(0, 3)
      .forEach((i) =>
        results.push({ id: i.id, type: 'Invoice', title: i.referenceId, subtitle: `${i.customerNameSnapshot} · ${i.status}`, to: '/invoices' })
      );

    return results;
  }, [searchQuery, assets, bookings, agreements, invoices]);

  const pathSegment = location.pathname.split('/')[1] || '';
  const breadcrumbLabel = ROUTE_LABELS[pathSegment] || 'Workspace';

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[var(--bg-sidebar)] text-[var(--text-sidebar)] select-none">
      {/* Brand header */}
      <div className={cn('flex items-center gap-2.5 px-4 h-16 border-b border-white/10 shrink-0', collapsed && !isMobile && 'justify-center px-2')}>
        <BrandLogo compact={collapsed && !isMobile} invert />
        {(!collapsed || isMobile) && (
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-sm tracking-tight text-white truncate">
              LEO RentSphere
            </div>
            <div className="text-[10px] text-[var(--text-sidebar-muted)] truncate">
              Equipment Rental OS
            </div>
          </div>
        )}
        {isMobile && (
          <button
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-white/70 hover:bg-white/10 cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) =>
            canPerform(settings.activeRole, item.module, 'view')
          );
          if (!visibleItems.length) return null;
          const isOpen = openGroups[group.label] ?? true;

          return (
            <div key={group.label}>
              {(!collapsed || isMobile) && (
                <button
                  onClick={() =>
                    setOpenGroups((prev) => ({ ...prev, [group.label]: !isOpen }))
                  }
                  className="w-full flex items-center justify-between px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-sidebar-muted)] hover:text-white cursor-pointer"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn('w-3 h-3 transition-transform', !isOpen && '-rotate-90')}
                  />
                </button>
              )}
              {(isOpen || (collapsed && !isMobile)) && (
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => isMobile && setMobileOpen(false)}
                        title={collapsed && !isMobile ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
                            collapsed && !isMobile && 'justify-center px-2',
                            isActive
                              ? 'bg-[var(--bg-sidebar-active)] text-white shadow-xs ring-1 ring-white/10'
                              : 'text-[var(--text-sidebar)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white'
                          )
                        }
                      >
                        <Icon className="w-4 h-4 shrink-0 text-amber-400/90" />
                        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Subtle branding & collapse */}
      <div className="p-3 border-t border-white/10 shrink-0 space-y-2">
        {(!collapsed || isMobile) && (
          <div className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-2 text-[10px] text-[var(--text-sidebar-muted)]">
            <div className="font-semibold text-white/90">Demo Mode Active</div>
            <div>Local browser storage only</div>
            <div className="mt-1 pt-1 border-t border-white/10 text-[var(--text-sidebar-muted)]">
              Powered by <span className="text-amber-300 font-medium">Legendary One</span>
            </div>
          </div>
        )}
        {!isMobile && (
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs text-[var(--text-sidebar-muted)] hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            {!collapsed && <span>Collapse</span>}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-full bg-[var(--bg-app)] text-[var(--text-primary)] overflow-hidden">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 transition-[width] duration-200 border-r border-[var(--border-subtle)] no-print',
          collapsed ? 'w-[68px]' : 'w-60'
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/60 no-print"
          onClick={() => setMobileOpen(false)}
        >
          <aside className="w-64 max-w-[82vw] h-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top App Header */}
        <header className="h-16 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-4 lg:px-6 flex items-center justify-between gap-3 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--text-secondary)] whitespace-nowrap">
              <Link to="/" className="hover:text-[var(--accent-primary)] font-medium">
                LEO RentSphere
              </Link>
              <span className="text-[var(--text-muted)]">/</span>
              <span className="font-semibold text-[var(--text-primary)]">{breadcrumbLabel}</span>
            </div>
          </div>

          {/* Global actionable search */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search assets, bookings, agreements, invoices..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 focus:bg-[var(--bg-surface)]"
            />
            {searchFocused && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-overlay)] z-40 max-h-72 overflow-y-auto p-1.5">
                {searchResults.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                    No matching records for “{searchQuery}”.
                  </div>
                ) : (
                  searchResults.map((r) => (
                    <button
                      key={`${r.type}-${r.id}`}
                      onMouseDown={() => {
                        navigate(r.to);
                        setSearchQuery('');
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-surface-hover)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{r.title}</div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{r.subtitle}</div>
                      </div>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-primary)] shrink-0">
                        {r.type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Branch filter */}
            <select
              aria-label="Filter active branch"
              value={settings.activeBranchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="hidden xl:block text-xs rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.city}
                </option>
              ))}
            </select>

            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowNotifications((v) => !v);
                  setShowProfileMenu(false);
                }}
                className="relative p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-[var(--bg-surface)]" />
                )}
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-overlay)] z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                    <span className="text-xs font-bold">Operational Alerts</span>
                    <span className="text-[10px] text-[var(--text-muted)]">{notifications.length} active</span>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)] max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[var(--text-muted)]">
                        All clear — no pending operational alerts.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setShowNotifications(false);
                            navigate(n.to);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-[var(--bg-surface-hover)] flex items-start gap-2.5 cursor-pointer"
                        >
                          <ShieldAlert
                            className={cn(
                              'w-4 h-4 mt-0.5 shrink-0',
                              n.tone === 'danger' ? 'text-rose-500' : n.tone === 'amber' ? 'text-amber-500' : 'text-sky-500'
                            )}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-primary)]">{n.title}</div>
                            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{n.detail}</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile & Role Switcher */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowProfileMenu((v) => !v);
                  setShowNotifications(false);
                }}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                aria-label="User profile and role switcher"
              >
                <UserCircle2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{activeRoleDef.label}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">Demo Session</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] hidden sm:block" />
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 mt-2 w-72 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-overlay)] z-40 p-2">
                  <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] mb-1.5">
                    <div className="text-xs font-bold text-[var(--text-primary)]">Switch Demo Role</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Frontend visibility controls only (not production security).
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    {ROLE_LIST.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => {
                          setRole(r.id);
                          setShowProfileMenu(false);
                        }}
                        className={cn(
                          'w-full text-left px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors',
                          settings.activeRole === r.id
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold'
                            : 'hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                        )}
                      >
                        <div>{r.label}</div>
                        <div className="text-[10px] text-[var(--text-muted)] font-normal mt-0.5">
                          {r.description}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="max-w-[1440px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
