'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { notifyBarrelPickStageChange } from '@/lib/barrel-pick-notify';
import {
  BARREL_DEFAULTS,
  CHECKLIST_STEPS,
  type BarrelPick,
  type BarrelType,
  type CustomerType,
  type PipelineStage,
} from './barrel-pick-constants';

const LIST_SELECT = `
  id, customer_name, customer_type, contact_name, contact_email, contact_phone,
  barrel_type, is_half_barrel, price_per_bottle, expected_yield, actual_yield,
  total_value, status, pick_date, barrel_selected, bottling_date, delivery_date,
  labels_ordered, paid,
  rep_id, created_by, created_at, updated_at,
  account_id, closed_at, closed_by, close_notes, kpi_visit_id,
  rep:profiles!barrel_picks_rep_id_fkey(id, full_name, email),
  creator:profiles!barrel_picks_created_by_fkey(id, full_name),
  closer:profiles!barrel_picks_closed_by_fkey(full_name),
  account:accounts!barrel_picks_account_id_fkey(id, display_name, city, owner_rep_id),
  kpi_visit:visit_logs!barrel_picks_kpi_visit_id_fkey(id, visited_at,
    rep:profiles!visit_logs_rep_id_fkey(id, full_name, email),
    visit_kpis(kpi_type, kpi_quantity, sold_status, display_type, barrel_type, is_half_barrel))
`.trim();

const DETAIL_SELECT = `
  ${LIST_SELECT},
  checklist:barrel_pick_checklist(id, barrel_pick_id, step, status, completed_at, completed_by, notes,
    completer:profiles!barrel_pick_checklist_completed_by_fkey(full_name)),
  notes:barrel_pick_notes(id, barrel_pick_id, author_id, content, created_at,
    author:profiles!barrel_pick_notes_author_id_fkey(full_name))
`.trim();

// ─── Read ───────────────────────────────────────────────────────────────────

export async function getBarrelPicks(filters?: {
  status?: string;
  barrelType?: string;
  customerType?: string;
  repId?: string;
}) {
  const supabase = await createClient();
  let query = supabase
    .from('barrel_picks')
    .select(LIST_SELECT)
    .order('created_at', { ascending: false });

  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.barrelType) query = query.eq('barrel_type', filters.barrelType);
  if (filters?.customerType) query = query.eq('customer_type', filters.customerType);
  if (filters?.repId) query = query.eq('rep_id', filters.repId);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as BarrelPick[];
}

export async function getBarrelPick(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('barrel_picks')
    .select(DETAIL_SELECT)
    .eq('id', id)
    .single();

  if (error) throw error;

  const pick = data as unknown as BarrelPick;
  if (pick.checklist) {
    const stepOrder = CHECKLIST_STEPS as readonly string[];
    pick.checklist.sort((a, b) => stepOrder.indexOf(a.step) - stepOrder.indexOf(b.step));
  }
  if (pick.notes) {
    pick.notes.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
  return pick;
}

export async function getBarrelPickStats() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('barrel_picks')
    .select('id, status, total_value, pick_date, barrel_type, created_at, updated_at, closed_at');
  if (error) throw error;

  const all = data ?? [];
  const now = new Date();
  const yearStart = `${now.getFullYear()}-01-01`;
  const thirtyDaysOut = new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);

  // closed picks are done: out of the active pipeline (and its revenue), counted as YTD completed by close date
  const active = all.filter(r => r.status !== 'completed' && r.status !== 'closed' && r.status !== 'cancelled');
  const prospects = all.filter(r => r.status === 'prospect');
  const upcoming = all.filter(r =>
    r.status === 'scheduled' && r.pick_date && r.pick_date >= today && r.pick_date <= thirtyDaysOut
  );
  const inProd = all.filter(r => r.status === 'in_production');
  const activePriced = active.filter(r => r.barrel_type !== 'TBD');
  const tbdCount = active.filter(r => r.barrel_type === 'TBD').length;
  const pipeline = activePriced.reduce((s, r) => s + Number(r.total_value ?? 0), 0);
  const ytdCompleted = all.filter(r =>
    (r.status === 'completed' && r.updated_at >= yearStart) || (r.status === 'closed' && (r.closed_at ?? r.updated_at) >= yearStart));
  const ytdRevenue = ytdCompleted.reduce((s, r) => s + Number(r.total_value ?? 0), 0);

  return {
    active: active.length,
    prospects: prospects.length,
    upcomingPicks: upcoming.length,
    inProduction: inProd.length,
    pipeline,
    tbdCount,
    ytdCompleted: ytdCompleted.length,
    ytdRevenue,
  };
}

// ─── Write ──────────────────────────────────────────────────────────────────

