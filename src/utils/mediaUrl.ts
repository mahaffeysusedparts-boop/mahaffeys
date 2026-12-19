/** Keep upload images on this site so the session cookie is sent. */
export function sameOriginMediaUrl(url: string | undefined | null): string {
  if (!url) return "";
  try {
    const parsed = new URL(url, typeof window === "undefined" ? "http://localhost" : window.location.origin);
    if (
      parsed.pathname.startsWith("/api/uploads/")
      || parsed.pathname.startsWith("/api/cameras/")
      || parsed.pathname.startsWith("/api/cat-images/")
      || parsed.pathname.startsWith("/api/public/inventory-photo/")
    ) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return url;
  }
  return url;
}
