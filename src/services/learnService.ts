import { apiRequest } from "./apiClient";

export type LearnKind = "guide" | "file" | "link";

export interface LearnResource {
  id: string;
  title: string;
  category: string;
  kind: LearnKind;
  summary: string;
  bodyMarkdown: string | null;
  externalUrl: string | null;
  fileName: string | null;
  contentType: string | null;
  byteSize: number | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface LearnDraft {
  title: string;
  category: string;
  kind: LearnKind;
  summary: string;
  bodyMarkdown: string;
  externalUrl: string;
  file: File | null;
}

async function send(path: string, method: string, draft: LearnDraft) {
  const body = new FormData();
  body.set("title", draft.title);
  body.set("category", draft.category);
  body.set("kind", draft.kind);
  body.set("summary", draft.summary);
  body.set("bodyMarkdown", draft.bodyMarkdown);
  body.set("externalUrl", draft.externalUrl);
  if (draft.file) body.set("file", draft.file);
  const response = await fetch(path, { method, body, credentials: "include" });
  const payload = await response.json().catch(() => null) as { statusMessage?: string; message?: string } | LearnResource | null;
  if (!response.ok) {
    const message = payload && "statusMessage" in payload ? payload.statusMessage || payload.message : null;
    throw new Error(message || `Could not save (${response.status})`);
  }
  return payload as LearnResource;
}

export const learnService = {
  list: () => apiRequest<{ resources: LearnResource[] }>("/api/learn"),
  create: (draft: LearnDraft) => send("/api/learn", "POST", draft),
  update: (id: string, draft: LearnDraft) => send(`/api/learn/${id}`, "PATCH", draft),
  remove: (id: string) => apiRequest<{ deleted: boolean }>(`/api/learn/${id}`, { method: "DELETE" }),
  fileUrl: (id: string) => `/api/learn/${id}/file`,
};
