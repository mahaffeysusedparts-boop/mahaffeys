import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseGo2rtcStreams, readGo2rtcLiveConfig } from "./go2rtcConfig";

describe("go2rtc live config", () => {
  it("stays off until a base URL and at least one stream name are set", () => {
    expect(readGo2rtcLiveConfig({})).toEqual({ enabled: false, streams: [] });
    expect(readGo2rtcLiveConfig({ url: "http://go2rtc:1984" })).toEqual({ enabled: false, streams: [] });
    expect(readGo2rtcLiveConfig({ streams: "Front Door=front" })).toEqual({ enabled: false, streams: [] });
  });

  it("parses display names and bare stream ids", () => {
    expect(parseGo2rtcStreams(" Front Door=front_door, Scale=scale , yard ")).toEqual([
      { id: "front_door", name: "Front Door", src: "front_door" },
      { id: "scale", name: "Scale", src: "scale" },
      { id: "yard", name: "yard", src: "yard" },
    ]);
  });

  it("drops duplicates and names that would change the player link", () => {
    expect(parseGo2rtcStreams("Door=front, Lobby=front, Bad=front?x, Other=../api")).toEqual([
      { id: "front", name: "Door", src: "front" },
    ]);
    expect(readGo2rtcLiveConfig({ url: "ftp://go2rtc:1984", streams: "Door=front" }).enabled).toBe(false);
  });

  it("does not start go2rtc or publish its port, and nginx checks the yard login first", () => {
    const compose = readFileSync(new URL("../../compose.yaml", import.meta.url), "utf8");
    const nginx = readFileSync(new URL("../../deploy/docker/nginx.conf", import.meta.url), "utf8");
    expect(compose).toContain("# go2rtc:");
    expect(compose).not.toMatch(/^ {2}go2rtc:/m);
    expect(compose).not.toMatch(/^\s*- ["']?1984:1984["']?/m);
    expect(nginx).toContain("auth_request /internal/auth-gate");
    expect(nginx).toContain("stream\\.html");
    expect(nginx).toContain("api/ws");
    expect(nginx).not.toContain("proxy_pass http://go2rtc:1984/;");
  });
});
