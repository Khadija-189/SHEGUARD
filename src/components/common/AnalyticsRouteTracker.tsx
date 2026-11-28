import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { setAnalyticsSignedIn, trackPageView } from '../../services/analyticsService';
import { useAuth } from '../../store/AuthContext';

/** Reports route changes (route name only) to the consent-gated analytics service. Renders nothing. */
export default function AnalyticsRouteTracker() {
  const { status } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    setAnalyticsSignedIn(status === 'signedIn');
  }, [status]);
  useEffect(() => {
    if (status === 'signedIn') trackPageView(pathname);
  }, [pathname, status]);
  return null;
}
