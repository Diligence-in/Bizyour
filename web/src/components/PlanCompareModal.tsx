import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Sparkles, X } from 'lucide-react';
import { get, post } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useSession } from '../lib/session';
import { CHECKOUT_TOTALS, PLAN_CARDS, planName } from '../lib/plan';
import { rupees } from '../lib/format';
import type { Subscription } from '../lib/types';
import { Button, IconButton, Modal, Segmented, useToast } from './ui';

// Plan comparison modal (Vyapar "Feature Comparison" style) + one-click
// purchase. It opens from anywhere — sidebar Upgrade, Home banner, a
// locked nav item, a PlanLock gate prompt, or a plan card in Settings.
// The Cashfree JS SDK checkout lives here so every entry point pays the
// same way (Settings' Pay online panel uses this too). The server still
// enforces every plan gate; this is display + checkout only.

declare global { interface Window { Cashfree?: (opts: { mode: 'sandbox' | 'production' }) => { checkout: (opts: { paymentSessionId: string; redirectTarget?: string }) => Promise<{ error?: { code?: string; message?: string }; redirect?: boolean }> }; } }
let cashfreeSdkPromise: Promise<NonNullable<Window['Cashfree']>> | null = null;
function loadCashfreeSdk(): Promise<NonNullable<Window['Cashfree']>> {
  if (window.Cashfree) return Promise.resolve(window.Cashfree);
  if (!cashfreeSdkPromise) {
    cashfreeSdkPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
      s.async = true;
      s.onload = () => { window.Cashfree ? resolve(window.Cashfree) : reject(new Error('sdk_missing')); };
      s.onerror = () => reject(new Error('sdk_load_failed'));
      document.head.appendChild(s);
    });
    cashfreeSdkPromise.catch(() => { cashfreeSdkPromise = null; });
  }
  return cashfreeSdkPromise;
}

export type PlanTier = 'billing' | 'everything';
export type PlanCycle = 'monthly' | 'yearly';

/** Billing details collected on the Settings checkout step (29 Nov 2026):
    pre-filled from the shop's workspace, editable, sent with the order
    and stored on the payment row for the invoice. All fields optional
    except name/phone, which the checkout form requires. */
export interface BillingDetails {
  name: string; business: string; address: string; city: string;
  state: string; gstin: string; email: string; phone: string;
}

interface PlanModalValue {
  openPlanModal: (opts?: { tier?: PlanTier; cycle?: PlanCycle }) => void;
  payOnline: (tier: PlanTier, cycle: PlanCycle, billing?: BillingDetails) => Promise<void>;
  payBusy: string | null;
}

const PlanModalCtx = createContext<PlanModalValue>({
  openPlanModal: () => {},
  payOnline: async () => {},
  payBusy: null,
});

export function usePlanModal() { return useContext(PlanModalCtx); }

interface SubResp { subscription: Subscription; cashfree_mode?: 'TEST' | 'PROD'; plan_tier?: string | null }

