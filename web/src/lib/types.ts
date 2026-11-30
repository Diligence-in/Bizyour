// Shapes returned by the existing API (verified against live responses).

export type Role = 'owner' | 'staff' | 'superadmin';
export type Access = 'all' | 'billing' | 'stock';
export type Lang = 'en' | 'hi' | 'hg';

export interface User { id: number; business_id: number | null; name: string; email: string; mobile: string | null; role: Role; access: Access; blocked?: boolean }
export interface Business {
  id: number; name: string; owner_name: string; phone: string; city: string;
  category: string; address: string; landmark: string; pincode: string; state: string;
  workspace_active: boolean; workspace_activated_at: string | null;
  gst_enabled: boolean; gstin: string; upi_id: string; upi_payee_name: string; payment_qr: string | null;
  logo: string | null; shop_photo: string | null;
  language: Lang; setup_complete: boolean;
}
export interface Me { user: User; business: Business | null; effective_plan?: string }

export interface Product {
  id: number; name: string; category: string; unit: string; buy_price: number; sell_price: number;
  wholesale_price: number | null; custom_fields?: { key: string; value: string }[];
  gst_rate: number; hsn_code: string; stock_qty: number; low_stock_limit: number; status: 'ok' | 'low' | 'out';
  deleted_at?: string | null;
}
export interface BillingProduct { id: number; name: string; unit: string; sell_price: number; wholesale_price: number | null; gst_rate: number; stock_qty: number }

export interface Customer {
  id: number; name: string; phone: string; city: string; gstin: string;
  /** GST pack: state name ('' = not set → GSTIN prefix, else the shop's own state). */
  state?: string;
  /** Per-customer language + channel (1 Dec 2026): null = shop default / WhatsApp. */
  language?: Lang | null;
  channel?: 'whatsapp' | 'sms' | null;
  credit_limit: number | null; price_tier: 'retail' | 'wholesale';
  total_billed: number; total_received: number; total_returns: number; pending: number; hisab_enabled: boolean;
  deleted_at?: string | null;
}
export interface Supplier { id: number; name: string; phone: string; city: string; gstin?: string; state?: string; total_purchased: number; total_paid: number; pending: number }

export type BillStatus = 'paid' | 'partial' | 'pending';
export interface Invoice {
  id: number; bill_no: number; customer_id: number | null; customer_name: string; date: string;
  subtotal: number; discount: number; gst_enabled: boolean; gst_amount: number; total: number;
  paid_amount: number; pending_amount: number; status: BillStatus; payment_mode: string | null;
  due_date: string | null; kind: 'sale' | 'opening'; cancelled: boolean; cancel_reason: string | null;
  profit?: number; // per-bill profit from the buy_price snapshot (12-features pack)
  /** GST pack: place of supply (state code + name) and the tax split. */
  place_of_supply?: string; place_of_supply_name?: string; igst?: boolean;
  gst_split?: { cgst: number; sgst: number; igst: number };
}
export interface InvoiceItem { id: number; product_id: number; product_name?: string; name?: string; qty: number; sell_price: number; buy_price?: number; profit?: number; amount: number; gst_rate: number; unit?: string }

// Bill milestone — the server sends this on a bill-create response when
// the shop's total bill count lands on a milestone (1 / 10 / 25 / 30 /
// 100 — see BILL_MILESTONES in backend/server.js). The app shows the
// congratulation in-app; it is never auto-sent anywhere.
export interface BillMilestone { milestone: number; totalBills: number }
export interface Payment { id?: number; date: string; amount: number; mode: string; note?: string }

export interface Purchase {
  id: number; supplier_id: number; supplier_name: string; bill_no: string; date: string; due_date: string | null;
  kind: string; total: number; paid_amount: number; pending_amount: number; status: BillStatus;
  /** GST pack: null = recorded before GST capture, 'bill' = from supplier bill, 'none' = no GST bill. */
  gst_mode?: 'bill' | 'none' | null; gst_amount?: number; igst?: boolean; supplier_gstin?: string;
}
export interface PurchaseItem { id: number; product_id: number; product_name: string; product_unit: string; qty: number; buy_price: number; amount: number; gst_rate?: number; gst_amount?: number }

export interface Subscription {
  status: 'none' | 'trial' | 'active' | 'grace' | 'expired'; days_left: number; read_only: boolean; ends_at: string;
  /** Renewal window (30 Nov 2026): set by the server when a paid plan has
      7 or fewer days left, or is already in grace — { daysLeft, ended }.
      Null for trial / free / expired plans. */
  renewal_due?: { daysLeft: number; ended: boolean } | null;
}

// Wallet Ledger (29 Nov 2026): owner-created money places. A wallet is
// never seeded — the owner adds it. Balance = opening + in − out.
export type WalletType = 'cash' | 'bank' | 'wallet' | 'other';
export interface Wallet {
  id: number; name: string; type: WalletType; opening_balance: number;
  balance: number; created_at: string; updated_at: string;
}
export interface WalletEntry {
  id: number; wallet_id: number; direction: 'in' | 'out'; amount: number;
  source: 'bill' | 'payment' | 'expense' | 'purchase' | 'manual';
  ref_id: number | null; note: string; date: string; balance_after: number;
}
