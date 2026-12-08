// The stage-change email for barrel picks (pure: no database, no SMTP, so it can be tested on its own).

import { STAGE_LABELS, type PipelineStage } from '@/app/actions/barrel-pick-constants';

/** The live site. Links in emails always go here (not to a preview or localhost). */
export const LIVE_SITE_URL = 'https://ohio-liquor-crm-opal.vercel.app';

/** Opens the pick's detail on the Barrel Picks page (after logging in, if needed). */
export function barrelPickLink(pickId: string): string {
  return `${LIVE_SITE_URL}/admin/barrel-picks?pick=${encodeURIComponent(pickId)}`;
}

export const stageLabel = (s: string) => STAGE_LABELS[s as PipelineStage] ?? s;

export interface StageChangeEmailInput {
  pickId: string;
  customerName: string;
  oldStage: string;
  newStage: string;
  movedBy: string;
  movedAt: Date;
  barrelType: string | null;
  isHalf: boolean | null;
  pickDate: string | null; // YYYY-MM-DD
  rep: string | null;
  account: string | null; // null = guest pick
  closeNotes?: string | null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

export function formatEastern(d: Date): string {
  return `${new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(d)} ET`;
}

function formatPickDate(ymd: string | null): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return 'Not set';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    .format(new Date(Date.UTC(y, m - 1, d, 12)));
}

function barrelSize(p: StageChangeEmailInput): string {
  if (!p.barrelType || p.barrelType === 'TBD') return '—';
  return p.isHalf ? 'Half barrel' : 'Full barrel';
}

export function stageChangeEmail(p: StageChangeEmailInput): { subject: string; text: string; html: string } {
  const customer = oneLine(p.customerName) || 'Barrel pick';
  const from = stageLabel(p.oldStage);
  const to = stageLabel(p.newStage);
  const link = barrelPickLink(p.pickId);
  const when = formatEastern(p.movedAt);
  const notes = p.newStage === 'closed' && p.closeNotes?.trim() ? p.closeNotes.trim() : null;
  const rows: [string, string][] = [
    ['Barrel', p.barrelType || 'TBD'],
    ['Size', barrelSize(p)],
    ['Pick date', formatPickDate(p.pickDate)],
    ['Rep', p.rep || 'Unassigned'],
    ['Account', p.account || 'Guest'],
  ];

  const subject = `Barrel Pick: ${customer} moved to ${to}`;

  const text = [
    `${customer} moved from ${from} to ${to}`,
    `By ${p.movedBy} · ${when}`,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(notes ? ['', 'Close-out notes:', notes] : []),
    '',
    `View barrel pick: ${link}`,
  ].join('\n');

  const cell = 'padding:6px 0;font-size:15px;line-height:1.4;vertical-align:top;';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head><body style="margin:0;padding:0;background:#f4f1ec;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ec;padding:20px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f1a16;">
<tr><td style="padding:24px 24px 8px;">
  <p style="margin:0 0 6px;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#8a7a6a;">Barrel Pick</p>
  <h1 style="margin:0;font-size:21px;line-height:1.3;font-weight:700;">${esc(customer)} moved from ${esc(from)} to <span style="color:#9a4a12;">${esc(to)}</span></h1>
  <p style="margin:8px 0 0;font-size:14px;color:#6b5d50;">By ${esc(p.movedBy)} &middot; ${esc(when)}</p>
</td></tr>
<tr><td style="padding:12px 24px 4px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #ece6de;">
${rows.map(([k, v]) => `    <tr><td style="${cell}color:#8a7a6a;width:96px;">${esc(k)}</td><td style="${cell}font-weight:600;">${esc(v)}</td></tr>`).join('\n')}
  </table>
</td></tr>
${notes ? `<tr><td style="padding:8px 24px 0;"><p style="margin:0 0 4px;font-size:13px;color:#8a7a6a;">Close-out notes</p><p style="margin:0;font-size:15px;line-height:1.45;white-space:pre-wrap;background:#f8f5f0;border-radius:8px;padding:10px 12px;">${esc(notes)}</p></td></tr>` : ''}
<tr><td style="padding:20px 24px 26px;">
  <a href="${esc(link)}" style="display:block;background:#9a4a12;color:#ffffff;text-decoration:none;text-align:center;font-size:17px;font-weight:700;padding:15px 20px;border-radius:10px;">View barrel pick</a>
</td></tr>
</table>
<p style="margin:12px 0 0;font-size:12px;color:#8a7a6a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">High Bank CRM &middot; stage-change notification</p>
</td></tr></table></body></html>`;

  return { subject, text, html };
}