export async function createBarrelPick(input: {
  customer_name: string;
  customer_type: CustomerType;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  barrel_type?: BarrelType | null;
  is_half_barrel?: boolean;
  price_per_bottle?: number;
  expected_yield?: number;
  pick_date?: string;
  rep_id?: string;
  /** optional: leave empty for a guest pick (customer isn't a CRM account) */
  account_id?: string | null;
  initial_notes?: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const defaults = input.barrel_type ? BARREL_DEFAULTS[input.barrel_type] : null;
  const isHalf = defaults ? input.is_half_barrel && defaults.halfYield !== null : false;
  const price = input.price_per_bottle ?? defaults?.price ?? null;
  const yield_ = input.expected_yield ?? (isHalf && defaults ? defaults.halfYield! : defaults?.fullYield ?? null);
  const status = input.pick_date ? 'scheduled' : 'prospect';

  const { data, error } = await supabase
    .from('barrel_picks')
    .insert({
      customer_name: input.customer_name,
      customer_type: input.customer_type,
      contact_name: input.contact_name || null,
      contact_email: input.contact_email || null,
      contact_phone: input.contact_phone || null,
      barrel_type: input.barrel_type || null,
      is_half_barrel: isHalf || null,
      price_per_bottle: price,
      expected_yield: yield_,
      status,
      pick_date: input.pick_date || null,
      rep_id: input.rep_id || null,
      account_id: input.account_id || null,
      created_by: user.id,
    })
    .select('id')
    .single();

  if (error) throw error;

  const checklistRows = CHECKLIST_STEPS.map(step => ({
    barrel_pick_id: data.id,
    step,
    status: 'not_started' as const,
  }));
  const { error: clErr } = await supabase
    .from('barrel_pick_checklist')
    .insert(checklistRows);
  if (clErr) throw clErr;

  if (input.initial_notes?.trim()) {
    const { error: nErr } = await supabase
      .from('barrel_pick_notes')
      .insert({
        barrel_pick_id: data.id,
        author_id: user.id,
        content: input.initial_notes.trim(),
      });
    if (nErr) throw nErr;
  }

  revalidatePath('/admin/barrel-picks');
  return data.id;
}

export async function updateBarrelPick(id: string, updates: {
  customer_name?: string;
  customer_type?: CustomerType;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  barrel_type?: BarrelType | null;
  is_half_barrel?: boolean | null;
  price_per_bottle?: number | null;
  expected_yield?: number | null;
  actual_yield?: number | null;
  status?: PipelineStage;
  pick_date?: string | null;
  barrel_selected?: string | null;
  bottling_date?: string | null;
  delivery_date?: string | null;
  rep_id?: string | null;
  account_id?: string | null;
}): Promise<{ notifyFailed: boolean }> {
  if (updates.status === 'closed') throw new Error('Use Close out to close a pick.');
  const supabase = await createClient();
  let oldStage: string | null = null;
  if (updates.status) {
    // a closed pick only leaves 'closed' through Reopen (which also handles its KPI)
    const { data: cur } = await supabase.from('barrel_picks').select('status').eq('id', id).single();
    if (cur?.status === 'closed') throw new Error('This pick is closed. Reopen it first.');
    oldStage = cur?.status ?? null;
  }
  const { error } = await supabase
    .from('barrel_picks')
    .update(updates)
    .eq('id', id);
  if (error) throw error;
  revalidatePath('/admin/barrel-picks');
  // Saved. Only a real stage change emails the team; other fields never do.
  if (updates.status && oldStage && oldStage !== updates.status) {
    const n = await notifyBarrelPickStageChange(supabase, { pickId: id, oldStage, newStage: updates.status });
    return { notifyFailed: !n.ok };
  }
  return { notifyFailed: false };
}

export async function updateBarrelPickStatus(id: string, status: PipelineStage) {
  return updateBarrelPick(id, { status });
}

/** Stage-change emails sent for a pick, newest first. */
export async function getBarrelPickNotifications(pickId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('barrel_pick_notifications')
    .select('id, old_stage, new_stage, recipients, status, error, sent_at, mover:profiles!barrel_pick_notifications_moved_by_fkey(full_name, email)')
    .eq('barrel_pick_id', pickId)
    .order('sent_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((r: any) => ({
    id: r.id as string,
    old_stage: r.old_stage as string,
    new_stage: r.new_stage as string,
    recipients: (r.recipients ?? []) as string[],
    status: r.status as 'sent' | 'failed',
    error: r.error as string | null,
    sent_at: r.sent_at as string,
    moved_by: r.mover ? (r.mover.full_name || r.mover.email) as string : null,
  }));
}

export async function toggleBarrelPickFlag(id: string, flag: 'labels_ordered' | 'paid', value: boolean) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('barrel_picks')
    .update({ [flag]: value })
    .eq('id', id);
  if (error) throw error;
  revalidatePath('/admin/barrel-picks');
}

// ─── Checklist ──────────────────────────────────────────────────────────────

