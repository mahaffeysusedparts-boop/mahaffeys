import { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import { apiRequest } from "@/services/apiClient";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface GaStatus {
  enabled: boolean;
  measurementId: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  recentFailureCount: number;
  queuedCount: number;
}

export function GoogleAnalyticsSettings() {
  const [status, setStatus] = useState<GaStatus | null>(null);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);

  const load = async () => {
    try {
      setStatus(await apiRequest<GaStatus>("/api/admin/ga/status"));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Google Analytics status could not be loaded");
    }
  };

  useEffect(() => { void load(); }, []);

  const sendTest = async () => {
    setTesting(true);
    try {
      const result = await apiRequest<{ enabled: boolean; validationMessages: unknown[]; collectStatus: number | null }>("/api/admin/ga/test", { method: "POST" });
      if (!result.enabled) toast.error("Google Analytics is not configured on this server");
      else if (result.validationMessages.length) toast.error("The test event failed Measurement Protocol validation");
      else toast.success("Test event sent to Google Analytics");
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "The test event failed");
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-sky-700 bg-slate-900 p-4 sm:p-5">
      <h3 className="flex items-center gap-3 text-lg font-bold text-white"><BarChart3 className="h-6 w-6 text-sky-300" />Google Analytics</h3>
      <p className="text-sm leading-relaxed text-slate-300">
        Yard tickets, car buys, voids, website car leads, and daily people-counter totals can be sent to the same GA4 property as the marketing website.
        Seller names, VINs, plates, and other private fields stay off Google.
      </p>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {status && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-950 p-3 text-sm text-slate-100">
            <p className="font-bold text-sky-200">Sending</p>
            <p className="mt-1">{status.enabled ? "Enabled" : "Disabled — set GA_MEASUREMENT_ID and GA_API_SECRET"}</p>
            {status.measurementId && <p className="mt-1 text-xs text-slate-400">Stream {status.measurementId}</p>}
          </div>
          <div className="rounded-xl bg-slate-950 p-3 text-sm text-slate-100">
            <p className="font-bold text-sky-200">Last successful send</p>
            <p className="mt-1">{status.lastSuccessAt ? new Date(status.lastSuccessAt).toLocaleString() : "None yet"}</p>
          </div>
          <div className="rounded-xl bg-slate-950 p-3 text-sm text-slate-100">
            <p className="font-bold text-sky-200">Recent failures</p>
            <p className="mt-1">{status.recentFailureCount}</p>
            {status.lastFailureAt && <p className="mt-1 text-xs text-slate-400">Last failure {new Date(status.lastFailureAt).toLocaleString()}</p>}
          </div>
          <div className="rounded-xl bg-slate-950 p-3 text-sm text-slate-100">
            <p className="font-bold text-sky-200">Queued events</p>
            <p className="mt-1">{status.queuedCount}</p>
          </div>
        </div>
      )}
      <Button type="button" className="h-11 rounded-xl bg-sky-600 font-bold hover:bg-sky-500" disabled={testing || !status?.enabled} onClick={() => void sendTest()}>
        {testing ? "Sending test event…" : "Send test event"}
      </Button>
    </section>
  );
}
