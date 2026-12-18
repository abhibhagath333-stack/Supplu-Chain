import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  API_BASE_URL,
  ApiError,
  fetchAlerts,
  fetchHealth,
  fetchSimulationStatus,
  startSimulation,
  stopSimulation,
} from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import type {
  HealthStatus,
  Shipment,
  ShipmentSocketEventPayload,
  SimulationState,
  SupplyAlert,
} from '@/types/shipment';

export interface AppSettings {
  defaultPageSize: number;
  autoRefreshEnabled: boolean;
  showToasts: boolean;
}

export interface LiveEventFeedItem {
  eventId: string;
  eventType: string;
  shipmentId: string;
  message: string;
  timestamp: string;
  source?: 'api' | 'simulator';
}

const DEFAULT_SETTINGS: AppSettings = {
  defaultPageSize: 10,
  autoRefreshEnabled: true,
  showToasts: true,
};

const DEFAULT_SIM_STATE: SimulationState = {
  running: false,
  shipmentId: null,
  stepIndex: 0,
  totalSteps: 4,
  lastEventAt: null,
  lastAction: null,
};

interface AppStateContextValue {
  globalSearch: string;
  setGlobalSearch: React.Dispatch<React.SetStateAction<string>>;
  socketConnected: boolean;
  health: HealthStatus | null;
  alerts: SupplyAlert[];
  alertsMeta: { total: number; criticalCount: number; warningCount: number };
  refreshGlobalStatus: () => Promise<void>;
  lastMutationVersion: number;
  latestSocketEvent: ShipmentSocketEventPayload | null;
  liveFeed: LiveEventFeedItem[];
  simulationState: SimulationState;
  simulationBusy: boolean;
  triggerSimulateLiveUpdates: (shipmentId?: string) => Promise<void>;
  haltSimulateLiveUpdates: () => Promise<void>;
  notifyDataChanged: () => void;
  settings: AppSettings;
  updateSettings: (next: AppSettings) => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || API_BASE_URL;

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const { toast: rawToast } = useToast();
  const [globalSearch, setGlobalSearch] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [alerts, setAlerts] = useState<SupplyAlert[]>(() =>
    readLocalStorage<{ alerts: SupplyAlert[] }>(STORAGE_KEYS.CACHE_ALERTS, { alerts: [] }).alerts
  );
  const [alertsMeta, setAlertsMeta] = useState(() =>
    readLocalStorage<{ meta: { total: number; criticalCount: number; warningCount: number } }>(
      STORAGE_KEYS.CACHE_ALERTS,
      { meta: { total: 0, criticalCount: 0, warningCount: 0 } }
    ).meta
  );
  const [lastMutationVersion, setLastMutationVersion] = useState(0);
  const [latestSocketEvent, setLatestSocketEvent] = useState<ShipmentSocketEventPayload | null>(
    null
  );
  const [liveFeed, setLiveFeed] = useState<LiveEventFeedItem[]>([]);
  const [simulationState, setSimulationState] = useState<SimulationState>(DEFAULT_SIM_STATE);
  const [simulationBusy, setSimulationBusy] = useState(false);

  const seenEventIdsRef = useRef<Set<string>>(new Set());

