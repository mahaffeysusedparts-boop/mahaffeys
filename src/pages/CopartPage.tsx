import { useMemo, useState, type ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Navbar } from '@/components/layout/Navbar';
import { useAuth } from '@/context/AuthContext';
import { yardCloseoutService } from '@/services/yardCloseoutService';
import { DEFAULT_COPART_LOCATION, DEFAULT_SELLER_ACCOUNT, type CopartSettings, type PricedCopartLot } from '@/utils/yardCloseout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Upload } from 'lucide-react';

const money = (value: number | null | undefined) => value == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

const emptyLot = {
  lotNumber: '', vin: '', year: '', make: '', model: '', saleDate: '', auctionLocation: DEFAULT_COPART_LOCATION,
  status: '', runCount: '', reserve: '', highBid: '', salePrice: '', copartCharges: '0', towCostOverride: '',
};

export default function CopartPage() {
  const { user, isAdmin } = useAuth();
  const canEdit = isAdmin || user?.role === 'yard_manager';
  const queryClient = useQueryClient();
  const copart = useQuery({ queryKey: ['copart'], queryFn: () => yardCloseoutService.getCopart() });
  const [draftLot, setDraftLot] = useState<typeof emptyLot | null>(null);
  const [editing, setEditing] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['copart'] });

  const importFile = async (file: File) => {
    const text = await file.text();
    const trimmed = text.trim();
    try {
      const body = trimmed.startsWith('[') || trimmed.startsWith('{') ? JSON.parse(trimmed) as unknown : { csv: text };
      const result = await yardCloseoutService.importCopart(body as { csv: string });
      toast.success(`Added ${result.inserted}, updated ${result.updated}${result.skipped.length ? `, skipped ${result.skipped.length}` : ''}`);
      if (result.skipped[0]) toast.message(result.skipped[0].reason);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Import failed');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-7xl space-y-5 px-3 py-4 sm:px-6 sm:py-6">
        <section className="rounded-3xl border border-slate-800 bg-slate-900 p-4 sm:p-7">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-emerald-400">Seller account {copart.data?.settings.sellerAccount ?? DEFAULT_SELLER_ACCOUNT}</p>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-black tracking-tight sm:text-4xl">Copart</h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-400">Lots sold through Copart, matched to yard cars by VIN. Tow cost is the per-mile rate times the miles to the auction, unless a lot has its own tow cost. Unknown Copart charges stay at $0.</p>
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button className="h-11 bg-emerald-600 hover:bg-emerald-500" onClick={() => { setEditing(false); setDraftLot({ ...emptyLot }); }}>Add lot</Button>
                <Label className="flex h-11 cursor-pointer items-center gap-2 rounded-md bg-slate-950 px-4 text-xs font-semibold ring-1 ring-slate-700">
                  <Upload className="h-4 w-4" /> Import CSV or JSON
                  <input type="file" accept=".csv,.json,text/csv,application/json" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importFile(file); }} />
                </Label>
              </div>
            )}
          </div>
        </section>

        {copart.data && <SettingsCard key={copart.data.settings.updatedAt ?? 'default'} settings={copart.data.settings} canEdit={canEdit} onSaved={refresh} />}
        {copart.isError && <p className="text-sm text-amber-200">{copart.error instanceof Error ? copart.error.message : 'Copart lots need the yard server.'}</p>}
        {copart.isLoading && <p className="text-sm text-slate-400">Loading Copart lots…</p>}

        <Card className="rounded-2xl border-slate-800 bg-slate-900">
          <CardHeader><CardTitle className="text-sm">Lots</CardTitle></CardHeader>
          <CardContent className="p-0">
            {copart.data && copart.data.lots.length === 0 && <p className="px-4 py-8 text-sm text-slate-400">No Copart lots yet. Import the seller portal CSV from inventory or sold last 30 days.</p>}
            {copart.data && copart.data.lots.length > 0 && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-950/80">
                    <TableRow className="border-slate-800 text-xs hover:bg-slate-950">
                      {['Lot', 'VIN', 'Vehicle', 'Sale date', 'Location', 'Status', 'Runs', 'Reserve', 'High bid', 'Sale price', 'Charges', 'Tow', 'Net', 'Yard cost', 'Sale vs cost'].map((heading) => (
                        <TableHead key={heading} className="whitespace-nowrap text-slate-400">{heading}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {copart.data.lots.map((lot) => (
                      <TableRow key={lot.lotNumber} className="cursor-pointer border-slate-800 text-xs font-mono hover:bg-slate-800/40" onClick={() => { if (!canEdit) return; setEditing(true); setDraftLot(lotToForm(lot)); }}>
                        <TableCell className="font-sans font-semibold text-white">{lot.lotNumber}</TableCell>
                        <TableCell>{lot.vin ?? '—'}</TableCell>
                        <TableCell className="whitespace-nowrap font-sans">{[lot.year, lot.make, lot.model].filter(Boolean).join(' ') || '—'}</TableCell>
                        <TableCell>{lot.saleDate ?? '—'}</TableCell>
                        <TableCell className="whitespace-nowrap">{lot.auctionLocation ?? '—'}</TableCell>
                        <TableCell>{lot.status ?? '—'}</TableCell>
                        <TableCell>{lot.runCount ?? '—'}</TableCell>
                        <TableCell>{money(lot.reserve)}</TableCell>
                        <TableCell>{money(lot.highBid)}</TableCell>
                        <TableCell>{money(lot.salePrice)}</TableCell>
                        <TableCell>{money(lot.copartCharges)}</TableCell>
                        <TableCell title={lot.towSource === 'override' ? 'Entered for this lot' : `${lot.towMiles} miles`}>{money(lot.towCost)}</TableCell>
                        <TableCell className={lot.net != null && lot.net < 0 ? 'text-rose-300' : 'text-emerald-300'}>{lot.sold ? money(lot.net) : '—'}</TableCell>
                        <TableCell>{lot.vehicle ? money(lot.vehicle.purchasePrice) : 'No VIN match'}</TableCell>
                        <TableCell>{money(lot.saleVersusCost)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
      {draftLot && (
        <LotDialog
          initial={draftLot}
          editing={editing}
          onClose={() => setDraftLot(null)}
          onSaved={async () => { setDraftLot(null); await refresh(); }}
        />
      )}
    </div>
  );
}

function lotToForm(lot: PricedCopartLot): typeof emptyLot {
  return {
    lotNumber: lot.lotNumber,
    vin: lot.vin ?? '',
    year: lot.year == null ? '' : String(lot.year),
    make: lot.make ?? '',
    model: lot.model ?? '',
    saleDate: lot.saleDate ?? '',
    auctionLocation: lot.auctionLocation ?? '',
    status: lot.status ?? '',
    runCount: lot.runCount == null ? '' : String(lot.runCount),
    reserve: lot.reserve == null ? '' : String(lot.reserve),
    highBid: lot.highBid == null ? '' : String(lot.highBid),
    salePrice: lot.salePrice == null ? '' : String(lot.salePrice),
    copartCharges: String(lot.copartCharges),
    towCostOverride: lot.towCostOverride == null ? '' : String(lot.towCostOverride),
  };
}

function optionalNumber(value: string): number | null {
  if (!value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function LotDialog({ initial, editing, onClose, onSaved }: { initial: typeof emptyLot; editing: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof emptyLot) => (event: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });
  const save = async () => {
    const lotNumber = form.lotNumber.trim();
    if (!/^[A-Za-z0-9-]{1,40}$/.test(lotNumber)) { toast.error('Enter a lot number'); return; }
    setSaving(true);
    try {
      await yardCloseoutService.saveCopartLot(lotNumber, {
        vin: form.vin.trim() || null,
        year: optionalNumber(form.year),
        make: form.make.trim() || null,
        model: form.model.trim() || null,
        saleDate: form.saleDate || null,
        auctionLocation: form.auctionLocation.trim() || null,
        status: form.status.trim() || null,
        runCount: optionalNumber(form.runCount),
        reserve: optionalNumber(form.reserve),
        highBid: optionalNumber(form.highBid),
        salePrice: optionalNumber(form.salePrice),
        copartCharges: optionalNumber(form.copartCharges) ?? 0,
        towCostOverride: optionalNumber(form.towCostOverride),
      });
      toast.success(`Saved lot ${lotNumber}`);
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this lot');
    } finally {
      setSaving(false);
    }
  };
  const fields: Array<[keyof typeof emptyLot, string, string]> = [
    ['lotNumber', 'Lot number', 'text'], ['vin', 'VIN', 'text'], ['year', 'Year', 'number'], ['make', 'Make', 'text'], ['model', 'Model', 'text'],
    ['saleDate', 'Sale date', 'date'], ['auctionLocation', 'Auction location', 'text'], ['status', 'Status', 'text'], ['runCount', 'Run count', 'number'],
    ['reserve', 'Reserve', 'number'], ['highBid', 'High bid', 'number'], ['salePrice', 'Sale price', 'number'], ['copartCharges', 'Copart charges', 'number'], ['towCostOverride', 'Tow cost override', 'number'],
  ];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto rounded-2xl border-slate-700 bg-slate-900 text-slate-100">
        <DialogHeader><DialogTitle>{editing ? `Lot ${initial.lotNumber}` : 'Add Copart lot'}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map(([key, label, type]) => (
            <div key={key}>
              <Label htmlFor={`lot-${key}`} className="text-xs text-slate-400">{label}</Label>
              <Input id={`lot-${key}`} type={type} value={form[key]} disabled={key === 'lotNumber' && editing} onChange={set(key)} className="mt-1 h-11 border-slate-700 bg-slate-950" />
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-400">Leave tow cost blank to use the rate per mile. Leave charges at 0 when Copart has not posted them.</p>
        <Button onClick={() => void save()} disabled={saving} className="h-11 bg-emerald-600 hover:bg-emerald-500">{saving ? 'Saving…' : 'Save lot'}</Button>
      </DialogContent>
    </Dialog>
  );
}

function SettingsCard({ settings, canEdit, onSaved }: { settings: CopartSettings; canEdit: boolean; onSaved: () => Promise<void> }) {
  const initialRows = useMemo(() => Object.entries(settings.locationMiles).map(([name, miles]) => ({ name, miles: String(miles) })), [settings]);
  const [rate, setRate] = useState(String(settings.ratePerMile));
  const [seller, setSeller] = useState(settings.sellerAccount);
  const [defaultLocation, setDefaultLocation] = useState(settings.defaultLocation);
  const [rows, setRows] = useState(initialRows);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const locationMiles: Record<string, number> = {};
    for (const row of rows) {
      const name = row.name.trim();
      const miles = Number(row.miles);
      if (!name || !Number.isFinite(miles) || miles < 0) { toast.error('Each auction location needs a name and miles'); return; }
      locationMiles[name] = miles;
    }
    if (!locationMiles[defaultLocation.trim()]) { toast.error('The default location needs a miles entry'); return; }
    setSaving(true);
    try {
      await yardCloseoutService.saveCopartSettings({ ratePerMile: Number(rate), locationMiles, sellerAccount: seller.trim(), defaultLocation: defaultLocation.trim() });
      toast.success('Copart tow settings saved');
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save tow settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl border-slate-800 bg-slate-900">
      <CardHeader>
        <CardTitle className="text-sm">Tow cost</CardTitle>
        <p className="text-xs text-slate-400">Default is $3 per mile and 70 miles to SC-Columbia, about $210. A lot can override that amount.</p>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="copart-rate" className="text-xs text-slate-400">Rate per mile ($)</Label>
          <Input id="copart-rate" type="number" min="0" step="0.01" value={rate} disabled={!canEdit} onChange={(event) => setRate(event.target.value)} className="mt-1 h-11 border-slate-700 bg-slate-950" />
        </div>
        <div>
          <Label htmlFor="copart-seller" className="text-xs text-slate-400">Seller account</Label>
          <Input id="copart-seller" value={seller} disabled={!canEdit} onChange={(event) => setSeller(event.target.value)} className="mt-1 h-11 border-slate-700 bg-slate-950" />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="copart-default" className="text-xs text-slate-400">Default auction location</Label>
          <Input id="copart-default" value={defaultLocation} disabled={!canEdit} onChange={(event) => setDefaultLocation(event.target.value)} className="mt-1 h-11 border-slate-700 bg-slate-950" />
        </div>
        {rows.map((row, index) => (
          <div key={`${row.name}-${index}`} className="grid grid-cols-[1fr_120px_auto] gap-2 sm:col-span-2">
            <Input aria-label={`Location ${index + 1}`} value={row.name} disabled={!canEdit} onChange={(event) => setRows(rows.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} className="h-11 border-slate-700 bg-slate-950" />
            <Input aria-label={`Miles ${index + 1}`} type="number" min="0" value={row.miles} disabled={!canEdit} onChange={(event) => setRows(rows.map((item, itemIndex) => itemIndex === index ? { ...item, miles: event.target.value } : item))} className="h-11 border-slate-700 bg-slate-950" />
            {canEdit && <Button type="button" variant="outline" className="h-11 border-slate-700" onClick={() => setRows(rows.filter((_, itemIndex) => itemIndex !== index))}>Remove</Button>}
          </div>
        ))}
        {canEdit && (
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="button" variant="outline" className="h-11 border-slate-700" onClick={() => setRows([...rows, { name: '', miles: '' }])}>Add location</Button>
            <Button type="button" onClick={() => void save()} disabled={saving} className="h-11 bg-emerald-600 hover:bg-emerald-500">{saving ? 'Saving…' : 'Save tow settings'}</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
