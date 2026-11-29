import { useState } from 'react';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import {
  AlertTriangle, ChevronRight, Clock, Plus,
  Search, ShieldCheck, Trash2
} from 'lucide-react';
import { del, get, post, put } from '../lib/api';
import { planName } from '../lib/plan';
import { offerLabel, usePlanPrices, type PriceOffer } from '../lib/planPrices';
import { usePageTitle } from '../components/shell/AppShell';
import {
  Badge, Button, Drawer, Empty, Field, Input, Modal, Money, Panel, Select,
  Segmented, SkelRows, useToast
} from '../components/ui';

/* ---------- Admin panel (29 Nov 2026) ----------
   React replacement for the classic admin panel (retired with /classic/).
   Superadmin-only: role `superadmin`, business: null. Uses ONLY the
   /api/admin/* endpoints — never a shop-scoped call, never /setup. */

type TabId = 'overview' | 'shops' | 'users' | 'activity' | 'payments' | 'prices' | 'plans' | 'settings';

interface AdminSub {
  status: string; plan_code: string | null; trial_ends_at: string | null;
  paid_until: string | null; grace_days: number; blocked: boolean;
  ends_at: string | null; days_left: number; read_only: boolean;
}
interface AdminOnboarding { done: number; total: number; pct: number }
interface AdminBusiness {
  id: number; name: string; owner_name: string; owner_email: string; phone: string;
  city: string; plan: string; created_at: string;
  subscription: AdminSub; onboarding: AdminOnboarding;
}
interface AdminPayment {
  id: number; business_id: number; business_name: string; plan_code: string;
  amount: number; method: string; reference: string; status: string;
  invoice_no: string; tier: string | null; created_at: string;
  decided_at?: string | null; offer?: { name: string; kind: string; value: number } | null;
}
interface AdminSummary {
  total_businesses: number; by_status: Record<string, number>; revenue_total: number;
  pending_claims: number; onboarding_stuck: number; signups_last_7d: number;
  trials_ending_soon: { id: number; shop: string; owner_email: string; trial_ends_at: string; days_left: number }[];
  signup_trend_14d: { date: string; count: number }[];
  plan_distribution: { plan_code: string; count: number }[];
  mrr_estimate: number; revenue_by_plan: { plan_code: string; amount: number }[];
  onboarding_stuck_list: { id: number; shop: string; owner_email: string; pct: number; days_since_signup: number }[];
  recent_signups: { id: number; shop: string; owner_email: string; created_at: string; onboarding: AdminOnboarding }[];
  claims_history: AdminPayment[];
}
interface AdminUser {
  id: number; business_id: number | null; name: string; email: string; role: string;
  access: string; blocked: boolean; created_at: string; business_name: string;
}
// User activity (bill milestones, 30 Nov 2026): per-shop billing counts
// from GET /api/admin/user-activity — metadata only (counts + dates).
interface AdminActivity {
  business_id: number; shop: string; owner_name: string; total_bills: number;
  last_bill_date: string | null; regular: boolean; created_at: string;
}
interface AdminPlan { code: string; name: string; duration_days: number; price: number; grace_days: number; is_active: boolean }
interface AdminOffer {
  id: number; name: string; tier: string; cycle: string; kind: string; value: number;
  starts_at: string; ends_at: string; is_active: boolean; created_at: string;
}
interface AdminPricesResp {
  prices: { billing: { monthly: number; yearly: number }; everything: { monthly: number; yearly: number } };
  offers: AdminOffer[];
}
interface SubRow {
  plan_code: string | null; status: string; trial_ends_at: string | null;
  paid_until: string | null; grace_days: number; blocked: boolean; created_at: string; updated_at: string;
}
interface ShopDetail {
  business: { id: number; name: string; owner_name: string; owner_email: string; phone: string; city: string; plan: string; created_at: string };
  subscription: AdminSub; subscription_rows: SubRow[]; onboarding: AdminOnboarding; payments: AdminPayment[];
}
interface AdminSettings { support_whatsapp: string; help_video_url: string; top_plan_code: string }

const dstr = (s?: string | null) => s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const durName = (c?: string | null) => c === 'trial' ? 'Trial' : c === 'monthly' ? 'Monthly' : c === 'yearly' ? 'Yearly' : (c || '—');
const statusTone = (s: string, blocked?: boolean): 'in' | 'owed' | 'warn' | 'info' =>
  blocked ? 'owed' : s === 'active' ? 'in' : s === 'trial' ? 'info' : s === 'grace' ? 'warn' : 'owed';
const statusLabel = (s: string, blocked?: boolean) =>
  blocked ? 'Blocked' : s === 'active' ? 'Paid' : s === 'trial' ? 'Trial' : s === 'grace' ? 'Grace' : s === 'expired' ? 'Expired' : s === 'blocked' ? 'Blocked' : s;
const AVATAR_COLORS = ['#2563EB', '#0E7490', '#B45309', '#047857', '#BE185D', '#6D28D9', '#B91C1C', '#1D4ED8', '#065F46', '#9A3412'];
const avatarStyle = (id: number) => {
  const c = AVATAR_COLORS[Math.abs(id) % AVATAR_COLORS.length];
  return { background: `${c}1A`, color: c } as React.CSSProperties;
};
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

type Confirm = {
  title: string; body: React.ReactNode; ok: string; danger?: boolean;
  typeToConfirm?: string; onOk: () => Promise<void>;
};

/* ---------- Admin header + tab bar (visual polish, 29 Nov 2026) ----------
   Local to this page on purpose: the shared Tabs keeps the dark-ink active
   state used everywhere else, while the admin header wants the blue active
   text. Same tabs, order, labels and counts — only the look differs. */
