import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { workforceService } from "@/services/workforceService";

export function AssignedTraining() {
  const queryClient = useQueryClient();
  const assigned = useQuery({ queryKey: ["my-training"], queryFn: () => workforceService.myTraining(), retry: false });
  const complete = useMutation({
    mutationFn: (id: string) => workforceService.completeTraining(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["my-training"] });
      toast.success("Marked complete");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const items = assigned.data?.assignments ?? [];

  return (
    <section className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-4" aria-label="Assigned to me">
      <h2 className="text-lg font-black text-white">Assigned to me</h2>
      {assigned.isPending && <p className="mt-2 text-sm text-slate-400">Loading your assignments…</p>}
      {assigned.isError && <p className="mt-2 text-sm text-amber-200">Could not load assignments.</p>}
      {assigned.data && items.length === 0 && <p className="mt-2 text-sm text-slate-400">Nothing is assigned to you right now.</p>}
      <div className="mt-3 space-y-2">
        {items.map((item) => (
          <div key={item.id} className="flex flex-col gap-3 rounded-xl bg-slate-950 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {item.resourceId ? <Link to={`/learn/${item.resourceId}`} className="font-bold text-white hover:text-emerald-300">{item.resourceTitle}</Link> : <p className="font-bold text-white">{item.resourceTitle}</p>}
              <p className="text-xs text-slate-400">{item.signedOffAt ? "Signed off" : item.completedAt ? "Completed, waiting for sign-off" : "Assigned"}</p>
            </div>
            {!item.completedAt && (
              <Button disabled={complete.isPending} onClick={() => complete.mutate(item.id)} className="bg-emerald-600 text-white hover:bg-emerald-500">
                <CheckCircle2 className="mr-2 h-4 w-4" />Mark complete
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
