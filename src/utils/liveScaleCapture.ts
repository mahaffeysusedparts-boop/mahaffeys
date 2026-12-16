import type { ScaleStatus } from "@/types/scrap";
import { toPounds } from "@/utils/scaleOffsets";

/**
 * Pounds to store from the live indicator.
 * Gross and tare are both the weight on the scale right now. The tare box is
 * the empty truck, not a tare saved earlier on this screen, and not the net.
 * Returns null when the reading is missing, stale, unstable, or disconnected.
 */
export function liveScaleCapturePounds(status: Pick<ScaleStatus, "connected" | "stale" | "isStable" | "unit" | "grossWeight">): number | null {
  if (!status.connected || status.stale || !status.isStable) return null;
  if (!Number.isFinite(status.grossWeight) || status.grossWeight < 0) return null;
  const pounds = toPounds(status.grossWeight, status.unit);
  if (!Number.isFinite(pounds) || pounds < 0) return null;
  return Math.round(pounds * 10) / 10;
}
