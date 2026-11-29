import { useQuery } from '@tanstack/react-query';
import { get } from './api';
import { BASE_PRICES, CHECKOUT_TOTALS } from './plan';

// Prices the ADMIN sets (29 Nov 2026) — the pricing display and the
// checkout read these from /api/public/plan-prices instead of hardcoded
// numbers. The constants in plan.ts are only the FALLBACK (the locked
// defaults) used while the fetch is loading or if it fails, so the page
// never breaks. The server is the authority for what is actually
// charged; this is display only.

export interface PriceOffer {
  id: number; name: string; tier: string; cycle: string;
  kind: 'percent' | 'flat' | 'free_days'; value: number;
  starts_at: string; ends_at: string; is_active: boolean;
}
export interface CyclePrice {
  base: number; effective: number; total: number;
  offer: PriceOffer | null; free_days: number; free_offer: PriceOffer | null;
}
export interface PlanPrices {
  billing: { monthly: CyclePrice; yearly: CyclePrice };
  everything: { monthly: CyclePrice; yearly: CyclePrice };
}
export interface PlanPricesResp { prices: PlanPrices; offers: PriceOffer[] }

function fallbackPrices(): PlanPrices {
  const mk = (tier: 'billing' | 'everything', cycle: 'monthly' | 'yearly'): CyclePrice => ({
    base: BASE_PRICES[tier][cycle], effective: BASE_PRICES[tier][cycle],
    total: CHECKOUT_TOTALS[tier][cycle], offer: null, free_days: 0, free_offer: null
  });
  return {
    billing: { monthly: mk('billing', 'monthly'), yearly: mk('billing', 'yearly') },
    everything: { monthly: mk('everything', 'monthly'), yearly: mk('everything', 'yearly') }
  };
}

/** Live plan prices (admin-set, offers applied). Falls back to the locked
    defaults while loading or on error — never blocks the page. */
export function usePlanPrices(): { prices: PlanPrices; offers: PriceOffer[]; loaded: boolean } {
  const q = useQuery({
    queryKey: ['plan-prices'],
    queryFn: () => get<PlanPricesResp>('/api/public/plan-prices'),
    staleTime: 300_000,
    retry: false
  });
  if (!q.data) return { prices: fallbackPrices(), offers: [], loaded: false };
  return { prices: q.data.prices, offers: q.data.offers || [], loaded: true };
}

/** "₹X off" / "N free days" line for an applied offer, or '' when none.
    Takes only the fields it reads, so admin rows and payment snapshots
    (which carry a smaller offer shape) can use it too. */
export function offerLabel(o: { name: string; kind: 'percent' | 'flat' | 'free_days'; value: number } | null, freeDays: number): string {
  if (o) {
    if (o.kind === 'percent') return `${o.value}% off — ${o.name || 'Offer'}`;
    if (o.kind === 'flat') return `₹${o.value} off — ${o.name || 'Offer'}`;
  }
  if (freeDays > 0) return `${freeDays} free days included`;
  return '';
}

/** Big offer badge parts for pricing cards (29 Nov 2026): `name` is
    whatever the admin typed in the panel's Offer name field — never a
    hardcoded string, so "Diwali Dhamaka" shows as "Diwali Dhamaka" —
    and `saving` is the discount it gives ("20% off", "₹471 off",
    "7 days free"). Null when there is no offer. */
export function offerBadge(o: PriceOffer | null, freeDays: number, freeOffer: PriceOffer | null): { name: string; saving: string } | null {
  if (o) {
    const saving = o.kind === 'percent' ? `${o.value}% off` : o.kind === 'flat' ? `₹${o.value} off` : '';
    return { name: o.name || 'Offer', saving };
  }
  if (freeDays > 0) return { name: (freeOffer && freeOffer.name) || 'Offer', saving: `${freeDays} days free` };
  return null;
}

/** True when the shop is on a PAID Gold plan — the top tier, so there is
    nothing higher to upgrade to and every "Upgrade plan" entry point must
    hide. A Gold TRIAL is not top-paid (the trial ends and the shop must
    still choose a plan, so Upgrade stays visible). An expired Gold also
    hides Upgrade — it needs a Renewal, not an upgrade. `isTrial` is true
    exactly when the subscription status is 'trial'. */
export function isTopPaidPlan(effectivePlan: string | undefined | null, isTrial: boolean): boolean {
  return effectivePlan === 'everything' && !isTrial;
}
