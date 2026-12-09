import { LEARN_CATEGORIES, type LearnCategory } from "../../src/components/learn/categories";

export { LEARN_CATEGORIES, type LearnCategory };

export type LearnKind = "guide" | "file" | "link";

export const LEARN_KINDS: LearnKind[] = ["guide", "file", "link"];

export const LEARN_FILE_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export const LEARN_MAX_FILE_BYTES = 15 * 1024 * 1024;
export const LEARN_MAX_BODY_CHARS = 80_000;

const MANAGERS = new Set(["admin", "yard_manager"]);

/** Yard managers and administrators already handle privileged yard actions. */
export function canManageLearn(role: string | null | undefined) {
  return !!role && MANAGERS.has(role);
}

export function isLearnCategory(value: string): value is LearnCategory {
  return (LEARN_CATEGORIES as readonly string[]).includes(value);
}

export interface LearnFilePayload {
  fileName: string;
  contentType: string;
  data: Buffer;
}

export interface LearnWrite {
  title: string;
  category: LearnCategory;
  kind: LearnKind;
  summary: string;
  bodyMarkdown: string | null;
  externalUrl: string | null;
  file: LearnFilePayload | null;
}

function stripNulls(value: string) {
  return value.split("\0").join("");
}

export function cleanText(value: unknown, max: number) {
  return stripNulls(String(value ?? "")).trim().slice(0, max);
}

export function safeFileName(name: string) {
  const base = name.split(/[/\\]/).pop() || "resource";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_").slice(0, 180);
  return cleaned || "resource";
}

export function detectLearnFileType(fileName: string, declaredType: string) {
  const declared = declaredType.toLowerCase().split(";")[0].trim();
  if (LEARN_FILE_TYPES.has(declared)) return declared;
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return null;
}

export function fileBytesMatchType(contentType: string, data: Buffer) {
  if (data.length < 12) return false;
  if (contentType === "application/pdf") return data.subarray(0, 5).toString("ascii") === "%PDF-";
  if (contentType === "image/png") return data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
  if (contentType === "image/jpeg") return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (contentType === "image/gif") return data.subarray(0, 3).toString("ascii") === "GIF";
  if (contentType === "image/webp") return data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP";
  return false;
}

export function normalizeExternalUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return null;
  let url: URL;
  try { url = new URL(trimmed); } catch { return null; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  return url.toString();
}

export function validateLearnWrite(input: {
  title: unknown;
  category: unknown;
  kind: unknown;
  summary: unknown;
  bodyMarkdown: unknown;
  externalUrl: unknown;
  file: LearnFilePayload | null;
  /** When editing a file, the previous file can stay if no new one was chosen. */
  keepExistingFile?: boolean;
}): { ok: true; value: LearnWrite } | { ok: false; error: string } {
  const title = cleanText(input.title, 160);
  const summary = cleanText(input.summary, 400);
  const category = cleanText(input.category, 80);
  const kind = cleanText(input.kind, 20);
  if (!title) return { ok: false, error: "Add a title." };
  if (!isLearnCategory(category)) return { ok: false, error: "Choose one of the Learn categories." };
  if (!LEARN_KINDS.includes(kind as LearnKind)) return { ok: false, error: "Choose a guide, a file, or a link." };

  if (kind === "guide") {
    const body = stripNulls(String(input.bodyMarkdown ?? "")).trim();
    if (!body) return { ok: false, error: "Write the guide, or switch the type." };
    if (body.length > LEARN_MAX_BODY_CHARS) return { ok: false, error: "That guide is too long to save." };
    return { ok: true, value: { title, category, kind, summary, bodyMarkdown: body, externalUrl: null, file: null } };
  }

  if (kind === "link") {
    const externalUrl = normalizeExternalUrl(cleanText(input.externalUrl, 2000));
    if (!externalUrl) return { ok: false, error: "Enter a full http or https link." };
    return { ok: true, value: { title, category, kind, summary, bodyMarkdown: null, externalUrl, file: null } };
  }

  if (!input.file) {
    if (input.keepExistingFile) {
      return { ok: true, value: { title, category, kind: "file", summary, bodyMarkdown: null, externalUrl: null, file: null } };
    }
    return { ok: false, error: "Choose a PDF or an image." };
  }
  if (input.file.data.length === 0) return { ok: false, error: "That file is empty." };
  if (input.file.data.length > LEARN_MAX_FILE_BYTES) return { ok: false, error: "Files must be 15 MB or smaller." };
  const fileName = safeFileName(input.file.fileName);
  const contentType = detectLearnFileType(fileName, input.file.contentType);
  if (!contentType) return { ok: false, error: "Use a PDF, JPEG, PNG, WebP, or GIF file." };
  if (!fileBytesMatchType(contentType, input.file.data)) return { ok: false, error: "That file does not match its type. Upload the original PDF or image." };
  return {
    ok: true,
    value: {
      title, category, kind: "file", summary, bodyMarkdown: null, externalUrl: null,
      file: { fileName, contentType, data: input.file.data },
    },
  };
}
