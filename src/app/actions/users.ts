'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

async function assertAdmin(supabase: SupabaseServerClient) {
  const { data: me } = await supabase.auth.getUser();
  if (!me.user) throw new Error('Not authenticated');
  const { data: isAdminData, error } = await supabase.rpc('is_admin');
  if (error || isAdminData !== true) throw new Error('Admin only');
}

export async function getProfiles() {
  const supabase = await createClient();
  await assertAdmin(supabase);

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data;
}

const VALID_ROLES = ['admin', 'rep'] as const;
type ValidRole = (typeof VALID_ROLES)[number];

export async function updateProfileRole(userId: string, role: ValidRole) {
  if (!VALID_ROLES.includes(role)) {
    throw new Error(`Invalid role: ${role}`);
  }

  const supabase = await createClient();
  await assertAdmin(supabase);

  const { error } = await supabase
    .from('profiles')
    .update({ role, is_approved: true })
    .eq('id', userId);

  if (error) throw error;
  revalidatePath('/admin/users');
}

export async function approveUser(userId: string) {
  const supabase = await createClient();
  await assertAdmin(supabase);

  const { error } = await supabase
    .from('profiles')
    .update({ role: 'rep', is_approved: true })
    .eq('id', userId);

  if (error) throw error;
  revalidatePath('/admin/users');
  revalidatePath('/admin/approvals');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Wholesale warehouses (agencies) for the "Default agency" picker. */
export async function getAgencyOptions(): Promise<{ id: string; name: string; agency_number: string; is_default: boolean }[]> {
  const supabase = await createClient();
  await assertAdmin(supabase);
  const { data, error } = await supabase
    .from('wholesale_warehouses')
    .select('id, name, agency_number, is_default, sort_order')
    .order('sort_order');
  if (error) throw error;
  return (data ?? []).map(({ id, name, agency_number, is_default }) => ({ id, name, agency_number, is_default }));
}

/** Sets the warehouse a user's new wholesale forms start on (null = the default warehouse). Admins only. */
export async function updateDefaultWarehouse(userId: string, warehouseId: string | null) {
  if (!UUID_RE.test(userId) || (warehouseId !== null && !UUID_RE.test(warehouseId))) throw new Error('Invalid input');
  const supabase = await createClient();
  await assertAdmin(supabase);
  const { error } = await supabase.from('profiles').update({ default_warehouse_id: warehouseId }).eq('id', userId);
  if (error) throw error;
  revalidatePath('/admin/users');
}
