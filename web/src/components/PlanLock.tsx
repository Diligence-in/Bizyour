import { Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { get } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { planName } from '../lib/plan';
import { isTopPaidPlan } from '../lib/planPrices';
import { useSession } from '../lib/session';
import type { Subscription } from '../lib/types';
import { Button } from './ui';

// Shown instead of a feature the shop's plan does not include (partywise
// P&L, restore, balance sheet, custom fields, reminders, Basic accounts
// need Gold; billing/stock need Silver). The server still enforces
// the gate — this is only the explanation + the way to upgrade: the
// Settings → Plan page, where the owner picks the tier and pays online
// (Cashfree one-time checkout, 29 Nov 2026). The `tier` query param
// preselects the needed tier on the Plan page.
export function PlanLockCard({ need, feature }: { need: 'billing' | 'everything'; feature: string }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const { can, plan } = useSession();
  // Paid Gold has every feature, so a lock card can never apply to it —
  // hide it rather than showing a "See plans" prompt to a shop that has
  // nothing higher to upgrade to. (In practice a paid Gold shop never
  // reaches a locked feature; this is the safety net.) While the
  // subscription is still loading we show the card as before.
  const { data } = useQuery({ queryKey: ['subscription'], queryFn: () => get<{ subscription: Subscription }>('/api/subscription'), enabled: can.owner, staleTime: 300_000 });
  const sub = data?.subscription;
  if (sub && isTopPaidPlan(plan, sub.status === 'trial')) return null;
  return (
    <div className="banner banner-info" role="status" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <Lock size={18} style={{ flex: 'none', marginTop: 2 }} />
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{t(`${feature} needs the ${planName(need)} plan`, `${feature} के लिए ${planName(need)} प्लान चाहिए`, `${feature} ke liye ${planName(need)} plan chahiye`)}</div>
        <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
          {need === 'everything'
            ? t('Gold is ₹169/month or ₹1,699/year (+ 18% GST). Your data stays safe — upgrade and it opens right here.', 'Gold ₹169/महीना या ₹1,699/साल है (+ 18% GST)। आपका data safe है — upgrade करते ही यहीं खुल जाएगा।', 'Gold ₹169/month ya ₹1,699/year hai (+ 18% GST). Aapka data safe hai — upgrade karte hi yahin khul jayega.')
            : t('Silver is ₹129/month or ₹1,299/year (+ 18% GST).', 'Silver ₹129/महीना या ₹1,299/साल है (+ 18% GST)।', 'Silver ₹129/month ya ₹1,299/year hai (+ 18% GST).')}
        </div>
      </div>
      <Button variant="primary" size="sm" style={{ flex: 'none' }} onClick={() => nav(`/settings?tab=plan&tier=${need}`)}>{t('See plans', 'Plans देखें', 'Plans dekho')}</Button>
    </div>
  );
}
