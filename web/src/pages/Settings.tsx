import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download, ImagePlus, Plus, Printer, Trash2, Upload } from 'lucide-react';
import { del, download, get, post, put, setToken } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useSession } from '../lib/session';
import { PLAN_CARDS, planName } from '../lib/plan';
import { offerBadge, offerLabel, usePlanPrices } from '../lib/planPrices';
import { rupees } from '../lib/format';
import type { Business, Me, Subscription } from '../lib/types';
import { resizeImage } from './mart/martApi';
import { INDIAN_STATES, SHOP_CATEGORIES } from './Setup';
import { PlanCompareTable, PlanDiffBox, usePlanModal, type BillingDetails, type PlanCycle, type PlanTier } from '../components/PlanCompareModal';
import { Badge, Button, Drawer, Empty, Field, Input, Modal, Panel, Segmented, Select, SkelRows, Tabs, useToast } from '../components/ui';
import { ExportMenu } from '../components/ExportMenu';
import { ImportForm } from '../components/ImportData';
import { ShopImagePick } from '../components/ShopImagePick';
import { PageHeader, usePageTitle } from '../components/shell/AppShell';

type Tab = 'shop' | 'staff' | 'plan' | 'data';

export default function SettingsPage() {
  const { t } = useI18n();
  const { can } = useSession();
  const [sp, setSp] = useSearchParams();
  usePageTitle(t('Settings', 'सेटिंग', 'Settings'));
  const want = (sp.get('tab') as Tab) || 'shop';
  const tab: Tab = can.owner ? want : 'shop';
  const set = (v: Tab) => { sp.set('tab', v); setSp(sp, { replace: true }); };
  return (
    <div className="page">
      <PageHeader title={t('Settings', 'सेटिंग', 'Settings')} sub={t('Your shop details, people, plan and data.', 'दुकान की जानकारी, लोग, प्लान और डेटा।', 'Dukaan ki jaankari, log, plan aur data.')} />
      {can.owner && <Tabs label="settings" value={tab} onChange={set} tabs={[
        { value: 'shop', label: t('Shop', 'दुकान', 'Dukaan') }, { value: 'staff', label: t('Staff', 'स्टाफ़', 'Staff') },
        { value: 'plan', label: t('Plan', 'प्लान', 'Plan') }, { value: 'data', label: t('Data', 'डेटा', 'Data') }]} />}
      <div style={{ marginTop: 16 }}>
        {tab === 'shop' && <ShopTab />}
        {tab === 'staff' && <StaffTab />}
        {tab === 'plan' && <PlanTab />}
        {tab === 'data' && <DataTab />}
      </div>
    </div>
  );
}

