'use client';

// Close Out: finish a barrel pick and (optionally) log the KPI for it, credited to the right person.
// Everything is saved in one database call (barrel_pick_close_out), which also prevents a second KPI.
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CLOSE_OUT_TYPES, type BarrelPick } from '@/app/actions/barrel-pick-constants';
import { closeOutBarrelPick, getCloseOutOptions, reopenBarrelPick, type KpiEarner } from '@/app/actions/barrel-picks';
import { AccountPicker } from './account-picker';
import { GuestTag } from '@/components/guest-tag';
import { KPI_OPTIONS } from '@/lib/types';
import { PAYOUT_RATES, barrelPickPayout, fmtPayout, kpiLabel } from '@/lib/kpi-payouts';
import { todayInNewYork } from '@/lib/date-utils';

const DISPLAY_TYPES = ['Wood', 'Box', 'Shelves'] as const;
const personName = (p: { full_name: string | null; email: string } | null | undefined) => p?.full_name || p?.email || 'someone';

/** Payout for a single KPI of this type (Display: the monthly $50, paid once per account per month). */
export function previewPayout(kpiType: string, barrelType: string | null, isHalf: boolean, sold: 'sold' | 'unsold'): number {
  switch (kpiType) {
    case 'Barrel Pick': return barrelPickPayout(barrelType, isHalf, 1);
    case 'Menu': return sold === 'sold' ? PAYOUT_RATES.Menu.sold : PAYOUT_RATES.Menu.unsold;
    case 'Feature': return sold === 'sold' ? PAYOUT_RATES.Feature.sold : PAYOUT_RATES.Feature.unsold;
    case 'Event': return PAYOUT_RATES.Event.flat;
    case 'Display': return PAYOUT_RATES.Display.perMonth;
    default: return 0;
  }
}

/** "✓ KPI · Amy Jones · $250" data for a closed pick, or null. (Guest picks pay out the same.) */
export function pickKpiSummary(p: BarrelPick): { person: string; label: string; payout: number } | null {
  const v = p.kpi_visit, k = v?.visit_kpis?.[0];
  if (!v || !k) return null;
  return {
    person: personName(v.rep),
    label: kpiLabel({ kpi: k.kpi_type, display_type: k.display_type, barrel_type: k.barrel_type, is_half_barrel: k.is_half_barrel }),
    payout: previewPayout(k.kpi_type, k.barrel_type, k.is_half_barrel, k.sold_status) * (k.kpi_type === 'Display' ? 1 : Math.max(1, k.kpi_quantity)),
  };
}

