import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Bot,
  Boxes,
  ChevronDown,
  FileText,
  Handshake,
  LayoutDashboard,
  Menu,
  PackageCheck,
  Radar,
  Radio,
  Route as RouteIcon,
  Search,
  Settings,
  Truck,
  X,
} from 'lucide-react';
import { cn, formatRelativeTime } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AlertSeverityBadge } from '@/components/shared/StatusBadge';
import { OperationsAssistantDrawer } from '@/components/assistant/OperationsAssistantDrawer';

const NAV_ITEMS = [
  { label: 'Overview', to: '/', icon: LayoutDashboard },
  { label: 'Shipments', to: '/shipments', icon: Truck },
  { label: 'Live Tracking', to: '/live-tracking', icon: Radar },
  { label: 'Supplier Scorecard', to: '/suppliers', icon: Handshake },
  { label: 'Smart Warehouse', to: '/inventory-predictor', icon: Boxes },
  { label: 'Route Optimizer', to: '/optimizer', icon: RouteIcon },
  { label: 'Reports', to: '/reports', icon: FileText },
  { label: 'Exceptions', to: '/exceptions', icon: AlertTriangle },
  { label: 'Settings', to: '/settings', icon: Settings },
];

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/': {
    title: 'Supply Chain Overview',
    subtitle: 'All 4 checkpoints connected — Shipments, Suppliers, Smart Warehouse & Route Optimizer',
  },
  '/shipments': {
    title: 'Deliveries & Shipments',
    subtitle: 'Create, search, update status & manage paper delivery manifests',
  },
  '/live-tracking': {
    title: 'Live Delivery Tracking',
    subtitle: 'Real-time map tracking for your selected delivery from start hub to destination',
  },
  '/suppliers': {
    title: 'The Supplier Scorecard',
    subtitle: 'Performance (how each supplier delivers) & Reliability (who to trust)',
  },
  '/inventory-predictor': {
    title: 'Smart Warehouse',
    subtitle: 'Automatic stock monitoring, shortage alerts & restock recommendations',
  },
  '/optimizer': {
    title: 'Supply Chain Optimizer',
    subtitle: 'Automatic warehouse restocking & efficient delivery route recommendations',
  },
  '/reports': {
    title: 'Operations & Receipt Reports',
    subtitle: 'Delivered replenishments awaiting confirmation, confirmed receipts & optimizer logs',
  },
  '/exceptions': {
    title: 'Exception Alerts',
    subtitle: 'Delayed, missing & high-risk deliveries needing attention',
  },
  '/settings': {
    title: 'System & Settings',
    subtitle: 'SQLite3 storage, browser Local Storage & app preferences',
  },
};

