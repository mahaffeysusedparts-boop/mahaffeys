import { QRCodeSVG } from 'qrcode.react';
import { customerSignupUrl } from '@/utils/customerLookupFill';
import { Button } from '@/components/ui/button';
import { Printer, QrCode } from 'lucide-react';

export function CounterSignupQr({ compact = false }: { compact?: boolean }) {
  const url = customerSignupUrl();
  return (
    <div className="rounded-2xl border border-emerald-800 bg-slate-900 p-4 text-white shadow-lg" data-testid="counter-signup-qr">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-emerald-400" />
            <h2 className="text-sm font-bold">Counter QR Code</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">Walk-ins can scan this and register on their phone while they wait for the scale.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => window.print()} className="rounded-xl border-slate-700 bg-slate-950 text-xs text-white print:hidden">
          <Printer className="mr-1.5 h-4 w-4" /> Print
        </Button>
      </div>
      <div className={`mt-4 flex ${compact ? 'flex-row items-center gap-4' : 'flex-col items-center'} rounded-xl bg-white p-4 text-slate-950`}>
        <QRCodeSVG value={url} size={compact ? 112 : 168} includeMargin />
        <div className={compact ? 'text-left' : 'mt-3 text-center'}>
          <p className="text-sm font-black uppercase tracking-wide">Mahaffey’s Customer Signup</p>
          <p className="mt-1 break-all font-mono text-[11px] text-slate-600">{url}</p>
        </div>
      </div>
    </div>
  );
}
