import { useRef, useState } from 'react';
import { Camera, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

const ACCEPTED = 'image/jpeg,image/png,image/webp,image/*';

export function CustomerIdPhotoField({
  id,
  preview,
  onFile,
  optional = false,
}: {
  id: string;
  preview?: string;
  onFile: (file: File) => void;
  optional?: boolean;
}) {
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const takeFile = (file: File | undefined) => {
    if (file) onFile(file);
  };

  return (
    <div>
      <Label htmlFor={`${id}-upload`}>Front of ID photo{optional ? ' (optional)' : ''}</Label>
      <div
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          takeFile(event.dataTransfer.files?.[0]);
        }}
        className={`mt-1 rounded-xl border border-dashed p-3 text-center ${dragging ? 'border-emerald-400 bg-emerald-950/40' : 'border-emerald-700 bg-slate-950'}`}
      >
        <p className="text-xs text-emerald-200">Drag and drop a JPG, PNG, or WebP here, or choose a file.</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button type="button" onClick={() => uploadRef.current?.click()} className="rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
            <Upload className="mr-1.5 h-4 w-4" /> {preview ? 'Replace ID photo' : 'Upload ID photo'}
          </Button>
          <Button type="button" variant="outline" onClick={() => cameraRef.current?.click()} className="rounded-xl border-slate-700 bg-slate-900 text-slate-100">
            <Camera className="mr-1.5 h-4 w-4" /> Take photo
          </Button>
        </div>
        <input
          ref={uploadRef}
          id={`${id}-upload`}
          type="file"
          accept={ACCEPTED}
          className="hidden"
          onChange={(event) => {
            takeFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <input
          ref={cameraRef}
          id={`${id}-camera`}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(event) => {
            takeFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
      {preview && <img src={preview} alt="ID preview" className="mt-3 h-28 w-full rounded-xl object-cover md:h-36" />}
    </div>
  );
}