export function PlanModalProvider({ children }: { children: ReactNode }) {
  const { t, err } = useI18n();
  const toast = useToast();
  const { can, plan } = useSession();
  const [open, setOpen] = useState(false);
  const [selTier, setSelTier] = useState<PlanTier>('everything');
  const [cycle, setCycle] = useState<PlanCycle>('monthly');
  const [payBusy, setPayBusy] = useState<string | null>(null);
  const subQ = useQuery({ queryKey: ['subscription'], queryFn: () => get<SubResp>('/api/subscription'), enabled: can.owner, staleTime: 300_000 });
  const sub = subQ.data;

  const openPlanModal = useCallback((opts?: { tier?: PlanTier; cycle?: PlanCycle }) => {
    if (opts?.tier) setSelTier(opts.tier);
    if (opts?.cycle) setCycle(opts.cycle);
    setOpen(true);
  }, []);

  const payOnline = useCallback(async (tier: PlanTier, cycle: PlanCycle, billing?: BillingDetails) => {
    const key = `${tier}-${cycle}`;
    setPayBusy(key);
    try {
      const r = await post<{ payment_session_id?: string | null }>(
        '/api/payments/create-order',
        { tier, cycle, return_url: `${window.location.origin}/settings?tab=plan`, ...(billing ? { billing } : {}) });
      const sessionId = String(r.payment_session_id || '');
      if (!sessionId) throw new Error('no_session');
      // Cashfree API v2023-08-01+ returns ONLY payment_session_id (no
      // payment_link/payments.url) — checkout opens through the JS SDK v3,
      // loaded on demand from Cashfree's CDN (PCI rule: never bundle or
      // self-host it). The SDK must run in the same environment the order
      // was created in (backend CASHFREE_ENV) — a mismatch makes Cashfree
      // reject the session. Redirect mode keeps the return_url +
      // ?payment=<order id> handling on the Settings plan tab.
      const CashfreeCtor = await loadCashfreeSdk();
      const cashfree = CashfreeCtor({ mode: sub?.cashfree_mode === 'PROD' ? 'production' : 'sandbox' });
      const result = await cashfree.checkout({ paymentSessionId: sessionId, redirectTarget: '_self' });
      if (result?.error) {
        // _self navigates away on success; an error here means checkout
        // never opened (or the customer closed it). No charge is made.
        if (String(result.error.code || '') === 'user_cancelled') {
          toast({ text: t('Payment cancelled — no charge was made. Try again when ready.', 'पेमेंट रद्द — कोई चार्ज नहीं हुआ। तैयार होने पर दोबारा कोशिश करें।', 'Payment cancel — koi charge nahi hua. Ready ho to dobara try karo.') });
        } else {
          toast({ text: t('Payment page could not open — please try again.', 'पेमेंट पेज नहीं खुला — दोबारा कोशिश करें।', 'Payment page nahi khula — dobara koshish karo.'), tone: 'error' });
        }
      }
      // result.redirect === true means navigation to Cashfree is in
      // progress; the return URL + status check take it from there.
    } catch (e) {
      const msg = e instanceof Error && (e.message === 'sdk_load_failed' || e.message === 'sdk_missing' || e.message === 'no_session')
        ? t('Payment page could not load — check your connection and try again.', 'पेमेंट पेज लोड नहीं हुआ — इंटरनेट जाँचकर दोबारा कोशिश करें।', 'Payment page load nahi hua — internet check karke dobara try karo.')
        : err(e);
      toast({ text: msg, tone: 'error' });
    } finally { setPayBusy(null); }
  }, [sub?.cashfree_mode, t, err, toast]);

  const value = useMemo(() => ({ openPlanModal, payOnline, payBusy }), [openPlanModal, payOnline, payBusy]);
  return (
    <PlanModalCtx.Provider value={value}>
      {children}
      <PlanCompareModal
        open={open} onClose={() => setOpen(false)}
        selTier={selTier} setSelTier={setSelTier} cycle={cycle} setCycle={setCycle}
        currentPlan={plan} savedTier={sub?.plan_tier ?? null} subStatus={sub?.subscription?.status}
        subLoading={subQ.isLoading} isOwner={can.owner} />
    </PlanModalCtx.Provider>
  );
}

// The 16-row comparison table — same rows as the pricing page / landing
// (10 things the same in both, 6 only in Gold). Exported so the Settings
// Plan page shows the same full list inline (the modal keeps using it too).
export function compareRows(t: ReturnType<typeof useI18n>['t']) {
  const both = (label: string) => ({ label, silver: true, gold: true });
  const goldOnly = (label: string) => ({ label, silver: false, gold: true });
  return [
    both(t('Udhaar khata (unlimited)', 'उधार खाता (असीमित)', 'Udhaar khata (unlimited)')),
    both(t('Business Mart — buying & selling', 'Business Mart — खरीदना और बेचना', 'Business Mart — khareedna aur bechna')),
    both(t('Billing, stock, estimates & expenses', 'Billing, stock, estimates और expenses', 'Billing, stock, estimates aur expenses')),
    both(t('GST reports', 'GST reports', 'GST reports')),
    both(t('Credit limit', 'Credit limit', 'Credit limit')),
    both(t('Profit on invoices', 'Invoice पर profit', 'Invoice par profit')),
    both(t('Multiple pricing', 'Multiple pricing', 'Multiple pricing')),
    both(t('Party-wise rates', 'Party-wise rates', 'Party-wise rates')),
    both(t('Message on updating a transaction', 'Transaction update पर message', 'Transaction update par message')),
    both(t('Day-end summary', 'Day-end summary', 'Day-end summary')),
    goldOnly(t('Semi-auto payment reminders — due list + one-tap, no auto-send', 'Semi-auto payment reminders — due list + one-tap, auto-send नहीं', 'Semi-auto payment reminders — due list + one-tap, no auto-send')),
    goldOnly(t('Partywise P&L', 'Partywise P&L', 'Partywise P&L')),
    goldOnly(t('Balance sheet snapshot', 'Balance sheet snapshot', 'Balance sheet snapshot')),
    goldOnly(t('Restore deleted transactions', 'Deleted transactions वापस लाएँ', 'Deleted transactions wapas lao')),
    goldOnly(t('Custom fields for items (up to 20 per item)', 'Items के लिए custom fields (20 तक)', 'Items ke liye custom fields (20 tak)')),
    goldOnly(t('Basic accounts — light accounting', 'Basic accounts — हल्का accounting', 'Basic accounts — halka accounting')),
  ];
}

/** The "Only ₹40/month more" box — shared by the modal and the Settings
    Plan page (same copy in both places, never two versions). */
