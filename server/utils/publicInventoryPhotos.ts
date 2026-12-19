import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isIP } from "node:net";
import type { PullYardVehicle } from "../../src/types/scrap";
import { query } from "./db";
import { loadMergedInventory } from "./inventoryState";

export type PublicPhotoSize = "thumb" | "detail";

const PHOTO_SIZES: Record<PublicPhotoSize, number> = { thumb: 640, detail: 1280 };
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 240;
const MAX_CACHE_BYTES = 48 * 1024 * 1024;
const MAX_FFMPEG_JOBS = 2;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UPLOAD_PATH = /^\/api\/uploads\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

const FFMPEG_BIN: string = process.env.NODE_ENV === "production"
  ? "ffmpeg"
  : createRequire(import.meta.url)("ffmpeg-static") || "ffmpeg";

interface PhotoIndex {
  loadedAt: number;
  photos: Map<string, string>;
}

interface CachedPhoto {
  bytes: Buffer;
  contentType: string;
  etag: string;
}

interface MediaRow {
  content_type: string;
  content: Buffer | Uint8Array | string;
}

let photoIndex: PhotoIndex | null = null;
const rendered = new Map<string, CachedPhoto>();
let renderedBytes = 0;
let activeFfmpeg = 0;
const ffmpegWaiters: Array<() => void> = [];

export function publicInventoryPhotoPath(vehicleId: string, size: PublicPhotoSize, version?: string) {
  const params = new URLSearchParams({ size });
  if (version) params.set("v", version);
  return `/api/public/inventory-photo/${encodeURIComponent(vehicleId)}?${params.toString()}`;
}

export function publicPhotoVersion(photoUrl: string) {
  return createHash("sha1").update(photoUrl).digest("hex").slice(0, 12);
}

export function rewritePublicInventoryPhoto(vehicle: Pick<PullYardVehicle, "id" | "photoUrl">, size: PublicPhotoSize = "thumb") {
  const photoUrl = vehicle.photoUrl?.trim();
  if (!photoUrl) return undefined;
  return publicInventoryPhotoPath(vehicle.id, size, publicPhotoVersion(photoUrl));
}

export function parsePublicPhotoSize(value: string | undefined): PublicPhotoSize {
  return value === "detail" ? "detail" : "thumb";
}

export function isBlockedAddress(address: string) {
  const ip = address.toLowerCase();
  if (ip === "::1" || ip === "0.0.0.0") return true;
  if (ip.startsWith("127.") || ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("169.254.")) return true;
  if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:")) return true;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedAddress(mapped[1]);
  const octets = ip.split(".").map(Number);
  if (octets.length === 4 && octets.every((part) => Number.isInteger(part))) {
    return octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31;
  }
  return false;
}

export function decodeImageDataUrl(photoUrl: string): { bytes: Buffer; contentType: string } | null {
  const match = photoUrl.match(/^data:(image\/[a-z0-9.+-]+)(;charset=[^;,]+)?(;base64)?,(.*)$/i);
  if (!match) return null;
  const contentType = match[1].toLowerCase();
  const payload = match[4] || "";
  try {
    const bytes = match[3]
      ? Buffer.from(payload.replace(/\s+/g, ""), "base64")
      : Buffer.from(decodeURIComponent(payload), "utf8");
    if (!bytes.length || bytes.length > MAX_SOURCE_BYTES) return null;
    return { bytes, contentType };
  } catch {
    return null;
  }
}

export function mediaBytes(content: Buffer | Uint8Array | string): Buffer {
  if (typeof content === "string") {
    const hex = content.startsWith("\\x") ? content.slice(2) : content;
    if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) return Buffer.from(hex, "hex");
    return Buffer.from(content);
  }
  return Buffer.isBuffer(content) ? content : Buffer.from(content);
}

async function loadPhotoIndex() {
  if (photoIndex && Date.now() - photoIndex.loadedAt < CACHE_TTL_MS) return photoIndex.photos;
  const { vehicles } = await loadMergedInventory();
  const photos = new Map<string, string>();
  for (const vehicle of vehicles) {
    const photoUrl = vehicle.photoUrl?.trim();
    if (photoUrl) photos.set(vehicle.id, photoUrl);
  }
  photoIndex = { loadedAt: Date.now(), photos };
  return photos;
}

function remember(key: string, photo: CachedPhoto) {
  const existing = rendered.get(key);
  if (existing) {
    renderedBytes -= existing.bytes.length;
    rendered.delete(key);
  }
  rendered.set(key, photo);
  renderedBytes += photo.bytes.length;
  while (rendered.size > MAX_CACHE_ENTRIES || renderedBytes > MAX_CACHE_BYTES) {
    const oldest = rendered.keys().next().value;
    if (!oldest) break;
    const stale = rendered.get(oldest);
    rendered.delete(oldest);
    if (stale) renderedBytes -= stale.bytes.length;
  }
}

async function withFfmpegSlot<T>(work: () => Promise<T>): Promise<T> {
  if (activeFfmpeg >= MAX_FFMPEG_JOBS) {
    await new Promise<void>((resolve) => ffmpegWaiters.push(resolve));
  }
  activeFfmpeg += 1;
  try {
    return await work();
  } finally {
    activeFfmpeg -= 1;
    ffmpegWaiters.shift()?.();
  }
}

