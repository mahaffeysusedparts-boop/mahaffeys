import { CheckCircle2, CreditCard, Loader2 } from 'lucide-react';
import type { LicenseScanSessionState } from '@/services/licenseScanSession';

export function LicenseScanStatus({ state }: { state: LicenseScanSessionState | null }) {
  if (!state) return null;
  if (state.phase === 'reading') {
    return <p role="status" data-testid="license-scan-status" className="flex items-center gap-2 text-xs text-sky-200"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Reading ID…</p>;
  }
  if (state.phase === 'filled' || state.phase === 'partial') {
    return <p role="status" data-testid="license-scan-status" className="flex items-center gap-2 text-xs text-emerald-200"><CheckCircle2 className="h-3.5 w-3.5"/>ID filled{state.phase === 'partial' ? ' — check any missing fields' : ''}</p>;
  }
  return <p role="status" data-testid="license-scan-status" className="flex items-center gap-2 text-xs text-amber-200"><CreditCard className="h-3.5 w-3.5"/>ID photo saved — enter seller details manually</p>;
}
