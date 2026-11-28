import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Plus, Trash2, Wallet as WalletIcon } from 'lucide-react';
import { del, get, post, put } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { dateLabel, rupees, todayStr } from '../lib/format';
import type { Wallet, WalletEntry, WalletType } from '../lib/types';
import { Badge, Button, Drawer, Empty, Field, Input, Modal, Segmented, Select, SkelRows, useToast } from '../components/ui';
import { PageHeader, useIsMobile, usePageTitle } from '../components/shell/AppShell';

// Wallet Ledger (29 Nov 2026): the owner's money in many places — shop
// cash, bank accounts, service wallets. Wallets are owner-created and
// NEVER seeded (the founder's photo list was an example only). A wallet's
// balance = opening balance + money in − money out, and the TOTAL is the
// sum of all wallets. A bill may optionally link its payment to a wallet
// (from the New bill screen); blank means no wallet movement at all.

const WALLET_TYPES: WalletType[] = ['cash', 'bank', 'wallet', 'other'];

export default function LedgerPage() {
  const { t, err } = useI18n();
  const mobile = useIsMobile();
  const toast = useToast();
  const qc = useQueryClient();
  usePageTitle(t('Ledger', 'लेजर', 'Ledger'));
  const [openId, setOpenId] = useState<number | null>(null);
  const [edit, setEdit] = useState<Wallet | 'new' | null>(null);
  const [gone, setGone] = useState<Wallet | null>(null);

  const q = useQuery({
    queryKey: ['wallets'],
    queryFn: () => get<{ wallets: Wallet[]; total: number }>('/api/wallets'),
    retry: false
  });
  const wallets = q.data?.wallets || [];
  const typeLabel = (k: string) => ({ cash: t('Cash', 'नकद', 'Cash'), bank: t('Bank', 'बैंक', 'Bank'), wallet: t('Wallet', 'वॉलेट', 'Wallet'), other: t('Other', 'अन्य', 'Other') } as Record<string, string>)[k] || k;
  const refresh = () => { qc.invalidateQueries({ queryKey: ['wallets'] }); if (openId) qc.invalidateQueries({ queryKey: ['wallet', openId] }); };

  const remove = async () => {
    if (!gone) return;
    try { await del(`/api/wallets/${gone.id}`); refresh(); toast({ text: t('Wallet removed', 'वॉलेट हटाया', 'Wallet hataya') }); setGone(null); }
    catch (e) { toast({ text: err(e), tone: 'error' }); }
  };

  return (
    <div className="page">
      <PageHeader title={t('Ledger', 'लेजर', 'Ledger')}
        sub={t('Cash, bank and wallets — where your money actually is, in one place. Add your own wallets; nothing is pre-filled.', 'नकद, बैंक और वॉलेट — आपका पैसा कहाँ है, सब एक जगह। अपने वॉलेट खुद जोड़ें; कुछ भी पहले से नहीं भरा है।', 'Cash, bank aur wallet — aapka paisa kahan hai, sab ek jagah. Apne wallet khud jodo; kuch bhi pehle se nahi bhara hai.')}
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit('new')}>{t('Add wallet', 'वॉलेट जोड़ें', 'Wallet jodo')}</Button>} />
      <div className="toolbar">
        <span className="muted">{t('Total across wallets', 'सभी वॉलेट का कुल', 'Sab wallet ka kul')}</span>
        <span className="grow" />
        <b className="num" style={{ color: 'var(--ink)', fontSize: 22 }}>{q.data ? rupees(q.data.total) : '—'}</b>
      </div>

      {openId ? (
        <WalletDetail id={openId} typeLabel={typeLabel} onBack={() => setOpenId(null)}
          onEdit={(w) => setEdit(w)} onDelete={(w) => setGone(w)} onChanged={refresh} />
      ) : q.isLoading ? <SkelRows rows={5} /> : q.isError ? (
        <Empty icon={<WalletIcon size={28} />} title={t('Ledger could not load', 'लेजर खुल नहीं पाया', 'Ledger khul nahi paya')}
          body={t('The ledger is the shop owner’s money — staff accounts cannot open it.', 'लेजर दुकान के मालिक का पैसा है — स्टाफ़ अकाउंट इसे नहीं खोल सकता।', 'Ledger dukaan ke owner ka paisa hai — staff account ise nahi khol sakta.')} />
      ) : !wallets.length ? (
        <Empty icon={<WalletIcon size={28} />} title={t('No wallets yet', 'अभी कोई वॉलेट नहीं', 'Abhi koi wallet nahi')}
          body={t('Add the places your money sits — cash, a bank account, a service wallet. Each wallet keeps its own balance, and the total above is their sum.', 'अपने पैसे की जगहें जोड़ें — नकदी, बैंक अकाउंट, सर्विस वॉलेट। हर वॉलेट का अपना बैलेंस रहेगा, और ऊपर कुल दिखेगा।', 'Apne paise ki jagah jodo — cash, bank account, service wallet. Har wallet ka apna balance rahega, aur upar total dikhega.')}
          action={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit('new')}>{t('Add wallet', 'वॉलेट जोड़ें', 'Wallet jodo')}</Button>} />
      ) : mobile ? (
        <div className="list">{wallets.map((w) => (
          <button key={w.id} className="list-row" onClick={() => setOpenId(w.id)}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title ellipsis">{w.name}</div>
              <div className="meta">{typeLabel(w.type)} · {t('Opening', 'शुरुआत', 'Shuruaat')} {rupees(w.opening_balance)}</div>
            </div>
            <span className="num" style={{ fontWeight: 600 }}>{rupees(w.balance)}</span>
          </button>
        ))}</div>
      ) : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>{t('Wallet', 'वॉलेट', 'Wallet')}</th><th>{t('Type', 'प्रकार', 'Type')}</th><th className="r">{t('Opening', 'शुरुआत', 'Shuruaat')}</th><th className="r">{t('Balance', 'बैलेंस', 'Balance')}</th><th /></tr></thead>
          <tbody>{wallets.map((w) => (
            <tr key={w.id} onClick={() => setOpenId(w.id)} style={{ cursor: 'pointer' }}>
              <td className="primary">{w.name}</td>
              <td><Badge plain>{typeLabel(w.type)}</Badge></td>
              <td className="r num muted">{rupees(w.opening_balance)}</td>
              <td className="r num" style={{ fontWeight: 600 }}>{rupees(w.balance)}</td>
              <td className="r" style={{ whiteSpace: 'nowrap' }}>
                <button className="icon-btn icon-btn-sm" aria-label={t('Edit', 'बदलें', 'Badlo')} onClick={(e) => { e.stopPropagation(); setEdit(w); }}><Pencil size={15} /></button>
                <button className="icon-btn icon-btn-sm" aria-label={t('Delete', 'हटाएं', 'Hatao')} onClick={(e) => { e.stopPropagation(); setGone(w); }}><Trash2 size={15} /></button>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}

      <WalletDrawer item={edit} typeLabel={typeLabel} onClose={() => setEdit(null)} onSaved={refresh} />
      <Modal open={!!gone} onClose={() => setGone(null)} label={t('Delete wallet', 'वॉलेट हटाएं', 'Wallet hatao')}>
        <div className="stack" style={{ gap: 12, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t('Delete this wallet?', 'यह वॉलेट हटाएं?', 'Yeh wallet hatao?')}</h2>
          <p className="muted" style={{ margin: 0 }}>{gone?.name} · {gone ? rupees(gone.balance) : ''}</p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Only wallets with no entries can be deleted — a wallet that has taken money keeps its history.', 'सिर्फ़ वही वॉलेट हट सकता है जिसमें कोई entry नहीं है — जिसमें पैसा आया-गया हो, उसकी history रहती है।', 'Sirf wahi wallet hat sakta hai jisme koi entry nahi hai — jisme paisa aaya-gaya ho, uski history rehti hai.')}</p>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}><Button onClick={() => setGone(null)}>{t('Keep it', 'रहने दें', 'Rehne do')}</Button><Button variant="danger" onClick={remove}>{t('Delete', 'हटाएं', 'Hatao')}</Button></div>
        </div>
      </Modal>
    </div>
  );
}

function WalletDetail({ id, typeLabel, onBack, onEdit, onDelete, onChanged }: {
  id: number; typeLabel: (k: string) => string;
  onBack: () => void; onEdit: (w: Wallet) => void; onDelete: (w: Wallet) => void; onChanged: () => void;
}) {
  const { t, err } = useI18n();
  const toast = useToast();
  const [entryOpen, setEntryOpen] = useState(false);
  const [goneEntry, setGoneEntry] = useState<WalletEntry | null>(null);
  const q = useQuery({
    queryKey: ['wallet', id],
    queryFn: () => get<{ wallet: Wallet; entries: WalletEntry[] }>(`/api/wallets/${id}`),
    retry: false
  });
  const w = q.data?.wallet;
  const entries = q.data?.entries || [];
  const words = { today: t('Today', 'आज', 'Aaj'), yesterday: t('Yesterday', 'कल', 'Kal') };
  const sourceLabel = (s: string) => ({ bill: t('Bill', 'बिल', 'Bill'), payment: t('Payment', 'भुगतान', 'Payment'), expense: t('Expense', 'खर्चा', 'Kharcha'), purchase: t('Purchase', 'खरीद', 'Khareed'), manual: t('Manual', 'हाथ से', 'Manual') } as Record<string, string>)[s] || s;

  const removeEntry = async () => {
    if (!goneEntry || !w) return;
    try { await del(`/api/wallets/${w.id}/entries/${goneEntry.id}`); onChanged(); setGoneEntry(null); toast({ text: t('Entry removed', 'Entry हटाई', 'Entry hatayi') }); }
    catch (e) { toast({ text: err(e), tone: 'error' }); }
  };

  return (
    <section className="panel">
      <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <button className="icon-btn" aria-label={t('Back to wallets', 'वॉलेट पर वापस', 'Wallet par wapas')} onClick={onBack}><ArrowLeft size={18} /></button>
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 17 }} className="ellipsis">{w?.name || '…'}</div>
          <div className="muted" style={{ fontSize: 12 }}>{w ? `${typeLabel(w.type)} · ${t('Opening', 'शुरुआत', 'Shuruaat')} ${rupees(w.opening_balance)}` : ''}</div>
        </div>
        <b className="num" style={{ fontSize: 20 }}>{w ? rupees(w.balance) : '—'}</b>
      </div>
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEntryOpen(true)}>{t('Add entry', 'Entry जोड़ें', 'Entry jodo')}</Button>
        <span className="grow" />
        {w && <><Button icon={<Pencil size={15} />} onClick={() => onEdit(w)}>{t('Edit wallet', 'वॉलेट बदलें', 'Wallet badlo')}</Button>
        <Button variant="ghost" icon={<Trash2 size={15} />} onClick={() => onDelete(w)}>{t('Delete', 'हटाएं', 'Hatao')}</Button></>}
      </div>
      {q.isLoading ? <SkelRows rows={5} /> : !entries.length ? (
        <Empty icon={<WalletIcon size={28} />} title={t('No entries yet', 'अभी कोई entry नहीं', 'Abhi koi entry nahi')}
          body={t('Money in or out shows up here — from bills you link to this wallet, or entries you add by hand.', 'पैसा आना-जाना यहीं दिखेगा — इस वॉलेट से जोड़े गए बिलों से, या हाथ से जोड़ी गई entry से।', 'Paisa aana-jaana yahin dikhega — is wallet se jode gaye bills se, ya haath se jodi gayi entry se.')}
          action={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEntryOpen(true)}>{t('Add entry', 'Entry जोड़ें', 'Entry jodo')}</Button>} />
      ) : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>{t('Date', 'तारीख', 'Date')}</th><th>{t('What', 'क्या', 'Kya')}</th><th className="r">{t('In', 'आया', 'Aaya')}</th><th className="r">{t('Out', 'गया', 'Gaya')}</th><th className="r">{t('Balance', 'बैलेंस', 'Balance')}</th><th /></tr></thead>
          <tbody>{entries.map((e) => (
            <tr key={e.id}>
              <td>{dateLabel(e.date, words)}</td>
              <td className="primary">{e.note || sourceLabel(e.source)}<span className="sub">{sourceLabel(e.source)}</span></td>
              <td className="r num" style={{ color: e.direction === 'in' ? 'var(--good, #1a7f37)' : 'inherit', fontWeight: e.direction === 'in' ? 600 : 400 }}>{e.direction === 'in' ? `+${rupees(e.amount)}` : ''}</td>
              <td className="r num" style={{ color: e.direction === 'out' ? 'var(--bad, #b42318)' : 'inherit', fontWeight: e.direction === 'out' ? 600 : 400 }}>{e.direction === 'out' ? `−${rupees(e.amount)}` : ''}</td>
              <td className="r num">{rupees(e.balance_after)}</td>
              <td className="r" style={{ whiteSpace: 'nowrap' }}>
                {e.source === 'manual' && (
                  <button className="icon-btn icon-btn-sm" aria-label={t('Delete entry', 'Entry हटाएं', 'Entry hatao')} onClick={() => setGoneEntry(e)}><Trash2 size={15} /></button>
                )}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {w && <EntryDrawer wallet={w} open={entryOpen} onClose={() => setEntryOpen(false)} onSaved={() => { onChanged(); }} />}
      <Modal open={!!goneEntry} onClose={() => setGoneEntry(null)} label={t('Delete entry', 'Entry हटाएं', 'Entry hatao')}>
        <div className="stack" style={{ gap: 12, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t('Delete this entry?', 'यह entry हटाएं?', 'Yeh entry hatao?')}</h2>
          <p className="muted" style={{ margin: 0 }}>{goneEntry ? `${goneEntry.direction === 'in' ? '+' : '−'}${rupees(goneEntry.amount)} · ${goneEntry.note || sourceLabel(goneEntry.source)}` : ''}</p>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}><Button onClick={() => setGoneEntry(null)}>{t('Keep it', 'रहने दें', 'Rehne do')}</Button><Button variant="danger" onClick={removeEntry}>{t('Delete', 'हटाएं', 'Hatao')}</Button></div>
        </div>
      </Modal>
    </section>
  );
}

function WalletDrawer({ item, typeLabel, onClose, onSaved }: {
  item: Wallet | 'new' | null; typeLabel: (k: string) => string;
  onClose: () => void; onSaved: () => void;
}) {
  const { t, err } = useI18n();
  const toast = useToast();
  const w = item && item !== 'new' ? item : null;
  const [name, setName] = useState('');
  const [type, setType] = useState<WalletType>('cash');
  const [opening, setOpening] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!item) return;
    setName(w?.name || ''); setType(w?.type || 'cash'); setOpening(w ? String(w.opening_balance) : ''); setError('');
  }, [item]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (!name.trim()) { setError(t('Give the wallet a name.', 'वॉलेट का नाम लिखें।', 'Wallet ka naam likho.')); return; }
    if (opening.trim() !== '' && !Number.isFinite(Number(opening))) { setError(t('Opening balance must be a number.', 'शुरुआती बैलेंस संख्या होनी चाहिए।', 'Shuruati balance number hona chahiye.')); return; }
    setBusy(true); setError('');
    try {
      const body = { name: name.trim(), type, opening_balance: opening.trim() === '' ? 0 : Number(opening) };
      if (w) await put(`/api/wallets/${w.id}`, body); else await post('/api/wallets', body);
      toast({ text: t('Wallet saved', 'वॉलेट सेव हुआ', 'Wallet save hua') });
      onSaved(); onClose();
    } catch (x) { setError(err(x)); } finally { setBusy(false); }
  };
  return (
    <Drawer open={!!item} onClose={onClose} title={w ? t('Edit wallet', 'वॉलेट बदलें', 'Wallet badlo') : t('Add wallet', 'वॉलेट जोड़ें', 'Wallet jodo')}
      footer={<><span className="grow" /><Button onClick={onClose}>{t('Cancel', 'रद्द', 'Cancel')}</Button><Button variant="primary" loading={busy} onClick={save}>{t('Save wallet', 'वॉलेट सेव करें', 'Wallet save karo')}</Button></>}>
      <div className="stack" style={{ gap: 16 }}>
        <Field label={t('Wallet name', 'वॉलेट का नाम', 'Wallet ka naam')}>{(id) => <Input id={id} autoFocus value={name} onChange={(x) => setName(x.target.value)} placeholder={t('Name this wallet', 'इस वॉलेट का नाम लिखें', 'Is wallet ka naam likho')} />}</Field>
        <div className="form-2">
          <Field label={t('Type', 'प्रकार', 'Type')}>{(id) => <Select id={id} value={type} onChange={(x) => setType(x.target.value as WalletType)}>{WALLET_TYPES.map((k) => <option key={k} value={k}>{typeLabel(k)}</option>)}</Select>}</Field>
          <Field label={t('Opening balance ₹', 'शुरुआती बैलेंस ₹', 'Shuruati balance ₹')} hint={t('What is in it right now', 'अभी इसमें कितना है', 'Abhi isme kitna hai')}>{(id) => <Input id={id} numeric inputMode="decimal" value={opening} onChange={(x) => setOpening(x.target.value.replace(/[^\d.\-]/g, ''))} placeholder="0" />}</Field>
        </div>
        {error && <div className="banner banner-owed" role="alert">{error}</div>}
      </div>
    </Drawer>
  );
}

