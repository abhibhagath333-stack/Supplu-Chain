export const STORAGE_KEYS = {
  SETTINGS: 'chainsight.settings.v1',
  TRACKING: 'chainsight.tracking.state.v1',
  SHIPMENTS_FILTERS: 'chainsight.shipments.filters.v1',
  SUPPLIERS_FILTERS: 'chainsight.suppliers.filters.v1',
  INVENTORY_FILTERS: 'chainsight.inventory.filters.v1',
  EXCEPTIONS_FILTERS: 'chainsight.exceptions.filters.v1',
  REPORTS_FILTERS: 'chainsight.reports.filters.v1',
  OPTIMIZER_FILTERS: 'chainsight.optimizer.filters.v1',
  ASSISTANT_HISTORY: 'chainsight.assistant.history.v1',
  CACHE_OVERVIEW: 'chainsight.cache.overview.v1',
  CACHE_SUPPLIERS: 'chainsight.cache.suppliers.v1',
  CACHE_SHIPMENTS: 'chainsight.cache.shipments.v1',
  CACHE_ALERTS: 'chainsight.cache.alerts.v1',
  CACHE_REPORTS: 'chainsight.cache.reports.v1',
  CACHE_OPTIMIZER: 'chainsight.cache.optimizer.v1',
  CACHE_ROAD_ROUTES: 'chainsight.cache.roadRoutes.v1',
  CACHE_INVENTORY_OVERVIEW: 'chainsight.cache.inventoryOverview.v1',
  CACHE_INVENTORY_LIST: 'chainsight.cache.inventoryList.v1',
} as const;

export function readLocalStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeLocalStorage<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function removeLocalStorage(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function getLocalStorageUsageSummary(): {
  keyCount: number;
  totalBytes: number;
  keys: string[];
} {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { keyCount: 0, totalBytes: 0, keys: [] };
    }
    const keys: string[] = [];
    let totalBytes = 0;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('chainsight.')) {
        keys.push(k);
        const val = window.localStorage.getItem(k) || '';
        totalBytes += k.length + val.length;
      }
    }
    return { keyCount: keys.length, totalBytes, keys: keys.sort() };
  } catch {
    return { keyCount: 0, totalBytes: 0, keys: [] };
  }
}

export function clearChainsightCaches(): void {
  const cacheKeys = [
    STORAGE_KEYS.CACHE_OVERVIEW,
    STORAGE_KEYS.CACHE_SUPPLIERS,
    STORAGE_KEYS.CACHE_SHIPMENTS,
    STORAGE_KEYS.CACHE_ALERTS,
    STORAGE_KEYS.CACHE_REPORTS,
    STORAGE_KEYS.CACHE_OPTIMIZER,
    STORAGE_KEYS.CACHE_ROAD_ROUTES,
    STORAGE_KEYS.CACHE_INVENTORY_OVERVIEW,
    STORAGE_KEYS.CACHE_INVENTORY_LIST,
    STORAGE_KEYS.ASSISTANT_HISTORY,
  ];
  for (const k of cacheKeys) {
    removeLocalStorage(k);
  }
}
