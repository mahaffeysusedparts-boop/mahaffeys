export const API_BASE_URL = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body != null && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    cache: init.cache ?? "no-store",
    headers,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { statusMessage?: string; message?: string } | null;
    throw new ApiError(payload?.statusMessage || payload?.message || `Server request failed (${response.status})`, response.status);
  }

  return response.json() as Promise<T>;
}