export function PlanDiffBox() {
  const { t } = useI18n();
  return (
    <div className="plan-diff-box">
      <p><strong>{t('Only ₹40/month more — 3 things Silver does not have:', 'सिर्फ़ ₹40/महीना ज़्यादा — 3 चीज़ें जो Silver में नहीं हैं:', 'Sirf ₹40/month zyada — 3 cheezein jo Silver me nahi hain:')}</strong></p>
      <ul>
        <li><strong>{t('Recovery', 'वसूली', 'Vasuli')}</strong>{t(' — semi-auto payment reminders: due list + one-tap WhatsApp/SMS, no auto-send', ' — semi-auto payment reminders: due list + one-tap WhatsApp/SMS, auto-send नहीं', ' — semi-auto payment reminders: due list + one-tap WhatsApp/SMS, no auto-send')}</li>
        <li><strong>{t('Accounts', 'हिसाब', 'Hisaab')}</strong>{t(' — partywise P&L + balance sheet snapshot: who owes what, and what the month earned', ' — partywise P&L + balance sheet snapshot: किसको कितना देना-लेना, महीने में कितना कमाया', ' — partywise P&L + balance sheet snapshot: kisko kitna dena-lena, mahine me kitna kamaya')}</li>
        <li><strong>{t('Safety', 'सुरक्षा', 'Safety')}</strong>{t(' — restore deleted transactions: bring back what was deleted by mistake', ' — restore deleted transactions: गलती से delete हुआ तो वापस लाएँ', ' — restore deleted transactions: galti se delete hua to wapas lao')}</li>
      </ul>
      <p className="plan-diff-cover">{t('One pending credit recovered pays for the whole year of this plan.', 'एक pending उधार वसूल हुआ, तो पूरे साल का plan निकल गया।', 'Ek pending udhaar vasool hua, to poore saal ka plan nikal gaya.')}</p>
    </div>
  );
}

/** The 16-row Silver vs Gold table — shared by the modal and the
    Settings Plan page (same rows in both places, never two versions). */