function AdminTabs({ value, onChange, tabs }: {
  value: TabId;
  onChange: (v: TabId) => void;
  tabs: { value: TabId; label: string; count?: number }[];
}) {
  return (
    <div role="tablist" aria-label="Admin sections" style={{
      display: 'flex', gap: 4, borderBottom: '1px solid var(--line)',
      overflowX: 'auto', marginBottom: 4,
    }}>
      {tabs.map((tb) => {
        const active = tb.value === value;
        return (
          <button
            key={tb.value} role="tab" aria-selected={active}
            onClick={() => onChange(tb.value)}
            style={{
              height: 44, padding: '0 14px', border: 0, background: 'none',
              borderBottom: active ? '2px solid var(--accent)' : '2px solid transparent',
              marginBottom: -1, cursor: 'pointer', font: 'inherit',
              fontSize: 'var(--fs-14)', fontWeight: active ? 600 : 500,
              color: active ? 'var(--accent)' : 'var(--ink-3)', whiteSpace: 'nowrap',
            }}
          >
            {tb.label}
            {tb.count !== undefined && <span style={{ marginLeft: 6, fontWeight: 400 }}>{tb.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default function Admin() {
  const toast = useToast();
  const qc = useQueryClient();
  usePageTitle('Admin panel');
  const [tab, setTab] = useState<TabId>('overview');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmInput, setConfirmInput] = useState('');
  const [shopId, setShopId] = useState<number | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try { await fn(); await refresh(); toast({ text: okMsg }); }
    catch (e) { toast({ text: errMsg(e), tone: 'error' }); }
    finally { setBusy(false); }
  };

  const summaryQ = useQuery({ queryKey: ['admin', 'summary'], queryFn: () => get<AdminSummary>('/api/admin/summary') });
  const shopsQ = useQuery({ queryKey: ['admin', 'businesses'], queryFn: () => get<{ businesses: AdminBusiness[] }>('/api/admin/businesses') });
  const usersQ = useQuery({ queryKey: ['admin', 'users'], queryFn: () => get<{ users: AdminUser[] }>('/api/admin/users') });
  const activityQ = useQuery({ queryKey: ['admin', 'activity'], queryFn: () => get<{ users: AdminActivity[] }>('/api/admin/user-activity') });
  const paymentsQ = useQuery({ queryKey: ['admin', 'payments'], queryFn: () => get<{ payments: AdminPayment[] }>('/api/admin/payments') });
  const plansQ = useQuery({ queryKey: ['admin', 'plans'], queryFn: () => get<{ plans: AdminPlan[] }>('/api/admin/plans') });
  const pricesQ = useQuery({ queryKey: ['admin', 'prices'], queryFn: () => get<AdminPricesResp>('/api/admin/prices') });
  const settingsQ = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => get<{ settings: AdminSettings }>('/api/admin/settings') });

  const shops = shopsQ.data?.businesses ?? [];
  const users = usersQ.data?.users ?? [];
  const payments = paymentsQ.data?.payments ?? [];
  const pendingCount = payments.filter((p) => p.status === 'pending').length;

  return (
    <div className="stack">
      <header style={{
        background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12,
        boxShadow: '0 1px 2px rgba(20, 33, 58, 0.06)', padding: '16px 20px',
        display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 4,
      }}>
        <span aria-hidden style={{
          flex: '0 0 auto', width: 40, height: 40, borderRadius: 10,
          background: 'var(--accent-tint)', color: 'var(--accent-ink)',
          display: 'grid', placeItems: 'center',
        }}>
          <ShieldCheck size={22} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h1>Admin panel</h1>
            <Badge tone="accent" plain>Superadmin</Badge>
          </div>
          <p style={{ marginTop: 4, color: 'var(--ink-3)', fontSize: 'var(--fs-14)' }}>
            DILIGENCE platform — every shop, user, payment, plan and price. Shop data (bills, stock, customers) is never shown here.
          </p>
        </div>
      </header>
      <AdminTabs
        value={tab} onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'shops', label: 'Shops', count: shops.length || undefined },
          { value: 'users', label: 'Users', count: users.length || undefined },
          { value: 'activity', label: 'User activity', count: activityQ.data?.users.length || undefined },
          { value: 'payments', label: 'Payments', count: pendingCount || undefined },
          { value: 'prices', label: 'Prices & offers' },
          { value: 'plans', label: 'Plans' },
          { value: 'settings', label: 'Settings' },
        ]}
      />
      {tab === 'overview' && (
        <OverviewTab
          q={summaryQ} onOpenShop={(id) => setShopId(id)}
          onGotoTab={(next) => setTab(next)}
        />
      )}
      {tab === 'shops' && (
        <ShopsTab
          q={shopsQ} busy={busy} run={run} setConfirm={setConfirm}
          onOpenShop={(id) => setShopId(id)}
        />
      )}
      {tab === 'users' && <UsersTab q={usersQ} busy={busy} run={run} setConfirm={setConfirm} />}
      {tab === 'activity' && <ActivityTab q={activityQ} />}
      {tab === 'payments' && <PaymentsTab q={paymentsQ} busy={busy} run={run} onOpenShop={(id) => setShopId(id)} />}
      {tab === 'prices' && <PricesTab q={pricesQ} busy={busy} run={run} setConfirm={setConfirm} />}
      {tab === 'plans' && <PlansTab q={plansQ} pricesQ={pricesQ} busy={busy} run={run} />}
      {tab === 'settings' && <SettingsTab q={settingsQ} busy={busy} run={run} />}
      <ShopDrawer
        shopId={shopId} onClose={() => setShopId(null)}
        busy={busy} run={run} setConfirm={setConfirm} shops={shops}
      />
      <ConfirmModal confirm={confirm} input={confirmInput} setInput={setConfirmInput} onClose={() => setConfirm(null)} busy={busy} setBusy={setBusy} />
    </div>
  );
}

/* ---------- Overview ---------- */

function OverviewTab({ q, onOpenShop, onGotoTab }: {
  q: UseQueryResult<AdminSummary, Error>;
  onOpenShop: (id: number) => void;
  onGotoTab: (t: TabId) => void;
}) {
  if (q.isLoading) return <SkelRows rows={6} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load platform stats" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  const s = q.data;
  const trendMax = Math.max(1, ...s.signup_trend_14d.map((d) => d.count));
  const stats: { label: string; value: React.ReactNode; sub?: string }[] = [
    { label: 'Total shops', value: s.total_businesses, sub: `${s.signups_last_7d} signed up in the last 7 days` },
    { label: 'Subscription revenue', value: <Money value={s.revenue_total} />, sub: 'Approved claims only' },
    { label: 'Est. MRR', value: <Money value={s.mrr_estimate} />, sub: 'Active paid subscriptions' },
    { label: 'Pending claims', value: s.pending_claims, sub: 'Need an Approve / Reject decision' },
    { label: 'Onboarding stuck', value: s.onboarding_stuck, sub: 'Trial shops under 100% setup' },
    { label: 'Trials ending ≤ 3 days', value: s.trials_ending_soon.length, sub: 'Need a nudge or an extension' },
  ];
  return (
    <div className="stack">
      <div className="adm-stats">
        {stats.map((st) => (
          <div key={st.label} className="adm-stat">
            <div className="adm-stat-label">{st.label}</div>
            <div className="adm-stat-value num">{st.value}</div>
            {st.sub && <div className="muted" style={{ fontSize: 12 }}>{st.sub}</div>}
          </div>
        ))}
      </div>
      <div className="adm-grid-2">
        <Panel title="Shops by status">
          <div className="stack" style={{ gap: 8 }}>
            {Object.entries(s.by_status).map(([k, v]) => (
              <div key={k} className="row" style={{ justifyContent: 'space-between' }}>
                <Badge tone={statusTone(k)}>{statusLabel(k)}</Badge>
                <span className="num" style={{ fontWeight: 700 }}>{v}</span>
              </div>
            ))}
            {Object.keys(s.by_status).length === 0 && <p className="muted">No shops yet.</p>}
          </div>
        </Panel>
        <Panel title="Signups — last 14 days">
          {s.signup_trend_14d.length === 0 ? <p className="muted">No signups in the last 14 days.</p> : (
            <>
              <div className="adm-trend" aria-hidden>
                {s.signup_trend_14d.map((d) => (
                  <div key={d.date} className="adm-trend-col" title={`${d.date}: ${d.count}`}>
                    <div className="adm-trend-bar" style={{ height: `${Math.max(d.count ? 8 : 2, (d.count / trendMax) * 100)}%` }} />
                  </div>
                ))}
              </div>
              <div className="row muted" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                <span>{dstr(s.signup_trend_14d[0]?.date)}</span>
                <span>{dstr(s.signup_trend_14d[s.signup_trend_14d.length - 1]?.date)}</span>
              </div>
            </>
          )}
        </Panel>
      </div>
      {s.trials_ending_soon.length > 0 && (
        <Panel title="Trials ending soon" action={<Button size="sm" variant="ghost" onClick={() => onGotoTab('shops')}>All shops <ChevronRight size={14} /></Button>}>
          <div className="stack" style={{ gap: 8 }}>
            {s.trials_ending_soon.map((x) => (
              <button key={x.id} type="button" className="adm-row-btn" onClick={() => onOpenShop(x.id)}>
                <span className="grow" style={{ minWidth: 0 }}>
                  <strong>{x.shop}</strong> <span className="muted">· {x.owner_email}</span>
                </span>
                <Badge tone="warn"><Clock size={12} /> {x.days_left} day{x.days_left === 1 ? '' : 's'} left</Badge>
              </button>
            ))}
          </div>
        </Panel>
      )}
      {s.onboarding_stuck_list.length > 0 && (
        <Panel title="Onboarding stuck — longest waiting first">
          <div className="stack" style={{ gap: 8 }}>
            {s.onboarding_stuck_list.map((x) => (
              <button key={x.id} type="button" className="adm-row-btn" onClick={() => onOpenShop(x.id)}>
                <span className="grow" style={{ minWidth: 0 }}>
                  <strong>{x.shop || 'Unnamed shop'}</strong> <span className="muted">· {x.owner_email}</span>
                </span>
                <span className="num muted">{x.pct}% setup · {x.days_since_signup} day{x.days_since_signup === 1 ? '' : 's'} ago</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      <Panel title="Recent signups">
        {s.recent_signups.length === 0 ? <p className="muted">No signups yet.</p> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Shop</th><th>Owner</th><th>Joined</th><th>Setup</th></tr></thead>
            <tbody>
              {s.recent_signups.map((x) => (
                <tr key={x.id} onClick={() => onOpenShop(x.id)} style={{ cursor: 'pointer' }}>
                  <td><strong>{x.shop || 'Unnamed shop'}</strong></td>
                  <td className="muted">{x.owner_email}</td>
                  <td className="num">{dstr(x.created_at)}</td>
                  <td className="num">{x.onboarding.pct}%</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Panel>
      <Panel title="Latest subscription payments" action={<Button size="sm" variant="ghost" onClick={() => onGotoTab('payments')}>All payments <ChevronRight size={14} /></Button>}>
        {s.claims_history.length === 0 ? <p className="muted">No payments yet.</p> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Shop</th><th>Plan</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {s.claims_history.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.business_name || `#${p.business_id}`}</strong></td>
                  <td>{durName(p.plan_code)}{p.tier ? ` · ${planName(p.tier)}` : ''}</td>
                  <td><Money value={p.amount} /></td>
                  <td><PaymentBadge status={p.status} /></td>
                  <td className="num">{dstr(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Panel>
    </div>
  );
}

function PaymentBadge({ status }: { status: string }) {
  if (status === 'approved') return <Badge tone="in">Approved</Badge>;
  if (status === 'rejected') return <Badge tone="owed">Rejected</Badge>;
  if (status === 'pending') return <Badge tone="warn">Pending</Badge>;
  return <Badge>{status}</Badge>;
}

/* ---------- Shops ---------- */

type ShopFilter = 'all' | 'trial' | 'paid' | 'expiring' | 'expired' | 'blocked';

function ShopsTab({ q, busy, run, setConfirm, onOpenShop }: {
  q: UseQueryResult<{ businesses: AdminBusiness[] }, Error>;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setConfirm: (c: Confirm | null) => void;
  onOpenShop: (id: number) => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ShopFilter>('all');
  if (q.isLoading) return <SkelRows rows={6} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load shops" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  const needle = search.trim().toLowerCase();
  const list = q.data.businesses.filter((b) => {
    const s = b.subscription;
    if (filter === 'trial' && s.status !== 'trial') return false;
    if (filter === 'paid' && s.status !== 'active') return false;
    if (filter === 'expiring' && !((s.status === 'trial' || s.status === 'active') && s.days_left <= 3 && s.days_left >= 0)) return false;
    if (filter === 'expired' && s.status !== 'expired') return false;
    if (filter === 'blocked' && !s.blocked) return false;
    if (!needle) return true;
    return [b.name, b.owner_name, b.owner_email, b.city].join(' ').toLowerCase().includes(needle);
  });
  return (
    <div className="stack">
      <div className="toolbar">
        <div className="input-wrap">
          <Search size={16} aria-hidden />
          <Input aria-label="Search shops" placeholder="Search name, owner, email…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Segmented
          value={filter} label="Filter shops" onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'trial', label: 'Trial' },
            { value: 'paid', label: 'Paid' },
            { value: 'expiring', label: 'Expiring ≤ 3d' },
            { value: 'expired', label: 'Expired' },
            { value: 'blocked', label: 'Blocked' },
          ]}
        />
      </div>
      {list.length === 0 ? (
        <Panel><Empty icon={<Search size={28} />} title={needle || filter !== 'all' ? 'No shops match' : 'No shops yet'} body={needle || filter !== 'all' ? 'Try a different search or filter.' : 'Shops appear here as soon as someone signs up.'} /></Panel>
      ) : (
        <div className="adm-grid-2">
          {list.map((b) => {
            const s = b.subscription;
            return (
              <article key={b.id} className="adm-shop-card">
                <div className="adm-shop-top">
                  <span className="adm-avatar" style={avatarStyle(b.id)} aria-hidden>{(b.name || '?').trim().charAt(0).toUpperCase()}</span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15 }}>{b.name || 'Unnamed shop'}</strong>
                      <Badge tone={statusTone(s.status, s.blocked)}>{statusLabel(s.status, s.blocked)}</Badge>
                      <Badge plain>{durName(s.plan_code)}{b.plan ? ` · ${planName(b.plan)}` : ''}</Badge>
                    </div>
                    <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                      #{b.id} · {b.city || '—'} · Joined {dstr(b.created_at)}
                    </div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {b.owner_name || '—'} · {b.owner_email}
                    </div>
                  </div>
                </div>
                <div>
                  <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                    <span className="muted">Onboarding</span>
                    <span className="num">{b.onboarding.pct}%</span>
                  </div>
                  <div className="adm-bar"><i style={{ width: `${b.onboarding.pct}%` }} /></div>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {s.ends_at ? <>Ends {dstr(s.ends_at)} · <span className="num">{s.days_left} day{s.days_left === 1 ? '' : 's'} left</span></> : 'No end date'}
                </div>
                <div className="adm-actions">
                  <Button size="sm" onClick={() => onOpenShop(b.id)}>View</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/businesses/${b.id}/extend`, { plan_code: 'monthly' }), `${b.name || 'Shop'} extended by 30 days`)}>Extend 30d</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/businesses/${b.id}/extend`, { plan_code: 'yearly' }), `${b.name || 'Shop'} extended by 1 year`)}>Extend 1yr</Button>
                  {s.blocked ? (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/businesses/${b.id}/block`, { blocked: false }), `${b.name || 'Shop'} unblocked`)}>Unblock</Button>
                  ) : (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
                      title: `Block ${b.name || 'this shop'}?`,
                      body: <p>The shop keeps its data but cannot write anything until it is unblocked.</p>,
                      ok: 'Block shop', danger: true,
                      onOk: () => run(() => post(`/api/admin/businesses/${b.id}/block`, { blocked: true }), `${b.name || 'Shop'} blocked`),
                    })}>Block</Button>
                  )}
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
                    title: `Delete ${b.name || 'this shop'}?`,
                    body: <><p>This permanently deletes the shop and ALL its data — bills, stock, customers, payments. This cannot be undone.</p><p className="muted">Type the shop name to confirm.</p></>,
                    ok: 'Delete shop forever', danger: true, typeToConfirm: b.name || String(b.id),
                    onOk: () => run(() => del(`/api/admin/businesses/${b.id}`), `${b.name || 'Shop'} deleted`),
                  })}><Trash2 size={14} /> Delete</Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- Shop detail drawer ---------- */

function ShopDrawer({ shopId, onClose, busy, run, setConfirm, shops }: {
  shopId: number | null;
  onClose: () => void;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setConfirm: (c: Confirm | null) => void;
  shops: AdminBusiness[];
}) {
  const detailQ = useQuery({
    queryKey: ['admin', 'shop', shopId],
    queryFn: () => get<ShopDetail>(`/api/admin/businesses/${shopId}/detail`),
    enabled: shopId != null,
  });
  const usersQ = useQuery({
    queryKey: ['admin', 'shop-users', shopId],
    queryFn: () => get<{ users: AdminUser[] }>(`/api/admin/businesses/${shopId}/users`),
    enabled: shopId != null,
  });
  const listShop = shops.find((s) => s.id === shopId);
  return (
    <Drawer open={shopId != null} onClose={onClose} title={detailQ.data?.business.name || listShop?.name || 'Shop details'} wide>
      {detailQ.isLoading ? <SkelRows rows={6} /> : detailQ.isError || !detailQ.data ? (
        <Empty icon={<AlertTriangle size={28} />} title="Could not load shop details" body={errMsg(detailQ.error)} action={<Button onClick={() => detailQ.refetch()}>Retry</Button>} />
      ) : (
        <ShopDetailBody
          detail={detailQ.data} users={usersQ.data?.users ?? []} usersLoading={usersQ.isLoading}
          busy={busy} run={run} setConfirm={setConfirm}
        />
      )}
    </Drawer>
  );
}

function ShopDetailBody({ detail, users, usersLoading, busy, run, setConfirm }: {
  detail: ShopDetail; users: AdminUser[]; usersLoading: boolean;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setConfirm: (c: Confirm | null) => void;
}) {
  const b = detail.business;
  const s = detail.subscription;
  const [dur, setDur] = useState(s.plan_code || 'monthly');
  const [tier, setTier] = useState(b.plan || 'free');
  return (
    <div className="stack">
      <div className="adm-kv">
        <div><span className="muted">Shop</span><strong>{b.name || 'Unnamed shop'}</strong> <span className="muted">#{b.id}</span></div>
        <div><span className="muted">Owner</span>{b.owner_name || '—'} · {b.owner_email}</div>
        <div><span className="muted">Phone</span>{b.phone || '—'}</div>
        <div><span className="muted">City</span>{b.city || '—'}</div>
        <div><span className="muted">Joined</span>{dstr(b.created_at)}</div>
        <div><span className="muted">Onboarding</span><span className="num">{detail.onboarding.pct}% ({detail.onboarding.done}/{detail.onboarding.total})</span></div>
      </div>
      <Panel title="Subscription">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Badge tone={statusTone(s.status, s.blocked)}>{statusLabel(s.status, s.blocked)}</Badge>
          <Badge plain>{durName(s.plan_code)}</Badge>
          <Badge plain>{planName(b.plan)}</Badge>
          {s.ends_at && <span className="muted">Ends {dstr(s.ends_at)} · <span className="num">{s.days_left} days left</span></span>}
        </div>
        <div className="stack" style={{ gap: 10, marginTop: 12 }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Select aria-label="Duration plan" value={dur} onChange={(e) => setDur(e.target.value)}>
              <option value="trial">Trial</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </Select>
            <Select aria-label="Plan tier" value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value="free">Udhaar (Free)</option>
              <option value="billing">Silver</option>
              <option value="everything">Gold</option>
            </Select>
            <Button size="sm" disabled={busy} onClick={() => run(
              () => post(`/api/admin/businesses/${b.id}/plan`, { plan_code: dur, tier }),
              `Plan set to ${durName(dur)} · ${planName(tier)}`,
            )}>Set plan</Button>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/businesses/${b.id}/extend`, { days: 7 }), 'Extended by 7 days')}>Extend +7 days</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/businesses/${b.id}/extend`, { days: 30 }), 'Extended by 30 days')}>Extend +30 days</Button>
            {s.blocked ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/businesses/${b.id}/block`, { blocked: false }), 'Shop unblocked')}>Unblock shop</Button>
            ) : (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
                title: `Block ${b.name || 'this shop'}?`,
                body: <p>The shop keeps its data but cannot write anything until it is unblocked.</p>,
                ok: 'Block shop', danger: true,
                onOk: () => run(() => post(`/api/admin/businesses/${b.id}/block`, { blocked: true }), 'Shop blocked'),
              })}>Block shop</Button>
            )}
          </div>
        </div>
        {detail.subscription_rows.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Subscription records</div>
            <div className="stack" style={{ gap: 6 }}>
              {detail.subscription_rows.map((r, i) => (
                <div key={i} className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}>
                  <span>{durName(r.plan_code)} · <Badge tone={statusTone(r.status)} plain>{r.status}</Badge></span>
                  <span className="muted num">{r.paid_until ? `paid till ${dstr(r.paid_until)}` : r.trial_ends_at ? `trial till ${dstr(r.trial_ends_at)}` : `from ${dstr(r.created_at)}`}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>
      <Panel title="Payments">
        {detail.payments.length === 0 ? <p className="muted">No payments for this shop yet.</p> : (
          <div className="stack" style={{ gap: 8 }}>
            {detail.payments.map((p) => (
              <div key={p.id} className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <span style={{ minWidth: 0 }}>
                  <strong>{durName(p.plan_code)}{p.tier ? ` · ${planName(p.tier)}` : ''}</strong>
                  <span className="muted"> · {p.invoice_no || `#${p.id}`} · {dstr(p.created_at)}</span>
                </span>
                <span className="row" style={{ gap: 8, flexShrink: 0 }}>
                  <Money value={p.amount} />
                  <PaymentBadge status={p.status} />
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <Panel title="Users">
        {usersLoading ? <SkelRows rows={3} /> : users.length === 0 ? <p className="muted">No users for this shop.</p> : (
          <div className="stack" style={{ gap: 10 }}>
            {users.map((u) => (
              <div key={u.id}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ minWidth: 0 }}><strong>{u.name || '—'}</strong> <span className="muted">· {u.email}</span></span>
                  {u.blocked && <Badge tone="owed">Blocked</Badge>}
                </div>
                <UserRoleControls u={u} busy={busy} run={run} setConfirm={setConfirm} />
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function UserRoleControls({ u, busy, run, setConfirm }: {
  u: AdminUser; busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setConfirm: (c: Confirm | null) => void;
}) {
  const isOwner = u.role === 'owner';
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
      <Select
        aria-label="Role" value={u.role} disabled={busy}
        onChange={(e) => run(() => put(`/api/admin/users/${u.id}/role`, { role: e.target.value, access: u.access }), `${u.name || u.email} is now ${e.target.value}`)}
      >
        <option value="owner">Owner</option>
        <option value="staff">Staff</option>
      </Select>
      <Select
        aria-label="Access" value={u.access} disabled={busy || isOwner}
        onChange={(e) => run(() => put(`/api/admin/users/${u.id}/role`, { role: u.role, access: e.target.value }), `${u.name || u.email} access: ${e.target.value}`)}
      >
        <option value="all">All access</option>
        <option value="billing">Billing only</option>
        <option value="stock">Stock only</option>
      </Select>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/users/${u.id}/block`, { blocked: !u.blocked }), u.blocked ? `${u.name || u.email} unblocked` : `${u.name || u.email} blocked`)}>
        {u.blocked ? 'Unblock' : 'Block'}
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
        title: `Remove ${u.name || u.email}?`,
        body: <p>This user will lose access to the shop. {isOwner ? 'The last owner of a shop cannot be removed.' : ''}</p>,
        ok: 'Remove user', danger: true,
        onOk: () => run(() => del(`/api/admin/users/${u.id}`), `${u.name || u.email} removed`),
      })}><Trash2 size={14} /> Remove</Button>
    </div>
  );
}

/* ---------- Confirm modal ---------- */

function ConfirmModal({ confirm, input, setInput, onClose, busy, setBusy }: {
  confirm: Confirm | null; input: string; setInput: (v: string) => void;
  onClose: () => void; busy: boolean; setBusy: (v: boolean) => void;
}) {
  const toast = useToast();
  if (!confirm) return null;
  const canOk = !confirm.typeToConfirm || input.trim() === confirm.typeToConfirm;
  return (
    <Modal open label={confirm.title} onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 18, margin: 0 }}>{confirm.title}</h2>
        {confirm.body}
        {confirm.typeToConfirm && (
          <Field label={`Type "${confirm.typeToConfirm}" to confirm`} error={input && !canOk ? 'Does not match yet' : undefined}>
            {(id) => <Input id={id} value={input} onChange={(e) => setInput(e.target.value)} autoFocus />}
          </Field>
        )}
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={() => { setInput(''); onClose(); }}>Cancel</Button>
          <Button
            variant={confirm.danger ? 'danger' : 'primary'} disabled={!canOk || busy} loading={busy}
            onClick={async () => {
              setBusy(true);
              try { await confirm.onOk(); setInput(''); onClose(); }
              catch (e) { toast({ text: errMsg(e), tone: 'error' }); }
              finally { setBusy(false); }
            }}
          >{confirm.ok}</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Users ---------- */

/* ---------- User activity (bill milestones) ----------
   Which shops are actually billing, and how much — live from
   GET /api/admin/user-activity. Counts + dates only, most active first.
   "Regular" = at least one bill in the last 7 days. */
function ActivityTab({ q }: {
  q: UseQueryResult<{ users: AdminActivity[] }, Error>;
}) {
  const [search, setSearch] = useState('');
  if (q.isLoading) return <SkelRows rows={6} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load user activity" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  const needle = search.trim().toLowerCase();
  const list = q.data.users.filter((u) => {
    if (!needle) return true;
    return [u.shop, u.owner_name].join(' ').toLowerCase().includes(needle);
  });
  return (
    <div className="stack">
      <div className="toolbar">
        <div className="input-wrap">
          <Search size={16} aria-hidden />
          <Input aria-label="Search shops" placeholder="Search shop or owner…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button variant="ghost" size="sm" onClick={() => q.refetch()}>Refresh</Button>
      </div>
      <p style={{ margin: 0, color: 'var(--ink-3)', fontSize: 'var(--fs-13)' }}>
        Regular = at least one bill in the last 7 days. Sorted by total bills, most active first.
      </p>
      {list.length === 0 ? (
        <Panel><Empty icon={<Search size={28} />} title="No shops match" body="Try a different search." /></Panel>
      ) : (
        <Panel>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Shop</th><th>Owner</th><th>Bills made</th><th>Last bill</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.business_id}>
                  <td><strong>{u.shop || '—'}</strong></td>
                  <td>{u.owner_name || '—'}</td>
                  <td className="num">{u.total_bills}</td>
                  <td>{u.last_bill_date ? dstr(u.last_bill_date) : 'Never'}</td>
                  <td>{u.regular ? <Badge tone="in">Regular</Badge> : <Badge>Not regular</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      )}
    </div>
  );
}

function UsersTab({ q, busy, run, setConfirm }: {
  q: UseQueryResult<{ users: AdminUser[] }, Error>;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setConfirm: (c: Confirm | null) => void;
}) {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<'all' | 'owner' | 'staff'>('all');
  if (q.isLoading) return <SkelRows rows={6} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load users" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  const needle = search.trim().toLowerCase();
  const list = q.data.users.filter((u) => {
    if (role !== 'all' && u.role !== role) return false;
    if (!needle) return true;
    return [u.name, u.email, u.business_name].join(' ').toLowerCase().includes(needle);
  });
  return (
    <div className="stack">
      <div className="toolbar">
        <div className="input-wrap">
          <Search size={16} aria-hidden />
          <Input aria-label="Search users" placeholder="Search name, email, shop…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Segmented
          value={role} label="Filter by role" onChange={setRole}
          options={[
            { value: 'all', label: 'All roles' },
            { value: 'owner', label: 'Owners' },
            { value: 'staff', label: 'Staff' },
          ]}
        />
      </div>
      {list.length === 0 ? (
        <Panel><Empty icon={<Search size={28} />} title="No users match" body="Try a different search or filter." /></Panel>
      ) : (
        <Panel>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>User</th><th>Shop</th><th>Role</th><th>Access</th><th>Joined</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name || '—'}</strong><br /><span className="muted">{u.email}</span></td>
                  <td>{u.business_name || '—'}</td>
                  <td>
                    <Select aria-label={`Role of ${u.email}`} value={u.role} disabled={busy}
                      onChange={(e) => run(() => put(`/api/admin/users/${u.id}/role`, { role: e.target.value, access: u.access }), `${u.name || u.email} is now ${e.target.value}`)}
                    >
                      <option value="owner">Owner</option>
                      <option value="staff">Staff</option>
                    </Select>
                  </td>
                  <td>
                    <Select aria-label={`Access of ${u.email}`} value={u.access} disabled={busy || u.role === 'owner'}
                      onChange={(e) => run(() => put(`/api/admin/users/${u.id}/role`, { role: u.role, access: e.target.value }), `${u.name || u.email} access: ${e.target.value}`)}
                    >
                      <option value="all">All</option>
                      <option value="billing">Billing</option>
                      <option value="stock">Stock</option>
                    </Select>
                  </td>
                  <td className="num">{dstr(u.created_at)}</td>
                  <td>{u.blocked ? <Badge tone="owed">Blocked</Badge> : <Badge tone="in">Active</Badge>}</td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/users/${u.id}/block`, { blocked: !u.blocked }), u.blocked ? `${u.name || u.email} unblocked` : `${u.name || u.email} blocked`)}>
                        {u.blocked ? 'Unblock' : 'Block'}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
                        title: `Remove ${u.name || u.email}?`,
                        body: <p>This user will lose access to the shop. {u.role === 'owner' ? 'The last owner of a shop cannot be removed.' : ''}</p>,
                        ok: 'Remove user', danger: true,
                        onOk: () => run(() => del(`/api/admin/users/${u.id}`), `${u.name || u.email} removed`),
                      })}><Trash2 size={14} /> Remove</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      )}
    </div>
  );
}

/* ---------- Payments ---------- */

type PayFilter = 'all' | 'pending' | 'approved' | 'rejected';

function PaymentsTab({ q, busy, run, onOpenShop }: {
  q: UseQueryResult<{ payments: AdminPayment[] }, Error>;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  onOpenShop: (id: number) => void;
}) {
  const [filter, setFilter] = useState<PayFilter>('all');
  if (q.isLoading) return <SkelRows rows={6} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load payments" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  const list = q.data.payments.filter((p) => filter === 'all' || p.status === filter);
  return (
    <div className="stack">
      <div className="toolbar">
        <Segmented
          value={filter} label="Filter payments" onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
          ]}
        />
        <span className="muted" style={{ fontSize: 13 }}>{list.length} payment{list.length === 1 ? '' : 's'}</span>
      </div>
      {list.length === 0 ? (
        <Panel><Empty title={filter === 'pending' ? 'No pending claims' : 'No payments here'} body={filter === 'pending' ? 'Every manual payment claim has been decided.' : 'Payments appear here when a shop pays or files a claim.'} /></Panel>
      ) : (
        <Panel>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Shop</th><th>Plan</th><th>Amount</th><th>Method · Reference</th><th>Invoice</th><th>Date</th><th>Status</th><th>Decide</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td><button type="button" className="linklike" onClick={() => onOpenShop(p.business_id)}><strong>{p.business_name || `#${p.business_id}`}</strong></button></td>
                  <td>{durName(p.plan_code)}{p.tier ? ` · ${planName(p.tier)}` : ''}{p.offer ? <><br /><span className="muted" style={{ fontSize: 12 }}>{offerLabel(p.offer as PriceOffer, 0)}</span></> : null}</td>
                  <td><Money value={p.amount} /></td>
                  <td><span className="muted">{p.method || '—'}{p.reference ? ` · ${p.reference}` : ''}</span></td>
                  <td className="num">{p.invoice_no || '—'}</td>
                  <td className="num">{dstr(p.created_at)}</td>
                  <td><PaymentBadge status={p.status} /></td>
                  <td>
                    {p.status === 'pending' ? (
                      <div className="row" style={{ gap: 6 }}>
                        <Button size="sm" variant="primary" disabled={busy} onClick={() => run(() => post(`/api/admin/payments/${p.id}/approve`, {}), `Payment approved — ${p.business_name} extended, invoice issued`)}>Approve</Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => post(`/api/admin/payments/${p.id}/reject`, {}), 'Payment claim rejected')}>Reject</Button>
                      </div>
                    ) : <span className="muted" style={{ fontSize: 12 }}>{p.decided_at ? dstr(p.decided_at) : '—'}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      )}
    </div>
  );
}

/* ---------- Prices & offers ---------- */

function PricesTab({ q, busy, run, setConfirm }: {
  q: UseQueryResult<AdminPricesResp, Error>;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setConfirm: (c: Confirm | null) => void;
}) {
  const [offerEdit, setOfferEdit] = useState<AdminOffer | 'new' | null>(null);
  const { prices: live } = usePlanPrices();
  if (q.isLoading) return <SkelRows rows={6} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load prices & offers" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  const data = q.data;
  return (
    <div className="stack">
      <PricesForm base={data.prices} busy={busy} run={run} />
      <Panel title="What shops see right now — incl. GST 18%">
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Plan</th><th>Base (excl. GST)</th><th>Offer</th><th>Price after offer</th><th>Payable (incl. GST)</th></tr></thead>
          <tbody>
            {(['billing', 'everything'] as const).map((tier) => (
              (['monthly', 'yearly'] as const).map((cycle) => {
                const c = live[tier][cycle];
                return (
                  <tr key={`${tier}-${cycle}`}>
                    <td><strong>{planName(tier)}</strong> · {cycle === 'monthly' ? 'Monthly' : 'Yearly'}</td>
                    <td className="num">{c.offer ? <><s className="muted">₹{c.base}</s> </> : ''}₹{c.base}</td>
                    <td>{c.offer ? offerLabel(c.offer, c.free_days) : '—'}</td>
                    <td className="num">₹{c.effective}</td>
                    <td className="num"><strong>₹{c.total}</strong></td>
                  </tr>
                );
              })
            ))}
          </tbody>
        </table></div>
        <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>Checkout charges the payable amount above. A free-days offer adds extra days after the paid period instead of changing the price.</p>
      </Panel>
      <Panel
        title="Offers"
        action={<Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setOfferEdit('new')}>New offer</Button>}
      >
        {data.offers.length === 0 ? (
          <Empty title="No offers yet" body="Create a discount, a free period, or a special price for a period. Offers apply to the pricing display and to checkout automatically." action={<Button size="sm" onClick={() => setOfferEdit('new')}>Create the first offer</Button>} />
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {data.offers.map((o) => (
              <div key={o.id} className="adm-offer-row">
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <strong>{o.name || 'Unnamed offer'}</strong>
                    {o.is_active ? <Badge tone="in">Active</Badge> : <Badge>Paused</Badge>}
                  </div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {offerLabel({ name: o.name, kind: o.kind as 'percent' | 'flat' | 'free_days', value: o.value }, 0)}
                    {' · '}{o.tier ? planName(o.tier) : 'All plans'}
                    {' · '}{o.cycle ? (o.cycle === 'monthly' ? 'Monthly' : 'Yearly') : 'Both cycles'}
                    {(o.starts_at || o.ends_at) && <> · {o.starts_at ? dstr(o.starts_at) : '…'} → {o.ends_at ? dstr(o.ends_at) : 'no end'}</>}
                  </div>
                </div>
                <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => put(`/api/admin/offers/${o.id}`, { ...o, is_active: !o.is_active }), o.is_active ? `Offer "${o.name}" paused` : `Offer "${o.name}" active`)}>{o.is_active ? 'Pause' : 'Activate'}</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOfferEdit(o)}>Edit</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm({
                    title: `Delete offer "${o.name}"?`,
                    body: <p>New checkouts stop using it. Past payments keep the offer they were made with.</p>,
                    ok: 'Delete offer', danger: true,
                    onOk: () => run(() => del(`/api/admin/offers/${o.id}`), `Offer "${o.name}" deleted`),
                  })}><Trash2 size={14} /> Delete</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <OfferDrawer key={offerEdit === 'new' ? 'new' : offerEdit ? `offer-${offerEdit.id}` : 'closed'} offer={offerEdit} onClose={() => setOfferEdit(null)} busy={busy} run={run} />
    </div>
  );
}

function PricesForm({ base, busy, run }: {
  base: AdminPricesResp['prices'];
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  const [v, setV] = useState({
    billingMonthly: String(base.billing.monthly),
    billingYearly: String(base.billing.yearly),
    everythingMonthly: String(base.everything.monthly),
    everythingYearly: String(base.everything.yearly),
  });
  const [err, setErr] = useState('');
  const num = (s: string) => { const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : null; };
  const save = () => {
    const next = {
      billing: { monthly: num(v.billingMonthly), yearly: num(v.billingYearly) },
      everything: { monthly: num(v.everythingMonthly), yearly: num(v.everythingYearly) },
    };
    if (Object.values(next.billing).some((x) => x === null) || Object.values(next.everything).some((x) => x === null)) {
      setErr('All four prices must be numbers, ₹0 or more.');
      return;
    }
    setErr('');
    run(() => put('/api/admin/prices', next), 'Plan prices saved — the landing, Plan page and checkout now use them');
  };
  const reset = () => setV({
    billingMonthly: String(base.billing.monthly), billingYearly: String(base.billing.yearly),
    everythingMonthly: String(base.everything.monthly), everythingYearly: String(base.everything.yearly),
  });
  return (
    <Panel title="Plan prices — excl. GST 18%">
      <div className="adm-form-grid">
        <Field label="Silver · Monthly (₹)" error={err || undefined}>{(id) => <Input id={id} inputMode="decimal" value={v.billingMonthly} onChange={(e) => setV({ ...v, billingMonthly: e.target.value })} />}</Field>
        <Field label="Silver · Yearly (₹)">{(id) => <Input id={id} inputMode="decimal" value={v.billingYearly} onChange={(e) => setV({ ...v, billingYearly: e.target.value })} />}</Field>
        <Field label="Gold · Monthly (₹)">{(id) => <Input id={id} inputMode="decimal" value={v.everythingMonthly} onChange={(e) => setV({ ...v, everythingMonthly: e.target.value })} />}</Field>
        <Field label="Gold · Yearly (₹)">{(id) => <Input id={id} inputMode="decimal" value={v.everythingYearly} onChange={(e) => setV({ ...v, everythingYearly: e.target.value })} />}</Field>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <Button variant="primary" disabled={busy} loading={busy} onClick={save}>Save prices</Button>
        <Button variant="ghost" onClick={reset}>Reset</Button>
        <span className="muted" style={{ fontSize: 12 }}>Saved prices apply everywhere at once — landing page, Plan page and Cashfree checkout.</span>
      </div>
    </Panel>
  );
}

type OfferKind = 'percent' | 'flat' | 'free_days';
interface OfferFormState {
  name: string; tier: string; cycle: string; kind: OfferKind; value: string;
  starts_at: string; ends_at: string; is_active: boolean;
}

function OfferDrawer({ offer, onClose, busy, run }: {
  offer: AdminOffer | 'new' | null;
  onClose: () => void;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  const [f, setF] = useState<OfferFormState>(() => offer && offer !== 'new' ? {
    name: offer.name, tier: offer.tier, cycle: offer.cycle, kind: offer.kind as OfferKind,
    value: String(offer.value), starts_at: offer.starts_at, ends_at: offer.ends_at, is_active: offer.is_active,
  } : {
    name: '', tier: '', cycle: '', kind: 'percent', value: '', starts_at: '', ends_at: '', is_active: true,
  });
  const [err, setErr] = useState('');
  // The drawer remounts on open (Drawer returns null when closed), so the
  // initial state above is fresh for every offer / new offer.
  const save = () => {
    const value = Number(f.value);
    if (!f.name.trim()) { setErr('Give the offer a name.'); return; }
    if (f.kind === 'percent' && !(value > 0 && value <= 100)) { setErr('Percent off must be 1–100.'); return; }
    if (f.kind === 'flat' && !(value > 0)) { setErr('Flat discount must be more than ₹0.'); return; }
    if (f.kind === 'free_days' && !(Number.isInteger(value) && value >= 1)) { setErr('Free days must be a whole number, 1 or more.'); return; }
    if (f.starts_at && f.ends_at && f.ends_at < f.starts_at) { setErr('End date cannot be before the start date.'); return; }
    setErr('');
    const body = { name: f.name.trim(), tier: f.tier, cycle: f.cycle, kind: f.kind, value, starts_at: f.starts_at, ends_at: f.ends_at, is_active: f.is_active };
    if (offer && offer !== 'new') {
      run(() => put(`/api/admin/offers/${offer.id}`, body), `Offer "${body.name}" updated`).then(onClose);
    } else {
      run(() => post('/api/admin/offers', body), `Offer "${body.name}" created`).then(onClose);
    }
  };
  return (
    <Drawer open={offer !== null} onClose={onClose} title={offer === 'new' ? 'New offer' : `Edit offer — ${offer?.name || ''}`}>
      <div className="stack">
        <Field label="Offer name" error={err || undefined}>{(id) => <Input id={id} placeholder="e.g. Diwali 20% off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />}</Field>
        <div className="adm-form-grid">
          <Field label="Applies to">{(id) => (
            <Select id={id} value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })}>
              <option value="">All plans</option>
              <option value="billing">Silver only</option>
              <option value="everything">Gold only</option>
            </Select>
          )}</Field>
          <Field label="Billing cycle">{(id) => (
            <Select id={id} value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value })}>
              <option value="">Both cycles</option>
              <option value="monthly">Monthly only</option>
              <option value="yearly">Yearly only</option>
            </Select>
          )}</Field>
        </div>
        <Field label="Offer type">{() => (
          <Segmented
            value={f.kind} label="Offer type" onChange={(k) => setF({ ...f, kind: k })}
            options={[
              { value: 'percent', label: '% off' },
              { value: 'flat', label: '₹ off' },
              { value: 'free_days', label: 'Free days' },
            ]}
          />
        )}</Field>
        <Field label={f.kind === 'percent' ? 'Percent off (1–100)' : f.kind === 'flat' ? 'Discount amount (₹)' : 'Free days added after payment'}>
          {(id) => <Input id={id} inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />}
        </Field>
        <div className="adm-form-grid">
          <Field label="Starts (optional)">{(id) => <Input id={id} type="date" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />}</Field>
          <Field label="Ends (optional)">{(id) => <Input id={id} type="date" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />}</Field>
        </div>
        <Field label="Status">{(id) => (
          <Select id={id} value={f.is_active ? '1' : '0'} onChange={(e) => setF({ ...f, is_active: e.target.value === '1' })}>
            <option value="1">Active</option>
            <option value="0">Paused</option>
          </Select>
        )}</Field>
        <p className="muted" style={{ fontSize: 12 }}>
          {f.kind === 'free_days'
            ? 'Free days do not change the price — the shop pays the normal amount and gets extra days added to the paid period.'
            : 'When several discounts match a plan, the shop gets the biggest one. The price shown on the landing, Plan page and checkout updates automatically.'}
        </p>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} loading={busy} onClick={save}>{offer === 'new' ? 'Create offer' : 'Save offer'}</Button>
        </div>
      </div>
    </Drawer>
  );
}

