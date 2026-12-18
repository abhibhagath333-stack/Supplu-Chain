import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  HardDrive,
  Radio,
  RefreshCw,
  Server,
  Sliders,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { API_BASE_URL } from '@/lib/api';
import { clearChainsightCaches, getLocalStorageUsageSummary } from '@/lib/storage';
import { formatDateTime } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';

export function SettingsPage() {
  const { health, socketConnected, refreshGlobalStatus, settings, updateSettings } =
    useAppState();
  const { toast } = useToast();

  const [defaultPageSize, setDefaultPageSize] = useState(String(settings.defaultPageSize));
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(settings.autoRefreshEnabled);
  const [showToasts, setShowToasts] = useState(settings.showToasts);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [storageSummary, setStorageSummary] = useState(() => getLocalStorageUsageSummary());

  const handleCheckHealth = async () => {
    setCheckingHealth(true);
    await refreshGlobalStatus();
    setStorageSummary(getLocalStorageUsageSummary());
    setCheckingHealth(false);
    toast({
      variant: 'info',
      title: 'System health refreshed',
      description: 'Checked Express API and SQLite3 storage status.',
    });
  };

  const handleClearCache = () => {
    clearChainsightCaches();
    setStorageSummary(getLocalStorageUsageSummary());
    toast({
      variant: 'success',
      title: 'Local Storage cache cleared',
      description: 'Cached snapshots cleared while preserving your preferences.',
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      defaultPageSize: Number(defaultPageSize) || 10,
      autoRefreshEnabled,
      showToasts,
    });
    setStorageSummary(getLocalStorageUsageSummary());
    toast({
      variant: 'success',
      title: 'Settings saved',
      description: 'Application preferences saved to Local Storage.',
    });
  };

  const dbConnected = Boolean(health?.database?.connected);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Live System Status */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" />
              System Status &amp; Storage Diagnostics
            </CardTitle>
            <CardDescription>
              Live health check from {API_BASE_URL}/api/health
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCheckHealth()}
            disabled={checkingHealth}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            Check Status
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Express API</span>
                {health ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <TriangleAlert className="h-4 w-4 text-red-600" />
                )}
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900">
                {health ? 'Online' : 'Unreachable'}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground truncate">
                {API_BASE_URL}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">SQLite3 Storage</span>
                <Database
                  className={`h-4 w-4 ${dbConnected ? 'text-emerald-600' : 'text-amber-600'}`}
                />
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900">
                {dbConnected ? 'Connected' : 'Disconnected'}
              </p>
              <p
                className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground"
                title={health?.database?.dbPath || 'data/chainsight.sqlite'}
              >
                {health?.database?.dbPath || 'data/chainsight.sqlite'}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Local Storage</span>
                <HardDrive className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900">
                Active ({storageSummary.keyCount} keys)
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {(storageSummary.totalBytes / 1024).toFixed(1)} KB cached locally
              </p>
            </div>

            <div className="rounded-xl border border-border bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Socket.IO Sync</span>
                <Radio
                  className={`h-4 w-4 ${
                    socketConnected ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                />
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900">
                {socketConnected
                  ? `Connected (${health?.socketIO?.connectedClients ?? 1} client)`
                  : health?.socketIO?.status === 'active'
                    ? 'Server Ready (Standby)'
                    : 'Disconnected'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Checked: {health?.timestamp ? formatDateTime(health.timestamp) : '—'}
              </p>
            </div>
          </div>

          {health?.database?.error && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <strong>SQLite3 Note: </strong>
              {health.database.error}
            </div>
          )}

          <div className="flex flex-col gap-2 rounded-xl border border-border bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-900">Browser Local Storage Cache</p>
              <p className="text-[11px] text-muted-foreground">
                Stores your hub selection, filters, assistant history, and offline snapshots.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={handleClearCache}>
              <Trash2 className="h-3.5 w-3.5" />
              Clear Cached Snapshots
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Application Configuration */}
      <form onSubmit={handleSave}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-primary" />
              Application Configuration
            </CardTitle>
            <CardDescription>
              Customize table pagination, real-time sync, and notification behavior.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Default Shipments Page Size</p>
                <p className="text-xs text-muted-foreground">
                  Number of shipment rows requested per page from `/api/shipments`
                </p>
              </div>
              <select
                value={defaultPageSize}
                onChange={(e) => setDefaultPageSize(e.target.value)}
                className="h-9 rounded-md border border-input bg-white px-3 text-sm"
              >
                <option value="5">5 rows</option>
                <option value="10">10 rows</option>
                <option value="20">20 rows</option>
              </select>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Real-Time Socket.IO Refresh</p>
                <p className="text-xs text-muted-foreground">
                  Automatically refresh views when shipments are created, updated, or deleted
                </p>
              </div>
              <Switch
                checked={autoRefreshEnabled}
                onCheckedChange={setAutoRefreshEnabled}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Toast Notifications</p>
                <p className="text-xs text-muted-foreground">
                  Show confirmation and error toast banners on shipment mutations
                </p>
              </div>
              <Switch checked={showToasts} onCheckedChange={setShowToasts} />
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit">Save Configuration</Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
