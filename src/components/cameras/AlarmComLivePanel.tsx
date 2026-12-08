import { useEffect, useState } from "react";
import { ExternalLink, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/services/apiClient";
import { isAppleTouchDevice, openAlarmComLiveView } from "@/utils/alarmComLiveView";

interface LiveStream {
  id: string;
  name: string;
  src: string;
}

interface LiveConfig {
  enabled?: boolean;
  streams?: LiveStream[];
}

function readLiveConfig(value: LiveConfig | null): LiveStream[] {
  if (!value || value.enabled !== true || !Array.isArray(value.streams)) return [];
  return value.streams.filter((stream) => stream && typeof stream.src === "string" && typeof stream.name === "string");
}

function openLiveView() {
  const appleTouch = isAppleTouchDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  openAlarmComLiveView({
    appleTouch,
    openWebTab: (url) => window.open(url, "_blank", "noopener,noreferrer"),
    openSameTab: (url) => {
      if (url.startsWith("alarmcom:")) {
        // A hidden frame tries the app without navigating this page away.
        // If the app is missing, the page stays visible and the fallback can run.
        const frame = document.createElement("iframe");
        frame.setAttribute("aria-hidden", "true");
        frame.hidden = true;
        frame.src = url;
        document.body.appendChild(frame);
        window.setTimeout(() => frame.remove(), 2500);
        return;
      }
      window.location.assign(url);
    },
    scheduleFallback: (openWebsite) => {
      window.setTimeout(() => {
        if (document.visibilityState === "visible") openWebsite();
      }, 1500);
    },
  });
}

function showStreamFullscreen(frame: HTMLElement) {
  if (document.fullscreenElement === frame) {
    void document.exitFullscreen();
    return;
  }
  const request = frame.requestFullscreen?.();
  void request?.catch(() => undefined);
}

export function AlarmComLivePanel() {
  const [streams, setStreams] = useState<LiveStream[] | null>(null);
  const appleTouch = typeof navigator !== "undefined" && isAppleTouchDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);

  useEffect(() => {
    let cancelled = false;
    apiRequest<LiveConfig>("/api/cameras/live")
      .then((config) => {
        if (!cancelled) setStreams(readLiveConfig(config));
      })
      .catch(() => {
        if (!cancelled) setStreams([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const ready = streams !== null && streams.length > 0;

  return (
    <section aria-label="Alarm.com live view" className="rounded-2xl border border-sky-500/40 bg-slate-900 p-5 shadow-xl space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-white">Alarm.com live view</h2>
          <p className="text-sm text-slate-300 max-w-2xl">
            {appleTouch
              ? "Opens the Alarm.com app on this iPhone or iPad. If the app is not installed, the Alarm.com website opens instead."
              : "Opens the Alarm.com website in a new tab."}
          </p>
        </div>
        <Button
          type="button"
          onClick={openLiveView}
          className="h-12 w-full shrink-0 gap-2 bg-sky-500 px-5 text-base font-bold text-slate-950 hover:bg-sky-400 lg:w-auto"
        >
          <ExternalLink className="h-5 w-5" />
          Open Alarm.com live view
        </Button>
      </div>

      {streams === null ? (
        <p className="text-sm text-slate-400">Checking in-app live video…</p>
      ) : ready ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-300">Tap a picture for full screen. These streams stay on the office network and require a yard login.</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {streams.map((stream) => (
              <div key={stream.id} className="overflow-hidden rounded-xl border border-slate-800 bg-black">
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`Show ${stream.name} full screen`}
                  className="relative aspect-video cursor-pointer"
                  onClick={(event) => showStreamFullscreen(event.currentTarget)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      showStreamFullscreen(event.currentTarget);
                    }
                  }}
                >
                  <iframe
                    title={`${stream.name} live`}
                    src={`/go2rtc/stream.html?src=${encodeURIComponent(stream.src)}&mode=webrtc,mse`}
                    className="pointer-events-none absolute inset-0 h-full w-full border-0"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <p className="flex items-center gap-2 bg-slate-950 px-3 py-2 text-sm font-semibold text-white">
                  <Video className="h-4 w-4 text-sky-400" />
                  {stream.name}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-slate-300">
          In-app live video is not set up yet. Use the button above to watch the cameras in Alarm.com. Snapshot pictures further down this page still refresh for the scale and compliance photos.
        </p>
      )}
    </section>
  );
}