/* ---------- Plans (legacy duration plans) ---------- */

// Fallback only — the live prices come from /api/admin/prices (same source the
// Prices & offers tab edits, so both tabs always stay in sync).
const FALLBACK_PLAN_PRICES = {
  billing: { monthly: 129, yearly: 1299 },
  everything: { monthly: 169, yearly: 1699 },
};

function PlansTab({ q, pricesQ, busy, run }: {
  q: UseQueryResult<{ plans: AdminPlan[] }, Error>;
  pricesQ: UseQueryResult<AdminPricesResp, Error>;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  if (q.isLoading) return <SkelRows rows={4} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load plans" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  return (
    <div className="stack">
      {pricesQ.isLoading ? (
        <SkelRows rows={3} />
      ) : (
        <>
          <PricesForm base={pricesQ.data?.prices ?? FALLBACK_PLAN_PRICES} busy={busy} run={run} />
          <p className="muted" style={{ fontSize: 13, marginTop: -4 }}>
            Ye price public hai — pricing page aur Settings → Plan me yahi dikhega, aur checkout me yahi charge hoga.
            {pricesQ.isError ? ' (Live prices load nahi hui — defaults dikh rahe hain.)' : ''}
          </p>
        </>
      )}
      <Panel title="Duration plans">
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Duration aur grace yahan set hoti hai; Silver/Gold ki price upar 'Plan prices' me set hoti hai.
        </p>
        <div className="stack" style={{ gap: 16 }}>
          {q.data.plans.map((p) => <PlanRow key={p.code} plan={p} busy={busy} run={run} />)}
          {q.data.plans.length === 0 && <p className="muted">No duration plans configured.</p>}
        </div>
      </Panel>
    </div>
  );
}

