import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, ExternalLink, FileText, Image as ImageIcon, Link2, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Navbar } from "@/components/layout/Navbar";
import { NetworkPrintButton } from "@/components/settings/NetworkPrintButton";
import { MarkdownView } from "@/components/learn/MarkdownView";
import { LEARN_CATEGORIES } from "@/components/learn/categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { AssignedTraining } from "@/components/learn/AssignedTraining";
import { learnService, type LearnDraft, type LearnKind, type LearnResource } from "@/services/learnService";

function canManage(role?: string) {
  return role === "admin" || role === "yard_manager";
}

function kindLabel(resource: LearnResource) {
  if (resource.kind === "guide") return "Guide";
  if (resource.kind === "link") return "Link";
  return resource.contentType === "application/pdf" ? "PDF" : "Photo";
}

const emptyDraft: LearnDraft = { title: "", category: LEARN_CATEGORIES[0], kind: "guide", summary: "", bodyMarkdown: "", externalUrl: "", file: null };

export default function LearnPage() {
  const { resourceId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const manage = canManage(user?.role);
  const queryClient = useQueryClient();
  const resources = useQuery({ queryKey: ["learn-resources"], queryFn: () => learnService.list() });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<LearnResource | null | "new">(null);
  const [confirmDelete, setConfirmDelete] = useState<LearnResource | null>(null);

  const list = resources.data?.resources ?? [];
  const selected = resourceId ? list.find((item) => item.id === resourceId) : undefined;
  const query = search.trim().toLowerCase();
  const visible = useMemo(() => (resources.data?.resources ?? []).filter((item) => {
    if (!query) return true;
    return [item.title, item.summary, item.category, item.bodyMarkdown ?? "", item.fileName ?? "", item.externalUrl ?? ""].join("\n").toLowerCase().includes(query);
  }), [resources.data, query]);

  const remove = useMutation({
    mutationFn: (id: string) => learnService.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["learn-resources"] });
      setConfirmDelete(null);
      toast.success("Removed from Learn");
      if (resourceId) navigate("/learn");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {resourceId ? (
          <ResourceDetail
            resource={selected}
            loading={resources.isPending}
            missing={!resources.isPending && !selected}
            manage={manage}
            onEdit={() => selected && setEditing(selected)}
            onDelete={() => selected && setConfirmDelete(selected)}
          />
        ) : (
          <>
            <header className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <BookOpen className="h-6 w-6 text-emerald-400" />
                  <h1 className="text-2xl font-bold tracking-tight text-white">Learn</h1>
                </div>
                <p className="mt-1 text-sm text-slate-400">Guides, cheat sheets, and safety notes for the yard.</p>
              </div>
              {manage && <Button onClick={() => setEditing("new")} className="h-11 rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500"><Plus className="mr-2 h-4 w-4" />Add resource</Button>}
            </header>
            <AssignedTraining />
            <label className="relative mt-4 block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search guides" aria-label="Search guides" className="h-12 rounded-xl border-slate-700 bg-slate-900 pl-11 text-base text-white placeholder:text-slate-500" />
            </label>
            {!manage && <p className="mt-3 text-sm text-slate-400">Need something added? Ask a yard manager or administrator.</p>}
            {resources.isPending && <p className="mt-6 text-sm text-slate-300">Loading guides…</p>}
            {resources.isError && <p role="alert" className="mt-6 text-sm text-amber-200">Could not load Learn. <button className="underline" onClick={() => void resources.refetch()}>Try again</button></p>}
            {resources.data && query && visible.length === 0 && <p className="mt-6 text-sm text-slate-300">Nothing matches that search.</p>}
            <div className="mt-6 space-y-8">
              {LEARN_CATEGORIES.map((category) => {
                const items = visible.filter((item) => item.category === category);
                if (query && items.length === 0) return null;
                return (
                  <section key={category} aria-label={category}>
                    <h2 className="text-lg font-black text-white">{category}</h2>
                    {items.length === 0 ? (
                      <p className="mt-2 rounded-xl border border-dashed border-slate-700 bg-slate-900/60 p-4 text-sm text-slate-400">Nothing in this category yet. A manager can add a guide, a PDF, or a link.</p>
                    ) : (
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {items.map((item) => (
                          <Link key={item.id} to={`/learn/${item.id}`} className="flex min-h-28 flex-col rounded-2xl border border-slate-800 bg-slate-900 p-4 transition hover:border-emerald-600 hover:bg-slate-800">
                            <div className="flex items-start justify-between gap-3">
                              <h3 className="font-bold text-white">{item.title}</h3>
                              <Badge className="shrink-0 bg-emerald-950 text-emerald-300">{kindLabel(item)}</Badge>
                            </div>
                            {item.summary && <p className="mt-2 text-sm leading-relaxed text-slate-300">{item.summary}</p>}
                          </Link>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </main>
      {editing && (
        <ResourceDialog
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await queryClient.invalidateQueries({ queryKey: ["learn-resources"] });
          }}
        />
      )}
      <Dialog open={!!confirmDelete} onOpenChange={(open) => { if (!open) setConfirmDelete(null); }}>
        <DialogContent className="rounded-2xl border-slate-700 bg-slate-950 text-white">
          <DialogHeader>
            <DialogTitle>Remove this from Learn?</DialogTitle>
            <DialogDescription className="text-slate-300">{confirmDelete?.title} will be deleted for everyone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)} className="border-slate-600 text-slate-100">Cancel</Button>
            <Button disabled={remove.isPending} onClick={() => confirmDelete && remove.mutate(confirmDelete.id)} className="bg-rose-700 text-white hover:bg-rose-600">Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ResourceDetail({ resource, loading, missing, manage, onEdit, onDelete }: {
  resource?: LearnResource;
  loading: boolean;
  missing: boolean;
  manage: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  if (loading) return <p className="text-sm text-slate-300">Opening…</p>;
  if (missing || !resource) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h1 className="text-xl font-black">That guide is not on Learn</h1>
        <Button asChild className="mt-4 bg-emerald-600 text-white"><Link to="/learn">All guides</Link></Button>
      </div>
    );
  }
  const fileUrl = learnService.fileUrl(resource.id);
  const printable = resource.kind === "guide" || (resource.kind === "file" && resource.contentType !== "application/pdf");
  return (
    <article>
      <div className="learn-no-print mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="outline" className="h-11 border-slate-700 bg-slate-900 text-slate-100"><Link to="/learn">All guides</Link></Button>
        {printable && <Button onClick={() => window.print()} className="h-11 bg-slate-800 text-white hover:bg-slate-700"><Printer className="mr-2 h-4 w-4" />Print</Button>}
        {printable && <NetworkPrintButton kind="standard" rootSelector=".learn-print-sheet" documentName={resource.title} />}
        {resource.kind === "file" && resource.contentType === "application/pdf" && (
          <Button asChild className="h-11 bg-emerald-600 text-white hover:bg-emerald-500"><a href={fileUrl} target="_blank" rel="noreferrer">Open PDF</a></Button>
        )}
        {resource.kind === "link" && resource.externalUrl && (
          <Button asChild className="h-11 bg-emerald-600 text-white hover:bg-emerald-500"><a href={resource.externalUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Open link</a></Button>
        )}
        {manage && <Button onClick={onEdit} variant="outline" className="h-11 border-slate-700 text-slate-100"><Pencil className="mr-2 h-4 w-4" />Edit</Button>}
        {manage && <Button onClick={onDelete} variant="outline" className="h-11 border-rose-800 text-rose-200"><Trash2 className="mr-2 h-4 w-4" />Delete</Button>}
      </div>
      <div className="learn-print-sheet rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">{resource.category}</p>
        <h1 className="mt-2 text-3xl font-black text-white">{resource.title}</h1>
        {resource.summary && <p className="mt-3 text-base text-slate-300">{resource.summary}</p>}
        {resource.kind === "guide" && resource.bodyMarkdown && <div className="mt-6"><MarkdownView source={resource.bodyMarkdown} /></div>}
        {resource.kind === "file" && resource.contentType === "application/pdf" && (
          <iframe title={resource.title} src={fileUrl} className="mt-6 h-[70vh] w-full rounded-xl border border-slate-700 bg-white" />
        )}
        {resource.kind === "file" && resource.contentType !== "application/pdf" && (
          <img src={fileUrl} alt={resource.title} className="mt-6 max-h-[70vh] w-full rounded-xl object-contain" />
        )}
        {resource.kind === "link" && resource.externalUrl && <p className="mt-6 break-all text-sm text-slate-300">{resource.externalUrl}</p>}
      </div>
    </article>
  );
}

function ResourceDialog({ initial, onClose, onSaved }: { initial: LearnResource | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState<LearnDraft>(initial ? {
    title: initial.title,
    category: initial.category,
    kind: initial.kind,
    summary: initial.summary,
    bodyMarkdown: initial.bodyMarkdown ?? "",
    externalUrl: initial.externalUrl ?? "",
    file: null,
  } : emptyDraft);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => initial ? learnService.update(initial.id, draft) : learnService.create(draft),
    onSuccess: async () => { toast.success(initial ? "Saved" : "Added to Learn"); await onSaved(); },
    onError: (reason: Error) => setError(reason.message),
  });
  const setKind = (kind: LearnKind) => setDraft({ ...draft, kind });
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-slate-700 bg-slate-950 text-white sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit resource" : "Add resource"}</DialogTitle>
          <DialogDescription className="text-slate-300">Employees can read it. Only a yard manager or administrator can change it.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="learn-title">Title</Label>
            <Input id="learn-title" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} className="mt-1 h-11 border-slate-700 bg-slate-900 text-base text-white" />
          </div>
          <div>
            <Label htmlFor="learn-category">Category</Label>
            <select id="learn-category" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} className="mt-1 h-11 w-full rounded-md border border-slate-700 bg-slate-900 px-3 text-base text-white">
              {LEARN_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {([["guide", "Written guide", FileText], ["file", "PDF or image", ImageIcon], ["link", "Link", Link2]] as const).map(([kind, label, Icon]) => (
              <button key={kind} type="button" onClick={() => setKind(kind)} className={`min-h-11 rounded-xl border px-2 text-xs font-bold ${draft.kind === kind ? "border-emerald-500 bg-emerald-950 text-white" : "border-slate-700 text-slate-300"}`}>
                <Icon className="mx-auto mb-1 h-4 w-4" />{label}
              </button>
            ))}
          </div>
          <div>
            <Label htmlFor="learn-summary">Short description</Label>
            <Input id="learn-summary" value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} className="mt-1 h-11 border-slate-700 bg-slate-900 text-base text-white" />
          </div>
          {draft.kind === "guide" && (
            <div>
              <Label htmlFor="learn-body">Guide</Label>
              <Textarea id="learn-body" value={draft.bodyMarkdown} onChange={(event) => setDraft({ ...draft, bodyMarkdown: event.target.value })} className="mt-1 min-h-48 border-slate-700 bg-slate-900 text-base text-white" />
              <p className="mt-1 text-xs text-slate-400">Blank line between paragraphs. Start a line with - for a step. Button names can go in **double asterisks**.</p>
            </div>
          )}
          {draft.kind === "link" && (
            <div>
              <Label htmlFor="learn-url">Link</Label>
              <Input id="learn-url" value={draft.externalUrl} onChange={(event) => setDraft({ ...draft, externalUrl: event.target.value })} placeholder="https://" className="mt-1 h-11 border-slate-700 bg-slate-900 text-base text-white" />
            </div>
          )}
          {draft.kind === "file" && (
            <div>
              <Label htmlFor="learn-file">{initial?.fileName ? `Replace ${initial.fileName}` : "PDF or image"}</Label>
              <Input id="learn-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/gif,.pdf,.jpg,.jpeg,.png,.webp,.gif" onChange={(event) => setDraft({ ...draft, file: event.target.files?.[0] ?? null })} className="mt-1 h-11 border-slate-700 bg-slate-900 text-sm text-white" />
            </div>
          )}
          {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending} className="border-slate-600 text-slate-100">Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending} className="bg-emerald-600 text-white hover:bg-emerald-500">{save.isPending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
