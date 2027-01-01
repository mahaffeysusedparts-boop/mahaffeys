import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/services/apiClient';
import { officeTvService } from '@/services/officeTvService';
import { sharedStorage } from '@/services/sharedStorage';
import { syncService } from '@/services/syncService';
import { formatUsd } from '@/utils/money';
import {
  OFFICE_TV_REFRESH_MS,
  type OfficeTvDelta,
  type OfficeTvSummary,
} from '@/utils/officeTvSummary';

const easternClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});

function formatLbs(value: number) {
  return Math.round(value).toLocaleString('en-US');
}

function formatTons(value: number) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDelta(delta: OfficeTvDelta, unit: 'count' | 'lbs' | 'money') {
  const sign = delta.change > 0 ? '+' : '';
  const amount = unit === 'money'
    ? `${sign}${formatUsd(delta.change)}`
    : unit === 'lbs'
      ? `${sign}${formatLbs(delta.change)} lb`
      : `${sign}${delta.change}`;
  if (delta.percent == null) return `${amount} vs ${delta.previous === 0 ? 'none' : delta.previous}`;
  const pct = `${delta.percent > 0 ? '+' : ''}${delta.percent.toFixed(0)}%`;
  return `${amount} · ${pct}`;
}

function ageLabel(updatedAt: number | null, now: number) {
  if (!updatedAt) return 'Waiting for first update';
  const seconds = Math.max(0, Math.round((now - updatedAt) / 1000));
  if (seconds < 5) return 'Updated just now';
  if (seconds < 60) return `Updated ${seconds}s ago`;
  return `Updated ${Math.round(seconds / 60)}m ago`;
}

