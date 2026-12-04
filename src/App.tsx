import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { PageSkeleton } from './components/ui';
import { isStandalone } from './pwa/install';
import { AppShell } from './components/layout';
import { PublicLayout } from './components/public';
import { NoIndexSeo } from './seo';
import { lazy, Suspense, type ComponentType } from 'react';
import DashboardPage from './pages/DashboardPage';
import LandingPage from './pages/LandingPage';
import NotFoundPage from './pages/NotFoundPage';
import OfflineSafetyCenterPage from './pages/OfflineSafetyCenterPage';
import SosPage from './pages/SosPage';

// Emergency pages (SOS, Dashboard, Offline Safety Center) and the shell stay in the main chunk so they
// load instantly and offline. Everything else is split per route; the service worker precaches every chunk.
type Page = ComponentType;
const named = <T extends Record<string, Page>>(load: () => Promise<T>, key: keyof T) =>
  lazy(() => load().then((m) => ({ default: m[key] })));

const AdminPage = lazy(() => import('./pages/AdminPage'));
const CyclePage = lazy(() => import('./pages/CyclePage'));
const GirlAiPage = lazy(() => import('./pages/GirlAiPage'));
const JourneyPlannerPage = lazy(() => import('./pages/JourneyPlannerPage'));
const IncidentDocumentationPage = lazy(() => import('./pages/IncidentDocumentationPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ResourceAdminPage = lazy(() => import('./pages/ResourceAdminPage'));
const EmergencyServicesPage = lazy(() => import('./pages/EmergencyServicesPage'));
const TrustedContactsPage = lazy(() => import('./pages/TrustedContactsPage'));
const SafePlacesPage = lazy(() => import('./pages/SafePlacesPage'));
const SafetyHistoryPage = lazy(() => import('./pages/SafetyHistoryPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));
const GuardianPage = lazy(() => import('./pages/GuardianPage'));
const AlertPage = lazy(() => import('./pages/AlertPage'));
const lazyAuth = {
  LoginPage: named(() => import('./pages/auth/AuthPages'), 'LoginPage'),
  SignupPage: named(() => import('./pages/auth/AuthPages'), 'SignupPage'),
  ForgotPasswordPage: named(() => import('./pages/auth/AuthPages'), 'ForgotPasswordPage'),
  ResetPasswordPage: named(() => import('./pages/auth/AuthPages'), 'ResetPasswordPage'),
  VerifyEmailPage: named(() => import('./pages/auth/AuthPages'), 'VerifyEmailPage'),
};
const lazyPublic = {
  AboutPage: lazy(() => import('./pages/AboutPage')),
  PricingPage: lazy(() => import('./pages/PricingPage')),
  ContactPage: named(() => import('./pages/public'), 'ContactPage'),
  FaqPage: named(() => import('./pages/public'), 'FaqPage'),
  FeaturesPage: named(() => import('./pages/public'), 'FeaturesPage'),
  HowItWorksPage: named(() => import('./pages/public'), 'HowItWorksPage'),
  PrivacySecurityPage: named(() => import('./pages/public'), 'PrivacySecurityPage'),
  SafetyPage: named(() => import('./pages/public'), 'SafetyPage'),
};
export type PublicPages = Record<keyof typeof lazyPublic, Page>;

/** Installed app (display-mode: standalone) skips the marketing landing page and opens the dashboard. */
function HomeRoute() {
  return isStandalone() ? <Navigate to="/dashboard" replace /> : <LandingPage />;
}
function AppShellLayout() {
  return (
    <AppShell>
      <NoIndexSeo />
      <Outlet />
    </AppShell>
  );
}

export default function App({ publicPages = lazyPublic }: { publicPages?: PublicPages } = {}) {
  const { AboutPage, PricingPage, ContactPage, FaqPage, FeaturesPage, HowItWorksPage, PrivacySecurityPage, SafetyPage } =
    publicPages;
  const { LoginPage, SignupPage, ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } = lazyAuth;
  return (
    <Suspense fallback={<PageSkeleton />}>
    <Routes>
      {/* Public_Site: marketing layout, no in-app navigation or floating SOS. */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomeRoute />} />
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
      {/* Guardian invite: public, noindex, no account needed. */}
      <Route path="/guardian/:token" element={<GuardianPage />} />
      <Route path="/alert/:token" element={<AlertPage />} />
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
    </Suspense>
  );
}
