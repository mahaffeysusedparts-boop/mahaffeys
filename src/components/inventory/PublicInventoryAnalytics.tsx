import { useEffect } from "react";
import {
  PUBLIC_INVENTORY_MEASUREMENT_ID,
  publicInventoryPageLocation,
  publicInventoryPagePath,
  publicInventoryPageTitle,
} from "@/utils/publicInventoryAnalytics";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const SCRIPT_ID = "mahaffeys-public-inventory-ga";
const DISABLE_KEY = `ga-disable-${PUBLIC_INVENTORY_MEASUREMENT_ID}`;

function setInventoryTrackingEnabled(enabled: boolean) {
  (window as unknown as Record<string, boolean>)[DISABLE_KEY] = !enabled;
}

function ensureGtag() {
  if (typeof window === "undefined") return;
  setInventoryTrackingEnabled(true);
  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }
  if (!document.getElementById(SCRIPT_ID)) {
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${PUBLIC_INVENTORY_MEASUREMENT_ID}`;
    document.head.appendChild(script);
  }
  window.gtag("js", new Date());
  window.gtag("config", PUBLIC_INVENTORY_MEASUREMENT_ID, { send_page_view: false });
}

export function PublicInventoryAnalytics({
  pathname,
  vehicle,
}: {
  pathname: string;
  vehicle?: { year?: number; make?: string; model?: string } | null;
}) {
  useEffect(() => {
    ensureGtag();
    const pagePath = publicInventoryPagePath(pathname);
    const pageTitle = publicInventoryPageTitle(vehicle);
    window.gtag?.("event", "page_view", {
      page_path: pagePath,
      page_title: pageTitle,
      page_location: publicInventoryPageLocation(window.location.origin, pathname),
    });
    return () => setInventoryTrackingEnabled(false);
  }, [pathname, vehicle]);

  return null;
}
