// Sends the stage-change email for a barrel pick and logs it in barrel_pick_notifications.
// Called by the server actions AFTER the stage change is saved. Never throws: a failed email is logged
// (status 'failed' + error) and reported back so the UI can say "Notification failed to send".

import type { createClient } from '@/lib/supabase/server';
import { sendEmailStrict } from '@/lib/email';
import { stageChangeEmail } from '@/lib/barrel-pick-email';

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function notifyBarrelPickStageChange(
  supabase: Supabase,
  input: { pickId: string; oldStage: string; newStage: string; closeNotes?: string | null },
): Promise<{ ok: boolean }> {
  if (input.oldStage === input.newStage) return { ok: true };
  let userId: string | null = null;
  let recipients: string[] = [];
  let subject: string | null = null;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    userId = user?.id ?? null;
    const [{ data: pick, error: pickErr }, { data: settings, error: setErr }, { data: me }] = await Promise.all([
      supabase
        .from('barrel_picks')
        .select('id, customer_name, barrel_type, is_half_barrel, pick_date, close_notes, rep:profiles!barrel_picks_rep_id_fkey(full_name, email), account:accounts!barrel_picks_account_id_fkey(display_name)')
        .eq('id', input.pickId)
        .single(),
      supabase.from('barrel_pick_settings').select('notification_recipients').single(),
      userId ? supabase.from('profiles').select('full_name, email').eq('id', userId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    if (pickErr || !pick) throw new Error(`Couldn’t load the pick: ${pickErr?.message ?? 'not found'}`);
    if (setErr || !settings) throw new Error(`Couldn’t load the recipient list: ${setErr?.message ?? 'missing'}`);
    recipients = settings.notification_recipients ?? [];
    if (recipients.length === 0) throw new Error('No notification recipients are set.');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = pick as any;
    const email = stageChangeEmail({
      pickId: input.pickId,
      customerName: p.customer_name,
      oldStage: input.oldStage,
      newStage: input.newStage,
      movedBy: me?.full_name || me?.email || user?.email || 'Someone',
      movedAt: new Date(),
      barrelType: p.barrel_type,
      isHalf: p.is_half_barrel,
      pickDate: p.pick_date,
      rep: p.rep ? p.rep.full_name || p.rep.email : null,
      account: p.account?.display_name ?? null,
      closeNotes: input.closeNotes ?? p.close_notes,
    });
    subject = email.subject;
    await sendEmailStrict({ to: recipients, subject: email.subject, text: email.text, html: email.html, fromName: 'High Bank Barrel Picks' });
    await log(supabase, input, userId, recipients, subject, 'sent', null);
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Barrel pick notification failed:', message);
    await log(supabase, input, userId, recipients, subject, 'failed', message.slice(0, 500));
    return { ok: false };
  }
}

async function log(
  supabase: Supabase,
  input: { pickId: string; oldStage: string; newStage: string },
  userId: string | null,
  recipients: string[],
  subject: string | null,
  status: 'sent' | 'failed',
  error: string | null,
) {
  const { error: logErr } = await supabase.from('barrel_pick_notifications').insert({
    barrel_pick_id: input.pickId, old_stage: input.oldStage, new_stage: input.newStage,
    moved_by: userId, recipients, subject, status, error,
  });
  if (logErr) console.error('Couldn’t log the barrel pick notification:', logErr.message);
}
