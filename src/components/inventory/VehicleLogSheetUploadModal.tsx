import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileImage, Plus, ScanLine, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { vehicleLogSheetService } from '@/services/vehicleLogSheetService';
import { applyDuplicateFlags, emptyLogSheetRow, rowIsImportable } from '@/utils/vehicleLogSheet';
import type { LogSheetCondition, LogSheetParseJob, LogSheetParseResult, LogSheetVisionStatus, ParsedLogSheetRow } from '@/types/vehicleLogSheet';

interface VehicleLogSheetUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploadSuccess: () => void;
}

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif';

export const VehicleLogSheetUploadModal: React.FC<VehicleLogSheetUploadModalProps> = ({ isOpen, onClose, onUploadSuccess }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<LogSheetVisionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<LogSheetParseResult | null>(null);
  const [rows, setRows] = useState<ParsedLogSheetRow[]>([]);
  const [progress, setProgress] = useState<LogSheetParseJob | null>(null);
  const parseAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      parseAbortRef.current?.abort();
      parseAbortRef.current = null;
      return;
    }
    setError('');
    void vehicleLogSheetService.status().then(setStatus).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : 'Unable to check log-sheet reader status');
    });
  }, [isOpen]);

  const refreshRows = (next: ParsedLogSheetRow[], existing = draft?.existingStockNumbers ?? []) => {
    setRows(applyDuplicateFlags(next, existing));
  };

  const updateRow = (id: string, patch: Partial<ParsedLogSheetRow>) => {
    refreshRows(rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    parseAbortRef.current?.abort();
    const abort = new AbortController();
    parseAbortRef.current = abort;
    setBusy(true);
    setError('');
    setProgress({ jobId: '', status: 'queued', processedPages: 0, totalPages: 0, stage: 'uploading' });
    try {
      const result = await vehicleLogSheetService.parse(file, {
        signal: abort.signal,
        onProgress: setProgress,
      });
      setDraft(result);
      setRows(result.rows);
      toast.success(`Read ${result.rows.length} row${result.rows.length === 1 ? '' : 's'} from ${file.name}`);
    } catch (reason) {
      if (abort.signal.aborted) return;
      const message = reason instanceof Error ? reason.message : 'Unable to read this log sheet';
      setError(message);
      toast.error(message);
    } finally {
      if (parseAbortRef.current === abort) parseAbortRef.current = null;
      setBusy(false);
      setProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImport = async () => {
    const selected = rows.filter((row) => row.include && !row.duplicateExisting && !row.duplicateOnSheet);
    if (!selected.length) {
      toast.error('Select at least one reviewed row to import.');
      return;
    }
    if (selected.some((row) => !rowIsImportable(row))) {
      toast.error('Fix missing required fields and duplicate stock numbers before importing.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await vehicleLogSheetService.importRows(rows.map((row) => ({ ...row, include: row.include && !row.duplicateExisting && !row.duplicateOnSheet })));
      toast.success(`Imported ${result.imported.length} vehicle${result.imported.length === 1 ? '' : 's'} into yard inventory`);
      onUploadSuccess();
      onClose();
      setDraft(null);
      setRows([]);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to import the selected vehicles';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const selectedCount = rows.filter((row) => row.include && !row.duplicateExisting && !row.duplicateOnSheet).length;
  const blockedCount = rows.filter((row) => row.include && !rowIsImportable(row)).length;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="bg-slate-950 text-slate-100 border-slate-800 w-[min(96vw,1100px)] max-w-[96vw] max-h-[92vh] overflow-hidden min-w-0">
        <DialogHeader className="border-b border-slate-800 pb-3 min-w-0">
          <DialogTitle className="text-base font-bold font-mono flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-sky-400" /> Upload paper vehicle log sheet
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs min-w-0 max-h-[calc(92vh-9rem)] overflow-y-auto overflow-x-hidden">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
            <p className="text-slate-300">Upload a scanned PDF or a photo of the handwritten or printed inventory sheet. The app reads STICKER#, DATE, YR, MAKE/MODEL, VIN (6), CONDITION (Yard/Front/Crush/Hold), PUR FROM, and PYMT CASH/CHK. Sideways scans are rotated automatically.</p>
            {status && <p className={`rounded-lg border p-2 ${status.visionApiConfigured ? 'border-emerald-800 bg-emerald-950/40 text-emerald-100' : 'border-amber-800 bg-amber-950/40 text-amber-100'}`}>{status.message}</p>}
            {error && <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/50 p-2 text-rose-100">{error}</p>}
            <label className="cursor-pointer inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs px-4 py-2.5 rounded-lg">
              <Upload className="w-4 h-4" /> {busy ? 'Reading sheet…' : 'Choose PDF or photo'}
              <input ref={fileInputRef} type="file" accept={ACCEPT} disabled={busy} className="hidden" onChange={(event) => void handleFile(event.target.files?.[0])} />
            </label>
            {busy && progress && (
              <div className="space-y-1.5" aria-live="polite">
                <p className="text-slate-200">
                  {progress.totalPages > 0
                    ? `Reading page ${Math.min(progress.processedPages + (progress.status === 'completed' ? 0 : 1), progress.totalPages)} of ${progress.totalPages}`
                    : 'Uploading log sheet…'}
                  {progress.stage ? ` · ${progress.stage.replace(/-/g, ' ')}` : ''}
                </p>
                <Progress value={progress.totalPages > 0 ? Math.round((progress.processedPages / progress.totalPages) * 100) : 8} className="h-2 bg-slate-800" />
              </div>
            )}
            <p className="text-[11px] text-slate-400">Accepts multi-page PDF, JPG, PNG, WebP, and HEIC. Maximum 15 MB and 20 pages.</p>
          </div>

          {draft && (
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-sky-500/20 text-sky-200 border-sky-500/30">{draft.fileName}</Badge>
                  <Badge className="bg-slate-800 text-slate-200 border-slate-700">{draft.pageCount} page{draft.pageCount === 1 ? '' : 's'} · {draft.source}</Badge>
                  <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30">{selectedCount} selected</Badge>
                  {blockedCount > 0 && <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/30">{blockedCount} need fixes</Badge>}
                </div>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => refreshRows([...rows, emptyLogSheetRow(draft.pageCount)])} className="border-slate-700 bg-slate-900 text-slate-200 text-xs gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add row
                </Button>
              </div>
              {draft.warnings.map((warning) => <p key={warning} className="text-amber-200">{warning}</p>)}

              <div className="border border-slate-800 rounded-xl overflow-x-auto overflow-y-auto max-h-[420px] max-w-full min-w-0">
                <Table className="min-w-[980px]">
                  <TableHeader className="bg-slate-900">
                    <TableRow className="border-slate-800 text-[11px]">
                      <TableHead className="text-slate-400 w-10">Use</TableHead>
                      <TableHead className="text-slate-400">Stock</TableHead>
                      <TableHead className="text-slate-400">Date in</TableHead>
                      <TableHead className="text-slate-400">Year</TableHead>
                      <TableHead className="text-slate-400">Make</TableHead>
                      <TableHead className="text-slate-400">Model</TableHead>
                      <TableHead className="text-slate-400">VIN last 6</TableHead>
                      <TableHead className="text-slate-400">Condition</TableHead>
                      <TableHead className="text-slate-400">Seller</TableHead>
                      <TableHead className="text-slate-400">Paid</TableHead>
                      <TableHead className="text-slate-400">Review</TableHead>
                      <TableHead className="text-slate-400 w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id} className={`border-slate-800 text-xs ${row.duplicateExisting || row.duplicateOnSheet ? 'bg-rose-950/20' : row.flags.length ? 'bg-amber-950/10' : ''}`}>
                        <TableCell><Checkbox aria-label={`Include stock ${row.stockNumber || 'row'}`} checked={row.include && !row.duplicateExisting && !row.duplicateOnSheet} disabled={row.duplicateExisting || row.duplicateOnSheet} onCheckedChange={(checked) => updateRow(row.id, { include: checked === true })} /></TableCell>
                        <TableCell><Input value={row.stockNumber} onChange={(event) => updateRow(row.id, { stockNumber: event.target.value })} className="h-8 bg-slate-900 border-slate-800 text-white text-xs min-w-[72px]" /></TableCell>
                        <TableCell><Input value={row.dateIn} onChange={(event) => updateRow(row.id, { dateIn: event.target.value })} className="h-8 bg-slate-900 border-slate-800 text-white text-xs min-w-[96px]" /></TableCell>
                        <TableCell><Input value={row.year ?? ''} onChange={(event) => updateRow(row.id, { year: Number(event.target.value) || null })} className="h-8 bg-slate-900 border-slate-800 text-white text-xs w-16" /></TableCell>
                        <TableCell><Input value={row.make} onChange={(event) => updateRow(row.id, { make: event.target.value })} className="h-8 bg-slate-900 border-slate-800 text-white text-xs min-w-[88px]" /></TableCell>
                        <TableCell><Input value={row.model} onChange={(event) => updateRow(row.id, { model: event.target.value })} className="h-8 bg-slate-900 border-slate-800 text-white text-xs min-w-[88px]" /></TableCell>
                        <TableCell><Input value={row.vinLast6} onChange={(event) => updateRow(row.id, { vinLast6: event.target.value.toUpperCase() })} className="h-8 bg-slate-900 border-slate-800 text-amber-300 font-mono text-xs w-20" /></TableCell>
                        <TableCell>
                          <select value={row.condition} onChange={(event) => updateRow(row.id, { condition: event.target.value as LogSheetCondition | '' })} className="h-8 bg-slate-900 border border-slate-800 rounded-md text-xs text-white px-2">
                            <option value="">Select</option>
                            <option value="yard">Yard</option>
                            <option value="front">Front</option>
                            <option value="crush">Crush</option>
                            <option value="hold">Hold</option>
                          </select>
                        </TableCell>
                        <TableCell><Input value={row.seller} onChange={(event) => updateRow(row.id, { seller: event.target.value })} className="h-8 bg-slate-900 border-slate-800 text-white text-xs min-w-[100px]" /></TableCell>
                        <TableCell><Input value={row.paymentMethod} onChange={(event) => updateRow(row.id, { paymentMethod: event.target.value })} className="h-8 bg-slate-900 border-slate-800 text-white text-xs min-w-[80px]" /></TableCell>
                        <TableCell className="min-w-[140px]">
                          {row.duplicateExisting || row.duplicateOnSheet ? (
                            <span className="text-rose-300 font-bold flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Duplicate stock — change the number or skip this row</span>
                          ) : row.flags.length ? (
                            <span className="text-amber-200">{row.flags[0]}</span>
                          ) : (
                            <span className="text-emerald-300">Ready</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Button size="sm" variant="ghost" onClick={() => refreshRows(rows.filter((item) => item.id !== row.id))} className="h-8 w-8 p-0 text-slate-400 hover:text-rose-300">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {rows.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={12} className="text-center py-8 text-slate-500">
                          <FileImage className="w-6 h-6 mx-auto mb-2" /> No rows yet. Upload a sheet or add a row manually.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-3 border-t border-slate-800 flex items-center justify-between min-w-0">
          <Button variant="ghost" onClick={onClose} className="text-slate-400 text-xs">Cancel</Button>
          <Button onClick={() => void handleImport()} disabled={busy || selectedCount === 0} className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs">
            Import Selected Vehicles
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