export async function updateChecklistItem(itemId: string, updates: {
  status?: 'not_started' | 'in_progress' | 'completed';
  notes?: string | null;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const payload: Record<string, unknown> = { ...updates };
  if (updates.status === 'completed') {
    payload.completed_at = new Date().toISOString();
    payload.completed_by = user?.id ?? null;
  } else if (updates.status) {
    payload.completed_at = null;
    payload.completed_by = null;
  }

  const { error } = await supabase
    .from('barrel_pick_checklist')
    .update(payload)
    .eq('id', itemId);
  if (error) throw error;
  revalidatePath('/admin/barrel-picks');
}

// ─── Notes ──────────────────────────────────────────────────────────────────

export async function addBarrelPickNote(barrelPickId: string, content: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { error } = await supabase
    .from('barrel_pick_notes')
    .insert({
      barrel_pick_id: barrelPickId,
      author_id: user.id,
      content: content.trim(),
    });
  if (error) throw error;
  revalidatePath('/admin/barrel-picks');
}

export async function deleteBarrelPick(id: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('barrel_picks')
    .delete()
    .eq('id', id);
  if (error) throw error;
  revalidatePath('/admin/barrel-picks');
}

// ─── Close out + KPI ────────────────────────────────────────────────────────

export interface KpiEarner { id: string; full_name: string | null; email: string }

/**
 * Who can get KPI credit: approved people who have earned a KPI before (Amy, Paul, ...), plus the
 * account owner if they aren't already listed. Also tells the UI whether the viewer is an admin (Reopen).
 */
export async function getCloseOutOptions(accountId: string | null): Promise<{ earners: KpiEarner[]; defaultCreditTo: string | null; isAdmin: boolean }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const [{ data: isAdmin }, { data: kpis }, owner] = await Promise.all([
    supabase.rpc('is_admin'),
    supabase.from('visit_kpis').select('visit:visit_logs!inner(rep:profiles!visit_logs_rep_id_fkey(id, full_name, email, role))').limit(5000),
    accountId ? supabase.from('accounts').select('owner_rep_id, owner:profiles!accounts_owner_rep_id_fkey(id, full_name, email, role)').eq('id', accountId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const byId = new Map<string, KpiEarner>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const k of (kpis ?? []) as any[]) {
    const r = k.visit?.rep;
    if (r && r.role !== 'pending' && !byId.has(r.id)) byId.set(r.id, { id: r.id, full_name: r.full_name, email: r.email });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const o = (owner.data as any)?.owner;
  if (o && o.role !== 'pending' && !byId.has(o.id)) byId.set(o.id, { id: o.id, full_name: o.full_name, email: o.email });
  const earners = [...byId.values()].sort((a, b) => (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email));
  const defaultCreditTo = o && byId.has(o.id) ? o.id : null;
  return { earners, defaultCreditTo, isAdmin: isAdmin === true };
}

export async function closeOutBarrelPick(input: {
  pickId: string;
  closeDate: string;            // YYYY-MM-DD, America/New_York
  barrelType: string;
  isHalf: boolean;
  notes: string;
  accountId: string | null;
  addKpi: boolean;
  kpiType: string;
  creditTo: string | null;
  soldStatus: 'sold' | 'unsold';
  displayType: string | null;
}): Promise<{ ok: true; notifyFailed: boolean } | { ok: false; error: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.closeDate)) return { ok: false, error: 'Pick a close date.' };
  const supabase = await createClient();
  const { data: before } = await supabase.from('barrel_picks').select('status').eq('id', input.pickId).single();
  const { error } = await supabase.rpc('barrel_pick_close_out', {
    p_pick_id: input.pickId,
    p_close_date: input.closeDate,
    p_barrel_type: input.barrelType,
    p_is_half: input.isHalf,
    p_notes: input.notes.slice(0, 2000),
    p_account_id: input.accountId,
    p_add_kpi: input.addKpi,
    p_kpi_type: input.kpiType,
    p_credit_to: input.creditTo,
    p_sold_status: input.soldStatus,
    p_display_type: input.displayType,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/admin/barrel-picks');
  revalidatePath('/admin/kpi');
  revalidatePath('/visits');
  const n = before?.status
    ? await notifyBarrelPickStageChange(supabase, { pickId: input.pickId, oldStage: before.status, newStage: 'closed', closeNotes: input.notes })
    : { ok: true };
  return { ok: true, notifyFailed: !n.ok };
}

export async function reopenBarrelPick(pickId: string, removeKpi: boolean): Promise<{ ok: true; notifyFailed: boolean } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: before } = await supabase.from('barrel_picks').select('status').eq('id', pickId).single();
  const { error } = await supabase.rpc('barrel_pick_reopen', { p_pick_id: pickId, p_remove_kpi: removeKpi });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/admin/barrel-picks');
  revalidatePath('/admin/kpi');
  revalidatePath('/visits');
  const { data: after } = await supabase.from('barrel_picks').select('status').eq('id', pickId).single();
  const n = before?.status && after?.status
    ? await notifyBarrelPickStageChange(supabase, { pickId, oldStage: before.status, newStage: after.status })
    : { ok: true };
  return { ok: true, notifyFailed: !n.ok };
}

/** For showing admin-only controls (Reopen). The database enforces it again. */
export async function viewerIsAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.rpc('is_admin');
  return data === true;
}
