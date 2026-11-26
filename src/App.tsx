import { Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout';
import {
  AboutPage,
  DashboardPage,
  EmergencyServicesPage,
  GirlAiPage,
  IncidentDocumentationPage,
  JourneyPlannerPage,
  LandingPage,
  NotFoundPage,
  OfflineSafetyCenterPage,
  PricingPage,
  ResourceAdminPage,
  SafePlacesPage,
  SafetyHistoryPage,
  SettingsPage,
  SosPage,
  TrustedContactsPage,
} from './pages';

export default function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/sos" element={<SosPage />} />
        <Route path="/girl-ai" element={<GirlAiPage />} />
        <Route path="/journey" element={<JourneyPlannerPage />} />
        <Route path="/emergency-services" element={<EmergencyServicesPage />} />
        <Route path="/resources-admin" element={<ResourceAdminPage />} />
        <Route path="/contacts" element={<TrustedContactsPage />} />
        <Route path="/safety-center" element={<OfflineSafetyCenterPage />} />
        <Route path="/safe-places" element={<SafePlacesPage />} />
        <Route path="/incident-documentation" element={<IncidentDocumentationPage />} />
        <Route path="/history" element={<SafetyHistoryPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}
