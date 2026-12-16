import { snapshotContentType } from "./cameraSnapshots";
import { readGo2rtcBaseUrl, readGo2rtcLiveConfig } from "./go2rtcConfig";

const MAX_BYTES = 8 * 1024 * 1024;

export interface Go2rtcFrame {
  bytes: Buffer;
  contentType: "image/jpeg" | "image/png";
  capturedAt: string;
}

type BridgeEnv = { url?: string; streams?: string };

/**
 * One current frame from the go2rtc bridge. This does not use the Alarm.com login.
 * `src` must be one of the configured live streams.
 */
export async function acquireGo2rtcFrame(
  src: string,
  requestSignal?: AbortSignal,
  timeoutMs = 15_000,
  env?: BridgeEnv,
): Promise<Go2rtcFrame> {
  const config = readGo2rtcLiveConfig(env);
  const base = readGo2rtcBaseUrl(env);
  if (!base || !config.enabled) throw new Error("The live Alarm.com camera bridge is not configured.");
  const stream = config.streams.find((item) => item.src === src);
  if (!stream) throw new Error("That live Alarm.com camera is not available.");
  const url = new URL("/api/frame.jpeg", `${base}/`);
  url.searchParams.set("src", stream.src);
  const signal = requestSignal ? AbortSignal.any([requestSignal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "image/jpeg,image/png" },
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new Error(timedOut ? `The ${stream.name} camera did not answer in time.` : `The ${stream.name} camera could not be reached.`);
  }
  if (!response.ok) throw new Error(`The ${stream.name} camera did not take a picture (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`The ${stream.name} frame was too large to store.`);
  try {
    return { bytes, contentType: snapshotContentType(bytes), capturedAt: new Date().toISOString() };
  } catch {
    throw new Error(`The ${stream.name} camera did not return a picture.`);
  }
}