/* ---------- shop ---------- */
function ShopTab() {
  const { t, err } = useI18n();
  const { me, setBusiness, can } = useSession();
  const toast = useToast();
  const b = me!.business!;
  const [f, setF] = useState({ name: b.name, owner_name: b.owner_name, phone: b.phone, city: b.city, category: b.category || 'kirana', address: b.address || '', landmark: b.landmark || '', pincode: b.pincode || '', state: b.state || '', gst_enabled: b.gst_enabled, gstin: b.gstin || '', upi_id: b.upi_id || '', upi_payee_name: b.upi_payee_name || '', language: b.language });
  const [qr, setQr] = useState<string | null>(b.payment_qr);
  const [logo, setLogo] = useState<string | null>(b.logo);
  const [shopPhoto, setShopPhoto] = useState<string | null>(b.shop_photo);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const patch = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const dis = !can.owner;
  const pickQr = async (file?: File) => { if (!file) return; try { setQr(await resizeImage(file)); } catch { setError(t('That file is not an image.', 'यह फ़ाइल तस्वीर नहीं है।', 'Yeh file tasveer nahi hai.')); } };
  const save = async () => {
    if (!f.name.trim()) { setError(t('Shop name is needed.', 'दुकान का नाम चाहिए।', 'Dukaan ka naam chahiye.')); return; }
    setBusy(true); setError('');
    try {
      const r = await put<{ business: Business }>('/api/business', { ...f, payment_qr: qr || '', logo: logo || '', shop_photo: shopPhoto || '' });
      setBusiness(r.business); toast({ text: t('Settings saved', 'सेटिंग सेव हुई', 'Settings save hui') });
    } catch (e) { setError(err(e)); } finally { setBusy(false); }
  };
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
      {dis && <div className="banner banner-info">{t('Only the shop owner can change these.', 'इन्हें सिर्फ़ दुकान का मालिक बदल सकता है।', 'Inhe sirf dukaan ka malik badal sakta hai.')}</div>}
      <Panel title={t('Shop details', 'दुकान की जानकारी', 'Dukaan ki jaankari')}>
        <div className="stack" style={{ gap: 16 }}>
          <div className="form-2">
            <Field label={t('Shop name', 'दुकान का नाम', 'Dukaan ka naam')}>{(id) => <Input id={id} disabled={dis} value={f.name} onChange={(e) => patch({ name: e.target.value })} />}</Field>
            <Field label={t('Owner name', 'मालिक का नाम', 'Malik ka naam')}>{(id) => <Input id={id} disabled={dis} value={f.owner_name} onChange={(e) => patch({ owner_name: e.target.value })} />}</Field>
            <Field label={t('Shop phone', 'दुकान का फ़ोन', 'Dukaan ka phone')} hint={t('Day-end and report summaries go to this WhatsApp number.', 'दिन का हिसाब इसी WhatsApp नंबर पर जाएगा।', 'Din ka hisab isi WhatsApp number par jayega.')}>{(id) => <Input id={id} disabled={dis} inputMode="tel" value={f.phone} onChange={(e) => patch({ phone: e.target.value })} />}</Field>
            <Field label={t('Shop category', 'दुकान की category', 'Dukaan ki category')}>{(id) => (
              <Select id={id} disabled={dis} value={f.category} onChange={(e) => patch({ category: e.target.value })}>
                {SHOP_CATEGORIES.map((c) => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
              </Select>
            )}</Field>
            <Field label={t('City', 'शहर', 'Shehar')}>{(id) => <Input id={id} disabled={dis} value={f.city} onChange={(e) => patch({ city: e.target.value })} />}</Field>
            <Field label={t('State', 'राज्य', 'State')}>{(id) => (
              <Select id={id} disabled={dis} value={f.state} onChange={(e) => patch({ state: e.target.value })}>
                <option value="">—</option>
                {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            )}</Field>
          </div>
          <Field label={t('Shop address', 'दुकान का पता', 'Dukaan ka address')}>{(id) => <Input id={id} disabled={dis} value={f.address} onChange={(e) => patch({ address: e.target.value })} />}</Field>
          <Field label={t('Landmark', 'आस-पास की पहचान', 'Landmark')}>{(id) => <Input id={id} disabled={dis} value={f.landmark} onChange={(e) => patch({ landmark: e.target.value })} />}</Field>
          <Field label={t('PIN code', 'PIN code', 'PIN code')}>{(id) => <Input id={id} disabled={dis} inputMode="numeric" maxLength={6} value={f.pincode} onChange={(e) => patch({ pincode: e.target.value })} />}</Field>
          <Field label={t('Language for messages to customers', 'ग्राहकों को भेजे संदेश की भाषा', 'Customers ko bheje message ki bhasha')}>{() => <Segmented label="language" value={f.language} onChange={(v) => patch({ language: v })} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिंदी' }, { value: 'hg', label: 'Hinglish' }]} />}</Field>
        </div>
      </Panel>
      <Panel title={t('Logo and shop photo', 'लोगो और दुकान की फ़ोटो', 'Logo aur dukaan ki photo')}>
        <div className="sip-row">
          <ShopImagePick kind="logo" value={logo} onChange={setLogo} onError={setError} shopName={f.name} disabled={dis} />
          <ShopImagePick kind="photo" value={shopPhoto} onChange={setShopPhoto} onError={setError} disabled={dis} />
        </div>
      </Panel>
      <Panel title="GST">
        <div className="stack" style={{ gap: 16 }}>
          <label className="row" style={{ gap: 10, cursor: dis ? 'default' : 'pointer' }}>
            <input type="checkbox" disabled={dis} checked={f.gst_enabled} onChange={(e) => patch({ gst_enabled: e.target.checked })} style={{ width: 18, height: 18 }} />
            <span><b>{t('My shop charges GST', 'मेरी दुकान GST लेती है', 'Meri dukaan GST leti hai')}</b><span className="muted" style={{ display: 'block' }}>{t('Bills show GST split and the GST reports turn on.', 'बिल में GST अलग दिखेगा और GST रिपोर्ट चालू होंगी।', 'Bill me GST alag dikhega aur GST report chalu hongi.')}</span></span>
          </label>
          {f.gst_enabled && <Field label="GSTIN">{(id) => <Input id={id} disabled={dis} value={f.gstin} maxLength={15} onChange={(e) => patch({ gstin: e.target.value.toUpperCase() })} placeholder="22AAAAA0000A1Z5" />}</Field>}
        </div>
      </Panel>
      <Panel title={t('Getting paid by UPI', 'UPI से पैसे पाना', 'UPI se paise paana')}>
        <div className="stack" style={{ gap: 16 }}>
          <div className="form-2">
            <Field label="UPI ID" hint={t('Shown as a pay link on bills.', 'बिल पर पेमेंट लिंक के रूप में दिखेगा।', 'Bill par payment link ke roop me dikhega.')}>{(id) => <Input id={id} disabled={dis} value={f.upi_id} onChange={(e) => patch({ upi_id: e.target.value.trim() })} placeholder="shopname@upi" />}</Field>
            <Field label={t('Name on UPI', 'UPI पर नाम', 'UPI par naam')}>{(id) => <Input id={id} disabled={dis} value={f.upi_payee_name} onChange={(e) => patch({ upi_payee_name: e.target.value })} />}</Field>
          </div>
          <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
            {qr ? <img className="qr-prev" src={qr} alt={t('Your UPI QR', 'आपका UPI QR', 'Aapka UPI QR')} /> : <div className="qr-prev" style={{ display: 'grid', placeItems: 'center', color: 'var(--ink-3)' }}><ImagePlus size={28} /></div>}
            <div className="stack" style={{ gap: 8 }}>
              <span className="muted" style={{ maxWidth: 340 }}>{t('Upload your own UPI QR to print on bills.', 'अपना UPI QR डालें, बिल पर छपेगा।', 'Apna UPI QR daalo, bill par chhapega.')}</span>
              {!dis && <div className="row" style={{ gap: 8 }}>
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}><Upload size={14} /> {t('Choose image', 'तस्वीर चुनें', 'Tasveer chuno')}<input type="file" accept="image/*" hidden onChange={(e) => pickQr(e.target.files?.[0])} /></label>
                {qr && <Button size="sm" variant="ghost" onClick={() => setQr(null)}>{t('Remove', 'हटाएं', 'Hatao')}</Button>}
              </div>}
            </div>
          </div>
        </div>
      </Panel>
      {error && <div className="banner banner-owed" role="alert">{error}</div>}
      {!dis && <div><Button variant="primary" loading={busy} onClick={save}>{t('Save settings', 'सेटिंग सेव करें', 'Settings save karo')}</Button></div>}
    </div>
  );
}

/* ---------- staff ---------- */
interface StaffRow { id: number; name: string; email: string; role: string; access: string }
function StaffTab() {
  const { t, err } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['staff'], queryFn: () => get<{ staff: StaffRow[] }>('/api/staff') });
  const [adding, setAdding] = useState(false);
  const [gone, setGone] = useState<StaffRow | null>(null);
  const label = (a: string) => a === 'billing' ? t('Billing only', 'सिर्फ़ बिलिंग', 'Sirf billing') : a === 'stock' ? t('Stock only', 'सिर्फ़ stock', 'Sirf stock') : t('Everything except money', 'पैसे के हिसाब को छोड़कर सब', 'Paise ke hisab ko chhodkar sab');
  const remove = async () => { if (!gone) return; try { await del(`/api/staff/${gone.id}`); qc.invalidateQueries({ queryKey: ['staff'] }); toast({ text: t('Staff removed', 'स्टाफ़ हटाया', 'Staff hataya') }); setGone(null); } catch (e) { toast({ text: err(e), tone: 'error' }); } };
  return (
    <div style={{ maxWidth: 760 }}>
      <Panel title={t('People who can log in', 'जो लॉगिन कर सकते हैं', 'Jo login kar sakte hain')} bodyClass="" action={<Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>{t('Add staff', 'स्टाफ़ जोड़ें', 'Staff jodo')}</Button>}>
        {q.isLoading ? <div className="panel-body"><SkelRows rows={3} /></div> : (
          <div className="list">{(q.data?.staff || []).map((s) => (
            <div key={s.id} className="list-row">
              <div className="grow" style={{ minWidth: 0 }}><div className="title ellipsis">{s.name}</div><div className="meta ellipsis">{s.email}</div></div>
              {s.role === 'owner' ? <Badge tone="accent">{t('Owner', 'मालिक', 'Malik')}</Badge> : <><Badge plain>{label(s.access)}</Badge><button className="icon-btn icon-btn-sm" aria-label={t('Remove', 'हटाएं', 'Hatao')} onClick={() => setGone(s)}><Trash2 size={15} /></button></>}
            </div>))}</div>
        )}
      </Panel>
      <AddStaff open={adding} onClose={() => setAdding(false)} />
      <Modal open={!!gone} onClose={() => setGone(null)} label={t('Remove staff', 'स्टाफ़ हटाएं', 'Staff hatao')}>
        <div className="stack" style={{ gap: 12, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t('Remove', 'हटाएं', 'Hatao')} {gone?.name}?</h2>
          <p className="muted" style={{ margin: 0 }}>{t('They are logged out right away and cannot sign in again.', 'वे तुरंत लॉग आउट हो जाएँगे और दोबारा लॉगिन नहीं कर पाएँगे।', 'Woh turant logout ho jayenge aur dobara login nahi kar payenge.')}</p>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}><Button onClick={() => setGone(null)}>{t('Keep', 'रहने दें', 'Rehne do')}</Button><Button variant="danger" onClick={remove}>{t('Remove', 'हटाएं', 'Hatao')}</Button></div>
        </div>
      </Modal>
    </div>
  );
}
function AddStaff({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, err } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [access, setAccess] = useState('billing');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { if (open) { setName(''); setEmail(''); setPassword(''); setAccess('billing'); setError(''); } }, [open]);
  const save = async () => {
    setBusy(true); setError('');
    try { await post('/api/staff', { name, email, password, access }); qc.invalidateQueries({ queryKey: ['staff'] }); toast({ text: t('Staff added', 'स्टाफ़ जुड़ गया', 'Staff jud gaya') }); onClose(); }
    catch (e) { setError(err(e)); } finally { setBusy(false); }
  };
  return (
    <Drawer open={open} onClose={onClose} title={t('Add staff', 'स्टाफ़ जोड़ें', 'Staff jodo')} footer={<><span className="grow" /><Button onClick={onClose}>{t('Cancel', 'रद्द', 'Cancel')}</Button><Button variant="primary" loading={busy} onClick={save}>{t('Add', 'जोड़ें', 'Jodo')}</Button></>}>
      <div className="stack" style={{ gap: 16 }}>
        <Field label={t('Name', 'नाम', 'Naam')}>{(id) => <Input id={id} autoFocus value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label={t('Password', 'पासवर्ड', 'Password')} hint={t('At least 8 characters. Share it with them yourself.', 'कम से कम 8 अक्षर। उन्हें खुद बताएं।', 'Kam se kam 8 akshar. Unhe khud batao.')}>{(id) => <Input id={id} type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <Field label={t('What can they use?', 'वे क्या इस्तेमाल कर सकते हैं?', 'Woh kya use kar sakte hain?')}>{(id) => <Select id={id} value={access} onChange={(e) => setAccess(e.target.value)}>
          <option value="billing">{t('Billing and customers only', 'सिर्फ़ बिलिंग और ग्राहक', 'Sirf billing aur customers')}</option>
          <option value="stock">{t('Stock and purchases only', 'सिर्फ़ stock और खरीद', 'Sirf stock aur khareed')}</option>
          <option value="all">{t('Billing and stock', 'बिलिंग और stock दोनों', 'Billing aur stock dono')}</option></Select>}</Field>
        <p className="muted" style={{ margin: 0 }}>{t('Reports, expenses, settings and history stay with you.', 'रिपोर्ट, खर्चा, सेटिंग और हिस्ट्री सिर्फ़ आपके पास रहेंगे।', 'Report, kharcha, settings aur history sirf aapke paas rahenge.')}</p>
        {error && <div className="banner banner-owed" role="alert">{error}</div>}
      </div>
    </Drawer>
  );
}

/* ---------- plan ---------- */
interface SubState extends Subscription { plan_code: string | null; grace_days: number }
interface Plan { code: string; name: string; duration_days: number; price: number }
interface SubPay { id: number; plan_code: string; amount: number; status: string; invoice_no: string | null; created_at: string; tier: string | null; billing?: BillingDetails | null }

// Billing details for the checkout step, pre-filled from the shop's
// workspace (owner name, shop name, address, city, state, GSTIN, phone)
// and the owner's email — the owner checks and corrects them before
// paying. They are stored on the payment row for the invoice.
function billingDefaults(me: Me | null | undefined): BillingDetails {
  const b = me?.business;
  return {
    name: (b?.owner_name || me?.user?.name || '').trim(),
    business: (b?.name || '').trim(),
    address: (b?.address || '').trim(),
    city: (b?.city || '').trim(),
    state: (b?.state || '').trim(),
    gstin: (b?.gstin || '').trim().toUpperCase(),
    email: (me?.user?.email || '').trim(),
    phone: (b?.phone || me?.user?.mobile || '').replace(/\D/g, '').slice(-10),
  };
}

function PlanTab() {
  const { t, err } = useI18n();
  const toast = useToast();
  const { me, refresh } = useSession();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const q = useQuery({ queryKey: ['subscription'], queryFn: () => get<{ subscription: SubState; plans: Plan[]; payments: SubPay[]; gateway_configured: boolean; cashfree_configured: boolean; cashfree_mode?: 'TEST' | 'PROD'; plan?: string; plan_tier?: string }>('/api/subscription') });
  const [tierBusy, setTierBusy] = useState<string | null>(null);
  const { payOnline, payBusy } = usePlanModal();
  const d = q.data;
  // --- 3-step purchase flow: 1 Compare → 2 Choose → 3 Checkout ---
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selTier, setSelTier] = useState<PlanTier>('everything');
  const [cycle, setCycle] = useState<PlanCycle>('monthly');
  // An Upgrade tap can preselect a tier (?tier=billing|everything,
  // from a locked nav item or a PlanLock prompt): it wins over the
  // saved-tier default, and the flow restarts at Step 1 (Compare) so
  // the whole purchase happens from the Plan page.
  const tierParam = sp.get('tier');
  useEffect(() => {
    if (tierParam === 'billing' || tierParam === 'everything') { setSelTier(tierParam); setStep(1); }
  }, [tierParam]);
  const [billing, setBilling] = useState<BillingDetails>(() => billingDefaults(me));
  const [checkoutError, setCheckoutError] = useState('');
  const patchBilling = (p: Partial<BillingDetails>) => setBilling((x) => ({ ...x, ...p }));
  // The session may load after this tab mounts: fill any still-empty
  // billing field once, and never overwrite what the owner typed.
  const prefilledRef = useRef(false);
  useEffect(() => {
    if (prefilledRef.current || !me?.business) return;
    prefilledRef.current = true;
    setBilling((prev) => {
      const dflt = billingDefaults(me);
      const next = { ...prev };
      (Object.keys(dflt) as (keyof BillingDetails)[]).forEach((k) => { if (!next[k]) next[k] = dflt[k]; });
      return next;
    });
  }, [me]);
  // Default the chooser to the shop's saved paid tier, if it has one —
  // unless an Upgrade tap preselected a tier in the URL.
  useEffect(() => {
    if (tierParam === 'billing' || tierParam === 'everything') return;
    if (d?.plan_tier === 'billing' || d?.plan_tier === 'everything') setSelTier(d.plan_tier);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.plan_tier, tierParam]);
  // Back from Cashfree checkout (JS SDK redirect, ?payment=<our order id>):
  // ask the backend to confirm the order status (the webhook is the
  // source of truth; this covers a delayed or missed one), then lift
  // the lock in this same session — no re-login.
  useEffect(() => {
    const oid = sp.get('payment');
    if (!oid) return;
    let alive = true;
    (async () => {
      try {
        const r = await get<{ ok: boolean; status?: string; payment?: SubPay }>(`/api/payments/status/${encodeURIComponent(oid)}`);
        if (!alive) return;
        if (r.payment?.status === 'approved') toast({ text: t('Payment done — your plan is active.', 'पेमेंट हो गया — प्लान चालू हो गया।', 'Payment ho gaya — plan chalu ho gaya.') });
        else if (r.status === 'failed') toast({ text: t('Payment did not go through — please try again.', 'पेमेंट नहीं हुआ — दोबारा कोशिश करें।', 'Payment nahi hua — dobara koshish karo.'), tone: 'error' });
        else toast({ text: t('Payment is being confirmed — check back in a minute.', 'पेमेंट जाँच में है — एक मिनट में देखें।', 'Payment jaanch me hai — ek minute me dekho.') });
      } catch (e) { if (alive) toast({ text: err(e), tone: 'error' }); }
      qc.invalidateQueries({ queryKey: ['subscription'] });
      await refresh();
      const next = new URLSearchParams(sp); next.delete('payment'); setSp(next, { replace: true });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!d) return <SkelRows rows={5} />;
  const s = d.subscription;
  const stat = { none: t('Not started — set up your shop to begin the free trial', 'शुरू नहीं हुआ — मुफ़्त trial के लिए दुकान setup करें', 'Shuru nahi hua — free trial ke liye dukaan setup karo'), trial: t('Free trial', 'फ्री ट्रायल', 'Free trial'), active: t('Active', 'चालू', 'Chalu'), grace: t('Ended — grace period', 'खत्म — grace period', 'Khatam — grace period'), expired: t('Ended — read-only', 'खत्म — सिर्फ़ देख सकते हैं', 'Khatam — sirf dekh sakte ho'), blocked: t('Paused', 'रोका गया', 'Roka gaya') }[s.status] || s.status;
  // "Already yours" only when it is the saved tier of an ACTIVE paid
  // period — during the free trial the effective plan reads as Gold but
  // nothing is bought yet. Paying again for the same tier is allowed:
  // it extends the plan from the current end date (a renewal).
  const isCurrent = (tier: PlanTier) => d.plan_tier === tier && s.status !== 'trial';
  // Live prices (29 Nov 2026): the admin-set base prices + active offers
  // from /api/public/plan-prices. BASE_PRICES / CHECKOUT_TOTALS are only
  // the fallback while that fetch loads — the server is what charges.
  const { prices: livePrices } = usePlanPrices();
  const base = livePrices[selTier][cycle].effective;
  const total = livePrices[selTier][cycle].total;
  const gst = Math.round((total - base) * 100) / 100;
  const cycleLabel = cycle === 'monthly' ? t('Monthly · 1 month', 'महीने का · 1 महीना', 'Monthly · 1 month') : t('Yearly · 1 year', 'साल का · 1 साल', 'Yearly · 1 year');
  const stayFree = async () => {
    setTierBusy('free');
    try {
      await post('/api/subscription/plan', { plan: 'free' });
      qc.invalidateQueries({ queryKey: ['subscription'] });
      await refresh();
      toast({ text: t('Plan set to Udhaar (Free).', 'प्लान Udhaar (फ्री) हो गया।', 'Plan Udhaar (Free) ho gaya.') });
    } catch (e) { toast({ text: err(e), tone: 'error' }); } finally { setTierBusy(null); }
  };
  const pay = () => {
    const phone = billing.phone.replace(/\D/g, '').slice(-10);
    if (!billing.name.trim()) { setCheckoutError(t('Your name is needed for billing.', 'बिलिंग के लिए आपका नाम चाहिए।', 'Billing ke liye aapka naam chahiye.')); return; }
    if (phone.length !== 10) { setCheckoutError(t('A 10-digit phone number is needed for billing.', 'बिलिंग के लिए 10 अंकों का फ़ोन नंबर चाहिए।', 'Billing ke liye 10 digit ka phone number chahiye.')); return; }
    if (billing.email.trim() && !billing.email.includes('@')) { setCheckoutError(t('That email does not look right.', 'यह email सही नहीं लग रहा।', 'Yeh email sahi nahi lag raha.')); return; }
    if (billing.gstin.trim() && billing.gstin.trim().length !== 15) { setCheckoutError(t('GSTIN is 15 characters — check it and try again.', 'GSTIN 15 अक्षरों का होता है — जाँचकर दोबारा कोशिश करें।', 'GSTIN 15 characters ka hota hai — check karke dobara try karo.')); return; }
    setCheckoutError('');
    payOnline(selTier, cycle, { ...billing, phone, gstin: billing.gstin.trim().toUpperCase(), name: billing.name.trim(), business: billing.business.trim(), email: billing.email.trim() });
  };
  const invoice = async (id: number) => {
    try {
      const r = await get<{ invoice: { invoice_no: string; date: string; plan_name: string; plan_code: string; period_from: string; period_to: string; method: string; reference: string; amount: number; business?: { name?: string; owner_name?: string } } }>(`/api/subscription/invoice/${id}`);
      const i = r.invoice; const w = window.open('', '_blank', 'width=720,height=800'); if (!w) return;
      const esc = (x: string) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
      w.document.write(`<!doctype html><title>${esc(i.invoice_no)}</title><body style="font:15px system-ui;padding:40px;max-width:600px;margin:auto"><h2>DILIGENCE — Subscription invoice</h2><p>${esc(i.invoice_no)} · ${esc(i.date)}</p><table style="width:100%;border-collapse:collapse">${[['Billed to', i.business?.name || i.business?.owner_name || ''], ['Plan', `${i.plan_name} (${i.plan_code})`], ['Period', `${i.period_from.slice(0, 10)} → ${i.period_to.slice(0, 10)}`], ['Payment', `${i.method}${i.reference ? ' · ref ' + i.reference : ''}`], ['Total paid', rupees(i.amount)]].map(([a, b]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #ddd">${esc(a)}</td><td style="padding:8px 0;border-bottom:1px solid #ddd;text-align:right">${esc(String(b))}</td></tr>`).join('')}</table><script>window.print()<\/script>`);
      w.document.close();
    } catch (e) { toast({ text: err(e), tone: 'error' }); }
  };
  const stepLabels = [
    { n: 1 as const, label: t('Compare', 'तुलना करें', 'Compare karo') },
    { n: 2 as const, label: t('Choose', 'चुनें', 'Chuno') },
    { n: 3 as const, label: t('Checkout', 'चेकआउट', 'Checkout') },
  ];
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
      <div className="banner banner-info">
        {t('Your plan now:', 'आपका प्लान अभी:', 'Aapka plan abhi:')} <b>{d.plan ? planName(d.plan) : t('No plan yet', 'अभी कोई प्लान नहीं', 'Abhi koi plan nahi')}</b>
        {` · ${stat}`}
        {s.ends_at ? ` · ${t('Valid till', 'कब तक', 'Kab tak')} ${s.ends_at.slice(0, 10)}${s.days_left >= 0 ? ` (${s.days_left} ${t('days', 'दिन', 'din')})` : ''}` : ''}
      </div>
      {/* Renewal reminder (30 Nov 2026, founder): a paid plan with 7 or
          fewer days left, or in grace — "Renew", never "Upgrade". The
          button jumps to checkout with the current paid tier preselected
          (paying again extends it from the current end date). */}
      {s.renewal_due && (
        <div className="banner banner-warn" role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="grow">
            {s.renewal_due.ended
              ? t(`Your ${planName(d.plan)} plan has ended — renew to keep all features.`, `आपका ${planName(d.plan)} प्लान खत्म हो गया है — सभी features चालू रखने के लिए renew करें।`, `Aapka ${planName(d.plan)} plan khatam ho gaya hai — sab features chalu rakhne ke liye renew karo.`)
              : t(`Your ${planName(d.plan)} plan ends in ${s.renewal_due.daysLeft} days — renew to keep all features.`, `आपका ${planName(d.plan)} प्लान ${s.renewal_due.daysLeft} दिन में खत्म होगा — सभी features चालू रखने के लिए renew करें।`, `Aapka ${planName(d.plan)} plan ${s.renewal_due.daysLeft} din me khatam hoga — sab features chalu rakhne ke liye renew karo.`)}
          </span>
          <Button variant="primary" size="sm" onClick={() => { const cur = (d.plan_tier === 'billing' || d.plan_tier === 'everything') ? d.plan_tier : 'everything'; setSelTier(cur); setStep(3); }}>{t('Renew now', 'अभी renew करें', 'Abhi renew karo')}</Button>
        </div>
      )}
      <div className="plan-steps" role="group" aria-label={t('Plan purchase steps', 'प्लान खरीदने के steps', 'Plan khareedne ke steps')}>
        {stepLabels.map((st) => (
          <button key={st.n} type="button" className={`plan-step ${step === st.n ? 'on' : ''} ${step > st.n ? 'done' : ''}`} disabled={st.n > step} onClick={() => setStep(st.n)}>
            <span className="plan-step-n">{st.n}</span><span>{st.label}</span>
          </button>
        ))}
      </div>
      {step === 1 && (
        <Panel title={t('Compare plans', 'प्लान तुलना करें', 'Plans compare karo')}>
          <div className="stack" style={{ gap: 12 }}>
            <PlanDiffBox />
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {t(`Ten things are the same in both. Six things are only in Gold — that is the whole ₹${Math.max(0, livePrices.everything.monthly.effective - livePrices.billing.monthly.effective)} difference.`, `दस चीज़ें दोनों में एक जैसी हैं। छह चीज़ें सिर्फ़ Gold में हैं — यही पूरे ₹${Math.max(0, livePrices.everything.monthly.effective - livePrices.billing.monthly.effective)} का फ़र्क है।`, `Das cheezein dono me same hain. Chhe cheezein sirf Gold me hain — yahi poore ₹${Math.max(0, livePrices.everything.monthly.effective - livePrices.billing.monthly.effective)} ka difference hai.`)}
            </p>
            <PlanCompareTable />
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {t(`Silver ₹${livePrices.billing.monthly.effective}/month (₹${livePrices.billing.yearly.effective}/year) · Gold ₹${livePrices.everything.monthly.effective}/month (₹${livePrices.everything.yearly.effective}/year) · + 18% GST on payment.`, `Silver ₹${livePrices.billing.monthly.effective}/महीना (₹${livePrices.billing.yearly.effective}/साल) · Gold ₹${livePrices.everything.monthly.effective}/महीना (₹${livePrices.everything.yearly.effective}/साल) · पेमेंट पर + 18% GST।`, `Silver ₹${livePrices.billing.monthly.effective}/month (₹${livePrices.billing.yearly.effective}/year) · Gold ₹${livePrices.everything.monthly.effective}/month (₹${livePrices.everything.yearly.effective}/year) · payment par + 18% GST.`)}
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="primary" onClick={() => setStep(2)}>{t('Choose a plan', 'प्लान चुनें', 'Plan chuno')} →</Button>
            </div>
          </div>
        </Panel>
      )}
      {step === 2 && (
        <Panel title={t('Choose your plan', 'अपना प्लान चुनें', 'Apna plan chuno')}>
          <div className="stack" style={{ gap: 12 }}>
            <div className="plan-modal-toggle">
              <Segmented<PlanCycle> label={t('Billing period', 'बिलिंग अवधि', 'Billing period')} value={cycle} onChange={setCycle} size="lg"
                options={[
                  { value: 'monthly', label: t('Monthly · 1 month', 'महीने का · 1 महीना', 'Monthly · 1 month') },
                  { value: 'yearly', label: t('Yearly · 1 year', 'साल का · 1 साल', 'Yearly · 1 year') },
                ]} />
            </div>
            <div className="plan-pick-grid">
              {(['billing', 'everything'] as const).map((tier) => {
                const card = PLAN_CARDS.find((c) => c.tier === tier)!;
                const info = livePrices[tier][cycle];
                const total = info.total;
                const selected = selTier === tier;
                const current = isCurrent(tier);
                // Offer display (29 Nov 2026): struck-through original total
                // beside the discounted total, plus a big badge carrying the
                // admin-typed offer name. Base total mirrors the server's
                // total formula (round2(base * 1.18), min 1).
                const badge = offerBadge(info.offer, info.free_days, info.free_offer);
                const baseTotal = Math.max(1, Math.round(info.base * 1.18 * 100) / 100);
                return (
                  <button key={tier} type="button" className={`plan-pick ${selected ? 'sel' : ''}`} onClick={() => setSelTier(tier)} aria-pressed={selected}>
                    <span className="plan-pick-name">{card.name}{card.hero ? ` · ${t('Most popular', 'सबसे लोकप्रिय', 'Sabse popular')}` : ''}</span>
                    <span className="plan-pick-price-row">
                      {info.offer && info.base > info.effective && <s className="plan-pick-was">{rupees(baseTotal)}</s>}
                      <span className="plan-pick-price">{rupees(total)}</span>
                    </span>
                    <span className="muted" style={{ fontSize: 12 }}>{rupees(info.effective)} {t('+ 18% GST', '+ 18% GST', '+ 18% GST')} · {cycleLabel}</span>
                    {badge && <span className="plan-pick-offer-big"><span>{badge.name}</span>{badge.saving && <span className="plan-pick-offer-save">{badge.saving}</span>}</span>}
                    {current && <span className="plan-pick-current">{t('Current plan', 'अभी का प्लान', 'Abhi ka plan')}</span>}
                  </button>
                );
              })}
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {t('One-time payment — no auto-pay. The plan switches on the moment the payment succeeds.', 'एक बार का पेमेंट — कोई auto-pay नहीं। पेमेंट होते ही प्लान चालू हो जाएगा।', 'Ek baar ka payment — koi auto-pay nahi. Payment hote hi plan chalu ho jayega.')}
            </p>
            <div>
              <Button variant="ghost" size="sm" loading={tierBusy === 'free'} disabled={d.plan === 'free' || tierBusy !== null} onClick={stayFree}>
                {t('Or stay on Udhaar (free) — khata + Mart only', 'या Udhaar (फ्री) पर रहें — सिर्फ़ खाता + Mart', 'Ya Udhaar (free) par raho — sirf khata + Mart')}
              </Button>
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <Button onClick={() => setStep(1)}>{t('Back', 'वापस', 'Back')}</Button>
              <Button variant="primary" onClick={() => setStep(3)}>{t('Continue to checkout', 'चेकआउट पर जाएं', 'Checkout par jao')} →</Button>
            </div>
          </div>
        </Panel>
      )}
      {step === 3 && (
        <Panel title={t('Checkout', 'चेकआउट', 'Checkout')}>
          <div className="stack" style={{ gap: 16 }}>
            <div className="sum-lines">
              <div className="sum-line"><span>{planName(selTier)} · {cycleLabel}</span><b>{rupees(total)}</b></div>
              <div className="sum-line"><span>{t('Plan price', 'प्लान का भाव', 'Plan ka price')}</span><span>{rupees(base)}</span></div>
              {livePrices[selTier][cycle].offer && (
                <div className="sum-line"><span>{t('Offer', 'ऑफर', 'Offer')} — {offerLabel(livePrices[selTier][cycle].offer, 0)}</span><span><s className="muted">{rupees(livePrices[selTier][cycle].base)}</s> {rupees(base)}</span></div>
              )}
              {livePrices[selTier][cycle].free_days > 0 && (
                <div className="sum-line"><span>{t('Free days included', 'फ्री दिन शामिल', 'Free days included')}</span><span>{livePrices[selTier][cycle].free_days} {t('days', 'दिन', 'din')}</span></div>
              )}
              <div className="sum-line"><span>{t('GST (18%)', 'GST (18%)', 'GST (18%)')}</span><span>{rupees(gst)}</span></div>
              <div className="sum-line"><span><b>{t('Total to pay', 'कुल पेमेंट', 'Total payment')}</b></span><b>{rupees(total)}</b></div>
            </div>
            {isCurrent(selTier) && (
              <div className="banner banner-info">{t('You already have this plan — paying again extends it from the current end date.', 'यह प्लान आपके पास पहले से है — दोबारा पेमेंट करने पर यह मौजूदा खत्म होने की तारीख से आगे बढ़ेगा।', 'Yeh plan aapke paas pehle se hai — dobara payment karne par yeh current end date se aage badhega.')}</div>
            )}
            <div className="stack" style={{ gap: 12 }}>
              <div style={{ fontWeight: 600 }}>{t('Billing details', 'बिलिंग जानकारी', 'Billing details')}</div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Pre-filled from your shop — check and correct if needed. These details go on the payment record.', 'आपकी दुकान से पहले से भरा हुआ है — जाँचकर ज़रूरत हो तो बदलें। ये जानकारी पेमेंट रिकॉर्ड पर जाएगी।', 'Aapki dukaan se pre-filled hai — check karke zaroorat ho to badlo. Yeh details payment record par jayengi.')}</p>
              <div className="form-2">
                <Field label={t('Your name', 'आपका नाम', 'Aapka naam')}>{(id) => <Input id={id} value={billing.name} onChange={(e) => patchBilling({ name: e.target.value })} />}</Field>
                <Field label={t('Business / shop name', 'बिज़नेस / दुकान का नाम', 'Business / dukaan ka naam')}>{(id) => <Input id={id} value={billing.business} onChange={(e) => patchBilling({ business: e.target.value })} />}</Field>
                <Field label="Email">{(id) => <Input id={id} type="email" value={billing.email} onChange={(e) => patchBilling({ email: e.target.value })} />}</Field>
                <Field label={t('Phone', 'फ़ोन', 'Phone')}>{(id) => <Input id={id} inputMode="tel" maxLength={10} value={billing.phone} onChange={(e) => patchBilling({ phone: e.target.value.replace(/\D/g, '') })} />}</Field>
              </div>
              <Field label={t('Address', 'पता', 'Address')}>{(id) => <Input id={id} value={billing.address} onChange={(e) => patchBilling({ address: e.target.value })} />}</Field>
              <div className="form-2">
                <Field label={t('City', 'शहर', 'Shehar')}>{(id) => <Input id={id} value={billing.city} onChange={(e) => patchBilling({ city: e.target.value })} />}</Field>
                <Field label={t('State', 'राज्य', 'State')}>{(id) => (
                  <Select id={id} value={billing.state} onChange={(e) => patchBilling({ state: e.target.value })}>
                    <option value="">—</option>
                    {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </Select>
                )}</Field>
                <Field label="GSTIN">{(id) => <Input id={id} value={billing.gstin} maxLength={15} onChange={(e) => patchBilling({ gstin: e.target.value.toUpperCase() })} placeholder="22AAAAA0000A1Z5" />}</Field>
              </div>
            </div>
            {checkoutError && <div className="banner banner-owed" role="alert">{checkoutError}</div>}
            {!d.cashfree_configured ? <p className="muted" style={{ margin: 0 }}>{t('Card / online payment is not live yet.', 'कार्ड / ऑनलाइन पेमेंट अभी चालू नहीं है।', 'Card / online payment abhi chalu nahi hai.')}</p> : (
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <Button onClick={() => setStep(2)}>{t('Back', 'वापस', 'Back')}</Button>
                <Button variant="primary" size="lg" loading={payBusy !== null} disabled={payBusy !== null} onClick={pay}>{t(`Pay ${rupees(total)}`, `${rupees(total)} पेमेंट करें`, `${rupees(total)} payment karo`)}</Button>
              </div>
            )}
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              {t('One-time payment — no auto-pay. UPI, card or netbanking. The plan switches on the moment the payment succeeds.', 'एक बार का पेमेंट — कोई auto-pay नहीं। UPI, कार्ड या नेटबैंकिंग। पेमेंट होते ही प्लान चालू हो जाएगा।', 'Ek baar ka payment — koi auto-pay nahi. UPI, card ya netbanking. Payment hote hi plan chalu ho jayega.')}
            </p>
          </div>
        </Panel>
      )}
      <details className="plan-details">
        <summary>{t('Past payments', 'पिछले पेमेंट', 'Past payments')}</summary>
        <div className="stack" style={{ gap: 16, marginTop: 12 }}>
          {!!d.payments.length && (
            <Panel title={t('Payments', 'पेमेंट', 'Payments')} bodyClass=""><div className="table-wrap"><table className="table table-dense">
              <thead><tr><th>{t('Date', 'तारीख', 'Date')}</th><th>{t('Plan', 'प्लान', 'Plan')}</th><th className="r">{t('Amount', 'रकम', 'Rakam')}</th><th>{t('Status', 'स्थिति', 'Status')}</th><th /></tr></thead>
              <tbody>{d.payments.map((p) => <tr key={p.id}><td>{p.created_at.slice(0, 10)}</td><td>{p.tier ? `${planName(p.tier)} · ${p.plan_code}` : p.plan_code}</td><td className="r num">{rupees(p.amount)}</td>
                <td><Badge tone={p.status === 'approved' ? 'in' : p.status === 'pending' || p.status === 'gateway_pending' ? 'warn' : 'owed'}>{p.status === 'approved' ? t('Confirmed', 'पक्का', 'Pakka') : p.status === 'pending' ? t('Checking', 'जाँच में', 'Jaanch me') : p.status === 'gateway_pending' ? t('Waiting for payment', 'पेमेंट का इंतज़ार', 'Payment ka intezaar') : p.status === 'gateway_failed' ? t('Failed', 'नाकाम', 'Nakaam') : p.status}</Badge></td>
                <td className="r">{p.status === 'approved' && p.invoice_no && <Button size="sm" icon={<Printer size={14} />} onClick={() => invoice(p.id)}>{p.invoice_no}</Button>}</td></tr>)}</tbody>
            </table></div></Panel>
          )}
        </div>
      </details>
    </div>
  );
}

/* ---------- data: backups, exports, import ---------- */
interface Snap { id: number; kind: string; size: number; created_at: string }
function DataTab() {
  const { t, err } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['backups'], queryFn: () => get<{ snapshots: Snap[]; auto_backup: { retention: number; last_auto_at: string | null } }>('/api/backups') });
  const [restore, setRestore] = useState<Snap | null>(null); const [busy, setBusy] = useState(false);
  const fail = (e: unknown) => toast({ text: err(e), tone: 'error' });
  const kind = (k: string) => k === 'auto' ? t('Automatic', 'अपने आप', 'Apne aap') : k === 'manual' ? t('Manual', 'हाथ से', 'Haath se') : t('Before restore', 'Restore से पहले', 'Restore se pehle');
  const make = async () => { setBusy(true); try { await post('/api/backups'); qc.invalidateQueries({ queryKey: ['backups'] }); toast({ text: t('Backup saved', 'बैकअप बन गया', 'Backup ban gaya') }); } catch (e) { fail(e); } finally { setBusy(false); } };
  const doRestore = async () => { if (!restore) return; setBusy(true); try { await post(`/api/backups/${restore.id}/restore`); qc.invalidateQueries(); toast({ text: t('Restored — your data is back to that backup.', 'वापस आ गया — डेटा उस बैकअप जैसा हो गया।', 'Wapas aa gaya — data us backup jaisa ho gaya.') }); setRestore(null); } catch (e) { fail(e); } finally { setBusy(false); } };
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
      <Panel title={t('Backups', 'बैकअप', 'Backups')} bodyClass="" action={<Button size="sm" variant="primary" icon={<Archive size={14} />} loading={busy} onClick={make}>{t('Back up now', 'अभी बैकअप लें', 'Abhi backup lo')}</Button>}>
        <p className="muted panel-body" style={{ margin: 0, paddingBottom: 0 }}>{q.data ? t(`Backs up by itself — the last ${q.data.auto_backup.retention} are kept.${q.data.auto_backup.last_auto_at ? ' Last automatic: ' + q.data.auto_backup.last_auto_at.slice(0, 16) : ''}`, `अपने आप बैकअप बनता है — आख़िरी ${q.data.auto_backup.retention} रहते हैं।`, `Apne aap backup banta hai — aakhri ${q.data.auto_backup.retention} rehte hain.`) : ' '}</p>
        {q.isLoading ? <div className="panel-body"><SkelRows rows={3} /></div> : !q.data?.snapshots.length ? <Empty title={t('No backups yet', 'अभी कोई बैकअप नहीं', 'Abhi koi backup nahi')} /> : (
          <div className="table-wrap"><table className="table table-dense">
            <thead><tr><th>{t('When', 'कब', 'Kab')}</th><th>{t('Kind', 'प्रकार', 'Type')}</th><th className="r">{t('Size', 'साइज़', 'Size')}</th><th /></tr></thead>
            <tbody>{q.data.snapshots.map((s) => <tr key={s.id}><td>{s.created_at.slice(0, 16)}</td><td>{kind(s.kind)}</td><td className="r num">{Math.max(1, Math.round(s.size / 1024))} KB</td>
              <td className="r" style={{ whiteSpace: 'nowrap' }}><Button size="sm" variant="ghost" icon={<Download size={14} />} onClick={() => download(`/api/backups/${s.id}/download`, `backup-${s.id}.json`).catch(fail)}>{t('Download', 'डाउनलोड', 'Download')}</Button><Button size="sm" onClick={() => setRestore(s)}>{t('Restore', 'वापस लाएं', 'Restore')}</Button></td></tr>)}</tbody>
          </table></div>
        )}
      </Panel>
      <Panel title={t('Download your data', 'अपना डेटा डाउनलोड करें', 'Apna data download karo')}>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {([['sales', t('Sales', 'बिक्री', 'Bikri')], ['products', t('Products', 'सामान', 'Saaman')], ['customers', t('Customers', 'ग्राहक', 'Customers')], ['suppliers', t('Suppliers', 'सप्लायर', 'Suppliers')], ['purchases', t('Purchases', 'खरीद', 'Khareed')], ['expenses', t('Expenses', 'खर्चा', 'Kharcha')]] as const).map(([k, l]) => (
            <ExportMenu key={k} path={`/api/export/${k}`} name={k} label={l} />))}
        </div>
      </Panel>
      <ImportPanel />
      <DeleteAccountPanel />
      <Modal open={!!restore} onClose={() => setRestore(null)} label={t('Restore backup', 'बैकअप वापस लाएं', 'Backup wapas lao')}>
        <div className="stack" style={{ gap: 12, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t('Go back to this backup?', 'इस बैकअप पर वापस जाएं?', 'Is backup par wapas jaye?')}</h2>
          <p className="muted" style={{ margin: 0 }}>{t(`Your shop data will go back to ${restore?.created_at.slice(0, 16)}. Today's data is saved first, so you can undo this.`, `दुकान का डेटा ${restore?.created_at.slice(0, 16)} जैसा हो जाएगा। आज का डेटा पहले सेव होगा, इसलिए वापस भी लौट सकते हैं।`, `Dukaan ka data ${restore?.created_at.slice(0, 16)} jaisa ho jayega. Aaj ka data pehle save hoga, isliye wapas bhi lout sakte ho.`)}</p>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}><Button onClick={() => setRestore(null)}>{t('Cancel', 'रद्द', 'Cancel')}</Button><Button variant="primary" loading={busy} onClick={doRestore}>{t('Restore', 'वापस लाएं', 'Restore')}</Button></div>
        </div>
      </Modal>
    </div>
  );
}

function DeleteAccountPanel() {
  const { t, err } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await post('/api/account/delete', { password });
      setToken(null);
      window.location.href = '/';
    } catch (e) { toast({ text: err(e), tone: 'error' }); setBusy(false); }
  };
  return (
    <>
      <Panel title={t('Delete account', 'खाता हटाएं', 'Account hatao')}>
        <div className="panel-body stack" style={{ gap: 10 }}>
          <p className="muted" style={{ margin: 0 }}>{t('Delete your account and ALL your data for good — bills, stock, customers, Business Mart, everything. This cannot be undone, so download your data or take a backup first.', 'अपना खाता और सारा डेटा हमेशा के लिए हटाएं — बिल, स्टॉक, ग्राहक, Business Mart, सब कुछ। यह वापस नहीं होगा, इसलिए पहले डेटा डाउनलोड या बैकअप ले लें।', 'Apna account aur saara data hamesha ke liye hatao — bill, stock, customers, Business Mart, sab kuch. Ye wapas nahi hoga, isliye pehle data download ya backup le lo.')}</p>
          <div><Button variant="danger" icon={<Trash2 size={14} />} onClick={() => { setPassword(''); setOpen(true); }}>{t('Delete my account and data', 'मेरा खाता और डेटा हटाएं', 'Mera account aur data hatao')}</Button></div>
        </div>
      </Panel>
      <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} label={t('Delete account', 'खाता हटाएं', 'Account hatao')}>
        <div className="stack" style={{ gap: 12, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t('Delete everything, for good?', 'सब कुछ हमेशा के लिए हटाएं?', 'Sab kuch hamesha ke liye hatao?')}</h2>
          <p className="muted" style={{ margin: 0 }}>{t('Your account, your business and every record in it will be deleted right away and cannot be brought back. Type your password to confirm.', 'आपका खाता, आपका बिज़नेस और उसका हर रिकॉर्ड तुरंत हट जाएगा और वापस नहीं आएगा। पक्का करने के लिए अपना password लिखें।', 'Aapka account, aapka business aur uska har record turant hat jayega aur wapas nahi aayega. Pakka karne ke liye apna password likho.')}</p>
          <Field label={t('Your password', 'आपका password', 'Aapka password')}>
            {(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />}
          </Field>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setOpen(false)} disabled={busy}>{t('Keep my account', 'खाता रहने दें', 'Account rehne do')}</Button>
            <Button variant="danger" loading={busy} disabled={!password} onClick={remove}>{t('Delete forever', 'हमेशा के लिए हटाएं', 'Hamesha ke liye hatao')}</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

function ImportPanel() {
  const { t } = useI18n();
  return (
    <Panel title={t('Bring in your old data', 'पुराना डेटा लाएं', 'Purana data lao')}>
      <ImportForm types={['products', 'customers', 'suppliers', 'expenses', 'catalog']} />
    </Panel>
  );
}