export function PlanCompareTable() {
  const { t } = useI18n();
  const rows = compareRows(t);
  return (
    <div className="plan-cmp-wrap">
      <table className="plan-cmp-table">
        <thead><tr><th>{t('Feature', 'सुविधा', 'Feature')}</th><th>{t('Silver', 'Silver', 'Silver')}</th><th>{t('Gold', 'Gold', 'Gold')}</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={!r.silver ? 'plan-cmp-only' : ''}>
              <td>{r.label}</td>
              <td className={r.silver ? 'plan-cmp-y' : 'plan-cmp-n'}>{r.silver ? <Check size={16} aria-label={t('Yes', 'हाँ', 'Haan')} /> : '✗'}</td>
              <td className="plan-cmp-y"><Check size={16} aria-label={t('Yes', 'हाँ', 'Haan')} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PlanCompareModal({ open, onClose, selTier, setSelTier, cycle, setCycle, currentPlan, savedTier, subStatus, subLoading, isOwner }: {
  open: boolean; onClose: () => void;
  selTier: PlanTier; setSelTier: (v: PlanTier) => void;
  cycle: PlanCycle; setCycle: (v: PlanCycle) => void;
  currentPlan: string; savedTier: string | null; subStatus?: string; subLoading: boolean; isOwner: boolean;
}) {
  const { t } = useI18n();
  const { payOnline, payBusy } = usePlanModal();
  // A plan is "already yours" only when it is the saved tier of an
  // ACTIVE paid period — during the free trial the effective plan reads
  // as Gold but nothing is bought yet, so both Get buttons stay live.
  const isCurrent = (tier: PlanTier) => savedTier === tier && subStatus !== 'trial';
  const base = (tier: PlanTier) => tier === 'billing'
    ? (cycle === 'monthly' ? '₹129' : '₹1,299')
    : (cycle === 'monthly' ? '₹169' : '₹1,699');
  return (
    <Modal open={open} onClose={onClose} className="modal-plan" label={t('Compare plans', 'प्लान तुलना करें', 'Plans compare karo')}>
      <div className="plan-modal-head">
        <h2>{t('Compare plans', 'प्लान तुलना करें', 'Plans compare karo')}</h2>
        <IconButton label={t('Close', 'बंद करें', 'Band karo')} data-close onClick={onClose}><X size={18} /></IconButton>
      </div>
      <div className="plan-modal-body">
        <div className="plan-modal-toggle">
          <Segmented<PlanCycle> label={t('Billing period', 'बिलिंग अवधि', 'Billing period')} value={cycle} onChange={setCycle} size="lg"
            options={[
              { value: 'monthly', label: t('Monthly · 1 month', 'महीने का · 1 महीना', 'Monthly · 1 month') },
              { value: 'yearly', label: t('Yearly · 1 year', 'साल का · 1 साल', 'Yearly · 1 year') },
            ]} />
        </div>
        <PlanDiffBox />
        <p className="muted" style={{ margin: '12px 0 8px', fontSize: 13 }}>
          {t('Ten things are the same in both. Six things are only in Gold — that is the whole ₹40 difference.', 'दस चीज़ें दोनों में एक जैसी हैं। छह चीज़ें सिर्फ़ Gold में हैं — यही पूरे ₹40 का फ़र्क है।', 'Das cheezein dono me same hain. Chhe cheezein sirf Gold me hain — yahi poore ₹40 ka difference hai.')}
        </p>
        <PlanCompareTable />
        <div className="plan-pick-grid">
          {(['billing', 'everything'] as const).map((tier) => {
            const card = PLAN_CARDS.find((c) => c.tier === tier)!;
            const total = CHECKOUT_TOTALS[tier][cycle];
            const selected = selTier === tier;
            const current = isCurrent(tier);
            return (
              <button key={tier} type="button" className={`plan-pick ${selected ? 'sel' : ''}`} onClick={() => setSelTier(tier)} aria-pressed={selected}>
                <span className="plan-pick-name">{card.name}{card.hero ? ` · ${t('Most popular', 'सबसे लोकप्रिय', 'Sabse popular')}` : ''}</span>
                <span className="plan-pick-price">{rupees(total)}</span>
                <span className="muted" style={{ fontSize: 12 }}>{base(tier)} {t('+ 18% GST', '+ 18% GST', '+ 18% GST')} · {cycle === 'monthly' ? t('1 month', '1 महीना', '1 month') : t('1 year', '1 saal', '1 year')}</span>
                {current && <span className="plan-pick-current">{t('Current plan', 'अभी का प्लान', 'Abhi ka plan')}</span>}
              </button>
            );
          })}
        </div>
        {!isOwner ? (
          <p className="muted" style={{ margin: '12px 0 0', fontSize: 13 }}>{t('Only the shop owner can buy a plan.', 'प्लान सिर्फ़ दुकान का मालिक खरीद सकता है।', 'Plan sirf dukaan ka malik khareed sakta hai.')}</p>
        ) : (
          <div style={{ marginTop: 16 }}>
            <Button variant="primary" size="lg" loading={payBusy !== null} disabled={payBusy !== null || subLoading || isCurrent(selTier)}
              onClick={() => payOnline(selTier, cycle)}>
              {isCurrent(selTier) ? t('Current plan', 'अभी का प्लान', 'Abhi ka plan') : t(`Get ${planName(selTier)} — ${rupees(CHECKOUT_TOTALS[selTier][cycle])}`, `${planName(selTier)} लें — ${rupees(CHECKOUT_TOTALS[selTier][cycle])}`, `${planName(selTier)} lo — ${rupees(CHECKOUT_TOTALS[selTier][cycle])}`)}
            </Button>
            <p className="muted" style={{ margin: '8px 0 0', fontSize: 12 }}>
              {t('One-time payment — no auto-pay. UPI, card or netbanking. The plan switches on the moment the payment succeeds.', 'एक बार का पेमेंट — कोई auto-pay नहीं। UPI, कार्ड या नेटबैंकिंग। पेमेंट होते ही प्लान चालू हो जाएगा।', 'Ek baar ka payment — koi auto-pay nahi. UPI, card ya netbanking. Payment hote hi plan chalu ho jayega.')}
            </p>
          </div>
        )}
        <p className="muted" style={{ margin: '12px 0 0', fontSize: 12 }}>
          {t('Your plan now:', 'आपका प्लान अभी:', 'Aapka plan abhi:')} <b>{currentPlan ? planName(currentPlan) : '—'}</b>
          {subStatus === 'trial' ? ` · ${t('Free trial', 'फ्री ट्रायल', 'Free trial')}` : ''}
        </p>
      </div>
    </Modal>
  );
}

/** Sidebar / drawer Upgrade button — owner only, shows the current plan. */
export function UpgradeButton() {
  const { t } = useI18n();
  const { can, plan } = useSession();
  const { openPlanModal } = usePlanModal();
  if (!can.owner) return null;
  return (
    <button type="button" className="upgrade-btn" onClick={() => openPlanModal()}>
      <Sparkles size={16} aria-hidden />
      <span className="grow" style={{ textAlign: 'left' }}>
        <span style={{ display: 'block', fontWeight: 600 }}>{t('Upgrade plan', 'प्लान अपग्रेड करें', 'Plan upgrade karo')}</span>
        <span className="muted" style={{ display: 'block', fontSize: 12 }}>{plan ? planName(plan) : t('Free trial', 'फ्री ट्रायल', 'Free trial')}</span>
      </span>
    </button>
  );
}
