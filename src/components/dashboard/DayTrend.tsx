import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

export function DayTrend({ current, previous, closedToday = false, baselineLabel = 'the last open day' }: {
  current: number;
  previous: number;
  closedToday?: boolean;
  baselineLabel?: string;
}) {
  if (closedToday && current === 0) {
    return <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-slate-400"><Minus className="h-3.5 w-3.5" />Yard closed today · compared with {baselineLabel}</p>;
  }
  if (current === 0 && previous === 0) {
    return <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-slate-400"><Minus className="h-3.5 w-3.5" />No activity since {baselineLabel}</p>;
  }
  if (current === 0) {
    return <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-slate-300"><Minus className="h-3.5 w-3.5" />No activity yet today</p>;
  }
  const Icon = current > previous ? ArrowUpRight : current < previous ? ArrowDownRight : Minus;
  const label = current === previous
    ? 'Unchanged'
    : previous === 0
      ? `New activity since ${baselineLabel}`
      : `${Math.abs((current - previous) / previous * 100).toFixed(1)}% ${current > previous ? 'higher' : 'lower'} vs ${baselineLabel}`;
  return <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-sky-300"><Icon className="h-3.5 w-3.5" />{label}</p>;
}
