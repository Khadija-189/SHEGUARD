import { useEffect, useState } from 'react';
import { getMyPlan, type MyPlan } from '../../services/accountService';
import { useAuth } from '../../store/AuthContext';

/** Shows the signed-in user's plan and limits. Billing is not implemented: no checkout, no payment form. */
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
    <p data-testid="my-plan" className="rounded border border-brand-700 p-3">
      Your plan: <strong>{plan.plan}</strong>. Girl AI messages today: {plan.girlAiUsedToday} of {plan.girlAiDailyLimit}. Trusted
      contacts: up to {plan.maxContacts}. Paid billing is Planned – not implemented.
    </p>
  );
}
