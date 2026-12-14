import { useState } from 'react';
import { Check, RotateCcw, Scale, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SPLIT_PART_LABELS, activeStages, canFinishSplit, splitTotalLbs, type SplitPass, type SplitSide } from '@/utils/splitWeigh';

const fmt = (lbs?: number) => (lbs ?? 0).toLocaleString();

export function SplitWeighPanel({ side, pass, liveLbs, connected, busy, onGrab, onDelete, onRedo, onFinish, onCancel }: {
  side: SplitSide;
  pass: SplitPass;
  liveLbs: number;
  connected: boolean;
  busy: boolean;
  onGrab: (label: string, manualLbs?: number) => void;
  onDelete: (stageId: string) => void;
  onRedo: (stageId: string, manualLbs?: number) => void;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const [label, setLabel] = useState<string>(SPLIT_PART_LABELS[0]);
  const [custom, setCustom] = useState('');
  const [typed, setTyped] = useState('');
  const chosen = custom.trim() || label;
  const parts = activeStages(pass);
  const total = parts.length ? splitTotalLbs(pass) : 0;
  const heading = side === 'GROSS' ? 'Weigh the loaded truck in parts' : 'Weigh the empty truck in parts';
  const shown = connected ? liveLbs : Number(typed) || 0;
  return (
    <section aria-label={heading} className="space-y-3 rounded-2xl border border-sky-700 bg-slate-950 p-4">
      <div>
        <h3 className="text-lg font-extrabold text-white">{heading}</h3>
        <p className="mt-1 text-sm text-slate-300">The truck is too long for one pull. Drive each part on, name it, and grab the scale. The total is what gets used.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {SPLIT_PART_LABELS.map((preset) => (
          <Button key={preset} type="button" variant="outline" onClick={() => { setLabel(preset); setCustom(''); }} className={`min-h-14 rounded-xl px-4 text-base font-bold ${chosen === preset ? 'border-sky-400 bg-sky-900 text-white' : 'border-slate-600 bg-slate-900 text-slate-100'}`}>{preset}</Button>
        ))}
      </div>
      <label className="block text-sm font-semibold text-slate-200">
        Or type a name
        <Input value={custom} onChange={(event) => setCustom(event.target.value)} maxLength={40} placeholder="Pup trailer" className="mt-1 h-14 border-slate-600 bg-slate-900 text-lg text-white" />
      </label>
      <Button type="button" disabled={busy || !chosen || (connected ? liveLbs <= 0 : !(Number(typed) > 0))} onClick={() => onGrab(chosen, connected ? undefined : Number(typed))} className="h-16 w-full gap-2 bg-sky-600 text-lg font-extrabold text-white hover:bg-sky-500 disabled:bg-slate-800">
        <Scale className="h-6 w-6" /> Grab this part · {fmt(shown)} LBS
      </Button>
      {!connected && <label className="block text-sm font-semibold text-amber-200">Scale is offline. Type this part in pounds.
        <Input value={typed} onChange={(event) => setTyped(event.target.value)} inputMode="decimal" className="mt-1 h-14 border-amber-700 bg-slate-900 text-lg text-white" />
      </label>}
      <ul className="space-y-2">
        {parts.map((part, index) => (
          <li key={part.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-3">
            <div>
              <p className="text-base font-bold text-white">{index + 1}. {part.label}</p>
              <p className="font-mono text-xl font-extrabold text-emerald-300">{fmt(part.weightLbs)} LBS</p>
              {part.photoUrl && <img src={part.photoUrl} alt={`${part.label} scale photo`} className="mt-2 h-16 w-24 rounded-lg object-cover" />}
            </div>
            <div className="flex gap-2">
              <Button type="button" disabled={busy || (connected ? liveLbs <= 0 : !(Number(typed) > 0))} onClick={() => onRedo(part.id, connected ? undefined : Number(typed))} className="min-h-14 rounded-xl bg-amber-700 px-4 text-base font-bold text-white hover:bg-amber-600"><RotateCcw className="mr-2 h-5 w-5" /> Redo</Button>
              <Button type="button" disabled={busy} onClick={() => onDelete(part.id)} variant="outline" className="min-h-14 rounded-xl border-slate-600 px-4 text-base font-bold text-slate-100"><Trash2 className="mr-2 h-5 w-5" /> Delete</Button>
            </div>
          </li>
        ))}
        {pass.stages.some((part) => part.excluded) && <li className="text-sm text-slate-400">Removed parts stay off the total.</li>}
      </ul>
      <div className="rounded-xl border border-emerald-600 bg-emerald-950 px-4 py-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-emerald-200">{side === 'GROSS' ? 'Gross total' : 'Tare total'}</p>
        <p className="font-mono text-3xl font-black text-white">{fmt(total)} LBS</p>
        <p className="text-sm text-emerald-100">{parts.length < 2 ? 'Grab at least two parts.' : 'This total is what the ticket will use.'}</p>
      </div>
      <Button type="button" disabled={busy || !canFinishSplit(pass)} onClick={onFinish} className="h-16 w-full gap-2 bg-emerald-600 text-lg font-extrabold text-white hover:bg-emerald-500 disabled:bg-slate-800">
        <Check className="h-6 w-6" /> Use this {side === 'GROSS' ? 'gross' : 'tare'} total
      </Button>
      <Button type="button" disabled={busy || parts.length > 0} onClick={onCancel} variant="outline" className="min-h-14 w-full rounded-xl border-slate-600 text-base font-bold text-slate-100">
        {parts.length > 0 ? 'Delete the parts to go back to one weigh' : 'Weigh the whole truck instead'}
      </Button>
    </section>
  );
}
