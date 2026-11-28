// Workspace plans — LOCKED by the founder 28 Nov 2026 (exclusive of GST 18%; GST added at payment).
// Udhaar FREE (max 25 customers, 100 khata transactions/month) · Silver
// ₹129/mo or ₹1,299/yr · Gold ₹169/mo or ₹1,699/yr (hero).
// Display names renamed 29 Nov 2026 (Silver/Gold); tier codes
// 'free'/'billing'/'everything' are unchanged everywhere.
// The server enforces every gate; this file is only the UI's view of it:
// hide what a plan cannot use, show a lock card instead. An unknown plan
// ('') means the session has not loaded the effective plan yet — treat it
// as full access so nothing is wrongly hidden before /api/me answers.

export type PlanTier = 'free' | 'billing' | 'everything' | '';

export const PLAN_RANK: Record<string, number> = { '': 3, free: 0, billing: 1, everything: 2 };

export function planRank(p?: string | null): number {
  return PLAN_RANK[p || ''] ?? 3;
}

/** True when the shop's effective plan reaches at least `min`. */
export function planAtLeast(plan: string | undefined | null, min: 'billing' | 'everything'): boolean {
  return planRank(plan) >= planRank(min);
}

export function planName(p?: string | null): string {
  if (p === 'free') return 'Udhaar (Free)';
  if (p === 'billing') return 'Silver';
  if (p === 'everything') return 'Gold';
  return '';
}

export interface PlanCard {
  tier: 'free' | 'billing' | 'everything';
  name: string;
  monthly: string;
  yearly: string;
  blurb: string;
  hero?: boolean;
}

export const PLAN_CARDS: PlanCard[] = [
  {
    tier: 'free', name: 'Udhaar', monthly: 'FREE', yearly: 'Free forever',
    blurb: 'Udhaar / khata + Mart buying. Up to 25 customers, 100 transactions a month. No billing, no stock.'
  },
  {
    tier: 'billing', name: 'Silver', monthly: '₹129/month', yearly: '₹1,299/year',
    blurb: 'Everything in Udhaar, plus billing, stock, estimates, expenses and GST reports.'
  },
  {
    tier: 'everything', name: 'Gold', monthly: '₹169/month', yearly: '₹1,699/year',
    blurb: 'Everything in Silver, plus partywise P&L, restore, balance sheet, custom fields, reminders and Basic accounts.',
    hero: true
  }
];

/** Checkout totals the customer actually pays (base + 18% GST, 2dp).
    Display only — the server's price table is the authority; the amount
    sent to Cashfree always comes from the backend. */
export const CHECKOUT_TOTALS: Record<'billing' | 'everything', { monthly: number; yearly: number }> = {
  billing: { monthly: 152.22, yearly: 1532.82 },
  everything: { monthly: 199.42, yearly: 2004.82 }
};

/** Base prices before GST (same lock, 28 Nov 2026) — shown on the
    checkout step so the owner sees base + 18% GST = total. Display only;
    CHECKOUT_TOTALS above (and the server) are the authority. */
export const BASE_PRICES: Record<'billing' | 'everything', { monthly: number; yearly: number }> = {
  billing: { monthly: 129, yearly: 1299 },
  everything: { monthly: 169, yearly: 1699 }
};
