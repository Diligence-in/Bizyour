import { fetchBlob, get } from './api';
import { rupees, smsUrl, waPhone } from './format';

type T = (en: string, hi: string, hg: string) => string;

/** The WhatsApp message — the SHOP's name leads, in the tone of the
    server's existing bill messages. `attached` picks the last line: the
    PDF rides with the message (share sheet); otherwise the message
    carries the bill's public PDF link (`pdfUrl`), or just a thank-you
    when no link could be minted. `date`/`paid` are optional — when a
    call site does not have them, those lines are left out. */
export function billShareMessage(t: T, a: {
  shop: string; customerName: string; billNo: number; total: number; balance: number; attached: boolean; pdfUrl?: string; date?: string; paid?: number;
}): string {
  const named = a.customerName && a.customerName.trim().toLowerCase() !== 'walk-in';
  const head = `*${a.shop}* — ${t(`Bill #${a.billNo}`, `बिल #${a.billNo}`, `Bill #${a.billNo}`)}`;
  const greet = named
    ? t(`Namaste ${a.customerName} ji!`, `नमस्ते ${a.customerName} जी!`, `Namaste ${a.customerName} ji!`)
    : t('Namaste!', 'नमस्ते!', 'Namaste!');
  const ready = t('Your bill is ready. Here are the details:', 'आपका बिल तैयार है। जानकारी नीचे है:', 'Aapka bill tayyar hai. Details neeche hain:');
  const details: string[] = [];
  if (a.date) details.push(t(`Date: ${a.date}`, `तारीख: ${a.date}`, `Date: ${a.date}`));
  details.push(t(`Total: ${rupees(a.total)}`, `कुल: ${rupees(a.total)}`, `Kul: ${rupees(a.total)}`));
  if (a.paid !== undefined && a.paid !== null) details.push(t(`Paid: ${rupees(a.paid)}`, `दिया: ${rupees(a.paid)}`, `Diya: ${rupees(a.paid)}`));
  details.push(t(`Balance: ${rupees(a.balance)}`, `बाकी: ${rupees(a.balance)}`, `Baaki: ${rupees(a.balance)}`));
  const tail = a.attached
    ? t('The bill PDF is attached with this message.', 'बिल की PDF इस संदेश के साथ है।', 'Bill ki PDF is message ke saath hai.')
    : a.pdfUrl
      ? t(`Bill PDF: ${a.pdfUrl}`, `बिल PDF: ${a.pdfUrl}`, `Bill PDF: ${a.pdfUrl}`)
      : '';
  const thanks = t('Thank you for shopping with us!', 'धन्यवाद! फिर पधारिएगा।', 'Dhanyavaad! Phir aaiyega.');
  const parts = [head, `${greet}\n${ready}`, details.join('\n')];
  if (tail) parts.push(tail);
  parts.push(thanks);
  return parts.join('\n\n');
}

// One-tap bill sharing on WhatsApp — always from the SHOPKEEPER's own
// WhatsApp (their number, their shop's name), never a server-side send:
// the message is plain text via wa.me and carries the bill's public PDF
// link, so the customer taps it and the PDF opens — no login, no file to
// attach. With no customer phone on the bill, the caller asks for a
// number inline ('needs-phone') and then calls openWa().
// (The share-sheet + attached-file path still lives in this lib via
// tryShareFile for callers that want it; the bill flows use text + link.)

/** Mint (on first share) and return the bill's public PDF link as an
    absolute URL for this page's origin. */
export async function fetchBillPdfUrl(invoiceId: number | string): Promise<string> {
  const r = await get<{ token: string; url_path: string }>(`/api/invoices/${invoiceId}/bill-link`);
  return window.location.origin + r.url_path;
}

export type ShareFileResult = 'shared' | 'cancelled' | 'unsupported';

export async function fetchBillPdf(invoiceId: number | string): Promise<Blob> {
  return fetchBlob(`/api/invoices/${invoiceId}/pdf`);
}

/** Open the bill PDF (same file that goes on WhatsApp) in a new tab, where
    the browser can print or save it. The tab is opened before the fetch so
    pop-up blockers allow it; if it was blocked, the PDF downloads instead. */
