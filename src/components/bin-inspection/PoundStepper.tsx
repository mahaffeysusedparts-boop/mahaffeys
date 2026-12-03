import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { formatPounds, parsePounds, stepPounds } from '@/utils/binDeductionRules';

export function PoundStepper({ label, value, onChange, tone = 'light', disabled = false, allowZero = false }: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  tone?: 'light' | 'dark';
  disabled?: boolean;
  allowZero?: boolean;
}) {
  const [text, setText] = useState(() => formatPounds(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(formatPounds(value)); }, [value]);
  const dark = tone === 'dark';
  const commit = (raw: string) => {
    const parsed = parsePounds(raw, allowZero);
    if (parsed == null) { setText(formatPounds(value)); return; }
    setText(formatPounds(parsed));
    if (parsed !== value) onChange(parsed);
  };
  const step = (delta: number) => {
    const next = stepPounds(Number.isFinite(value) ? value : (allowZero ? 0 : 1), delta, allowZero);
    setText(formatPounds(next));
    if (next !== value) onChange(next);
  };
  const buttonClass = cn('rounded-xl font-bold text-white', dark ? 'bg-teal-700 hover:bg-teal-600' : 'bg-teal-700 hover:bg-teal-800');
  return (
    <div className="space-y-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button type="button" className={cn(buttonClass, 'h-14 w-14 shrink-0 px-0 text-2xl')} disabled={disabled} aria-label={`Decrease ${label}`} onClick={() => step(-1)}>−</Button>
        <Input
          aria-label={label}
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          value={text}
          onFocus={() => { focused.current = true; }}
          onChange={(event) => setText(event.target.value)}
          onBlur={(event) => { focused.current = false; commit(event.target.value); }}
          onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          className={cn('h-14 min-w-0 rounded-xl text-center text-2xl font-bold md:text-2xl', dark ? 'border-slate-600 bg-slate-900 text-white' : 'border-teal-200 bg-white text-slate-900')}
        />
        <Button type="button" className={cn(buttonClass, 'h-14 w-14 shrink-0 px-0 text-2xl')} disabled={disabled} aria-label={`Increase ${label}`} onClick={() => step(1)}>+</Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" className={cn(buttonClass, 'h-12')} disabled={disabled} aria-label={`Decrease ${label} by 10`} onClick={() => step(-10)}>−10</Button>
        <Button type="button" className={cn(buttonClass, 'h-12')} disabled={disabled} aria-label={`Increase ${label} by 10`} onClick={() => step(10)}>+10</Button>
      </div>
    </div>
  );
}
