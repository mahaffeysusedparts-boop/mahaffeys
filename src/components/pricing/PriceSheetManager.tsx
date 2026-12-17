import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Upload, Save, Eye, RotateCcw, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { priceSheetService } from '@/services/priceSheetService';
import { normalizePartsPrice } from '@/utils/partsPriceCalculations';
import { PartsPricesContent } from './PartsPricesContent';
import { PriceSheetRowEditor } from './PriceSheetRowEditor';
import { toast } from 'sonner';
import type { PriceSheetDraft, ReviewedPriceRow } from '@/types/priceSheets';

export function PriceSheetManager() {
  const {user} = useAuth();
  const allowed = user?.role==='admin';
  const queryClient = useQueryClient();
  const list = useQuery({queryKey:['price-sheets'],queryFn:priceSheetService.list,enabled:allowed,refetchInterval:5000});
  const [draft,setDraft] = useState<PriceSheetDraft|null>(null);
  const [dirty,setDirty] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [preview,setPreview] = useState(false);
  const [original,setOriginal] = useState(false);
  const [reviewedWarnings,setReviewedWarnings] = useState(false);
  const [previewActiveVersion,setPreviewActiveVersion] = useState<string|null>(null);
  const run = async (operation:()=>Promise<void>) => {
    if (busy) return;
    setBusy(true);setError('');
    try {await operation();} catch (cause) {setError(cause instanceof Error?cause.message:'Request was not confirmed. Refresh the draft/history to check the result.');}
    finally {setBusy(false);}
  };
  const apply = (next:PriceSheetDraft) => {setDraft(next);setDirty(false);setPreview(false);setReviewedWarnings(false);void list.refetch();};
  const leaveDraft = () => !dirty||window.confirm('Discard unsaved draft edits? The last saved review remains on the server.');
  const updateRows = (rows:ReviewedPriceRow[]) => {if(!draft)return;setDraft({...draft,rows});setDirty(true);setPreview(false);setReviewedWarnings(false);};
  let reviewError = '';
  const duplicates = new Set<string>();
  for(const row of draft?.rows??[]) {
    const key=`${row.category.trim().toLowerCase()}|${row.name.trim().toLowerCase()}|${row.unit.trim().toLowerCase()}|${row.conditions.trim().toLowerCase()}`;
    if(duplicates.has(key))reviewError='Duplicate part/category/unit/condition rows need correction';duplicates.add(key);
    try {normalizePartsPrice(row.priceKind,row.price);} catch(cause) {reviewError=cause instanceof Error?cause.message:'Invalid price';}
    if(!row.reviewed||!row.category.trim()||!row.name.trim())reviewError='Explicitly review every row and complete all categories, names and prices';
  }
  if(!allowed)return null;
  return <section className="space-y-5 rounded-2xl border border-emerald-800 bg-slate-950 p-4 text-white sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 text-xl font-bold"><FileText className="text-emerald-300"/>PDF parts-price publication</h2><p className="mt-2 max-w-3xl text-sm text-slate-200">Upload → extract → review/edit → preview → explicitly publish. Original PDFs stay private. Replacements never change scrap buying rates; the previous published list stays live until successful publication.</p></div><Link to="/parts-prices" target="_blank" className="rounded-xl border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-200">Open public prices ↗</Link></div>
    <div className="rounded-xl border border-slate-700 bg-slate-900 p-4"><label htmlFor="price-sheet-upload" className="mb-2 flex items-center gap-2 font-semibold"><Upload className="h-4 w-4 text-teal-300"/>Upload a representative price PDF</label><Input id="price-sheet-upload" type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event)=>{const file=event.target.files?.[0];event.target.value='';if(file&&leaveDraft())void run(async()=>{apply(await priceSheetService.upload(file));setOriginal(true);});}} className="rounded-xl border-slate-600 bg-slate-950 text-white"/><p className="mt-2 text-xs text-slate-200">Maximum 5 MB, 20 pages, 500 rows; one extraction job at a time, 30-second worker deadline. OCR is not enabled: scanned PDFs can be manually transcribed and reviewed. Do not upload sensitive seller documents here.</p></div>
    {busy&&<p role="status" className="rounded-xl border border-teal-700 bg-teal-950 p-3 text-teal-100">Awaiting server acknowledgement… No publication is confirmed yet.</p>}
    {error&&<p role="alert" className="rounded-xl border border-amber-700 bg-amber-950 p-3 text-amber-100">{error}</p>}
    {list.isError&&<p role="alert" className="text-amber-200">Cannot refresh private history: {list.error.message}</p>}
    <div className="grid gap-4 lg:grid-cols-2"><div className="rounded-xl border border-slate-700 p-3"><h3 className="mb-3 font-bold">Saved imports / resume review</h3><div className="max-h-48 space-y-2 overflow-y-auto">{(list.data?.drafts??[]).map((item)=><Button key={item.id} variant="outline" disabled={busy} onClick={()=>{if(leaveDraft())void run(async()=>{apply(await priceSheetService.draft(item.id));setOriginal(false);});}} className="h-auto w-full justify-between gap-2 rounded-xl border-slate-700 bg-slate-900 p-3 text-left text-sm text-white"><span className="truncate">{item.fileName}</span><span className="text-xs text-amber-200">{item.status} · r{item.revision}</span></Button>)}</div></div><div className="rounded-xl border border-slate-700 p-3"><h3 className="mb-3 font-bold">Published history / rollback</h3><div className="max-h-48 space-y-2 overflow-y-auto">{(list.data?.history??[]).map((version)=><div key={version.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-900 p-3 text-xs"><div>{new Date(version.publishedAt).toLocaleString()} · {version.rowCount} prices<p className="mt-1 font-mono text-emerald-200">{version.id===list.data?.activeVersion?'ACTIVE':version.id.slice(0,8)}</p></div><Button disabled={busy||version.id===list.data?.activeVersion} variant="outline" onClick={()=>{if(window.confirm('Restore this previously published snapshot? The current version remains in history.'))void run(async()=>{await priceSheetService.rollback(version.id,list.data!.activeVersion!);await queryClient.invalidateQueries({queryKey:['published-parts-prices']});await list.refetch();setPreview(false);setReviewedWarnings(false);toast.success('Previous price snapshot restored');});}} className="rounded-xl border-slate-600 bg-slate-800 text-white"><RotateCcw className="mr-1 h-3 w-3"/>Restore</Button></div>)}</div></div></div>
    {draft&&<div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4"><div><h3 className="font-bold">{draft.fileName}</h3><p role="status" className="mt-1 text-xs text-amber-200">Revision {draft.revision} · {dirty?'Unsaved edits':draft.status} · {draft.rows.filter(row=>row.reviewed).length}/{draft.rows.length} reviewed</p></div><div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>setOriginal(!original)} variant="outline" className="rounded-xl border-slate-600 bg-slate-800 text-white">Private original</Button><Button disabled={busy} onClick={()=>{if(leaveDraft())void run(async()=>apply(await priceSheetService.draft(draft.id)));}} variant="outline" className="rounded-xl border-slate-600 bg-slate-800 text-white">Reload saved draft</Button><Button disabled={busy||draft.status==='PROCESSING'} onClick={()=>{if(window.confirm('Re-extract this original and replace all current review edits? Published prices will not change.'))void run(async()=>apply(await priceSheetService.retry(draft.id,draft.revision)));}} variant="outline" className="rounded-xl border-slate-600 bg-slate-800 text-white">Retry extraction</Button></div></div>
      {original&&<div className="rounded-xl border border-slate-600 bg-slate-900 p-3"><p className="mb-2 text-xs text-slate-100">Private original · native browser PDF viewer. If this viewer is blocked, open/download the protected original and review locally.</p><a href={priceSheetService.originalUrl(draft.id)} target="_blank" rel="noreferrer" className="mb-3 inline-block text-sm text-emerald-200 underline">Open private original PDF ↗</a><iframe title={`Private original: ${draft.fileName}`} src={priceSheetService.originalUrl(draft.id)} className="h-[32rem] w-full rounded-xl border border-slate-600 bg-white"/></div>}
      {(draft.error||draft.warnings.length>0)&&<div className="space-y-2 rounded-xl border border-amber-700 bg-amber-950 p-3 text-sm text-amber-100">{draft.error&&<p role="alert">{draft.error}</p>}{draft.warnings.map((warning,index)=><p key={index}>{warning}</p>)}</div>}
      {draft.extractedText&&<details className="rounded-xl border border-slate-700 p-3 text-xs text-slate-200"><summary className="cursor-pointer font-semibold">Full extracted text · check columns, headers and missing rows</summary><pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap">{draft.extractedText}</pre></details>}
      <fieldset disabled={busy||draft.status==='PROCESSING'} className="space-y-3">{draft.rows.map((row,index)=><PriceSheetRowEditor key={row.id} row={row} index={index} onChange={(next)=>updateRows(draft.rows.map(item=>item.id===row.id?next:item))} onRemove={()=>updateRows(draft.rows.filter(item=>item.id!==row.id))}/>)}<Button disabled={draft.rows.length>=500} variant="outline" onClick={()=>updateRows([...draft.rows,{id:crypto.randomUUID(),category:'',name:'',priceKind:'fixed',price:'',unit:'',core:'',warranty:'',conditions:'',sourceText:'',page:0,reviewed:false}])} className="rounded-xl border-slate-600 bg-slate-900 text-white"><Plus className="mr-2 h-4 w-4"/>Add manually transcribed price</Button></fieldset>
      <div className="flex flex-wrap items-center gap-3"><Button disabled={busy||!dirty||draft.status==='PROCESSING'} onClick={()=>void run(async()=>{apply(await priceSheetService.save(draft.id,draft.revision,draft.rows));toast.success('Private review revision saved');})} className="rounded-xl bg-teal-700 text-white hover:bg-teal-600"><Save className="mr-2 h-4 w-4"/>Save review</Button><Button disabled={busy||dirty||draft.status!=='REVIEW'||!draft.rows.length||!!reviewError||!list.isSuccess} onClick={()=>{setPreview(true);setReviewedWarnings(false);setPreviewActiveVersion(list.data?.activeVersion??null);}} className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-600"><Eye className="mr-2 h-4 w-4"/>Preview saved prices</Button>{reviewError&&<p className="text-xs text-amber-200">{reviewError}</p>}</div>
      {preview&&<div className="space-y-4 rounded-2xl border border-emerald-700 p-4"><PartsPricesContent preview data={{version:null,publishedAt:null,legacy:false,rows:draft.rows.map(row=>({...row,price:normalizePartsPrice(row.priceKind,row.price)}))}}/><label className="flex gap-2 rounded-xl border border-amber-700 bg-amber-950 p-3 text-sm text-amber-100"><input type="checkbox" checked={reviewedWarnings} onChange={(event)=>setReviewedWarnings(event.target.checked)} className="accent-emerald-500"/>I compared the private original with this saved public preview, corrected extraction warnings/missing rows, and approve replacing the public list.</label>{previewActiveVersion!==list.data?.activeVersion&&<p className="text-sm text-amber-200">Active prices changed during review. Preview again before publishing.</p>}<Button disabled={busy||dirty||!reviewedWarnings||previewActiveVersion!==list.data?.activeVersion} onClick={()=>{if(window.confirm('Publish this reviewed snapshot to logged-out visitors now?'))void run(async()=>{await priceSheetService.publish(draft.id,draft.revision,previewActiveVersion);await list.refetch();await queryClient.invalidateQueries({queryKey:['published-parts-prices']});setPreview(false);setReviewedWarnings(false);toast.success('Parts-price snapshot published; scrap rates were not changed');});}} className="h-12 rounded-xl bg-emerald-600 px-6 font-bold text-white hover:bg-emerald-500">Explicitly publish prices</Button></div>}
    </div>}
  </section>;
}
