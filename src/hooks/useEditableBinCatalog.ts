import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useBinCatalog } from '@/hooks/useBinInspection';
import { binInspectionService } from '@/services/binInspectionService';
import { binCatalogSchema } from '@/utils/binDeductionRules';
import type { BinDeductionCatalog } from '@/types/binDeductions';

function sameItems(left: BinDeductionCatalog, right: BinDeductionCatalog) {
  return JSON.stringify(left.items) === JSON.stringify(right.items);
}

export function useEditableBinCatalog() {
  const query = useBinCatalog();
  const client = useQueryClient();
  const [draft, setDraft] = useState<BinDeductionCatalog>();
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const draftRef = useRef<BinDeductionCatalog | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tail = useRef(Promise.resolve());
  const mounted = useRef(true);
  const writeRef = useRef<(next: BinDeductionCatalog) => Promise<void>>(async () => undefined);

  const write = async (requested: BinDeductionCatalog): Promise<void> => {
    const next = draftRef.current ?? requested;
    if (!draftRef.current) return;
    const current = client.getQueryData<BinDeductionCatalog>(['bin-catalog']);
    const starterPresetsVersion = Math.max(next.starterPresetsVersion ?? 0, current?.starterPresetsVersion ?? 0);
    const body: BinDeductionCatalog = { ...next, ...(starterPresetsVersion > 0 ? { starterPresetsVersion } : {}) };
    const parsed = binCatalogSchema.safeParse(body);
    if (!parsed.success) {
      const text = parsed.error.issues.map(issue => issue.message).join('; ');
      if (mounted.current) setMessage(text);
      throw new Error(text);
    }
    if (mounted.current) setSaving(true);
    try {
      const saved = await binInspectionService.saveCatalog(parsed.data as BinDeductionCatalog);
      client.setQueryData(['bin-catalog'], saved);
      const pending = draftRef.current;
      if (!pending || sameItems(pending, next)) {
        draftRef.current = undefined;
        if (mounted.current) setDraft(undefined);
      } else {
        const rebased: BinDeductionCatalog = { ...pending, revision: saved.revision, ...(saved.starterPresetsVersion ? { starterPresetsVersion: saved.starterPresetsVersion } : {}) };
        draftRef.current = rebased;
        if (mounted.current) setDraft(rebased);
        await write(rebased);
      }
      if (mounted.current) setMessage('Preset list saved');
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Preset list not saved';
      if (mounted.current) setMessage(text);
      throw error instanceof Error ? error : new Error(text);
    } finally {
      if (mounted.current) setSaving(false);
    }
  };
  writeRef.current = write;

  const enqueue = (next: BinDeductionCatalog) => {
    const run = tail.current.then(() => writeRef.current(next));
    tail.current = run.then(() => undefined, () => undefined);
    return run;
  };

  const update = (next: BinDeductionCatalog) => {
    draftRef.current = next;
    setDraft(next);
    setMessage('Preset changes not saved yet');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void enqueue(next); }, 400);
  };

  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    if (draftRef.current) await enqueue(draftRef.current);
    await tail.current;
    if (draftRef.current) throw new Error(message || 'Preset list not saved');
    return client.getQueryData<BinDeductionCatalog>(['bin-catalog']);
  };

  const reload = () => {
    if (timer.current) clearTimeout(timer.current);
    draftRef.current = undefined;
    setDraft(undefined);
    setMessage('');
    void query.refetch();
  };

  useEffect(() => () => {
    mounted.current = false;
    if (timer.current) clearTimeout(timer.current);
    const pending = draftRef.current;
    if (pending) void tail.current.then(() => writeRef.current(pending));
  }, []);

  return { query, catalog: draft ?? query.data, update, message, saving, flush, reload };
}
