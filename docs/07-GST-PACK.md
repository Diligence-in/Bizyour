# GST pack — 30 Nov 2026

Teen kaam + home page video. Sab live code ke upar, koi feature hataya nahi.

## 1. Inter-state GST (IGST)

**Pehle:** har bill CGST + SGST me bant-ta tha, IGST hamesha 0 — dusre state ke customer ka bill aur GSTR-1 file dono galat.

**Ab:**
- Customer form me **State** (default "Same as my shop"). State khaali ho to customer ke GSTIN ke pehle 2 digit se state nikalta hai; dono na ho to dukaan ka state (walk-in = local).
- Dukaan ka state: GSTIN ke pehle 2 digit, warna Settings wala state.
- Bill save hote hi **place of supply** aur **IGST flag** bill par likha jata hai. Bill edit me customer badla to dobara decide hota hai.
- Kul GST nahi badalta — sirf bantwara: same state → CGST + SGST, dusra state → IGST.
- Jahan-jahan dikhta hai: bill screen ("GST included (IGST ₹…)" + Place of supply), bill PDF (ek hi GST line, ab "GST (IGST)" / "GST (CGST + SGST)"), GST report (IGST line + rate-wise IGST column), GSTR-1.
- **GSTR-1 portal file:** B2B items me `iamt`, bill ka apna `pos`; **B2C Large (Table 5)** — dusre state ka bina-GSTIN bill ₹1 lakh se upar (Aug 2024 se limit); **B2CS** ab state-wise + `INTER`/`INTRA`. Credit note apne original bill ka split follow karta hai; bina-GSTIN wali wapsi B2CS me net hoti hai (sirf B2CL bill ki wapsi `cdnur` me, `typ: B2CL`).
- E-way bill / e-invoice JSON bhi ab IGST + sahi state code bhejte hain.
- Purane bills (update se pehle ke) jaise the waise — CGST + SGST, dukaan ka state.

## 2. Purchase ka asli GST

**Pehle:** "GST paid on purchases" sirf andaaza tha — product ke selling GST rate se nikala hua. Supplier ka GSTIN field hi nahi tha.

**Ab:**
- Supplier form me **GSTIN** (format check) + **State**.
- Record purchase me (sirf GST wali dukaan ko dikhta hai): **"Bill has GST" / "No GST bill"**.
  - Bill has GST → har item par **GST %** (default product ka rate), aur **"GST on their bill ₹"** — bill par jo exact GST chhapa hai woh likh sakte ho (paise ka farak lines me baant diya jata hai).
  - Supplier ka GSTIN na ho to wahin form me maangta hai aur supplier par save kar deta hai. **Bina GSTIN ke "bill has GST" save nahi hota** (server bhi rokta hai) — kyunki bina GSTIN ke input credit milta hi nahi.
  - Supplier dusre state ka → purchase IGST.
- GST report: **"From supplier GST bills"** (asli) aur **"Estimated (older purchases…)"** alag-alag line. Purani purchases (update se pehle ki) pehle jaisi andaaze se hi gini jati hain, par saaf label ke saath — kisi mahine ka "GST to pay" achanak nahi uchhlega.
- Business Mart se apne aap aane wali purchase aur import — inme abhi GST data nahi aata, to woh "estimated" me hi rehti hain (pehle jaisa).

## 3. Send to CA (Tally export)

Reports & GST ke upar **"Send to CA"** button (owner, paid Workspace plan).

- Period: Last month / This month / This year (FY, 1 April se) / Last FY / Pick dates (max 2 saal).
- **Download for CA** → ek `.zip`:
  - `tally-1-masters.xml` — ledgers: har customer (Sundry Debtors) aur supplier (Sundry Creditors) GSTIN + state ke saath, "Sales @ 5%" / "Interstate Sales @ 18%" jaise ledgers, Output/Input CGST-SGST-IGST (Duties & Taxes), Cash / UPI Collections / Bank Account, kharche ke heads.
  - `tally-2-vouchers.xml` — Sales, Credit Note, Purchase, Receipt, Payment (supplier + kharcha), Journal (purana udhaar / purane baaki "Opening Balances (BizYour)" ke against). Har voucher Dr = Cr (test se check).
  - `ca-pack.xlsx` — Summary, Day Book, Sales, Credit Notes, Purchases (supplier GSTIN ke saath), Expenses, Ledgers.
  - `READ-ME.txt` — CA ke liye Tally import ke steps.
- **Excel only** aur phone par **Share** (WhatsApp/email par seedha file) bhi.
- Cancelled bills nahi jaate. Sales ka taxable/tax GSTR-1 file wale "net" tareeke se (discount lines par baant kar), to Tally books aur GST return match karte hain.

CA: Tally → Import → Masters (pehle), phir Transactions. Credit Note voucher type band ho to F11 me chalu karna hai (READ-ME me likha hai).

## 4. Home page par demo video

- Hero ke theek baad naya section **"A day at the shop, in 90 seconds"** (`#demo`), nav me "Demo" link, aur hero me "Watch the 90-second demo".
- Video `web/public/media/bizyour-demo.mp4` (1080p, 10 MB, fast-start) + poster. `preload="none"` — play dabane se pehle sirf poster load hota hai, page tez rehta hai.
- `web/vercel.json`: `/media/` ko index.html rewrite se bahar kiya (warna video ki jagah page aata). Service worker video ko intercept nahi karta (Range requests).

## Deploy

- **Koi naya env var nahi, koi naya npm package nahi.**
- Database: server boot par apne aap naye columns jodta hai — SQLite aur Postgres (Neon) dono branches me (`db.js`). Purana data untouched.
  - customers.state · suppliers.gstin, state · invoices.place_of_supply, igst · purchases.gst_mode, gst_amount, igst · purchase_items.gst_rate, gst_amount
- Backup/restore aur sync me bhi naye columns jode gaye.
- GitHub par push → Render apne aap build karega (`web` build + backend).

## Files

Naye: `backend/gst.js`, `backend/tally.js`, `backend/test/gst.test.js`, `web/src/components/SendToCa.tsx`, `web/public/media/*`, ye doc.
Badle: `backend/server.js`, `backend/db.js`, `backend/exporter.js`, `web/src/pages/{Customers,Suppliers,Purchases,BillDetail,Reports,Landing}.tsx`, `web/src/lib/{types.ts,i18n.tsx}`, `web/src/styles/{pages,landing}.css`, `web/public/sw.js`, `web/vercel.json`.

## Testing

- Backend: `npm test` → **105/105 pass** (95 purane + 10 naye GST tests: IGST, edit, GST report, GSTR-1 file, B2C Large, supplier GSTIN, purchase GST, Tally zip + balanced vouchers).
- Web: `tsc` + `vite build` saaf.
- Browser e2e (`npm run test:e2e`): "record a part payment" aur "collect udhaar (vasuli)" — ye do flows **original code par bhi exactly waise hi fail** hote hain (test script purane UI text dhoondh rahi hai). Is update se nahi hua.