  const [settings, setSettings] = useState<AppSettings>(() =>
    readLocalStorage<AppSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS)
  );

  const toast = useCallback(
    (opts: Parameters<typeof rawToast>[0]) => {
      if (settings.showToasts) {
        rawToast(opts);
      }
    },
    [rawToast, settings.showToasts]
  );

  const refreshGlobalStatus = useCallback(async () => {
    try {
      const [healthData, simStatus] = await Promise.all([
        fetchHealth(),
        fetchSimulationStatus().catch(() => DEFAULT_SIM_STATE),
      ]);
      setHealth(healthData);
      setSimulationState(simStatus);

      if (healthData.database.connected) {
        const res = await fetchAlerts();
        setAlerts(res.alerts);
        setAlertsMeta(res.meta);
        writeLocalStorage(STORAGE_KEYS.CACHE_ALERTS, {
          alerts: res.alerts,
          resolvedAlerts: res.resolvedAlerts,
          highRiskShipments: res.highRiskShipments,
          summary: res.summary,
          meta: res.meta,
          cachedAt: new Date().toISOString(),
        });
      } else {
        setAlerts([]);
        setAlertsMeta({ total: 0, criticalCount: 0, warningCount: 0 });
      }
    } catch {
      setHealth(null);
    }
  }, []);

  const notifyDataChanged = useCallback(() => {
    setLastMutationVersion((v) => v + 1);
    void refreshGlobalStatus();
  }, [refreshGlobalStatus]);

  useEffect(() => {
    void refreshGlobalStatus();
  }, [refreshGlobalStatus]);

  const recordAndDeduplicateEvent = useCallback(
    (payload: ShipmentSocketEventPayload): boolean => {
      if (!payload?.eventId) return true;
      if (seenEventIdsRef.current.has(payload.eventId)) {
        return false;
      }
      seenEventIdsRef.current.add(payload.eventId);
      if (seenEventIdsRef.current.size > 250) {
        const first = seenEventIdsRef.current.values().next().value;
        if (first) seenEventIdsRef.current.delete(first);
      }
      return true;
    },
    []
  );

  const handleIncomingShipmentEvent = useCallback(
    (payload: ShipmentSocketEventPayload) => {
      if (!recordAndDeduplicateEvent(payload)) return;

      setLatestSocketEvent(payload);
      setLastMutationVersion((v) => v + 1);
      void refreshGlobalStatus();

      const shipmentObj = payload.shipment as Shipment | { shipmentId: string };
      const shipmentId = shipmentObj?.shipmentId || 'Shipment';

      let message = `${shipmentId} updated`;
      if (payload.eventType === 'shipment:created') {
        message = `New shipment ${shipmentId} registered`;
        toast({
          variant: 'success',
          title: 'New Shipment Registered',
          description: message,
        });
      } else if (payload.eventType === 'shipment:delayed') {
        message = `${shipmentId} marked Delayed`;
        toast({
          variant: 'warning',
          title: 'Shipment Delayed',
          description: `${shipmentId} encountered a transit delay.`,
        });
      } else if (payload.eventType === 'shipment:missing') {
        message = `${shipmentId} reported Missing`;
        toast({
          variant: 'error',
          title: 'CRITICAL: Shipment Missing',
          description: `${shipmentId} lost telemetry signal.`,
        });
      } else if (payload.eventType === 'shipment:statusChanged') {
        message = `${shipmentId}: ${payload.previousStatus} → ${payload.newStatus}`;
        if (payload.newStatus === 'Delivered') {
          toast({
            variant: 'success',
            title: 'Shipment Delivered',
            description: `${shipmentId} arrived at destination.`,
          });
        } else if (payload.newStatus !== 'Delayed' && payload.newStatus !== 'Missing') {
          toast({
            variant: 'info',
            title: 'Status Changed',
            description: message,
          });
        }
      } else if (payload.eventType === 'shipment:locationUpdated') {
        const coords = (payload.shipment as Shipment).currentCoordinates;
        message = coords
          ? `${shipmentId} moved to (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})`
          : `${shipmentId} location updated`;
        if (payload.source === 'simulator') {
          toast({
            variant: 'info',
            title: 'Live Location Update',
            description: message,
          });
        }
      } else if (payload.eventType === 'shipment:deleted') {
        message = `${shipmentId} deleted`;
      }

      setLiveFeed((prev) => [
        {
          eventId: payload.eventId,
          eventType: payload.eventType,
          shipmentId,
          message,
          timestamp: payload.timestamp || new Date().toISOString(),
          source: payload.source,
        },
        ...prev.slice(0, 14),
      ]);
    },
    [recordAndDeduplicateEvent, refreshGlobalStatus, toast]
  );

  useEffect(() => {
    if (!settings.autoRefreshEnabled) {
      setSocketConnected(false);
      return;
    }

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnectionAttempts: 5,
      timeout: 3500,
    });

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('simulation:state', (state: SimulationState) => {
      setSimulationState(state);
    });

    const eventNames = [
      'shipment:created',
      'shipment:updated',
      'shipment:statusChanged',
      'shipment:locationUpdated',
      'shipment:missing',
      'shipment:delayed',
      'shipment:deleted',
    ] as const;

    eventNames.forEach((eventName) => {
      socket.on(eventName, (payload: ShipmentSocketEventPayload) => {
        handleIncomingShipmentEvent(payload);
      });
    });

    const handleInventorySocket = (payload: {
      eventId?: string;
      eventType?: string;
      productId?: string;
      shipmentId?: string;
      summary?: { riskStatus?: string; reason?: string; addedQuantity?: number };
    }) => {
      if (payload?.eventId) {
        if (seenEventIdsRef.current.has(payload.eventId)) return;
        seenEventIdsRef.current.add(payload.eventId);
      }
      setLastMutationVersion((v) => v + 1);
      if (payload.eventType === 'inventory:received') {
        toast({
          variant: 'success',
          title: `Inventory Received (${payload.productId})`,
          description: `Confirmed ${payload.shipmentId}: +${payload.summary?.addedQuantity ?? ''} units added to physical stock.`,
        });
      } else if (payload.eventType === 'inventory:alert') {
        toast({
          variant: 'warning',
          title: `Inventory Alert (${payload.productId})`,
          description: payload.summary?.reason || `Risk escalated to ${payload.summary?.riskStatus}.`,
        });
      }
    };

    socket.on('inventory:updated', handleInventorySocket);
    socket.on('inventory:alert', handleInventorySocket);
    socket.on('inventory:received', handleInventorySocket);

    return () => {
      socket.disconnect();
    };
  }, [settings.autoRefreshEnabled, handleIncomingShipmentEvent]);

  const triggerSimulateLiveUpdates = useCallback(
    async (shipmentId?: string) => {
      setSimulationBusy(true);
      try {
        const state = await startSimulation(shipmentId);
        setSimulationState(state);
        toast({
          variant: 'info',
          title: 'Live Simulation Started',
          description: `Broadcasting Socket.IO updates for ${state.shipmentId}.`,
        });
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : 'Unable to start live shipment simulation.';
        toast({
          variant: 'error',
          title: 'Simulation Unavailable',
          description: message,
        });
      } finally {
        setSimulationBusy(false);
      }
    },
    [toast]
  );

  const haltSimulateLiveUpdates = useCallback(async () => {
    setSimulationBusy(true);
    try {
      const state = await stopSimulation();
      setSimulationState(state);
      toast({
        variant: 'info',
        title: 'Simulation Stopped',
        description: 'Live shipment simulator halted.',
      });
    } catch {
      // Ignore stop errors
    } finally {
      setSimulationBusy(false);
    }
  }, [toast]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    writeLocalStorage(STORAGE_KEYS.SETTINGS, next);
  }, []);

  return (
    <AppStateContext.Provider
      value={{
        globalSearch,
        setGlobalSearch,
        socketConnected,
        health,
        alerts,
        alertsMeta,
        refreshGlobalStatus,
        lastMutationVersion,
        latestSocketEvent,
        liveFeed,
        simulationState,
        simulationBusy,
        triggerSimulateLiveUpdates,
        haltSimulateLiveUpdates,
        notifyDataChanged,
        settings,
        updateSettings,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