function PlanRow({ plan, busy, run }: {
  plan: AdminPlan; busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  const [days, setDays] = useState(String(plan.duration_days));
  const [grace, setGrace] = useState(String(plan.grace_days));
  const [active, setActive] = useState(plan.is_active);
  const [err, setErr] = useState('');
  const save = () => {
    const d = Number(days), g = Number(grace);
    if (!(d >= 1) || !(g >= 0)) { setErr('Duration 1+ days, grace 0+ days.'); return; }
    setErr('');
    // No price here on purpose: the legacy duration-plan price never affects
    // what a shop pays — Silver/Gold prices live in 'Plan prices' above.
    // Omitting price keeps the stored value untouched on the server.
    run(() => put(`/api/admin/plans/${plan.code}`, { duration_days: d, grace_days: g, is_active: active }), `Plan "${plan.name}" saved`);
  };
  return (
    <div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <strong>{plan.name}</strong>
        <Select aria-label={`Active — ${plan.name}`} value={active ? '1' : '0'} onChange={(e) => setActive(e.target.value === '1')}>
          <option value="1">Active</option>
          <option value="0">Inactive</option>
        </Select>
      </div>
      <div className="adm-form-grid" style={{ marginTop: 8 }}>
        <Field label="Duration (days)" error={err || undefined}>{(id) => <Input id={id} inputMode="decimal" value={days} onChange={(e) => setDays(e.target.value)} />}</Field>
        <Field label="Grace days">{(id) => <Input id={id} inputMode="decimal" value={grace} onChange={(e) => setGrace(e.target.value)} />}</Field>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        <Button size="sm" variant="primary" disabled={busy} onClick={save}>Save</Button>
      </div>
    </div>
  );
}

/* ---------- Settings ---------- */

function SettingsTab({ q, busy, run }: {
  q: UseQueryResult<{ settings: AdminSettings }, Error>;
  busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  if (q.isLoading) return <SkelRows rows={4} />;
  if (q.isError || !q.data) {
    return <Panel><Empty icon={<AlertTriangle size={28} />} title="Could not load settings" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Panel>;
  }
  return <SettingsForm initial={q.data.settings} busy={busy} run={run} />;
}

function SettingsForm({ initial, busy, run }: {
  initial: AdminSettings; busy: boolean;
  run: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  const [wa, setWa] = useState(initial.support_whatsapp || '');
  const [video, setVideo] = useState(initial.help_video_url || '');
  const [top, setTop] = useState(initial.top_plan_code || 'yearly');
  return (
    <Panel title="Platform settings">
      <div className="stack">
        <Field label="Support WhatsApp number" hint="Shown to shop owners when they need help.">{(id) => <Input id={id} inputMode="tel" placeholder="e.g. 918506059604" value={wa} onChange={(e) => setWa(e.target.value)} />}</Field>
        <Field label="Help video URL" hint="The help video linked from the app.">{(id) => <Input id={id} inputMode="url" placeholder="https://…" value={video} onChange={(e) => setVideo(e.target.value)} />}</Field>
        <Field label="Top plan (highlighted as the best plan)">{(id) => (
          <Select id={id} value={top} onChange={(e) => setTop(e.target.value)}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </Select>
        )}</Field>
        <div className="row" style={{ gap: 8 }}>
          <Button variant="primary" disabled={busy} loading={busy} onClick={() => run(
            () => put('/api/admin/settings', { support_whatsapp: wa, help_video_url: video, top_plan_code: top }),
            'Platform settings saved',
          )}>Save settings</Button>
        </div>
      </div>
    </Panel>
  );
}