export function AppLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { alerts, alertsMeta, health, socketConnected, globalSearch, setGlobalSearch } =
    useAppState();

  const isDetailPage = location.pathname.startsWith('/shipments/');
  const pageMeta = isDetailPage
    ? {
        title: 'Shipment Details',
        subtitle: 'Full route telemetry, coordinates & tracking history',
      }
    : PAGE_TITLES[location.pathname] ?? PAGE_TITLES['/'];

  const dbConnected = Boolean(health?.database?.connected);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (location.pathname !== '/shipments') {
      navigate('/shipments');
    }
  };

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Deep Navy Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-navy-900 text-slate-100 border-r border-navy-800">
        <SidebarContent
          alertsTotal={alertsMeta.total}
          criticalCount={alertsMeta.criticalCount}
          dbConnected={dbConnected}
          socketConnected={socketConnected}
        />
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-navy-900 text-slate-100 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 hover:text-white"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent
              alertsTotal={alertsMeta.total}
              criticalCount={alertsMeta.criticalCount}
              dbConnected={dbConnected}
              socketConnected={socketConnected}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border/80 bg-card/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden shrink-0"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </Button>

            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                {pageMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-muted-foreground sm:block">
                {pageMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3.5">
            {/* Quick Shipment Search */}
            <form onSubmit={handleSearchSubmit} className="relative hidden md:block w-64 lg:w-72">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search shipment ID or product..."
                className="h-9 pl-8 text-xs bg-slate-50/80 border-slate-200 focus:bg-white"
              />
            </form>

            {/* Live Socket.IO & Backend Connection Indicator */}
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className={cn(
                'hidden sm:flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-medium transition',
                socketConnected && dbConnected
                  ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70'
                  : socketConnected
                    ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100/70'
                    : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100/70'
              )}
              title="View Socket.IO & SQLite3 diagnostics in Settings"
            >
              <span className="relative flex h-2 w-2">
                {socketConnected && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                )}
                <span
                  className={cn(
                    'relative inline-flex h-2 w-2 rounded-full',
                    socketConnected && dbConnected
                      ? 'bg-emerald-600'
                      : socketConnected
                        ? 'bg-blue-600'
                        : 'bg-amber-500'
                  )}
                />
              </span>
              <span>
                {socketConnected && dbConnected
                  ? ''
                  : socketConnected
                    ? 'Socket Connected (DB Needed)'
                    : health
                      ? 'Socket Reconnecting'
                      : 'Backend Offline'}
              </span>
            </button>

            {/* Rule-Based Operations Assistant Button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAssistantOpen(true)}
              className="h-9 gap-1.5 border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-primary hover:text-primary"
            >
              <Bot className="h-4 w-4 text-primary" />
              <span className="hidden sm:inline">Assistant</span>
            </Button>

            {/* Notification Indicator */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="relative h-9 w-9 rounded-lg border-slate-200 bg-white"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4 text-slate-700" />
                  {alertsMeta.total > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {alertsMeta.total}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel className="flex items-center justify-between">
                  <span>Supply Chain Alerts</span>
                  <span className="text-[11px] font-normal text-muted-foreground">
                    {alertsMeta.total} active
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {alerts.length === 0 ? (
                  <div className="px-3 py-5 text-center text-xs text-muted-foreground">
                    {dbConnected
                      ? 'No active shipment exceptions.'
                      : 'SQLite3 backend offline — showing local cache if available.'}
                  </div>
                ) : (
                  alerts.slice(0, 4).map((alert) => (
                    <DropdownMenuItem
                      key={alert.alertId}
                      onClick={() => navigate(`/shipments/${alert.shipmentId}`)}
                      className="flex flex-col items-start gap-1 py-2.5"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-900">
                          {alert.shipmentId}
                        </span>
                        <AlertSeverityBadge severity={alert.severity} />
                      </div>
                      <p className="line-clamp-1 text-xs font-medium text-slate-800">
                        {alert.reason}
                      </p>
                      <span className="text-[11px] text-muted-foreground">
                        {alert.location} &bull; {formatRelativeTime(alert.lastUpdated)}
                      </span>
                    </DropdownMenuItem>
                  ))
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => navigate('/exceptions')}
                  className="justify-center font-semibold text-primary"
                >
                  Open Exceptions Console
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* User Profile Section */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-left transition hover:bg-slate-50"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-navy-900 text-xs font-bold text-white">
                    AR
                  </div>
                  <div className="hidden sm:block leading-tight">
                    <p className="text-xs font-semibold text-slate-900">Arjun Rao</p>
                    <p className="text-[10px] text-muted-foreground">India Ops &bull; Bengaluru</p>
                  </div>
                  <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <p className="text-xs font-semibold">CHAIN SIGHT India Ops</p>
                  <p className="text-[11px] font-normal text-muted-foreground">
                    INDIA LOGISTICS NETWORK &bull; IST
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/live-tracking')}>
                  <Radio className="h-3.5 w-3.5 text-primary" />
                  Live Fleet Map
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/shipments')}>
                  <PackageCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Shipment Management
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/settings')}>
                  <Settings className="h-3.5 w-3.5 text-slate-600" />
                  System &amp; Settings
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>

      <OperationsAssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
      />
    </div>
  );
}

function SidebarContent({
  alertsTotal,
  criticalCount,
  dbConnected,
  socketConnected,
  onNavigate,
}: {
  alertsTotal: number;
  criticalCount: number;
  dbConnected: boolean;
  socketConnected: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col justify-between px-4 py-5">
      <div className="space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white shadow-sm shadow-blue-500/30">
            <Radar className="h-5 w-5" />
          </div>
          <div>
            <span className="text-sm font-extrabold tracking-wide text-white">CHAIN SIGHT</span>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-300">
              INDIA LOGISTICS NETWORK
            </p>
          </div>
        </div>

        {/* Navigation Links */}
        <div className="space-y-1">
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            Operations
          </p>
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-all',
                      isActive
                        ? 'bg-primary text-white shadow-sm shadow-blue-600/25'
                        : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex items-center gap-3">
                        <Icon
                          className={cn(
                            'h-4 w-4 transition-colors',
                            isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'
                          )}
                        />
                        {item.label}
                      </span>
                      {item.label === 'Exceptions' && alertsTotal > 0 && (
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-bold',
                            criticalCount > 0
                              ? 'bg-red-500/90 text-white'
                              : 'bg-amber-500/90 text-slate-950'
                          )}
                        >
                          {alertsTotal}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom System Status Card */}
      <div className="rounded-xl border border-navy-700/80 bg-navy-800/70 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-200">Backend Status</span>
          <span
            className={cn(
              'inline-flex items-center gap-1 text-[10px] font-semibold',
              dbConnected ? 'text-emerald-400' : 'text-amber-400'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                dbConnected ? 'bg-emerald-400' : 'bg-amber-400'
              )}
            />
            {dbConnected ? 'ONLINE' : 'CHECK SETUP'}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
          {dbConnected
            ? ''
            : 'Start backend server for live SQLite3 sync.'}
        </p>
        <div className="mt-3 flex items-center justify-between border-t border-navy-700/80 pt-2.5 text-[11px]">
          <span className="text-slate-400"></span>
          <span className="font-mono font-semibold text-slate-200">
            {socketConnected ? '' : 'Standby'}
          </span>
        </div>
      </div>
    </div>
  );
}
