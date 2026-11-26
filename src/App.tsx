/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { Layout } from './components/Layout';
import { DashboardView } from './components/modules/DashboardView';
import { AssetsView } from './components/modules/AssetsView';
import { TicketsView } from './components/modules/TicketsView';
import { NetworkView } from './components/modules/NetworkView';
import { CctvView } from './components/modules/CctvView';
import { FingerprintView } from './components/modules/FingerprintView';
import { LowCurrentView } from './components/modules/LowCurrentView';
import { UpsView } from './components/modules/UpsView';
import { InventoryView } from './components/modules/InventoryView';
import { PreventiveView } from './components/modules/PreventiveView';
import { DocumentsView } from './components/modules/DocumentsView';
import { ReportsView } from './components/modules/ReportsView';
import { AiMemosView } from './components/modules/AiMemosView';
import { AdminView } from './components/modules/AdminView';
import { APP_BRAND_NAME, NavSectionId } from './types';

function AppContent() {
  const { authReady, firebaseUser, userProfile, needsOnboarding } = useAuth();
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6" dir="rtl">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center space-y-2">
          <p className="text-sm font-bold text-slate-900">{APP_BRAND_NAME}</p>
          <p className="text-xs text-slate-500">جارٍ التحقق من الجلسة وتهيئة قاعدة البيانات...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || needsOnboarding || !userProfile || !userProfile.isActive) {
    return <LoginView />;
  }

  return (
    <DataProvider>
      <Layout activeSection={activeSection} onSelectSection={setActiveSection}>
        {activeSection === 'dashboard' && <DashboardView onNavigate={setActiveSection} />}
        {activeSection === 'assets' && <AssetsView />}
        {activeSection === 'tickets' && <TicketsView />}
        {activeSection === 'network' && <NetworkView />}
        {activeSection === 'cctv' && <CctvView />}
        {activeSection === 'fingerprint' && <FingerprintView />}
        {activeSection === 'low_current' && <LowCurrentView />}
        {activeSection === 'ups' && <UpsView />}
        {activeSection === 'inventory' && <InventoryView />}
        {activeSection === 'preventive' && <PreventiveView />}
        {activeSection === 'documents' && <DocumentsView />}
        {activeSection === 'reports' && <ReportsView />}
        {activeSection === 'ai_memos' && <AiMemosView />}
        {activeSection === 'admin' && <AdminView />}
      </Layout>
    </DataProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
