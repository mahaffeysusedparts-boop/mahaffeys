import { useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { scanLicenseBarcodeText, type LicenseScanResult } from '@/services/licenseScanService';
import { looksLikeAamvaBarcode } from '@/utils/aamvaPdf417';
import { toast } from 'sonner';

export function LicenseBarcodeField({ onRead, disabled }: { onRead: (result: LicenseScanResult) => void; disabled?: boolean }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (raw = value) => {
    const text = raw.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const result = await scanLicenseBarcodeText(text);
      if (!result || result.status === 'UNREADABLE') {
        toast.warning('That barcode could not be read as a driver license. You can still type the seller details.');
        return;
      }
      onRead(result);
      setValue('');
    } catch {
      toast.warning('The barcode scan could not be processed. Enter the seller details manually.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="space-y-1" data-testid="license-barcode-field">
    <Label htmlFor="license-barcode-scan" className="text-xs text-slate-300">Scan ID barcode</Label>
    <div className="flex gap-2">
      <Input
        id="license-barcode-scan"
        value={value}
        disabled={disabled || busy}
        autoComplete="off"
        spellCheck={false}
        placeholder="Scan the back of the license or paste the barcode"
        onChange={event => {
          const next = event.target.value;
          setValue(next);
          if (looksLikeAamvaBarcode(next) && next.includes('\n')) void submit(next);
        }}
        onPaste={event => {
          const text = event.clipboardData.getData('text');
          if (looksLikeAamvaBarcode(text)) {
            event.preventDefault();
            void submit(text);
          }
        }}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void submit(); } }}
        className="h-11 rounded-xl border-slate-700 bg-slate-950 text-white"
      />
      <Button type="button" variant="outline" disabled={disabled || busy || !value.trim()} onClick={() => void submit()} className="h-11 shrink-0 rounded-xl border-sky-700 bg-sky-950 text-sky-100">
        <ScanLine className="mr-2 h-4 w-4"/>Auto-fill from ID
      </Button>
    </div>
  </div>;
}
