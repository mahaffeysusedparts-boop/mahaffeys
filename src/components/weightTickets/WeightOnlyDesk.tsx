import { useEffect, useState } from 'react';
import { Scale } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SplitWeighPanel } from '@/components/intake/SplitWeighPanel';
import { scaleService } from '@/services/scaleService';
import { captureScaleStagePhoto } from '@/services/scaleStagePhoto';
import { weightTicketService } from '@/services/weightTicketService';
import { authService } from '@/services/authService';
import type { ScaleStatus } from '@/types/scrap';
import { normalizeWeight } from '@/utils/weighingContract';
import { emptySplitPass, finishPass, redoStage, stageLines, withStage, withoutStage, type SplitPass, type SplitSide, type SplitStage } from '@/utils/splitWeigh';
import type { WeightTicketDocument } from '@/utils/weightTicket';

const fmt = (lbs: number) => lbs.toLocaleString();

function reading(scale: ScaleStatus, manual: boolean, typed: string) {
  if (manual) {
    const lbs = Number(typed);
    if (!Number.isFinite(lbs) || lbs <= 0) return null;
    return { lbs, manual: true };
  }
  if (!scale.connected || !Number.isFinite(scale.grossWeight) || scale.grossWeight <= 0) return null;
  return { lbs: normalizeWeight(scale.grossWeight, scale.unit), manual: false };
}

