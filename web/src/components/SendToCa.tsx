import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Share2 } from 'lucide-react';
import { API_BASE, ApiError, getToken } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Button, Drawer, Field, Input, Segmented, useToast } from './ui';

// GST pack (30 Nov 2026): "Send to CA". One tap gives the CA everything for
// a period — Tally files (masters + vouchers) and an Excel pack (Summary,
// Day Book, Sales, Credit Notes, Purchases, Expenses) in one .zip.

type Period = 'this-month' | 'last-month' | 'this-fy' | 'last-fy' | 'custom';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function rangeFor(p: Period, today = new Date()): { from: string; to: string } {
  const y = today.getFullYear(), m = today.getMonth();
  if (p === 'this-month') return { from: iso(new Date(y, m, 1)), to: iso(today) };
  if (p === 'last-month') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  // Indian financial year: 1 April – 31 March.
  const fyStart = m >= 3 ? y : y - 1;
  if (p === 'this-fy') return { from: `${fyStart}-04-01`, to: iso(today) };
  return { from: `${fyStart - 1}-04-01`, to: `${fyStart}-03-31` };
}

async function fetchFile(path: string): Promise<{ blob: Blob; name: string }> {
  const token = getToken();
  const res = await fetch(API_BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    let body: Record<string, unknown> = {};
    try { body = await res.json(); } catch { /* not json */ }
    throw new ApiError(res.status, String(body.error || `http_${res.status}`), body);
  }
  const cd = res.headers.get('content-disposition') || '';
  const m = /filename="?([^";]+)"?/i.exec(cd);
  return { blob: await res.blob(), name: m ? m[1] : 'bizyour-ca-pack.zip' };
}
function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function SendToCa({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, err } = useI18n();
  const toast = useToast();
  const [period, setPeriod] = useState<Period>('last-month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState<'' | 'zip' | 'xlsx' | 'share'>('');
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setError(''); setBusy(''); } }, [open]);
  const range = useMemo(() => (period === 'custom' ? { from, to } : rangeFor(period)), [period, from, to]);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

  const run = async (kind: 'zip' | 'xlsx' | 'share') => {
    if (!range.from || !range.to || range.from > range.to) { setError(t('Pick a correct date range.', 'सही तारीख़ें चुनें।', 'Sahi dates chuno.')); return; }
    setBusy(kind); setError('');
    try {
      const f = await fetchFile(`/api/export/ca-pack?from=${range.from}&to=${range.to}&format=${kind === 'xlsx' ? 'xlsx' : 'zip'}`);
      if (kind === 'share') {
        const file = new File([f.blob], f.name, { type: f.blob.type || 'application/zip' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: t('Books for my CA', 'CA के लिए हिसाब', 'CA ke liye hisaab'), text: t(`BizYour books ${range.from} to ${range.to} — Tally files + Excel inside.`, `BizYour हिसाब ${range.from} से ${range.to} — Tally files + Excel अंदर।`, `BizYour hisaab ${range.from} se ${range.to} — Tally files + Excel andar.`) });
        } else {
          save(f.blob, f.name);
          toast({ text: t('Saved — attach it on WhatsApp or email to your CA.', 'सेव हुआ — WhatsApp या email पर CA को भेजें।', 'Save hua — WhatsApp ya email par CA ko bhejo.') });
        }
      } else {
        save(f.blob, f.name);
        toast({ text: t('Downloaded — send this file to your CA.', 'डाउनलोड हुआ — यह फ़ाइल CA को भेजें।', 'Download hua — ye file CA ko bhejo.') });
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return; // share sheet closed
      setError(err(e));
    } finally { setBusy(''); }
  };

  return (
    <Drawer open={open} onClose={onClose} title={t('Send to CA', 'CA को भेजें', 'CA ko bhejo')}
      footer={<>
        <Button onClick={onClose}>{t('Close', 'बंद', 'Band')}</Button>
        <Button icon={<FileSpreadsheet size={16} />} loading={busy === 'xlsx'} disabled={!!busy} onClick={() => run('xlsx')}>{t('Excel only', 'सिर्फ़ Excel', 'Sirf Excel')}</Button>
        {canShare && <Button icon={<Share2 size={16} />} loading={busy === 'share'} disabled={!!busy} onClick={() => run('share')}>{t('Share', 'शेयर', 'Share')}</Button>}
        <Button variant="primary" icon={<Download size={16} />} loading={busy === 'zip'} disabled={!!busy} onClick={() => run('zip')}>{t('Download for CA', 'CA के लिए डाउनलोड', 'CA ke liye download')}</Button>
      </>}>
      <div className="stack" style={{ gap: 18 }}>
        <p className="muted" style={{ margin: 0 }}>{t(
          'One file with everything your CA needs. They import it straight into Tally — no retyping.',
          'एक फ़ाइल में CA की ज़रूरत का सब कुछ। वे इसे सीधे Tally में import करते हैं — दोबारा टाइप नहीं।',
          'Ek file me CA ki zaroorat ka sab kuch. Wo ise seedha Tally me import karte hain — dobara type nahi.')}</p>
        <Field label={t('Period', 'समय', 'Period')}>{() => (
          <Segmented label="ca-period" value={period} onChange={setPeriod} options={[
            { value: 'last-month', label: t('Last month', 'पिछला महीना', 'Pichhla mahina') },
            { value: 'this-month', label: t('This month', 'यह महीना', 'Ye mahina') },
            { value: 'this-fy', label: t('This year (FY)', 'यह साल (FY)', 'Ye saal (FY)') },
            { value: 'last-fy', label: t('Last FY', 'पिछला FY', 'Pichhla FY') },
            { value: 'custom', label: t('Pick dates', 'तारीख़ चुनें', 'Date chuno') }
          ]} />
        )}</Field>
        {period === 'custom' ? (
          <div className="form-2">
            <Field label={t('From', 'से', 'Se')}>{(id) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
            <Field label={t('To', 'तक', 'Tak')}>{(id) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
          </div>
        ) : <p className="num" style={{ margin: 0, fontWeight: 500 }}>{range.from} → {range.to}</p>}
        <div className="ca-pack-list">
          <div><b>{t('Tally files', 'Tally फ़ाइलें', 'Tally files')}</b><span>{t('Ledgers + all vouchers: sales, returns, purchases, receipts, payments, expenses — with CGST, SGST and IGST.', 'Ledger + सारे voucher: बिक्री, वापसी, खरीद, जमा, भुगतान, खर्चा — CGST, SGST और IGST के साथ।', 'Ledger + saare voucher: bikri, wapsi, khareed, jama, payment, kharcha — CGST, SGST aur IGST ke saath.')}</span></div>
          <div><b>{t('Excel pack', 'Excel पैक', 'Excel pack')}</b><span>{t('Summary, Day Book, sales, credit notes, purchases (with supplier GSTIN) and expenses.', 'सारांश, Day Book, बिक्री, credit notes, खरीद (सप्लायर GSTIN के साथ) और खर्चे।', 'Summary, Day Book, bikri, credit notes, khareed (supplier GSTIN ke saath) aur kharche.')}</span></div>
          <div><b>{t('Steps for the CA', 'CA के लिए तरीका', 'CA ke liye tarika')}</b><span>{t('Tally → Import → Masters, then Transactions. Written in READ-ME inside the file.', 'Tally → Import → Masters, फिर Transactions. फ़ाइल के अंदर READ-ME में लिखा है।', 'Tally → Import → Masters, phir Transactions. File ke andar READ-ME me likha hai.')}</span></div>
        </div>
        {error && <div className="banner banner-owed" role="alert">{error}</div>}
      </div>
    </Drawer>
  );
}
