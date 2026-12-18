import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/context/ToastContext';
import { AppStateProvider } from '@/context/AppStateContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { OverviewPage } from '@/pages/OverviewPage';
import { ShipmentsPage } from '@/pages/ShipmentsPage';
import { ShipmentDetailPage } from '@/pages/ShipmentDetailPage';
import { LiveTrackingPage } from '@/pages/LiveTrackingPage';
import { SupplierScorecardPage } from '@/pages/SupplierScorecardPage';
import { InventoryPredictorPage } from '@/pages/InventoryPredictorPage';
import { OptimizerPage } from '@/pages/OptimizerPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { ExceptionsPage } from '@/pages/ExceptionsPage';
import { SettingsPage } from '@/pages/SettingsPage';

export function App() {
  return (
    <ToastProvider>
      <AppStateProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/shipments" element={<ShipmentsPage />} />
              <Route path="/shipments/:id" element={<ShipmentDetailPage />} />
              <Route path="/live-tracking" element={<LiveTrackingPage />} />
              <Route path="/suppliers" element={<SupplierScorecardPage />} />
              <Route path="/inventory-predictor" element={<InventoryPredictorPage />} />
              <Route path="/optimizer" element={<OptimizerPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/exceptions" element={<ExceptionsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AppStateProvider>
    </ToastProvider>
  );
}

export default App;