export function WeightOnlyDesk({ onSaved }: { onSaved: (ticket: WeightTicketDocument) => void }) {
  const [scale, setScale] = useState<ScaleStatus>(scaleService.getStatus());
  const [fields, setFields] = useState({ driverName: '', companyName: '', truckNumber: '', trailerNumber: '', material: '' });
  const [side, setSide] = useState<SplitSide>('GROSS');
  const [parts, setParts] = useState(false);
  const [pass, setPass] = useState<SplitPass>(emptySplitPass('GROSS'));
  const [grossLbs, setGrossLbs] = useState<number | null>(null);
  const [tareLbs, setTareLbs] = useState<number | null>(null);
  const [grossStages, setGrossStages] = useState<SplitStage[] | null>(null);
  const [tareStages, setTareStages] = useState<SplitStage[] | null>(null);
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const stopLive = scaleService.requestLivePolling();
    const unsubscribe = scaleService.subscribe(setScale);
    return () => { unsubscribe(); stopLive(); };
  }, []);
  const live = Number.isFinite(scale.grossWeight) && scale.grossWeight >= 0 ? normalizeWeight(scale.grossWeight, scale.unit) : 0;
  const setField = (key: keyof typeof fields, value: string) => setFields((current) => ({ ...current, [key]: value }));

  const makeStage = async (label: string, lbs: number, isManual: boolean): Promise<SplitStage> => {
    const user = authService.getCurrentUser();
    const capture = {
      id: crypto.randomUUID(), scaleId: scaleService.getCurrentScaleId(), originalWeight: isManual ? lbs : scale.grossWeight,
      originalUnit: isManual ? 'LBS' as const : scale.unit, normalizedLbs: lbs, actorId: user?.id ?? 'scale',
      capturedAt: new Date().toISOString(), stable: !isManual && scale.isStable, source: isManual ? 'MANUAL' as const : 'SCALE' as const,
    };
    const photoUrl = isManual ? undefined : await captureScaleStagePhoto(scaleService.getCurrentScale());
    return { id: capture.id, sequence: 1, label, weightLbs: lbs, capturedAt: capture.capturedAt, capture, ...(photoUrl ? { photoUrl } : {}) };
  };

  const takeSingle = async () => {
    const got = reading(scale, !scale.connected, manual);
    if (!got) { toast.error(scale.connected ? 'The scale is reading zero' : 'Type the weight in pounds'); return; }
    if (!got.manual && !scale.isStable) { toast.error('Wait until the scale says stable'); return; }
    if (side === 'GROSS') { setGrossLbs(got.lbs); setGrossStages(null); setSide('TARE'); setParts(false); toast.success(`Gross ${fmt(got.lbs)} lb`); }
    else {
      if (grossLbs == null || got.lbs >= grossLbs) { toast.error('The empty truck must weigh less than the loaded truck'); return; }
      setTareLbs(got.lbs); setTareStages(null); toast.success(`Tare ${fmt(got.lbs)} lb`);
    }
    setManual('');
  };

  const grabPart = async (label: string, replaceId?: string, manualLbs?: number) => {
    const got = manualLbs && manualLbs > 0 ? { lbs: manualLbs, manual: true } : reading(scale, !scale.connected, manual);
    if (!got) { toast.error('Need a scale reading or a typed weight'); return; }
    if (!got.manual && !scale.isStable) { toast.error('Wait until the scale says stable'); return; }
    setBusy(true);
    try {
      const stage = await makeStage(label, got.lbs, got.manual);
      setPass((current) => replaceId ? redoStage(current, replaceId, stage) : withStage(current, stage));
      const cameras = scaleService.getCurrentScale()?.evidenceCameras;
      if (!got.manual && (cameras?.load || cameras?.vehicle) && !stage.photoUrl) toast.message('Part weight saved. The scale camera did not take a picture.');
    } finally { setBusy(false); }
  };

  const useTotal = () => {
    const finished = finishPass(pass, new Date().toISOString());
    if (side === 'GROSS') { setGrossLbs(finished.totalLbs ?? 0); setGrossStages(finished.stages); setSide('TARE'); setPass(emptySplitPass('TARE')); setParts(false); }
    else {
      if (grossLbs == null || (finished.totalLbs ?? 0) >= grossLbs) { toast.error('The empty truck must weigh less than the loaded truck'); return; }
      setTareLbs(finished.totalLbs ?? 0); setTareStages(finished.stages);
    }
  };

  const save = async () => {
    if (grossLbs == null || tareLbs == null) { toast.error('Grab the loaded weight and the empty weight first'); return; }
    setBusy(true);
    try {
      const saved = await weightTicketService.create({
        ...fields, grossLbs, tareLbs, weighedAt: new Date().toISOString(), source: 'WEIGHT_ONLY',
        stages: {
          ...(grossStages ? { grossStages: stageLines(grossStages) } : {}),
          ...(tareStages ? { tareStages: stageLines(tareStages) } : {}),
        },
      });
      const printed = await weightTicketService.markPrinted(saved.id);
      onSaved(printed);
      toast.success(`Weight ticket ${printed.ticketNumber} saved`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The weight ticket was not saved');
    } finally { setBusy(false); }
  };

  const net = grossLbs != null && tareLbs != null ? grossLbs - tareLbs : null;
  return (
    <section className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-white">
      <div>
        <h2 className="text-xl font-extrabold">Weight ticket only — not buying</h2>
        <p className="mt-1 text-sm text-slate-300">Use this when the yard is only weighing the truck. Nobody is paid here. The ticket is saved, and the driver and the yard each get a copy.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {([['driverName', 'Driver'], ['companyName', 'Company or hauler'], ['truckNumber', 'Truck plate or number'], ['trailerNumber', 'Trailer plate or number'], ['material', 'Material or description']] as const).map(([key, label]) => (
          <label key={key} className="text-sm font-semibold text-slate-200">{label}
            <Input value={fields[key]} onChange={(event) => setField(key, event.target.value)} className="mt-1 h-12 border-slate-600 bg-slate-950 text-base text-white" />
          </label>
        ))}
      </div>
      <div className="rounded-xl bg-black p-4 text-center">
        <p className="font-mono text-5xl font-black text-emerald-400">{fmt(live)} <span className="text-xl text-slate-400">LBS</span></p>
        <p className="mt-1 text-sm text-slate-400">{scale.connected ? (scale.isStable ? 'Scale is stable' : 'Scale is moving') : 'Scale is offline — type the weight'}</p>
      </div>
      <p className="text-lg font-bold">{side === 'GROSS' ? 'Step 1 — loaded truck (gross)' : 'Step 2 — empty truck (tare)'}{grossLbs != null ? ` · Gross ${fmt(grossLbs)} lb` : ''}{tareLbs != null ? ` · Tare ${fmt(tareLbs)} lb` : ''}{net != null ? ` · Net ${fmt(net)} lb` : ''}</p>
      {!parts && tareLbs == null && (
        <div className="space-y-3">
          <Button disabled={busy} onClick={() => void takeSingle()} className="h-16 w-full bg-emerald-600 text-lg font-extrabold text-white hover:bg-emerald-500"><Scale className="mr-2 h-6 w-6" />{side === 'GROSS' ? 'Grab gross weight' : 'Grab tare weight'} · {fmt(live)} LBS</Button>
          <Button disabled={busy} onClick={() => { setParts(true); setPass(emptySplitPass(side)); }} variant="outline" className="min-h-16 w-full whitespace-normal rounded-xl border-sky-600 bg-sky-950 text-lg font-extrabold text-sky-100">Weigh in parts (truck too long)</Button>
          {!scale.connected && <label className="block text-sm font-semibold text-amber-200">Typed weight (lbs)<Input value={manual} onChange={(event) => setManual(event.target.value)} inputMode="decimal" className="mt-1 h-12 border-amber-700 bg-slate-950 text-white" /></label>}
        </div>
      )}
      {parts && tareLbs == null && (
        <SplitWeighPanel side={side} pass={pass} liveLbs={scale.connected ? live : Number(manual) || 0} connected={scale.connected} busy={busy}
          onGrab={(label, manualLbs) => void grabPart(label, undefined, manualLbs)} onRedo={(id, manualLbs) => void grabPart(pass.stages.find((stage) => stage.id === id)?.label || 'Part', id, manualLbs)} onDelete={(id) => setPass((current) => withoutStage(current, id))}
          onFinish={useTotal} onCancel={() => setParts(false)} />
      )}
      {tareLbs != null && <Button disabled={busy} onClick={() => void save()} className="h-16 w-full bg-emerald-600 text-lg font-extrabold text-white hover:bg-emerald-500">Save weight ticket and print both copies</Button>}
    </section>
  );
}
