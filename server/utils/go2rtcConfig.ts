/**
 * Optional local live video. Empty until go2rtc is running on the private
 * Docker network and both settings are present. The browser never receives
 * the go2rtc address; it only hears whether playback is on and which stream
 * names to request through nginx.
 */

export interface Go2rtcStream {
  id: string;
  name: string;
  src: string;
}

export interface Go2rtcLiveConfig {
  enabled: boolean;
  streams: Go2rtcStream[];
}

const STREAM_NAME = /^[\w .,'()-]{1,80}$/;

function privateHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** `Front Door=front_door, Scale=scale` or a bare stream id. */
export function parseGo2rtcStreams(raw: string | undefined): Go2rtcStream[] {
  if (!raw?.trim()) return [];
  const streams: Go2rtcStream[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const piece = part.trim();
    if (!piece) continue;
    const splitAt = piece.indexOf("=");
    const name = (splitAt === -1 ? piece : piece.slice(0, splitAt)).trim();
    const src = (splitAt === -1 ? piece : piece.slice(splitAt + 1)).trim();
    if (!STREAM_NAME.test(name) || !STREAM_NAME.test(src) || seen.has(src)) continue;
    seen.add(src);
    streams.push({ id: src, name, src });
  }
  return streams;
}

export function readGo2rtcLiveConfig(
  env: { url?: string; streams?: string } = {
    url: process.env.NITRO_GO2RTC_URL,
    streams: process.env.NITRO_GO2RTC_STREAMS,
  },
): Go2rtcLiveConfig {
  const url = env.url?.trim() ?? "";
  const streams = parseGo2rtcStreams(env.streams);
  if (!url || !privateHttpUrl(url) || streams.length === 0) return { enabled: false, streams: [] };
  return { enabled: true, streams };
}

/** Private bridge address for server-side frame grabs. Never send this to the browser. */
export function readGo2rtcBaseUrl(
  env: { url?: string } = { url: process.env.NITRO_GO2RTC_URL },
): string | null {
  const url = env.url?.trim() ?? "";
  if (!privateHttpUrl(url)) return null;
  return url.replace(/\/+$/, "");
}