function EntryDrawer({ wallet, open, onClose, onSaved }: {
  wallet: Wallet; open: boolean; onClose: () => void; onSaved: () => void;
}) {
  const { t, err } = useI18n();
  const toast = useToast();
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayStr());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setDirection('in'); setAmount(''); setNote(''); setDate(todayStr()); setError(''); } }, [open ]);
  const save = async () => {
    if (!(Number(amount) > 0)) { setError(t('Enter the amount.', 'रकम डालें।', 'Rakam daalo.')); return; }
    setBusy(true); setError('');
    try {
      await post(`/api/wallets/${wallet.id}/entries`, { direction, amount: Number(amount), note: note.trim(), date });
      toast({ text: t('Entry saved', 'Entry सेव हुई', 'Entry save hui') });
      onSaved(); onClose();
    } catch (x) { setError(err(x)); } finally { setBusy(false); }
  };
  return (
    <Drawer open={open} onClose={onClose} title={t(`Add entry — ${wallet.name}`, `${wallet.name} में entry जोड़ें`, `${wallet.name} me entry jodo`)}
      footer={<><span className="grow" /><Button onClick={onClose}>{t('Cancel', 'रद्द', 'Cancel')}</Button><Button variant="primary" loading={busy} onClick={save}>{t('Save entry', 'Entry सेव करें', 'Entry save karo')}</Button></>}>
      <div className="stack" style={{ gap: 16 }}>
        <Field label={t('Direction', 'दिशा', 'Direction')}>{() => <Segmented label="direction" value={direction} onChange={setDirection} options={[
          { value: 'in', label: t('Money in', 'पैसा आया', 'Paisa aaya') },
          { value: 'out', label: t('Money out', 'पैसा गया', 'Paisa gaya') }
        ]} />}</Field>
        <div className="form-2">
          <Field label={t('Amount ₹', 'रकम ₹', 'Rakam ₹')}>{(id) => <Input id={id} numeric inputMode="decimal" value={amount} onChange={(x) => setAmount(x.target.value.replace(/[^\d.]/g, ''))} autoFocus />}</Field>
          <Field label={t('Date', 'तारीख', 'Date')}>{(id) => <Input id={id} type="date" value={date} onChange={(x) => setDate(x.target.value)} />}</Field>
        </div>
        <Field label={t('Note', 'नोट', 'Note')} hint={t('Optional', 'चाहें तो', 'Agar chaho')}>{(id) => <Input id={id} value={note} onChange={(x) => setNote(x.target.value)} placeholder={t('e.g. Cash from the drawer', 'जैसे दराज़ से नकद', 'jaise daraaz se cash')} />}</Field>
        {error && <div className="banner banner-owed" role="alert">{error}</div>}
      </div>
    </Drawer>
  );
}
