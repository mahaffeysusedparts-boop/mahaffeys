import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/services/apiClient';
import { officeTvService, type OfficeTvScaleReading } from '@/services/officeTvService';
import { stoplightService, type StoplightState, type StoplightStatus } from '@/services/stoplightService';
import { officeTvStoplightLabel, officeTvStoplightShortState } from '@/utils/officeTvStoplight';
import { sharedStorage } from '@/services/sharedStorage';
import { syncService } from '@/services/syncService';
import { formatUsd } from '@/utils/money';
import { OFFICE_TV_CAMERAS, OFFICE_TV_CAMERA_REFRESH_MS, OFFICE_TV_SCALE_REFRESH_MS } from '@/utils/officeTvCameras';
import {
  OFFICE_TV_REFRESH_MS,
  type OfficeTvDelta,
  type OfficeTvSummary,
} from '@/utils/officeTvSummary';
import type { OfficeTvWeather } from '@/utils/officeTvWeather';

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

function weatherAge(fetchedAt: string | null) {
  if (!fetchedAt) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit',
  }).format(new Date(fetchedAt));
}

export default function OfficeTvPage() {
  const [summary, setSummary] = useState<OfficeTvSummary | null>(null);
  const [weather, setWeather] = useState<OfficeTvWeather | null>(null);
  const [scale, setScale] = useState<OfficeTvScaleReading | null>(null);
  const [stoplight, setStoplight] = useState<StoplightStatus>(stoplightService.getStatus());
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [cameraNonce, setCameraNonce] = useState(() => Date.now());
  const [cameraFailed, setCameraFailed] = useState<Record<string, boolean>>({});
  const [pendingLight, setPendingLight] = useState<StoplightState | null>(null);
  const [lightBusy, setLightBusy] = useState(false);
  const [lightError, setLightError] = useState<string | null>(null);

  useEffect(() => {
    sessionStorage.setItem('office-tv-kiosk', '1');
    syncService.stop();
    sharedStorage.disconnect();
    document.documentElement.classList.add('office-tv-kiosk');
    return () => {
      sessionStorage.removeItem('office-tv-kiosk');
      document.documentElement.classList.remove('office-tv-kiosk');
      void sharedStorage.hydrate().then((hydratedAt) => {
        syncService.noteHydrated(hydratedAt);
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

  useEffect(() => {
    let cancelled = false;
    const loadWeather = async () => {
      try {
        const next = await officeTvService.weather();
        if (!cancelled) setWeather(next);
      } catch {
        // Keep the last weather reading. The panel itself shows unavailable.
      }
    };
    void loadWeather();
    const weatherTimer = window.setInterval(() => void loadWeather(), 12 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(weatherTimer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadScale = async () => {
      try {
        const next = await officeTvService.scale();
        if (!cancelled) setScale(next);
      } catch {
        if (!cancelled) {
          setScale({
            name: 'Truck scale', connected: false, stale: true, weight: null, unit: 'LBS',
            isStable: false, updatedAt: null, offlineReason: 'Scale offline',
          });
        }
      }
    };
    void loadScale();
    const timer = window.setInterval(() => void loadScale(), OFFICE_TV_SCALE_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCameraNonce(Date.now());
      setCameraFailed({});
    }, OFFICE_TV_CAMERA_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => stoplightService.subscribe(setStoplight), []);

  const maxCategory = useMemo(
    () => Math.max(1, ...(summary?.categories.map((row) => row.pounds) ?? [1])),
    [summary],
  );
  const maxBin = useMemo(
    () => Math.max(1, ...(summary?.bins.map((row) => row.pounds) ?? [1])),
    [summary],
  );
  const scaleCamera = OFFICE_TV_CAMERAS.find((camera) => camera.src === 'h-shed')!;
  const otherCameras = OFFICE_TV_CAMERAS.filter((camera) => camera.src !== 'h-shed');

  const confirmLight = async () => {
    if (!pendingLight) return;
    setLightBusy(true);
    setLightError(null);
    try {
      await stoplightService.setState(pendingLight);
      setPendingLight(null);
    } catch (caught) {
      setLightError(caught instanceof Error ? caught.message : 'The stoplight relay did not respond');
      setPendingLight(null);
    } finally {
      setLightBusy(false);
    }
  };

  if (needsSignIn) {
    return (
      <div className="app-safe-screen min-h-screen bg-slate-950 text-white grid place-items-center px-6">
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
      <header className="sticky top-0 z-20 flex items-stretch justify-between gap-3 border-b border-slate-800 bg-slate-950 px-3 pb-2 pt-[calc(0.5rem+var(--app-safe-area-top))] xl:px-4">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-emerald-400">Mahaffey's office TV</p>
          <h1 className="text-2xl xl:text-3xl font-black tracking-tight">Today at the yard</h1>
          <p className={`text-xs font-semibold ${stale ? 'text-amber-300' : 'text-slate-400'}`}>
            {stale ? 'Reconnecting · showing last good numbers · ' : ''}
            {ageLabel(updatedAt, now)}
          </p>
        </div>
        <div className="flex items-stretch gap-2 min-w-0">
          <div className={`rounded-2xl border px-3 py-1.5 min-w-[11rem] ${scale?.connected ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/40 bg-amber-500/10'}`}>
            <p className="text-[10px] uppercase tracking-wide text-slate-300">{scale?.name || 'Truck scale'}</p>
            {scale?.connected && scale.weight != null ? (
              <>
                <p className="text-3xl xl:text-4xl font-black tabular-nums leading-none">{formatLbs(scale.weight)} <span className="text-lg">{scale.unit === 'KG' ? 'kg' : 'lb'}</span></p>
                <p className={`text-xs font-bold ${scale.isStable ? 'text-emerald-300' : 'text-amber-300'}`}>{scale.isStable ? 'Stable' : 'In motion'}</p>
              </>
            ) : (
              <>
                <p className="text-2xl font-black text-amber-200">Scale offline</p>
                <p className="text-xs text-amber-100/80 truncate">No live reading</p>
              </>
            )}
          </div>
          <CameraTile camera={scaleCamera} nonce={cameraNonce} failed={Boolean(cameraFailed[scaleCamera.src])} onFail={() => setCameraFailed((current) => ({ ...current, [scaleCamera.src]: true }))} className="w-36 xl:w-44" />
        </div>
        <div className="text-right shrink-0">
          <p className="text-lg xl:text-2xl font-black tabular-nums">{easternClock.format(now)}</p>
        </div>
      </header>

      {error && !summary && (
        <div className="m-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-5 py-4 text-xl text-amber-100">
          {error} Retrying automatically.
        </div>
      )}

      {summary && (
        <main className="flex-1 min-h-0 grid grid-rows-[auto_minmax(0,1fr)_minmax(0,0.95fr)] gap-2 p-2 xl:p-3">
          <section className="grid grid-cols-5 gap-2">
            <Kpi label="Tickets today" value={String(summary.today.tickets)} hint={formatDelta(summary.comparison.tickets, 'count')} />
            <Kpi label="Bought" value={`${formatTons(summary.today.tons)} t`} hint={`${formatLbs(summary.today.pounds)} lb`} />
            <Kpi label="Paid out" value={formatUsd(summary.today.paidOut)} hint={formatDelta(summary.comparison.paidOut, 'money')} />
            <Kpi label="Cash" value={formatUsd(summary.today.cashPaid)} hint="Paid today" />
            <Kpi label="Check" value={formatUsd(summary.today.checkPaid)} hint={summary.today.otherPaid ? `Other ${formatUsd(summary.today.otherPaid)}` : 'Paid today'} />
          </section>

          <section className="min-h-0 grid grid-cols-12 gap-2">
            <article className="col-span-4 rounded-2xl border border-slate-800 bg-slate-900 p-2.5 flex flex-col min-h-0">
              <h2 className="text-sm font-black mb-1">Pounds by material</h2>
              <div className="space-y-1 overflow-hidden">
                {summary.categories.length === 0 && <p className="text-slate-400 text-sm">No completed tickets yet today.</p>}
                {summary.categories.map((row) => (
                  <div key={row.name}>
                    <div className="flex justify-between text-sm font-bold">
                      <span>{row.name}</span>
                      <span className="tabular-nums">{formatLbs(row.pounds)} lb</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-400" style={{ width: `${(row.pounds / maxCategory) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="col-span-4 rounded-2xl border border-slate-800 bg-slate-900 p-2.5 flex flex-col min-h-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black">Yard weather</h2>
                {weather?.stale && <span className="text-[10px] text-amber-300">Last reading {weatherAge(weather.fetchedAt)}</span>}
              </div>
              {!weather?.available && <p className="text-slate-400 text-sm mt-2">Weather unavailable.</p>}
              {weather?.available && (
                <>
                  <div className="flex items-end justify-between gap-2 mt-1">
                    <p className="text-3xl font-black tabular-nums">{weather.temperatureF}°</p>
                    <p className="text-sm font-bold text-right">{weather.condition}</p>
                  </div>
                  <p className="text-xs text-slate-300">Wind {weather.windMph ?? '—'} mph · Rain {weather.rainChance ?? '—'}% · H {weather.highF ?? '—'}° L {weather.lowF ?? '—'}°</p>
                  {weather.flags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {weather.flags.map((flag) => (
                        <span key={flag} className="rounded-full bg-amber-500/20 text-amber-200 text-[10px] font-bold uppercase px-2 py-0.5">{flag}</span>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-4 gap-1 mt-2">
                    {weather.hours.map((hour) => (
                      <div key={hour.timeLabel} className="rounded-lg bg-slate-950 px-1 py-1 text-center">
                        <p className="text-[10px] text-slate-400">{hour.timeLabel}</p>
                        <p className="text-sm font-black">{hour.temperatureF}°</p>
                        <p className="text-[10px] text-slate-400">{hour.rainChance ?? '—'}%</p>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1 mt-1">
                    {weather.days.map((day) => (
                      <div key={day.label} className="rounded-lg bg-slate-950 px-1.5 py-1">
                        <p className="text-[10px] text-slate-400">{day.label}</p>
                        <p className="text-xs font-bold">{day.highF}° / {day.lowF}°</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <div className="mt-auto pt-2">
                <h3 className="text-xs font-black mb-1">{summary.comparison.label}</h3>
                <p className="text-xs text-slate-300">{summary.today.tickets} tickets vs {summary.comparison.tickets.previous} · {formatLbs(summary.today.pounds)} lb vs {formatLbs(summary.comparison.pounds.previous)}</p>
              </div>
            </article>

            <article className="col-span-4 rounded-2xl border border-slate-800 bg-slate-900 p-2.5 flex flex-col min-h-0">
              <h2 className="text-sm font-black mb-1">Fullest bins</h2>
              <div className="space-y-1 overflow-hidden">
                {summary.bins.length === 0 && <p className="text-slate-400 text-sm">No material bins recorded yet.</p>}
                {summary.bins.map((bin) => (
                  <div key={`${bin.name}-${bin.materialName}`}>
                    <div className="flex justify-between gap-2 text-sm font-bold">
                      <span className="truncate">{bin.name}</span>
                      <span className="tabular-nums shrink-0">{formatLbs(bin.pounds)} lb</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-sky-400" style={{ width: `${(bin.pounds / maxBin) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="min-h-0 grid grid-cols-12 gap-2">
            <article className="col-span-5 rounded-2xl border border-slate-800 bg-slate-900 p-2 grid grid-cols-2 gap-1.5 min-h-0">
              {otherCameras.map((camera) => (
                <CameraTile
                  key={camera.src}
                  camera={camera}
                  nonce={cameraNonce}
                  failed={Boolean(cameraFailed[camera.src])}
                  onFail={() => setCameraFailed((current) => ({ ...current, [camera.src]: true }))}
                />
              ))}
            </article>

            <article className="col-span-3 rounded-2xl border border-slate-800 bg-slate-900 p-2.5 min-h-0 overflow-hidden">
              <h2 className="text-sm font-black mb-1">People counters</h2>
              {!summary.people.available && <p className="text-slate-400 text-sm">People counter data is not available.</p>}
              {summary.people.available && summary.people.counters.map((counter) => (
                <div key={counter.id} className="flex items-baseline justify-between gap-2 py-0.5">
                  <span className="text-xs text-slate-300">{counter.name}</span>
                  <span className="text-xl font-black tabular-nums text-emerald-300">{counter.forward}</span>
                </div>
              ))}
              <h2 className="text-sm font-black mt-2 mb-1">Scale light</h2>
              <p className={`text-xs font-black ${
                stoplight.state === 'red' || stoplight.state === 'conflict' ? 'text-red-400'
                  : stoplight.state === 'green' ? 'text-emerald-400' : 'text-amber-300'
              }`}>
                {officeTvStoplightShortState(stoplight)}
              </p>
              <p className="text-[11px] text-slate-300 leading-tight">{officeTvStoplightLabel(stoplight)}</p>
              {stoplight.configured && (
                <div className="grid grid-cols-3 gap-1 mt-1.5">
                  <button type="button" disabled={lightBusy || stoplight.state === 'red'} onClick={() => setPendingLight('red')} className="h-8 rounded-lg bg-red-600 text-xs font-black disabled:opacity-50">Red</button>
                  <button type="button" disabled={lightBusy || stoplight.state === 'green'} onClick={() => setPendingLight('green')} className="h-8 rounded-lg bg-emerald-600 text-xs font-black disabled:opacity-50">Green</button>
                  <button type="button" disabled={lightBusy || stoplight.state === 'off'} onClick={() => setPendingLight('off')} className="h-8 rounded-lg bg-slate-700 text-xs font-black disabled:opacity-50">Off</button>
                </div>
              )}
              {lightError && <p className="text-[10px] text-red-300 mt-1">{lightError}</p>}
            </article>

            <article className="col-span-4 rounded-2xl border border-slate-800 bg-slate-900 p-2.5 min-h-0 overflow-hidden">
              <h2 className="text-sm font-black mb-1">Recent tickets</h2>
              {summary.recent.map((ticket) => (
                <div key={`${ticket.at}-${ticket.material}-${ticket.pounds}`} className="grid grid-cols-[4.5rem_1fr_4.5rem] gap-x-2 py-0.5 text-sm font-bold">
                  <span className="tabular-nums text-slate-300">{ticket.timeLabel}</span>
                  <span className="truncate">{ticket.material}</span>
                  <span className="text-right tabular-nums">{formatLbs(ticket.pounds)} lb</span>
                </div>
              ))}
            </article>
          </section>
        </main>
      )}

      <footer className="px-3 pb-1 text-[10px] text-slate-500 flex justify-between">
        <span>Seller names, ID, phone, and ticket prices stay off this screen. Scale and cameras are view-only.</span>
        <Link to="/" className="underline decoration-slate-600 hover:text-slate-300">Back to dashboard</Link>
      </footer>

      {pendingLight && (
        <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center px-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 space-y-4">
            <h2 className="text-2xl font-black">Confirm scale light</h2>
            <p className="text-lg text-slate-200">
              Set the scale light to {pendingLight.toUpperCase()}?
            </p>
            <div className="flex gap-3">
              <button type="button" className="flex-1 h-12 rounded-2xl bg-slate-700 font-bold" onClick={() => setPendingLight(null)} disabled={lightBusy}>Cancel</button>
              <button type="button" className="flex-1 h-12 rounded-2xl bg-emerald-600 font-bold" onClick={() => void confirmLight()} disabled={lightBusy}>Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CameraTile({
  camera, nonce, failed, onFail, className = '',
}: {
  camera: { src: string; name: string; place: string };
  nonce: number;
  failed: boolean;
  onFail: () => void;
  className?: string;
}) {
  return (
    <div className={`relative overflow-hidden rounded-xl bg-slate-950 border border-slate-800 min-h-[4.5rem] ${className}`}>
      {!failed && (
        <img
          src={officeTvService.cameraUrl(camera.src, nonce)}
          alt={camera.name}
          className="absolute inset-0 h-full w-full object-cover"
          onError={onFail}
        />
      )}
      {failed && (
        <div className="absolute inset-0 grid place-items-center px-2 text-center">
          <p className="text-xs font-bold text-amber-200">{camera.name} offline</p>
        </div>
      )}
      <p className="absolute left-1 bottom-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold">{camera.place}</p>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 px-2.5 py-1.5">
      <p className="text-[10px] uppercase tracking-wide text-slate-400">{label}</p>
      <p className="text-xl xl:text-2xl font-black tabular-nums leading-tight">{value}</p>
      <p className="text-[10px] text-slate-400 truncate">{hint}</p>
    </div>
  );
}