async function assertPublicHttpUrl(raw: string) {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Invalid photo URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Unsupported photo URL");
  if (parsed.username || parsed.password) throw new Error("Unsupported photo URL");
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("Blocked photo host");
  }
  const addresses = isIP(hostname) ? [hostname] : (await lookup(hostname, { all: true })).map((entry) => entry.address);
  if (!addresses.length || addresses.some(isBlockedAddress)) throw new Error("Blocked photo host");
  return parsed;
}

async function fetchRemoteImage(raw: string, redirects = 0): Promise<{ bytes: Buffer; contentType: string }> {
  if (redirects > 3) throw new Error("Too many photo redirects");
  const parsed = await assertPublicHttpUrl(raw);
  const response = await fetch(parsed, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "image/*,*/*;q=0.8" },
  });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) throw new Error("Photo redirect missing location");
    return fetchRemoteImage(new URL(location, parsed).toString(), redirects + 1);
  }
  if (!response.ok) throw new Error(`Photo download failed (${response.status})`);
  const contentType = (response.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase();
  const length = Number(response.headers.get("content-length") || 0);
  if (length > MAX_SOURCE_BYTES) throw new Error("Photo is too large");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_SOURCE_BYTES) throw new Error("Photo is too large");
  return { bytes, contentType };
}

async function readUpload(photoUrl: string) {
  const id = photoUrl.match(UPLOAD_PATH)?.[1];
  if (!id || !UUID_PATTERN.test(id)) return null;
  const result = await query<MediaRow>(
    "SELECT content_type, content FROM media_uploads WHERE id = $1",
    [id],
  );
  const media = result.rows[0];
  if (!media) return null;
  const bytes = mediaBytes(media.content);
  if (!bytes.length || bytes.length > MAX_SOURCE_BYTES) return null;
  return { bytes, contentType: (media.content_type || "application/octet-stream").toLowerCase() };
}

export async function loadSourcePhoto(photoUrl: string): Promise<{ bytes: Buffer; contentType: string }> {
  if (photoUrl.startsWith("data:image/")) {
    const decoded = decodeImageDataUrl(photoUrl);
    if (!decoded) throw new Error("Invalid embedded photo");
    return decoded;
  }
  if (photoUrl.startsWith("/api/uploads/")) {
    const uploaded = await readUpload(photoUrl);
    if (!uploaded) throw new Error("Upload not found");
    return uploaded;
  }
  if (/^https?:\/\//i.test(photoUrl)) return fetchRemoteImage(photoUrl);
  throw new Error("Unsupported photo URL");
}

function extensionFor(contentType: string) {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("gif")) return "gif";
  if (contentType.includes("svg")) return "svg";
  return "jpg";
}

export async function resizePhoto(bytes: Buffer, contentType: string, maxWidth: number): Promise<Buffer> {
  if (contentType.includes("svg")) return bytes;
  return withFfmpegSlot(async () => {
    const directory = await mkdtemp(join(tmpdir(), "mahaffeys-thumb-"));
    const input = join(directory, `source.${extensionFor(contentType)}`);
    const output = join(directory, "thumb.jpg");
    try {
      await writeFile(input, bytes);
      await new Promise<void>((resolve, reject) => {
        const child = spawn(FFMPEG_BIN, [
          "-hide_banner", "-loglevel", "error", "-y",
          "-i", input,
          "-vf", `scale='min(${maxWidth},iw)':-2`,
          "-frames:v", "1",
          "-q:v", "5",
          output,
        ], { stdio: ["ignore", "ignore", "pipe"] });
        let stderr = "";
        child.stderr?.on("data", (chunk) => { stderr += String(chunk); });
        child.on("error", reject);
        child.on("close", (code) => {
          if (code === 0) resolve();
          else reject(new Error(stderr.trim() || `ffmpeg exited with code ${code}`));
        });
      });
      return await readFile(output);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}

export async function renderPublicInventoryPhoto(vehicleId: string, size: PublicPhotoSize): Promise<CachedPhoto | null> {
  const photos = await loadPhotoIndex();
  const photoUrl = photos.get(vehicleId);
  if (!photoUrl) return null;
  const cacheKey = `${vehicleId}:${size}:${publicPhotoVersion(photoUrl)}`;
  const cached = rendered.get(cacheKey);
  if (cached) {
    rendered.delete(cacheKey);
    rendered.set(cacheKey, cached);
    return cached;
  }
  const source = await loadSourcePhoto(photoUrl);
  const resized = await resizePhoto(source.bytes, source.contentType, PHOTO_SIZES[size]);
  const contentType = source.contentType.includes("svg") ? "image/svg+xml" : "image/jpeg";
  const photo = {
    bytes: resized,
    contentType,
    etag: `"${createHash("sha1").update(resized).digest("hex")}"`,
  };
  remember(cacheKey, photo);
  return photo;
}

export function resetPublicInventoryPhotoCache() {
  photoIndex = null;
  rendered.clear();
  renderedBytes = 0;
}
