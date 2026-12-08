// Wholesale Forms: shared types and exact money/date helpers. All money is integer cents.

export const WHOLESALE_FORMS_PATH = '/admin/wholesale-forms';
export const WHOLESALE_BUCKET = 'wholesale-forms';

export type AccountType = 'wholesale' | 'transient';
export type FormStatus = 'draft' | 'final';

export interface WholesaleProduct {
  id: string;
  brand_code: string;
  description: string;
  unit_type: string;
  price_cents: number;
  sort_order: number;
  active: boolean;
}

export interface WholesaleCustomer {
  id: string;
  name: string;
  address_line1: string | null;
  city: string | null;
  state: string;
  zip: string | null;
  phone: string | null;
  account_type: AccountType;
  account_number: string | null;
  customer_id_number: string | null;
  crm_account_id: string | null;
  crm_account_name: string | null;
  notes: string | null;
  default_warehouse_id: string | null;
  times_used: number;
  last_used_at: string | null;
  last_order_date: string | null;
  archived: boolean;
  created_at: string;
}

export interface WholesaleFormLine {
  id: string;
  product_id: string | null;
  brand_code: string;
  description: string;
  unit_type: string;
  price_cents: number;
  quantity: number;
  line_total_cents: number;
  sort_order: number;
}

export interface RecipientSnapshot {
  recipient_name: string | null;
  recipient_address_line1: string | null;
  recipient_city: string | null;
  recipient_state: string | null;
  recipient_zip: string | null;
  recipient_phone: string | null;
  account_type: AccountType | null;
  account_number: string | null;
  customer_id_number: string | null;
}

export interface WholesaleForm extends RecipientSnapshot {
  id: string;
  sales_date: string;
  customer_id: string | null;
  warehouse_id: string | null;
  total_bottles: number;
  receipt_total_cents: number;
  status: FormStatus;
  completed_by_name: string | null;
  /** Email of the user who created the form (created_by); they get a CC when it's emailed. Null for imported forms. */
  created_by_email: string | null;
  finalized_at: string | null;
  notes: string | null;
  /** Short label for the email subject ("NEO Barrel Pick"); not printed on the official form. */
  description: string | null;
  /** How the customer will pay, for accounting ("Paying via Fintech"). Top of the email, never on the PDF. */
  payment_note: string | null;
  source: 'app' | 'imported_scan';
  signed_copy_path: string | null;
  settings_snapshot: WholesaleSettings | null;
  created_at: string;
  updated_at: string;
  last_sent_at: string | null;
  lines: WholesaleFormLine[];
}

/** The A-3a/warehouse details printed on a form (snapshotted onto each form from its warehouse). */
export interface WholesaleSettings {
  warehouse_name?: string;
  warehouse_label: string;
  agency_number: string;
  a3a_name: string;
  a3a_address: string;
  a3a_phone: string;
  a3a_email: string;
}

export interface WholesaleWarehouse {
  id: string;
  name: string;
  label: string;
  agency_number: string;
  a3a_name: string;
  a3a_address: string;
  a3a_phone: string;
  a3a_email: string;
  is_default: boolean;
  sort_order: number;
}

export function warehouseSnapshot(w: WholesaleWarehouse): WholesaleSettings {
  return {
    warehouse_name: w.name, warehouse_label: w.label, agency_number: w.agency_number, a3a_name: w.a3a_name,
    a3a_address: w.a3a_address, a3a_phone: w.a3a_phone, a3a_email: w.a3a_email,
  };
}

/** A one-off line typed onto a form (not from the price list). */
export interface CustomLineInput {
  brand_code: string;
  description: string;
  unit_type: string;
  price_cents: number;
  quantity: number;
}

export const DEFAULT_EMAIL_RECIPIENTS = ['msmith@highbankco.com', 'dsprequest@highbankco.com'];

/** Optional payment note on Wholesale Forms, for accounting. */
export const PAYMENT_NOTE_MAX = 200;
/**
 * The CC address when a form is emailed: whoever created it, unless they're already a recipient
 * (compared case-insensitively) or the form has no creator (old imported forms).
 */
export function creatorCc(recipients: string[], creatorEmail: string | null | undefined): string | null {
  const email = (creatorEmail ?? '').trim().toLowerCase();
  if (!email) return null;
  return recipients.some((r) => r.trim().toLowerCase() === email) ? null : email;
}

