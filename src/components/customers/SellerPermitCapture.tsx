import { useRef } from 'react';
import { Camera, ScrollText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { captureAndUploadPermit } from '@/services/permitCapture';
import { toast } from 'sonner';

export function SellerPermitCapture({
  permitUrl,
  onChange,
  pulledFromRecord = false,
}: {
  permitUrl: string;
  onChange: (url: string) => void;
  pulledFromRecord?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const url = await captureAndUploadPermit(file);
      onChange(url);
      toast.success('Scrap permit saved', {
        description: 'Optional. It is stored with the seller record the same way as the ID photo.',
      });
    } catch (error) {
      toast.error('Could not save the scrap permit', {
        description: error instanceof Error ? error.message : 'Choose a different image or PDF and try again.',
      });
    }
  };

  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        data-testid="scrap-permit-upload"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void handleFile(file);
        }}
      />
      <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-800 bg-slate-950">
        {permitUrl ? (
          <img src={permitUrl} alt="Scrap permit" className="h-full w-full object-cover" />
        ) : (
          <ScrollText className="h-5 w-5 text-slate-600" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-slate-200">Scrap permit <span className="font-semibold text-slate-500">(optional)</span></p>
        <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
          {permitUrl
            ? pulledFromRecord
              ? 'Pulled from their customer record — replace only if the permit changed.'
              : 'Saved with this seller the same way as the ID photo.'
            : 'Photograph or upload a scrap permit if the seller has one. Intake continues without it.'}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          className="mt-1.5 h-8 gap-1.5 border-amber-500/40 bg-amber-950/40 text-[11px] font-bold text-amber-200 hover:bg-amber-900/50"
        >
          <Camera className="h-3.5 w-3.5" />
          {permitUrl ? 'Replace scrap permit' : 'Capture scrap permit'}
        </Button>
      </div>
    </div>
  );
}
