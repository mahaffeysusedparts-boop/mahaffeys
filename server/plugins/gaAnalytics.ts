import { definePlugin } from "nitro";
import { isDatabaseConfigured } from "../utils/backups";
import { isLocalPreview } from "../utils/databaseMode";
import { flushGaQueue, gaAnalyticsEnabled, syncPeopleCounterGaDays } from "../utils/gaAnalytics";

/**
 * Sends queued yard events to GA4. Failures stay here and never enter scale,
 * intake, receipt, or people-counter requests.
 */
export default definePlugin(() => {
  if (!gaAnalyticsEnabled()) {
    console.log("[ga] disabled");
    return;
  }
  if (!isDatabaseConfigured() || isLocalPreview()) {
    console.log("[ga] configured, outbound send waits for the live yard database");
    return;
  }

  const tick = async () => {
    try {
      await syncPeopleCounterGaDays();
      await flushGaQueue();
    } catch (error) {
      console.warn("[ga] tick skipped:", error instanceof Error ? error.message : error);
    }
  };

  void tick();
  const timer = setInterval(() => { void tick(); }, 15_000);
  if (typeof timer.unref === "function") timer.unref();
});
