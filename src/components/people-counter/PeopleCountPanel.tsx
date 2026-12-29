import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { peopleCounterService } from '@/services/peopleCounterService';
import { PEOPLE_COUNTER_DEFAULTS, formatDowntime, type PeopleCounterId } from '@/utils/peopleCounter';
import { yardDate } from '@/utils/yardDates';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

function addDays(ymd: string, days: number) {
  const date = new Date(`${ymd}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function PeopleCountPanel({ canCorrect }: { canCorrect: boolean }) {
  const today = yardDate(new Date());
  const from = addDays(today, -13);
  const status = useQuery({ queryKey: ['people-counter-status'], queryFn: peopleCounterService.status, refetchInterval: 10_000 });
  const days = useQuery({ queryKey: ['people-counter-days', from, today], queryFn: () => peopleCounterService.days(from, today), refetchInterval: 15_000 });
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const byKey = useMemo(() => {
    const map = new Map<string, NonNullable<typeof days.data>['days'][number]>();
    for (const day of days.data?.days ?? []) map.set(`${day.counterId}:${day.date}`, day);
    return map;
  }, [days.data]);

  if (status.data && !status.data.enabled) return null;
  if (status.isError && days.isError) return null;

  const save = async (counterId: PeopleCounterId, date: string) => {
    const forward = drafts[`${counterId}:${date}:forward`];
    const reverse = drafts[`${counterId}:${date}:reverse`];
    try {
      await peopleCounterService.correct(date, {
        counterId,
        forward: forward === '' || forward == null ? null : Number(forward),
        reverse: reverse === '' || reverse == null ? null : Number(reverse),
      });
      toast.success('Count correction saved. The camera total is unchanged.');
      await days.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the correction');
    }
  };

  return (
    <section className="rounded-3xl border border-slate-800 bg-slate-900 p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-emerald-400">People counters</p>
          <h2 className="text-xl font-black">Lobby entries and scale crossings</h2>
        </div>
        <WorkerBadge worker={status.data?.worker} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {PEOPLE_COUNTER_DEFAULTS.counters.map((counter) => {
          const live = status.data?.counters.find((item) => item.id === counter.id);
          const stored = byKey.get(`${counter.id}:${today}`);
          const forward = stored?.displayForward ?? live?.today.forward ?? 0;
          const reverse = stored?.displayReverse ?? live?.today.reverse ?? 0;
          const downtime = Math.max(stored?.downtimeSeconds ?? 0, live?.today.downtimeSeconds ?? 0);
          const incomplete = Boolean(stored?.incomplete || live?.today.incomplete || live?.status === 'down');
          return (
            <div key={counter.id} className="rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">{counter.name}</p>
                <StatusBadge status={live?.status} worker={status.data?.worker} />
              </div>
              <p className="text-3xl font-black font-mono text-emerald-300">{forward}</p>
              <p className="text-xs text-slate-400">{counter.forwardLabel} today · {counter.reverseLabel}: {reverse}</p>
              {incomplete && (
                <p className="text-xs text-amber-300">
                  {counter.displayName} was down {formatDowntime(downtime)} today. This count may be incomplete.
                </p>
              )}
              {live?.lastError && live.status === 'down' && <p className="text-[11px] text-slate-500">{live.lastError}</p>}
            </div>
          );
        })}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-slate-400">
            <tr>
              <th className="text-left py-2">Day</th>
              <th className="text-left">Counter</th>
              <th className="text-right">Camera</th>
              <th className="text-right">Shown</th>
              <th className="text-right">Downtime</th>
              {canCorrect && <th className="text-right">Correct</th>}
            </tr>
          </thead>
          <tbody>
            {(days.data?.days ?? []).map((day) => {
              const counter = PEOPLE_COUNTER_DEFAULTS.counters.find((item) => item.id === day.counterId);
              return (
                <tr key={`${day.counterId}:${day.date}`} className="border-t border-slate-800">
                  <td className="py-2">{day.date}</td>
                  <td>{counter?.name ?? day.counterId}</td>
                  <td className="text-right font-mono">{day.rawForward} / {day.rawReverse}</td>
                  <td className="text-right font-mono">{day.displayForward} / {day.displayReverse}</td>
                  <td className="text-right">{day.incomplete ? formatDowntime(day.downtimeSeconds) : '—'}</td>
                  {canCorrect && (
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Input className="h-8 w-16 bg-slate-950 border-slate-700" placeholder={String(day.displayForward)} value={drafts[`${day.counterId}:${day.date}:forward`] ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [`${day.counterId}:${day.date}:forward`]: event.target.value }))} />
                        <Input className="h-8 w-16 bg-slate-950 border-slate-700" placeholder={String(day.displayReverse)} value={drafts[`${day.counterId}:${day.date}:reverse`] ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [`${day.counterId}:${day.date}:reverse`]: event.target.value }))} />
                        <Button size="sm" className="h-8" onClick={() => void save(day.counterId, day.date)}>Save</Button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function WorkerBadge({ worker }: { worker?: string }) {
  if (worker === 'up') return <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/40">Counter running</Badge>;
  if (worker === 'down') return <Badge className="bg-rose-500/15 text-rose-300 border-rose-500/40">Counter service down</Badge>;
  return <Badge className="bg-slate-800 text-slate-300">Counter off</Badge>;
}

function StatusBadge({ status, worker }: { status?: string; worker?: string }) {
  if (worker === 'down') return <Badge className="bg-rose-500/15 text-rose-300">Feed unknown</Badge>;
  if (status === 'running') return <Badge className="bg-emerald-500/15 text-emerald-300">Camera live</Badge>;
  if (status === 'idle') return <Badge className="bg-slate-800 text-slate-300">Outside hours</Badge>;
  if (status === 'connecting') return <Badge className="bg-amber-500/15 text-amber-300">Reconnecting</Badge>;
  return <Badge className="bg-rose-500/15 text-rose-300">Camera feed down</Badge>;
}
