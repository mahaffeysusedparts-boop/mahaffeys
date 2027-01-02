import { useEffect, useState } from 'react';
import type { Customer } from '@/types/scrap';
import { customerService, type CustomerInput } from '@/services/customerService';
import { instantCustomerFill, maskCustomerId, type CustomerLookupHit } from '@/utils/customerLookupFill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CreditCard, Loader2, Search, UserPlus } from 'lucide-react';
import { toast } from 'sonner';

export function CounterCustomerLookup({
  onSelect,
  onCreate,
  selectedLabel,
  autoFocus = false,
}: {
  onSelect: (customer: Customer) => void;
  onCreate?: (draft: Partial<CustomerInput> & { fullName: string }) => void;
  selectedLabel?: string;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CustomerLookupHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftPhone, setDraftPhone] = useState('');

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const result = await customerService.lookup(query.trim(), 12);
        if (active) setResults(Array.isArray(result.customers) ? result.customers : []);
      } catch (lookupError) {
        if (active) {
          setResults([]);
          setError(lookupError instanceof Error ? lookupError.message : 'Unable to search customers');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const pick = (customer: CustomerLookupHit) => {
    const fill = instantCustomerFill(customer);
    onSelect({ ...customer, ...fill, idPhotoUrl: fill.idPhotoUrl || customer.idPhotoUrl });
    setQuery('');
  };

  const createCustomer = async () => {
    const fullName = draftName.trim() || query.trim();
    if (!fullName) {
      toast.error('Enter a name to create the customer');
      return;
    }
    if (onCreate) {
      onCreate({ fullName, phone: draftPhone.trim() || (/[0-9]{7,}/.test(query) ? query.trim() : '') });
      setCreating(false);
      return;
    }
    setCreating(true);
    try {
      const created = await customerService.create({
        fullName,
        phone: draftPhone.trim(),
        idType: 'Driver License',
        idNumber: '',
        idState: 'SC',
        address: '',
        isCommercial: false,
      });
      toast.success(`Created ${created.fullName}`);
      pick(created);
      setCreating(false);
      setDraftName('');
      setDraftPhone('');
    } catch (createError) {
      toast.error(createError instanceof Error ? createError.message : 'Unable to create customer');
      setCreating(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="counter-customer-lookup">
      <label className="block text-xs font-semibold uppercase tracking-wide text-emerald-300">Counter customer lookup</label>
      <div className="relative">
        <Search className="absolute left-3 top-3.5 h-4 w-4 text-emerald-400" />
        <Input
          autoFocus={autoFocus}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name, phone, ID, plate, or customer code"
          aria-label="Search customers by name, phone, ID, plate, or customer code"
          className="h-12 rounded-xl border-emerald-700/60 bg-slate-950 pl-10 text-sm text-white placeholder:text-slate-500"
        />
      </div>
      {selectedLabel && <p className="text-xs text-emerald-200">Selected: {selectedLabel}</p>}
      <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/80 p-2">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> Searching…</div>
        ) : error ? (
          <p className="px-2 py-4 text-center text-xs text-rose-300">{error}</p>
        ) : results.length === 0 ? (
          <div className="space-y-3 px-2 py-4 text-center">
            <p className="text-xs text-slate-400">{query.trim() ? 'No matching customer found.' : 'Start typing to find a seller, or create a new customer.'}</p>
            <Button type="button" onClick={() => { setCreating(true); setDraftName(query.trim()); }} className="rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-500">
              <UserPlus className="mr-1.5 h-4 w-4" /> Create customer
            </Button>
          </div>
        ) : results.map((customer) => (
          <button
            key={customer.id}
            type="button"
            onClick={() => pick(customer)}
            className="flex w-full items-start gap-3 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5 text-left hover:border-emerald-600 hover:bg-emerald-950/40"
          >
            {customer.idPhotoUrl ? (
              <img src={customer.idPhotoUrl} alt="" className="h-10 w-14 shrink-0 rounded-md border border-slate-700 object-cover" />
            ) : (
              <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-slate-950">
                <CreditCard className="h-4 w-4 text-slate-600" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-white">{customer.isCommercial && customer.companyName ? customer.companyName : customer.fullName}</span>
              <span className="mt-0.5 block truncate text-[11px] text-slate-400">{customer.phone || 'No phone'} · ID {customer.idMasked || maskCustomerId(customer.idNumber) || 'none'}</span>
              <span className="mt-1 flex flex-wrap gap-1">
                {customer.customerCode && <Badge className="bg-slate-800 font-mono text-[9px] text-amber-200">{customer.customerCode}</Badge>}
                <Badge className={`text-[9px] ${customer.idPhotoUrl || customer.hasIdPhoto ? 'bg-emerald-950 text-emerald-200' : 'bg-slate-800 text-slate-400'}`}>
                  {customer.idPhotoUrl || customer.hasIdPhoto ? 'ID photo on file' : 'No ID photo'}
                </Badge>
                {(customer.scrapPermitUrl || customer.hasScrapPermit) && (
                  <Badge className="bg-amber-950 text-[9px] text-amber-200">Scrap permit on file</Badge>
                )}
                <Badge className={`text-[9px] ${customer.hasAccount ? 'bg-sky-950 text-sky-200' : 'bg-slate-800 text-slate-400'}`}>
                  {customer.hasAccount ? 'Self-registered' : 'Counter profile'}
                </Badge>
              </span>
            </span>
          </button>
        ))}
      </div>
      {results.length > 0 && (
        <Button type="button" variant="outline" onClick={() => { setCreating(true); setDraftName(query.trim()); }} className="rounded-xl border-slate-700 bg-slate-900 text-xs text-slate-100">
          <UserPlus className="mr-1.5 h-4 w-4" /> Create customer
        </Button>
      )}
      {creating && (
        <div className="space-y-2 rounded-xl border border-emerald-800 bg-emerald-950/30 p-3">
          <Input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Full name" className="border-slate-800 bg-slate-950 text-white" />
          <Input value={draftPhone} onChange={(event) => setDraftPhone(event.target.value)} placeholder="Phone number" className="border-slate-800 bg-slate-950 text-white" />
          <div className="flex gap-2">
            <Button type="button" onClick={() => void createCustomer()} className="rounded-xl bg-emerald-600 text-xs font-bold text-white">Save new customer</Button>
            <Button type="button" variant="ghost" onClick={() => setCreating(false)} className="text-slate-300">Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