export function CloseOutDialog({ pick, open, onOpenChange, onDone }: { pick: BarrelPick; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const existingKpi = pickKpiSummary(pick);
  const [closeDate, setCloseDate] = useState(todayInNewYork());
  const [barrelType, setBarrelType] = useState<string>(CLOSE_OUT_TYPES.includes(pick.barrel_type as (typeof CLOSE_OUT_TYPES)[number]) ? pick.barrel_type! : '');
  const [isHalf, setIsHalf] = useState(!!pick.is_half_barrel);
  const [notes, setNotes] = useState('');
  const [addKpi, setAddKpi] = useState(!existingKpi);
  const [kpiType, setKpiType] = useState<string>('Barrel Pick');
  const [sold, setSold] = useState<'sold' | 'unsold'>('unsold');
  const [displayType, setDisplayType] = useState<string>('Wood');
  const [account, setAccount] = useState<{ id: string; display_name: string; city: string | null } | null>(pick.account ?? null);
  const [earners, setEarners] = useState<KpiEarner[]>([]);
  const [creditTo, setCreditTo] = useState<string>('');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  // people who can get credit; default to the account's owner when they earn KPIs
  useEffect(() => {
    if (!open) return;
    getCloseOutOptions(account?.id ?? null).then((o) => {
      setEarners(o.earners);
      setCreditTo((cur) => cur || o.defaultCreditTo || '');
    }).catch(() => setError('Couldn’t load the people who earn KPIs. Close this and try again.'));
  }, [open, account?.id]);


  const person = earners.find((e) => e.id === creditTo);
  const payout = useMemo(() => previewPayout(kpiType, barrelType || null, isHalf, sold), [kpiType, barrelType, isHalf, sold]);
  const kpiText = kpiType === 'Barrel Pick'
    ? `${barrelType || 'Pick a barrel type'}${isHalf ? ' · Half' : ''}`
    : `${kpiType}${kpiType === 'Display' ? ` · ${displayType}` : kpiType === 'Menu' || kpiType === 'Feature' ? ` · ${sold}` : ''}`;
  const kpiOn = addKpi && !existingKpi;
  const missing = !closeDate ? 'Pick a close date.'
    : !barrelType ? 'Pick the final barrel type (TBD can’t be closed out).'
    : kpiOn && !creditTo ? 'Pick who gets credit.'
    : '';

  function save() {
    setError('');
    start(async () => {
      const r = await closeOutBarrelPick({
        pickId: pick.id, closeDate, barrelType, isHalf, notes, accountId: account?.id ?? null,
        addKpi: kpiOn, kpiType, creditTo: kpiOn ? creditTo : null, soldStatus: sold, displayType: kpiType === 'Display' ? displayType : null,
      });
      if (!r.ok) { setError(r.error); return; }
      toast.success(kpiOn ? `Closed out · ${fmtPayout(payout)} KPI to ${personName(person)}` : 'Closed out');
      if (r.notifyFailed) toast.warning('Notification failed to send');
      onOpenChange(false);
      onDone();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg" data-closeout-dialog>
        <DialogHeader><DialogTitle className="flex items-center gap-2">Close out {pick.customer_name}{!account && <GuestTag />}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="co-date">Close date</Label>
              <Input id="co-date" type="date" value={closeDate} max={todayInNewYork()} onChange={(e) => setCloseDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Final barrel type</Label>
              <Select value={barrelType} onValueChange={setBarrelType}>
                <SelectTrigger aria-label="Final barrel type"><SelectValue placeholder="Pick one" /></SelectTrigger>
                <SelectContent>{CLOSE_OUT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={isHalf} onChange={(e) => setIsHalf(e.target.checked)} /> Half barrel
          </label>
          {pick.barrel_type === 'TBD' && !barrelType && <p className="text-xs text-amber-700">This pick is still TBD. Pick the real barrel type to close it out.</p>}

          <div className="space-y-1">
            <Label htmlFor="co-notes">Notes (optional)</Label>
            <Textarea id="co-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <AccountPicker value={account} onChange={setAccount} customerName={pick.customer_name} />
          <p className="-mt-2 text-xs text-muted-foreground">{account ? 'The pick and its KPI will be linked to this account.' : 'Fine to leave as a guest: the KPI still pays out, listed under the customer name.'}</p>

          {existingKpi ? (
            <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" data-kpi-exists>
              KPI already added · {existingKpi.person} · {fmtPayout(existingKpi.payout)}
            </div>
          ) : (
            <div className="space-y-3 rounded-md border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="h-4 w-4" checked={addKpi} onChange={(e) => setAddKpi(e.target.checked)} data-add-kpi /> Add a KPI for this pick
              </label>
              {addKpi && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>KPI type</Label>
                      <Select value={kpiType} onValueChange={setKpiType}>
                        <SelectTrigger aria-label="KPI type"><SelectValue /></SelectTrigger>
                        <SelectContent>{KPI_OPTIONS.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Credit to</Label>
                      <Select value={creditTo} onValueChange={setCreditTo}>
                        <SelectTrigger aria-label="Credit to"><SelectValue placeholder="Pick a person" /></SelectTrigger>
                        <SelectContent>{earners.map((e) => <SelectItem key={e.id} value={e.id}>{personName(e)}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                  {(kpiType === 'Menu' || kpiType === 'Feature') && (
                    <div className="flex gap-4 text-sm">
                      {(['unsold', 'sold'] as const).map((s) => <label key={s} className="flex items-center gap-1.5"><input type="radio" name="co-sold" checked={sold === s} onChange={() => setSold(s)} />{s === 'sold' ? 'Sold' : 'Unsold'}</label>)}
                    </div>
                  )}
                  {kpiType === 'Display' && (
                    <Select value={displayType} onValueChange={setDisplayType}>
                      <SelectTrigger aria-label="Display type"><SelectValue /></SelectTrigger>
                      <SelectContent>{DISPLAY_TYPES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                  {kpiType === 'Barrel Pick' && <p className="text-xs text-muted-foreground">Uses the barrel type and half-barrel setting above.</p>}
                  <p className="rounded-md bg-muted px-3 py-2 text-sm font-medium" data-payout-preview>
                    {kpiText} → {fmtPayout(payout)} to {person ? personName(person) : '…'}
                    {kpiType === 'Display' && <span className="block text-xs font-normal text-muted-foreground">Displays pay once per account per month.</span>}
                  </p>
                </>
              )}
            </div>
          )}

          {(error || missing) && <p className={error ? 'text-sm text-red-600' : 'text-xs text-muted-foreground'} role={error ? 'alert' : undefined}>{error || missing}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
            <Button onClick={save} disabled={pending || !!missing} data-closeout-submit>{pending ? <><Loader2 className="mr-1 h-4 w-4 animate-spin" />Closing…</> : 'Close out'}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Admins: reopen a closed pick, optionally removing its KPI. */
export function ReopenDialog({ pick, open, onOpenChange, onDone }: { pick: BarrelPick; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const kpi = pickKpiSummary(pick);
  const [pending, start] = useTransition();
  const go = (removeKpi: boolean) => start(async () => {
    const r = await reopenBarrelPick(pick.id, removeKpi);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(removeKpi && kpi ? `Reopened · KPI removed (${fmtPayout(kpi.payout)} to ${kpi.person})` : 'Reopened');
    if (r.notifyFailed) toast.warning('Notification failed to send');
    onOpenChange(false);
    onDone();
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-reopen-dialog>
        <DialogHeader><DialogTitle>Reopen {pick.customer_name}?</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">The pick goes back to Completed.</p>
        {kpi ? (
          <>
            <p className="text-sm font-medium">Also remove the KPI ({fmtPayout(kpi.payout)} to {kpi.person})?</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button variant="outline" disabled={pending} onClick={() => go(false)} data-reopen-keep>No, keep it</Button>
              <Button variant="destructive" disabled={pending} onClick={() => go(true)} data-reopen-remove>Yes, remove it</Button>
            </div>
          </>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button disabled={pending} onClick={() => go(false)}>Reopen</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
