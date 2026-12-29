import { useEffect, useState } from 'react';
import { Crop } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authService } from '@/services/authService';
import { storageService } from '@/services/storageService';
import {
  DEFAULT_SCALE_RECEIPT_CROP,
  normalizeScaleReceiptCrop,
  scaleReceiptCropFromSettings,
  type ScaleReceiptCrop,
} from '@/utils/scaleReceiptCrop';
import { toast } from 'sonner';

function percent(value: number): string {
  return String(Math.round(value * 1000) / 10);
}

function fromPercent(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed / 100 : fallback;
}

export function ScaleReceiptCropSettings() {
  const canManage = ['admin', 'yard_manager'].includes(authService.getCurrentUser()?.role ?? '');
  const [crop, setCrop] = useState<ScaleReceiptCrop>(() => scaleReceiptCropFromSettings(storageService.getSettings()));
  const [draft, setDraft] = useState({
    x: percent(crop.x),
    y: percent(crop.y),
    width: percent(crop.width),
    height: percent(crop.height),
  });

  useEffect(() => {
    const next = scaleReceiptCropFromSettings(storageService.getSettings());
    setCrop(next);
    setDraft({ x: percent(next.x), y: percent(next.y), width: percent(next.width), height: percent(next.height) });
  }, []);

  const applyDraft = (nextDraft = draft) => {
    const next = normalizeScaleReceiptCrop({
      x: fromPercent(nextDraft.x, crop.x),
      y: fromPercent(nextDraft.y, crop.y),
      width: fromPercent(nextDraft.width, crop.width),
      height: fromPercent(nextDraft.height, crop.height),
    });
    setCrop(next);
    setDraft({ x: percent(next.x), y: percent(next.y), width: percent(next.width), height: percent(next.height) });
    return next;
  };

  const save = () => {
    if (!canManage) return;
    const next = applyDraft();
    storageService.saveSettings({ ...storageService.getSettings(), scaleReceiptCrop: next });
    toast.success('Receipt scale photo crop saved');
  };

  const reset = () => {
    setCrop({ ...DEFAULT_SCALE_RECEIPT_CROP });
    setDraft({
      x: percent(DEFAULT_SCALE_RECEIPT_CROP.x),
      y: percent(DEFAULT_SCALE_RECEIPT_CROP.y),
      width: percent(DEFAULT_SCALE_RECEIPT_CROP.width),
      height: percent(DEFAULT_SCALE_RECEIPT_CROP.height),
    });
  };

  return (
    <section aria-label="Receipt scale photo crop" className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Crop className="h-4 w-4 text-sky-400" />Receipt scale photo crop</h3>
      <p className="text-xs text-slate-400">
        Receipts zoom H-Shed scale photos to this part of the frame. Saved compliance photos stay full size.
        Leave enough margin for a truck and trailer on the deck.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {([
          ['x', 'Left %'],
          ['y', 'Top %'],
          ['width', 'Width %'],
          ['height', 'Height %'],
        ] as const).map(([key, label]) => (
          <div key={key} className="space-y-1">
            <Label htmlFor={`scale-receipt-crop-${key}`} className="text-xs text-slate-300">{label}</Label>
            <Input
              id={`scale-receipt-crop-${key}`}
              inputMode="decimal"
              value={draft[key]}
              disabled={!canManage}
              onChange={(event) => setDraft((previous) => ({ ...previous, [key]: event.target.value }))}
              onBlur={() => applyDraft()}
              className="border-slate-700 bg-slate-800 text-slate-100"
            />
          </div>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900" style={{ aspectRatio: '16 / 9' }}>
        <div
          className="absolute border-2 border-amber-400 bg-amber-300/10"
          style={{
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.width * 100}%`,
            height: `${crop.height * 100}%`,
          }}
        />
      </div>
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} className="bg-emerald-600 text-white font-bold hover:bg-emerald-500">Save receipt crop</Button>
          <Button variant="outline" onClick={reset} className="border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white">Reset default crop</Button>
        </div>
      ) : (
        <p className="text-xs text-slate-400">A manager or administrator can change the receipt crop.</p>
      )}
    </section>
  );
}
