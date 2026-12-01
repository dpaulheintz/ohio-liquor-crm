'use client';

// Optional CRM account for a barrel pick. With none linked, the pick is a "guest" pick and the customer
// name stands in for the account everywhere (with a Guest tag).
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { searchAccounts } from '@/app/actions/accounts';
import { GuestTag } from '@/components/guest-tag';

export type PickAccount = { id: string; display_name: string; city: string | null };

export function AccountPicker({ value, onChange, customerName, label = 'CRM account (optional)' }: {
  value: PickAccount | null;
  onChange: (a: PickAccount | null) => void;
  customerName: string;
  label?: string;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickAccount[]>([]);

  useEffect(() => {
    if (query.trim().length < 2) return;
    const t = setTimeout(() => { searchAccounts(query).then((r) => setResults(r as PickAccount[])).catch(() => setResults([])); }, 200);
    return () => clearTimeout(t);
  }, [query]);
  const shown = query.trim().length >= 2 ? results : [];

  return (
    <div className="space-y-1" data-account-picker>
      <Label>{label}</Label>
      {value ? (
        <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
          <span>{value.display_name}{value.city ? ` · ${value.city}` : ''}</span>
          <button type="button" className="text-xs text-primary hover:underline" onClick={() => { onChange(null); setQuery(''); }}>Remove</button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm" data-guest-label>
            <span className="truncate">{customerName.trim() || 'This customer'}</span>
            <GuestTag />
            <span className="ml-auto text-xs text-muted-foreground">not a CRM account</span>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Link a CRM account (search by name or city)" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search CRM accounts" />
            {shown.length > 0 && (
              <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover text-sm shadow">
                {shown.map((a) => (
                  <li key={a.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-muted" onClick={() => { onChange(a); setResults([]); setQuery(''); }}>{a.display_name}{a.city ? <span className="text-muted-foreground"> · {a.city}</span> : null}</button></li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
