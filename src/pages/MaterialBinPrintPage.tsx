import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import { BinLabelSheet } from '@/components/bins/BinLabelSheet';
import { Button } from '@/components/ui/button';
import { materialBinService } from '@/services/materialBinService';
import type { MaterialBinRecord } from '@/utils/materialBins';

export default function MaterialBinPrintPage() {
  const [params] = useSearchParams();
  const code = params.get('code');
  const [bins, setBins] = useState<MaterialBinRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (code) {
          const result = await materialBinService.get(code);
          if (active) setBins([result.bin]);
        } else {
          const result = await materialBinService.list(false);
          if (active) setBins(result.bins);
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not load labels');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [code]);

  const title = useMemo(() => (code ? 'Print bin label' : 'Print all bin labels'), [code]);

  return (
    <div className="bin-label-print-page min-h-screen bg-white text-black">
      <div className="print:hidden mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 pb-4 pt-[calc(1rem+var(--app-safe-area-top))]">
        <div>
          <h1 className="text-xl font-black">{title}</h1>
          <p className="text-sm text-slate-600">One US Letter page per bin. Black text on white, low ink.</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" className="border-slate-400 bg-white text-black hover:bg-slate-100 hover:text-black">
            <Link to="/bins">Back</Link>
          </Button>
          <Button onClick={() => window.print()} disabled={!bins.length} className="bg-black text-white hover:bg-slate-800">
            <Printer className="mr-2 h-4 w-4" />Print
          </Button>
        </div>
      </div>
      {loading ? <p className="px-4 text-slate-600">Loading labels…</p> : null}
      {!loading && bins.length === 0 ? <p className="px-4">No bins to print.</p> : null}
      <div className="bin-label-print-stack">
        {bins.map((bin) => <BinLabelSheet key={bin.id} bin={bin} />)}
      </div>
    </div>
  );
}