export const PAYMENT_NOTE_CHIPS = ['Paying via Fintech'] as const;
/** Trimmed, single-line, ≤ 200 chars; '' when blank. */
export const cleanPaymentNote = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, PAYMENT_NOTE_MAX);

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The wholesale form email body. A payment note goes first, in bold, so accounting sees it before anything else. */
export function wholesaleEmailBody(p: { paymentNote?: string | null; description?: string | null; summary: string }): { text: string; html: string } {
  const pay = cleanPaymentNote(p.paymentNote);
  const desc = cleanDescription(p.description);
  return {
    text: `${pay ? `PAYMENT: ${pay}\n\n` : ''}${desc ? `${desc}\n` : ''}${p.summary}\n\nThe wholesale form PDF is attached.`,
    html: `${pay ? `<p style="font-size:16px"><strong>Payment: ${escHtml(pay)}</strong></p>` : ''}${desc ? `<p><strong>${escHtml(desc)}</strong></p>` : ''}<p>${escHtml(p.summary)}</p><p>The wholesale form PDF is attached.</p>`,
  };
}

/** Optional one-line description on Wholesale Forms and Retail Requisitions (goes in the email subject). */
export const DESCRIPTION_MAX = 60;
export const DESCRIPTION_PLACEHOLDER = 'e.g. NEO Barrel Pick';
/** Trimmed, single-line, ≤ 60 chars; '' when blank. */
export const cleanDescription = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_MAX);

/** "Wholesale Form – JT's Grandview – 8/30/26 – $784.90"; with a description:
 *  "Wholesale Form – NEO Barrel Pick – JT's Grandview – 8/30/26 – $784.90" */
export function emailSubject(recipient: string | null, salesDate: string, totalCents: number, description?: string | null): string {
  const [y, m, d] = salesDate.split('-').map(Number);
  const desc = cleanDescription(description);
  return `Wholesale Form – ${desc ? `${desc} – ` : ''}${recipient ?? 'Recipient'} – ${m}/${d}/${String(y).slice(-2)} – ${formatCents(totalCents)}`;
}

export function isEmail(s: string): boolean {
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s);
}

// ─── Money (integer cents only) ───────────────────────────────────────────────

export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new Error(`Not an integer cent amount: ${cents}`);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, '0')}`;
}

/** "$1,234.5" → 123450. Parses digits as text so no floating point is involved. Null if invalid. */
export function parseDollarsToCents(input: string): number | null {
  const m = input.trim().replace(/[$,\s]/g, '').match(/^(\d{1,7})(?:\.(\d{0,2}))?$|^\.(\d{1,2})$/);
  if (!m) return null;
  const whole = m[1] ?? '0';
  const frac = (m[2] ?? m[3] ?? '').padEnd(2, '0');
  return Number(whole) * 100 + Number(frac);
}

/** Non-negative whole bottle count from user input, or null if invalid. */
export function parseQuantity(input: string): number | null {
  const t = input.trim();
  if (t === '') return 0;
  if (!/^\d{1,5}$/.test(t)) return null;
  return Number(t);
}

// ─── Dates ("YYYY-MM-DD" strings, never parsed with new Date) ─────────────────

function ymdParts(ymd: string): [number, number, number] {
  const [y, m, d] = ymd.split('-').map(Number);
  return [y, m, d];
}

/** "2026-08-30" → "8/30/2026" */
export function formatSalesDate(ymd: string): string {
  const [y, m, d] = ymdParts(ymd);
  return `${m}/${d}/${y}`;
}

/** "2026-08-30" → "8.30.26" */
export function formatFileDate(ymd: string): string {
  const [y, m, d] = ymdParts(ymd);
  return `${m}.${d}.${String(y).slice(-2)}`;
}

/** "HBD direct wholesale form 8.30.26 - JTs Grandview.pdf" */
export function pdfFileName(salesDate: string, recipient: string | null): string {
  const who = (recipient ?? 'Recipient')
    .replace(/['’]/g, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Recipient';
  return `HBD direct wholesale form ${formatFileDate(salesDate)} - ${who}.pdf`;
}

/** "1051 Goodale Blvd., Columbus, OH 43212" → ["1051 Goodale Blvd.", "Columbus, OH 43212"] */
export function splitAddress(address: string): [string, string] {
  const i = address.indexOf(',');
  if (i === -1) return [address.trim(), ''];
  return [address.slice(0, i).trim(), address.slice(i + 1).trim()];
}

export function recipientCityLine(r: Pick<RecipientSnapshot, 'recipient_city' | 'recipient_state' | 'recipient_zip'>): string {
  const cityState = [r.recipient_city, r.recipient_state].filter(Boolean).join(', ');
  return [cityState, r.recipient_zip].filter(Boolean).join(' ');
}
