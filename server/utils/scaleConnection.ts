import type { ScaleConfig } from "./scaleConfig";

const PATH_PATTERN = /^\/dev\/[a-zA-Z0-9._/-]+$/;
const HOST_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,253}$/;

export type PollDecision =
  | { kind: "connect"; config: ScaleConfig; key: string }
  | { kind: "offline"; reason: string };

export function connectionKey(config: ScaleConfig): string {
  return config.type === "tcp" ? `tcp:${config.host}:${config.port}` : `serial:${config.path}:${config.baudRate}`;
}

function tcpFromUrl(value: string | undefined): Extract<ScaleConfig, { type: "tcp" }> | null {
  if (!value?.trim()) return null;
  const raw = value.trim();
  try {
    const withProtocol = /^[a-z]+:/i.test(raw) ? raw : `tcp://${raw}`;
    const url = new URL(withProtocol);
    const port = url.port ? Number(url.port) : (url.protocol === "https:" || url.protocol === "wss:" ? 443 : 80);
    if (!HOST_PATTERN.test(url.hostname) || !Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { type: "tcp", host: url.hostname, port };
  } catch {
    return null;
  }
}

/**
 * Each platform uses its own port. A scale without a port does not borrow
 * another platform's live reading. Only the one host fallback does.
 */
export function decideScalePoll(query: Record<string, string | undefined>, fallback: ScaleConfig): PollDecision {
  const connectionType = query.connectionType;
  if (connectionType === "WEB_SERIAL") {
    return { kind: "offline", reason: "This platform is read on this workstation, not from another scale." };
  }
  if (connectionType === "WEBSOCKET") {
    const tcp = tcpFromUrl(query.webSocketUrl);
    if (!tcp) return { kind: "offline", reason: "This network scale has no reachable address." };
    return { kind: "connect", config: tcp, key: connectionKey(tcp) };
  }
  if (query.portName && PATH_PATTERN.test(query.portName)) {
    const baud = Number(query.baudRate);
    const config: ScaleConfig = { type: "serial", path: query.portName, baudRate: Number.isInteger(baud) && baud > 0 ? baud : 9600 };
    return { kind: "connect", config, key: connectionKey(config) };
  }
  if (query.hostFallback === "1") return { kind: "connect", config: fallback, key: connectionKey(fallback) };
  if (query.scaleId) return { kind: "offline", reason: "This platform needs its own port. It is not using another scale's reading." };
  return { kind: "connect", config: fallback, key: connectionKey(fallback) };
}
