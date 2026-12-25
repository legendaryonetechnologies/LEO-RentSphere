import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { AssetsPage } from './pages/AssetsPage';
import { BookingsPage } from './pages/BookingsPage';
import { AgreementsPage } from './pages/AgreementsPage';
import { ReturnsPage } from './pages/ReturnsPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { InvoicesPage } from './pages/InvoicesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { useRentSphereStore } from './store/useRentSphereStore';

export const App: React.FC = () => {
  const theme = useRentSphereStore((s) => s.settings.theme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="assets" element={<AssetsPage />} />
          <Route path="bookings" element={<BookingsPage />} />
          <Route path="agreements" element={<AgreementsPage />} />
          <Route path="returns" element={<ReturnsPage />} />
          <Route path="maintenance" element={<MaintenancePage />} />
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

export default App;