export async function openBillPdf(invoiceId: number | string, billNo?: number | string): Promise<void> {
  const w = window.open('', '_blank');
  try {
    const blob = await fetchBillPdf(invoiceId);
    const url = URL.createObjectURL(blob);
    if (w && !w.closed) { w.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 60_000); }
    else downloadBlob(blob, `bill-${billNo ?? invoiceId}.pdf`);
  } catch (e) { if (w && !w.closed) w.close(); throw e; }
}

export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/** Try the native share sheet with the PDF attached. Quiet on cancel. */
export async function tryShareFile(blob: Blob, name: string, message: string): Promise<ShareFileResult> {
  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[]; text: string }) => Promise<void>;
  };
  const file = new File([blob], name, { type: 'application/pdf' });
  if (!nav.canShare || !nav.share || !nav.canShare({ files: [file] })) return 'unsupported';
  try {
    await nav.share({ files: [file], text: message });
    return 'shared';
  } catch (e) {
    if (e && (e as Error).name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

/** Is this a phone/tablet where the WhatsApp app is installed? On mobile
    the app scheme opens straight to the chat — no wa.me interstitial. */
function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Windows Phone/i.test(navigator.userAgent);
}

/** Open WhatsApp straight to a customer's chat with a message pre-filled.
    Mobile (WhatsApp app installed): the `whatsapp://send` app scheme opens
    the app directly to the chat — no browser interstitial, no extra tap.
    Desktop (or no app): the wa.me link (WhatsApp Web). If the app scheme
    cannot open (WhatsApp not installed), the page stays visible and we fall
    back to wa.me. Manual one-tap flow — the user still taps Send in
    WhatsApp; nothing is auto-sent. False = bad number. */
export function openWhatsApp(rawPhone: string, message: string): boolean {
  const p = waPhone(rawPhone);
  if (!p) return false;
  const text = encodeURIComponent(message);
  const waMe = `https://wa.me/${p}?text=${text}`;
  if (!isMobileDevice()) { window.open(waMe, '_blank', 'noopener'); return true; }
  // Mobile: the app scheme is a top-level navigation, so popup blockers
  // cannot stop it and it works even after an await.
  const started = Date.now();
  window.location.href = `whatsapp://send?phone=${p}&text=${text}`;
  // Fallback: if WhatsApp is not installed the tab stays visible (the
  // scheme does nothing), so open wa.me instead. If WhatsApp did open,
  // this tab goes to the background and the timer never fires.
  window.setTimeout(() => {
    if (document.visibilityState === 'visible' && Date.now() - started < 5000) {
      window.location.href = waMe;
    }
  }, 1500);
  return true;
}

/** Open a server-built wa.me URL the same direct way: parse the phone and
    text out of it and open via openWhatsApp. Falls back to opening the URL
    itself if it is not a wa.me link. */
export function openWaUrl(url: string): void {
  try {
    const u = new URL(url);
    const m = /^\/(\d+)$/.exec(u.pathname || '');
    const text = u.searchParams.get('text');
    if ((u.hostname === 'wa.me' || u.hostname === 'www.wa.me') && m && text !== null) {
      if (openWhatsApp(m[1], text)) return;
    }
  } catch { /* not a parseable wa.me URL — fall through */ }
  window.open(url, '_blank', 'noopener');
}

/** One-tap SMS — opens the phone's SMS app with the message pre-typed
    (sms: link), so the shopkeeper just taps Send. Manual, like WhatsApp:
    nothing is auto-sent and there is no gateway or cost. False = bad number. */
export function openSms(rawPhone: string, message: string): boolean {
  const url = smsUrl(rawPhone, message);
  if (!url) return false;
  window.location.href = url;
  return true;
}

/** Send a ready message over the CUSTOMER's chosen channel — WhatsApp by
    default, one-tap SMS when they set it. False = bad number. */
export function sendToCustomer(channel: 'whatsapp' | 'sms' | null | undefined, rawPhone: string, message: string): boolean {
  return channel === 'sms' ? openSms(rawPhone, message) : openWhatsApp(rawPhone, message);
}

/** Open WhatsApp for a raw phone input with a ready message. False = bad number. */
export function openWa(rawPhone: string, message: string): boolean {
  return openWhatsApp(rawPhone, message);
}

export const hasPhone = (raw?: string | null): boolean => waPhone(raw || '') !== '';
