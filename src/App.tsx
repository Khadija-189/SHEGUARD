import { Outlet, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout';
import { PublicLayout } from './components/public';
import { NoIndexSeo } from './seo';
import {
  AboutPage,
  AdminPage,
  CyclePage,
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
  SupportPage,
  SosPage,
  TrustedContactsPage,
} from './pages';
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage, VerifyEmailPage } from './pages/auth/AuthPages';
import { ContactPage, FaqPage, FeaturesPage, HowItWorksPage, PrivacySecurityPage, SafetyPage } from './pages/public';

function AppShellLayout() {
  return (
    <AppShell>
      <NoIndexSeo />
      <Outlet />
    </AppShell>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Public_Site: marketing layout, no in-app navigation or floating SOS. */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/safety" element={<SafetyPage />} />
        <Route path="/privacy-and-security" element={<PrivacySecurityPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/pricing" element={<PricingPage />} />
      </Route>
      {/* Account pages: noindex, own minimal layout. */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route element={<AppShellLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/sos" element={<SosPage />} />
        <Route path="/girl-ai" element={<GirlAiPage />} />
        <Route path="/cycle" element={<CyclePage />} />
        <Route path="/journey" element={<JourneyPlannerPage />} />
        <Route path="/emergency-services" element={<EmergencyServicesPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/:section" element={<AdminPage />} />
        <Route path="/resources-admin" element={<ResourceAdminPage />} />
        <Route path="/contacts" element={<TrustedContactsPage />} />
        <Route path="/safety-center" element={<OfflineSafetyCenterPage />} />
        <Route path="/safe-places" element={<SafePlacesPage />} />
        <Route path="/incident-documentation" element={<IncidentDocumentationPage />} />
        <Route path="/history" element={<SafetyHistoryPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
