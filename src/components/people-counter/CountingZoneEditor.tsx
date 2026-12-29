import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { peopleCounterService } from '@/services/peopleCounterService';
import { PEOPLE_COUNTER_DEFAULTS, type PeopleCounterConfig, type PeopleCounterDefinition, type PeopleCounterId } from '@/utils/peopleCounter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

export function CountingZoneEditor() {
  const [config, setConfig] = useState<PeopleCounterConfig>(PEOPLE_COUNTER_DEFAULTS);
  const [active, setActive] = useState<PeopleCounterId>('lobby');
  const [frameUrl, setFrameUrl] = useState<string>('');
  const [frameError, setFrameError] = useState<string>('');
  const [enabled, setEnabled] = useState(false);
  const counter = useMemo(() => config.counters.find((item) => item.id === active) ?? config.counters[0], [config, active]);

  useEffect(() => {
    peopleCounterService.status().then((status) => {
      setEnabled(status.enabled);
      if (status.enabled) setConfig(status.config);
    }).catch(() => setEnabled(false));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch(`/api/people-counter/frame?src=${encodeURIComponent(counter.stream)}&t=${Date.now()}`, { credentials: 'include', cache: 'no-store' });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.statusMessage || 'The live frame is unavailable');
        const blob = await response.blob();
        if (cancelled) return;
        setFrameUrl((previous) => {
          if (previous) URL.revokeObjectURL(previous);
          return URL.createObjectURL(blob);
        });
        setFrameError('');
      } catch (error) {
        if (!cancelled) {
          setFrameError(error instanceof Error ? error.message : 'The live frame is unavailable');
        }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [counter.stream, enabled]);

  if (!enabled) return null;

  const updateCounter = (patch: Partial<PeopleCounterDefinition>) => {
    setConfig((current) => ({
      ...current,
      counters: current.counters.map((item) => item.id === counter.id ? { ...item, ...patch } : item),
    }));
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const line = counter.line;
    const d1 = (line.x1 - x) ** 2 + (line.y1 - y) ** 2;
    const d2 = (line.x2 - x) ** 2 + (line.y2 - y) ** 2;
    updateCounter({ line: d1 <= d2 ? { ...line, x1: x, y1: y } : { ...line, x2: x, y2: y } });
  };

  const save = async () => {
    try {
      setConfig(await peopleCounterService.saveConfig(config));
      toast.success('Counting zone saved');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the counting zone');
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sky-400">Admin counting zones</p>
        <h2 className="text-lg font-bold">Place the line on the live camera</h2>
        <p className="text-xs text-slate-400 mt-1">Click the frame to move the nearer end of the counting line. Staff and standing still are ignored by the zone and travel rules.</p>
      </div>
      <div className="flex gap-2">
        {config.counters.map((item) => (
          <Button key={item.id} variant={item.id === active ? 'default' : 'outline'} className="h-9" onClick={() => setActive(item.id)}>
            {item.displayName}
          </Button>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-black min-h-48" onClick={onClick}>
        {frameUrl ? <img src={frameUrl} alt={`${counter.displayName} live frame`} className="w-full h-auto block" /> : <div className="h-64 grid place-items-center text-sm text-slate-400">{frameError || 'Loading live frame…'}</div>}
        {frameUrl && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1 1" preserveAspectRatio="none">
            <polygon points={counter.zone.map((point) => point.join(',')).join(' ')} fill="rgba(16,185,129,0.18)" stroke="#34d399" strokeWidth="0.006" />
            {counter.exclusions.map((polygon, index) => (
              <polygon key={index} points={polygon.map((point) => point.join(',')).join(' ')} fill="rgba(244,63,94,0.18)" stroke="#fb7185" strokeWidth="0.006" />
            ))}
            <line x1={counter.line.x1} y1={counter.line.y1} x2={counter.line.x2} y2={counter.line.y2} stroke="#fbbf24" strokeWidth="0.01" />
          </svg>
        )}
      </div>
      {frameError && frameUrl && <p className="text-xs text-amber-300">{frameError}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label className="text-xs text-slate-400">Minimum person height</Label>
          <Input type="number" step="0.005" min="0.01" max="0.4" value={counter.minBoxHeight} onChange={(event) => updateCounter({ minBoxHeight: Number(event.target.value) })} className="mt-1 bg-slate-950 border-slate-700" />
        </div>
        <div>
          <Label className="text-xs text-slate-400">Forward side</Label>
          <Input type="number" value={counter.forwardSide} onChange={(event) => updateCounter({ forwardSide: Number(event.target.value) === -1 ? -1 : 1 })} className="mt-1 bg-slate-950 border-slate-700" />
        </div>
        <div className="flex items-end">
          <Button className="h-10 w-full" onClick={() => void save()}>Save zones</Button>
        </div>
      </div>
    </section>
  );
}
