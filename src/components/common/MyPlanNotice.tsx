import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { getMyPlan, type MyPlan } from '../../services/accountService';
import { useAuth } from '../../store/AuthContext';
/** Compact plan pill for signed-in users (Settings). No checkout or payment form exists. */
export default function MyPlanNotice() {
  const { status, user } = useAuth();
  const signedIn = status === 'signedIn' && !!user;
  const [plan, setPlan] = useState<MyPlan | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    void getMyPlan().then((r) => {
      if (!cancelled && r.ok) setPlan(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  if (!signedIn || !plan) return null;
  return (
    <p data-testid="my-plan" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-brand-900/5 bg-white px-4 py-3 text-sm text-brand-800 shadow-card">
      <Sparkles className="h-4 w-4 text-gold-600" aria-hidden="true" />
      <strong className="capitalize">{plan.plan} plan</strong>
      <span aria-hidden="true">·</span>
      <span>Girl AI today {plan.girlAiUsedToday}/{plan.girlAiDailyLimit}</span>
      <span aria-hidden="true">·</span>
      <span>Up to {plan.maxContacts} contacts</span>
    </p>
  );
}
