import { realpath, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

/**
 * Persistent converter thumbnails.
 *
 * These files are NOT stored in PostgreSQL and NOT copied into `.output`.
 * Drop `.webp`, `.png`, or `.jpg` files into the directory below, then set
 * each `mahaffeys_cat_codes` row's `imageUrl` to:
 *
 *   /api/cat-images/<filename>
 *
 * Example: file `17410-0P020.webp` → imageUrl `/api/cat-images/17410-0P020.webp`
 *
 * Directory (first match):
 * 1. `NITRO_CAT_IMAGE_DIR` when set (absolute or relative to the process cwd).
 * 2. `/var/lib/mahaffeys/vision-images/cat-images` when the Docker vision
 *    volume is mounted. That named volume (`mahaffeys-vision-images`) already
 *    survives image rebuilds. The managed deploy policy rejects extra mounts,
 *    so catalog photos live in a subdirectory of the existing volume:
 *    `docker compose exec mahaffeys mkdir -p /var/lib/mahaffeys/vision-images/cat-images`
 * 3. `<cwd>/data/cat-images` for dev and the bare-metal service (outside
 *    `.output`, gitignored). Example: `/opt/mahaffeys/data/cat-images`.
 *
 * Filenames are a single path segment: letters, numbers, `.`, `_`, and `-`,
 * ending in .webp, .png, .jpg, or .jpeg. Because responses are cached as
 * immutable for one year, replace a photo by using a new filename.
 */
export const CAT_IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable";
export const CAT_IMAGE_DOCKER_DIR = "/var/lib/mahaffeys/vision-images/cat-images";
export const CAT_IMAGE_LOCAL_DIR = "data/cat-images";

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(webp|png|jpe?g)$/i;

const CONTENT_TYPES: Record<string, string> = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export function resolveCatImageDirectory(): string {
  const override = process.env.NITRO_CAT_IMAGE_DIR?.trim();
  if (override) return resolve(override);
  if (existsSync("/var/lib/mahaffeys/vision-images")) return CAT_IMAGE_DOCKER_DIR;
  return resolve(CAT_IMAGE_LOCAL_DIR);
}

/** Accepts only a single safe filename. Rejects traversal, empty, and other types. */
export function sanitizeCatImageFilename(filename: string | undefined | null): string | null {
  if (!filename || filename.length > 180) return null;
  if (filename.includes("\0") || filename.includes("/") || filename.includes("\\") || filename.includes("..")) return null;
  if (!FILE_NAME.test(filename)) return null;
  return filename;
}

export function catImageContentType(filename: string): string {
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPES[extension] ?? "application/octet-stream";
}

export async function readCatImage(filename: string, directory = resolveCatImageDirectory()): Promise<{ bytes: Uint8Array; contentType: string; filename: string } | null> {
  const safeName = sanitizeCatImageFilename(filename);
  if (!safeName) return null;
  let root: string;
  try {
    root = await realpath(directory);
  } catch {
    return null;
  }
  const candidate = resolve(root, safeName);
  const fromRoot = relative(root, candidate);
  if (!fromRoot || fromRoot.startsWith("..") || isAbsolute(fromRoot) || fromRoot.includes(sep)) return null;
  let filePath: string;
  try {
    filePath = await realpath(candidate);
  } catch {
    return null;
  }
  const escaped = relative(root, filePath);
  if (!escaped || escaped.startsWith("..") || isAbsolute(escaped)) return null;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return null;
    const bytes = await readFile(filePath);
    return { bytes, contentType: catImageContentType(safeName), filename: safeName };
  } catch {
    return null;
  }
}