export default function OfficeTvPage() {
  const [summary, setSummary] = useState<OfficeTvSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    sessionStorage.setItem('office-tv-kiosk', '1');
    syncService.stop();
    sharedStorage.disconnect();
    document.documentElement.classList.add('office-tv-kiosk');
    return () => {
      sessionStorage.removeItem('office-tv-kiosk');
      document.documentElement.classList.remove('office-tv-kiosk');
      void sharedStorage.hydrate().then((updatedAt) => {
        syncService.noteHydrated(updatedAt);
        syncService.start();
      }).catch(() => {
        // The next staff page will retry the normal workstation sync.
      });
    };
  }, []);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let delay = OFFICE_TV_REFRESH_MS;

    const load = async () => {
      try {
        const next = await officeTvService.summary();
        if (cancelled) return;
        setSummary(next);
        setUpdatedAt(Date.now());
        setError(null);
        setStale(false);
        setNeedsSignIn(false);
        delay = OFFICE_TV_REFRESH_MS;
      } catch (caught) {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 401) {
          setNeedsSignIn(true);
          setError('Sign in again to keep the office TV running.');
        } else {
          setStale(true);
          setError(caught instanceof Error ? caught.message : 'The yard server did not answer.');
          delay = 5_000;
        }
      } finally {
        if (!cancelled) timer = window.setTimeout(() => void load(), delay);
      }
    };

    void load();
    const onOnline = () => {
      delay = OFFICE_TV_REFRESH_MS;
      void load();
    };
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const maxCategory = useMemo(
    () => Math.max(1, ...(summary?.categories.map((row) => row.pounds) ?? [1])),
    [summary],
  );
  const maxBin = useMemo(
    () => Math.max(1, ...(summary?.bins.map((row) => row.pounds) ?? [1])),
    [summary],
  );

  if (needsSignIn) {
    return (
      <div className="min-h-screen bg-slate-950 text-white grid place-items-center px-6">
        <div className="max-w-xl text-center space-y-4">
          <p className="text-sm font-mono uppercase tracking-[0.2em] text-emerald-400">Office TV</p>
          <h1 className="text-4xl font-black">Sign in to keep this board live</h1>
          <p className="text-lg text-slate-300">The office display stays private. Use a staff or admin account.</p>
          <Link to="/login" state={{ from: { pathname: '/tv' } }} className="inline-flex h-14 items-center rounded-2xl bg-emerald-600 px-8 text-xl font-bold">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] overflow-auto bg-slate-950 text-slate-50 flex flex-col lg:h-[100dvh] lg:overflow-hidden">
      <header className="flex items-end justify-between gap-4 px-4 pt-3 pb-2 border-b border-slate-800 xl:px-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-emerald-400">Mahaffey's office TV</p>
          <h1 className="text-2xl xl:text-4xl font-black tracking-tight">Today at the yard</h1>
        </div>
        <div className="text-right">
          <p className="text-xl xl:text-3xl font-black tabular-nums">{easternClock.format(now)}</p>
          <p className={`text-sm font-semibold ${stale ? 'text-amber-300' : 'text-slate-400'}`}>
            {stale ? 'Reconnecting · showing last good numbers · ' : ''}
            {ageLabel(updatedAt, now)}
          </p>
        </div>
      </header>

      {error && !summary && (
        <div className="m-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-5 py-4 text-xl text-amber-100">
          {error} Retrying automatically.
        </div>
      )}

      {summary && (
        <main className="flex-1 min-h-0 grid grid-rows-[auto_minmax(0,1.2fr)_minmax(0,0.9fr)] gap-2 p-3 xl:gap-3 xl:p-4">
          <section className="grid grid-cols-2 gap-2 md:grid-cols-5 xl:gap-3">
            <Kpi label="Tickets today" value={String(summary.today.tickets)} hint={formatDelta(summary.comparison.tickets, 'count')} />
            <Kpi label="Bought" value={`${formatTons(summary.today.tons)} t`} hint={`${formatLbs(summary.today.pounds)} lb`} />
            <Kpi label="Paid out" value={formatUsd(summary.today.paidOut)} hint={formatDelta(summary.comparison.paidOut, 'money')} />
            <Kpi label="Cash" value={formatUsd(summary.today.cashPaid)} hint="Paid today" />
            <Kpi label="Check" value={formatUsd(summary.today.checkPaid)} hint={summary.today.otherPaid ? `Other ${formatUsd(summary.today.otherPaid)}` : 'Paid today'} />
          </section>

          <section className="min-h-0 grid grid-cols-1 gap-2 lg:grid-cols-12 xl:gap-3">
            <article className="lg:col-span-5 rounded-3xl border border-slate-800 bg-slate-900 p-3 xl:p-4 flex flex-col min-h-0">
              <h2 className="text-lg font-black mb-2">Pounds by material</h2>
              <div className="space-y-1.5 overflow-hidden">
                {summary.categories.length === 0 && <p className="text-slate-400 text-lg">No completed tickets yet today.</p>}
                {summary.categories.map((row) => (
                  <div key={row.name}>
                    <div className="flex justify-between text-base xl:text-lg font-bold">
                      <span>{row.name}</span>
                      <span className="tabular-nums">{formatLbs(row.pounds)} lb</span>
                    </div>
                    <div className="h-3 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-400" style={{ width: `${(row.pounds / maxCategory) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="lg:col-span-3 rounded-3xl border border-slate-800 bg-slate-900 p-3 xl:p-4 flex flex-col gap-2">
              <h2 className="text-lg font-black">{summary.comparison.label}</h2>
              <Compare label="Tickets" today={String(summary.today.tickets)} previous={String(summary.comparison.tickets.previous)} />
              <Compare label="Pounds" today={formatLbs(summary.today.pounds)} previous={formatLbs(summary.comparison.pounds.previous)} />
              <Compare label="Paid out" today={formatUsd(summary.today.paidOut)} previous={formatUsd(summary.comparison.paidOut.previous)} />
              <p className="text-sm text-slate-400 mt-auto">
                Previous open day ({summary.previousOpenDay.label}): {summary.previousOpenDay.tickets} {summary.previousOpenDay.tickets === 1 ? 'ticket' : 'tickets'} · {formatLbs(summary.previousOpenDay.pounds)} lb
              </p>
            </article>

            <article className="lg:col-span-4 rounded-3xl border border-slate-800 bg-slate-900 p-3 xl:p-4 flex flex-col min-h-0">
              <h2 className="text-lg font-black mb-2">Fullest bins</h2>
              <div className="space-y-1.5 overflow-hidden">
                {summary.bins.length === 0 && <p className="text-slate-400 text-lg">No material bins recorded yet.</p>}
                {summary.bins.map((bin) => (
                  <div key={`${bin.name}-${bin.materialName}`}>
                    <div className="flex justify-between gap-3 text-base xl:text-lg font-bold">
                      <span className="truncate">{bin.name}</span>
                      <span className="tabular-nums shrink-0">{formatLbs(bin.pounds)} lb</span>
                    </div>
                    <p className="text-xs xl:text-sm text-slate-400 truncate">{bin.materialName}{bin.location ? ` · ${bin.location}` : ''}</p>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden mt-0.5">
                      <div className="h-full rounded-full bg-sky-400" style={{ width: `${(bin.pounds / maxBin) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="grid grid-cols-1 gap-2 lg:grid-cols-12 min-h-0 xl:gap-3">
            <article className="lg:col-span-4 rounded-3xl border border-slate-800 bg-slate-900 p-3 xl:p-4">
              <h2 className="text-lg font-black mb-2">People counters</h2>
              {!summary.people.available && <p className="text-slate-400 text-lg">People counter data is not available.</p>}
              {summary.people.available && (
                <div className="grid grid-cols-2 gap-3">
                  {summary.people.counters.map((counter) => (
                    <div key={counter.id} className="rounded-2xl bg-slate-950 border border-slate-800 p-3">
                      <p className="text-sm uppercase tracking-wide text-slate-400">{counter.name}</p>
                      <p className="text-3xl xl:text-4xl font-black tabular-nums text-emerald-300">{counter.forward}</p>
                      <p className="text-sm text-slate-300">{counter.forwardLabel}</p>
                      <p className="text-sm text-slate-500">{counter.reverseLabel}: {counter.reverse}</p>
                      {counter.incomplete && <p className="text-xs text-amber-300 mt-1">Count may be incomplete</p>}
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="lg:col-span-8 rounded-3xl border border-slate-800 bg-slate-900 p-3 xl:p-4 min-h-0 overflow-hidden">
              <h2 className="text-lg font-black mb-2">Recent tickets</h2>
              <div className="grid grid-cols-[7rem_1fr_8rem] gap-x-3 text-sm uppercase tracking-wide text-slate-500 px-1">
                <span>Time</span><span>Material</span><span className="text-right">Weight</span>
              </div>
              <div className="divide-y divide-slate-800">
                {summary.recent.length === 0 && <p className="text-slate-400 text-lg py-3">No finalized tickets yet.</p>}
                {summary.recent.map((ticket) => (
                  <div key={`${ticket.at}-${ticket.material}-${ticket.pounds}`} className="grid grid-cols-[7rem_1fr_8rem] gap-x-3 py-1 text-lg xl:text-xl font-bold">
                    <span className="tabular-nums text-slate-300">{ticket.timeLabel}</span>
                    <span className="truncate">{ticket.material}</span>
                    <span className="text-right tabular-nums">{formatLbs(ticket.pounds)} lb</span>
                  </div>
                ))}
              </div>
            </article>
          </section>
        </main>
      )}

      <footer className="px-4 pb-1.5 text-xs text-slate-500 flex justify-between">
        <span>Seller names, ID, phone, and ticket prices stay off this screen.</span>
        <Link to="/" className="underline decoration-slate-600 hover:text-slate-300">Back to dashboard</Link>
      </footer>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900 px-3 py-2 xl:px-4 xl:py-3">
      <p className="text-xs xl:text-sm uppercase tracking-wide text-slate-400">{label}</p>
      <p className="text-2xl xl:text-4xl font-black tabular-nums leading-tight">{value}</p>
      <p className="text-xs xl:text-sm text-slate-400 truncate">{hint}</p>
    </div>
  );
}

function Compare({ label, today, previous }: { label: string; today: string; previous: string }) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-slate-800 pb-2">
      <div>
        <p className="text-sm text-slate-400">{label}</p>
        <p className="text-xl xl:text-2xl font-black tabular-nums">{today}</p>
      </div>
      <p className="text-base xl:text-lg text-slate-400 tabular-nums whitespace-nowrap">was {previous}</p>
    </div>
  );
}
