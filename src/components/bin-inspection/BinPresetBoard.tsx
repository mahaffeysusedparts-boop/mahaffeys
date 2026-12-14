import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useEditableBinCatalog } from '@/hooks/useEditableBinCatalog';
import type { BinDeductionCatalog, BinDeductionItem, BinSelection } from '@/types/binDeductions';
import { createBinPreset, presetDeductionLbs } from '@/utils/binDeductionRules';
import { PoundStepper } from './PoundStepper';

function replaceItem(catalog: BinDeductionCatalog, item: BinDeductionItem): BinDeductionCatalog {
  return { ...catalog, items: catalog.items.map(old => old.id === item.id ? item : old) };
}

export function BinPresetBoard({ catalog, onCatalogChange, selections, onSelectionsChange, disabled = false, tone = 'light', listClassName }: {
  catalog: BinDeductionCatalog;
  onCatalogChange: (catalog: BinDeductionCatalog) => void;
  selections?: BinSelection[];
  onSelectionsChange?: (selections: BinSelection[]) => void;
  disabled?: boolean;
  tone?: 'light' | 'dark';
  listClassName?: string;
}) {
  const [filter, setFilter] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const dark = tone === 'dark';
  if (!Array.isArray(catalog?.items)) return <p role="alert">Deduction presets could not be read. Weighing can continue.</p>;
  const query = filter.trim().toLowerCase();
  const visible = catalog.items.filter(item => item.name.toLowerCase().includes(query));
  const picking = !!onSelectionsChange;
  const patch = (item: BinDeductionItem) => {
    onCatalogChange(replaceItem(catalog, item));
    if (!item.enabled && selections && onSelectionsChange) onSelectionsChange(selections.filter(selection => selection.itemId !== item.id));
  };
  const move = (id: string, delta: number) => {
    const index = catalog.items.findIndex(item => item.id === id);
    const nextIndex = index + delta;
    if (index < 0 || nextIndex < 0 || nextIndex >= catalog.items.length) return;
    const items = catalog.items.slice();
    const [item] = items.splice(index, 1);
    items.splice(nextIndex, 0, item);
    onCatalogChange({ ...catalog, items });
  };
  const remove = (id: string) => {
    if (catalog.items.length <= 1) return;
    onCatalogChange({ ...catalog, items: catalog.items.filter(item => item.id !== id) });
    if (selections && onSelectionsChange) onSelectionsChange(selections.filter(selection => selection.itemId !== id));
    setRemoving(null);
  };
  const add = () => {
    const item = createBinPreset(catalog.items.map(existing => existing.id));
    onCatalogChange({ ...catalog, items: [...catalog.items, item] });
    setFilter('');
    setFocusId(item.id);
  };
  const setQuantity = (item: BinDeductionItem, quantity: number, poundsPerUnit?: number) => {
    if (!onSelectionsChange || !selections) return;
    const safeQuantity = Number.isFinite(quantity) ? Math.max(0, Math.min(10000, Math.trunc(quantity))) : 0;
    const next = selections.filter(selection => selection.itemId !== item.id);
    if (safeQuantity > 0) {
      next.push(item.mode === 'RANGED'
        ? { itemId: item.id, quantity: safeQuantity, poundsPerUnit: poundsPerUnit ?? selections.find(selection => selection.itemId === item.id)?.poundsPerUnit ?? item.minPounds }
        : { itemId: item.id, quantity: safeQuantity });
    }
    onSelectionsChange(next);
  };
  const card = dark ? 'border-teal-800 bg-slate-900 text-slate-100' : 'border-teal-200 bg-teal-50 text-slate-900';
  const muted = dark ? 'text-teal-100' : 'text-teal-900';
  const input = dark ? 'border-slate-600 bg-slate-950 text-white placeholder:text-slate-500' : 'border-teal-200 bg-white text-slate-900';
  const quiet = dark ? 'border-slate-600 bg-slate-950 text-slate-100 hover:bg-slate-800' : 'border-teal-300 bg-white text-teal-900 hover:bg-teal-100';
  return (
    <div className="space-y-3">
      <Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search bins, drums, pallets…" aria-label="Search deduction presets" className={cn('h-14 rounded-xl text-base md:text-base', input)} />
      <div className={cn('space-y-3', listClassName)}>
        {visible.length === 0 && <p className={cn('rounded-xl border p-4 text-sm', card)}>No preset matches that search.</p>}
        {visible.map(item => {
          const index = catalog.items.findIndex(candidate => candidate.id === item.id);
          const selection = selections?.find(candidate => candidate.itemId === item.id);
          const quantity = selection?.quantity ?? 0;
          const each = item.mode === 'FIXED' ? item.pounds : selection?.poundsPerUnit ?? item.minPounds;
          return (
            <article key={item.id} className={cn('min-w-0 space-y-3 rounded-2xl border p-4', card, !item.enabled && 'opacity-70')}>
              <div className="flex flex-wrap items-center gap-2">
                {item.estimate && <span className={cn('rounded-full px-2 py-1 text-xs font-bold uppercase tracking-wide', dark ? 'bg-amber-400/20 text-amber-200' : 'bg-amber-100 text-amber-900')}>Estimate</span>}
                {!item.enabled && <span className={cn('text-xs font-bold uppercase', muted)}>Hidden while weighing</span>}
              </div>
              <div className={cn('text-sm font-semibold', muted)}>
                <p>Name</p>
                <Input
                  aria-label={`${item.name || 'New preset'} name`}
                  value={item.name}
                  autoFocus={focusId === item.id}
                  disabled={disabled}
                  onFocus={() => { if (focusId === item.id) setFocusId(null); }}
                  onChange={(event) => patch({ ...item, name: event.target.value })}
                  className={cn('mt-1 h-14 rounded-xl text-lg font-bold md:text-lg', input)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className={cn('h-12 w-12 rounded-xl px-0', quiet)} disabled={disabled || index <= 0} aria-label={`Move ${item.name} up`} onClick={() => move(item.id, -1)}><ChevronUp className="h-5 w-5" /></Button>
                <Button type="button" variant="outline" className={cn('h-12 w-12 rounded-xl px-0', quiet)} disabled={disabled || index < 0 || index >= catalog.items.length - 1} aria-label={`Move ${item.name} down`} onClick={() => move(item.id, 1)}><ChevronDown className="h-5 w-5" /></Button>
                {removing === item.id ? (
                  <>
                    <Button type="button" className="h-12 rounded-xl bg-red-700 text-white hover:bg-red-600" disabled={disabled || catalog.items.length <= 1} onClick={() => remove(item.id)}>Remove preset</Button>
                    <Button type="button" variant="outline" className={cn('h-12 rounded-xl', quiet)} onClick={() => setRemoving(null)}>Keep preset</Button>
                  </>
                ) : (
                  <Button type="button" variant="outline" className={cn('h-12 rounded-xl', quiet)} disabled={disabled || catalog.items.length <= 1} aria-label={`Remove ${item.name}`} onClick={() => setRemoving(item.id)}><Trash2 className="h-4 w-4" /> Remove</Button>
                )}
              </div>
              {picking && item.enabled && (
                <div className="space-y-2">
                  <p className={cn('text-sm font-semibold', muted)}>How many on this load</p>
                  <div className="flex min-w-0 items-center gap-2">
                    <Button type="button" className="h-14 w-14 rounded-xl bg-teal-700 px-0 text-2xl text-white hover:bg-teal-600" disabled={disabled} aria-label={`Decrease ${item.name}`} onClick={() => setQuantity(item, quantity - 1, item.mode === 'RANGED' ? each : undefined)}>−</Button>
                    <Input type="number" aria-label={`${item.name} quantity`} inputMode="numeric" min={0} max={10000} step={1} disabled={disabled} value={quantity} onChange={(event) => setQuantity(item, Number(event.target.value), item.mode === 'RANGED' ? each : undefined)} className={cn('h-14 min-w-0 rounded-xl text-center text-2xl font-bold md:text-2xl', input)} />
                    <Button type="button" className="h-14 w-14 rounded-xl bg-teal-700 px-0 text-2xl text-white hover:bg-teal-600" disabled={disabled} aria-label={`Increase ${item.name}`} onClick={() => setQuantity(item, quantity + 1, item.mode === 'RANGED' ? each : undefined)}>+</Button>
                  </div>
                </div>
              )}
              {item.mode === 'FIXED' ? (
                <div className="space-y-1">
                  <p className={cn('text-sm font-semibold', muted)}>{formatEach(item.pounds)} lb each{item.estimate ? ' · estimated empty weight' : ''}</p>
                  <PoundStepper label={`${item.name} pounds`} value={item.pounds} tone={tone} disabled={disabled} onChange={(pounds) => patch({ ...item, pounds })} />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className={cn('mb-1 text-sm font-semibold', muted)}>Lowest pounds</p>
                    <PoundStepper label={`${item.name} minimum`} value={item.minPounds} tone={tone} disabled={disabled} onChange={(minPounds) => patch({ ...item, minPounds })} />
                  </div>
                  <div>
                    <p className={cn('mb-1 text-sm font-semibold', muted)}>Highest pounds</p>
                    <PoundStepper label={`${item.name} maximum`} value={item.maxPounds} tone={tone} disabled={disabled} onChange={(maxPounds) => patch({ ...item, maxPounds })} />
                  </div>
                  {picking && item.enabled && (
                    <div className="sm:col-span-2">
                      <p className={cn('mb-1 text-sm font-semibold', muted)}>Pounds each on this load</p>
                      <PoundStepper label={`${item.name} pounds per unit`} value={each} tone={tone} disabled={disabled} onChange={(pounds) => {
                        const minPounds = Math.min(item.minPounds, pounds);
                        const maxPounds = Math.max(item.maxPounds, pounds);
                        if (minPounds !== item.minPounds || maxPounds !== item.maxPounds) patch({ ...item, minPounds, maxPounds });
                        if (quantity > 0) setQuantity(item, quantity, pounds);
                      }} />
                    </div>
                  )}
                </div>
              )}
              {quantity > 0 && <p className={cn('text-sm font-bold', muted)}>{quantity} × {formatEach(each)} lb = {(quantity * each).toLocaleString()} lb</p>}
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <label className={cn('flex min-h-12 items-center gap-3 text-sm font-semibold', muted)}>
                  <input type="checkbox" className="h-7 w-7 accent-teal-600" checked={item.enabled} disabled={disabled} onChange={(event) => patch({ ...item, enabled: event.target.checked })} />
                  Show when weighing
                </label>
                <label className={cn('flex min-h-12 items-center gap-3 text-sm font-semibold', muted)}>
                  <input type="checkbox" className="h-7 w-7 accent-amber-500" checked={!!item.estimate} disabled={disabled} onChange={(event) => patch({ ...item, estimate: event.target.checked })} />
                  Label as estimate
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className={cn('h-12 rounded-xl', quiet, item.mode === 'FIXED' && 'border-teal-500')} aria-pressed={item.mode === 'FIXED'} disabled={disabled} onClick={() => { if (item.mode === 'RANGED') patch({ id: item.id, name: item.name, enabled: item.enabled, estimate: item.estimate, mode: 'FIXED', pounds: item.minPounds }); }}>Fixed weight</Button>
                  <Button type="button" variant="outline" className={cn('h-12 rounded-xl', quiet, item.mode === 'RANGED' && 'border-teal-500')} aria-pressed={item.mode === 'RANGED'} disabled={disabled} onClick={() => { if (item.mode === 'FIXED') patch({ id: item.id, name: item.name, enabled: item.enabled, estimate: item.estimate, mode: 'RANGED', minPounds: item.pounds, maxPounds: Math.max(item.pounds, Number((item.pounds + 10).toFixed(6))) }); }}>Weight range</Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <Button type="button" className="h-14 w-full rounded-xl bg-teal-700 text-base font-bold text-white hover:bg-teal-600" disabled={disabled || catalog.items.length >= 100} onClick={add}>Add a preset</Button>
    </div>
  );
}

function formatEach(value: number) {
  return Number(value.toFixed(6)).toLocaleString();
}

export function PlatformContainerTare({ tareText, onTareLbs, scaleTareActive, manual = false }: {
  tareText: string;
  onTareLbs: (pounds: number) => void;
  scaleTareActive: boolean;
  manual?: boolean;
}) {
  const presets = useEditableBinCatalog();
  const [selections, setSelections] = useState<BinSelection[]>([]);
  const [custom, setCustom] = useState(false);
  const onTareLbsRef = useRef(onTareLbs);
  onTareLbsRef.current = onTareLbs;
  const catalog = presets.catalog;
  const weightKey = !catalog?.items || custom ? '' : catalog.items.filter(item => selections.some(selection => selection.itemId === item.id)).map(item => item.mode === 'FIXED' ? `${item.id}:${item.pounds}` : `${item.id}:${item.minPounds}:${item.maxPounds}`).join('|');
  const selectionKey = selections.map(selection => `${selection.itemId}:${selection.quantity}:${selection.poundsPerUnit ?? ''}`).join('|');
  useEffect(() => {
    if (!catalog?.items || custom || !selections.length) return;
    try { onTareLbsRef.current(presetDeductionLbs(catalog, selections)); } catch { /* The board keeps the invalid edit visible. */ }
  }, [catalog, custom, selectionKey, selections.length, weightKey]);
  const apply = (next: BinSelection[], source = catalog) => {
    const hadSelections = selections.length > 0;
    setSelections(next);
    setCustom(false);
    if (!source || (!next.length && !hadSelections)) return;
    try { onTareLbsRef.current(next.length ? presetDeductionLbs(source, next) : 0); } catch { /* Wait until the pounds are valid. */ }
  };
  return (
    <div className="space-y-3 rounded-2xl border border-teal-800 bg-slate-950 p-3">
      <div>
        <h3 className="text-base font-extrabold text-teal-200">Container tare</h3>
        <p className="mt-1 text-sm text-slate-300">Tap + for each bin, barrel, pallet, or other container on the scale. The tare is their estimated empty weight. You can change any weight. Older tickets stay as they were saved.</p>
      </div>
      {scaleTareActive && <p role="alert" className="rounded-xl bg-amber-500/15 p-3 text-sm text-amber-100">The scale already has a tare set. Clear that tare before using these presets, or the same pounds would come off twice.</p>}
      {(manual || selections.length > 0 || tareText !== '') && (
        <div className="space-y-1">
          <p className="text-sm font-semibold text-teal-100">Tare pounds for this batch{custom ? ' · custom total' : ''}</p>
          <PoundStepper label="Container tare pounds" allowZero tone="dark" value={Number(tareText) || 0} onChange={(value) => { setCustom(true); onTareLbsRef.current(value); }} />
        </div>
      )}
      {presets.query.isPending && <p className="text-sm text-slate-300">Loading presets…</p>}
      {presets.query.isError && <p role="alert" className="text-sm text-amber-200">Could not load presets. <Button type="button" variant="outline" className="ml-2 h-11 rounded-xl" onClick={() => presets.query.refetch()}>Retry</Button></p>}
      {catalog?.items && (
        <BinPresetBoard
          tone="dark"
          catalog={catalog}
          onCatalogChange={presets.update}
          selections={selections}
          onSelectionsChange={(next) => apply(next)}
          listClassName="max-h-64 overflow-y-auto pr-1"
        />
      )}
      {presets.message && <p role="status" className="text-sm text-amber-200">{presets.message}</p>}
    </div>
  );
}
