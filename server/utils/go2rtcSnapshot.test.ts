import { afterEach, describe, expect, it, vi } from "vitest";
import { acquireGo2rtcFrame } from "./go2rtcSnapshot";

const env = {
  url: "http://go2rtc:1984",
  streams: "A-Front=a-front, B-Front Left=b-front-left, C-Front Right=c-front-right, D-Left Side=d-left-side, E-Right Side=e-right-side, F-Back=f-back, H-Shed=h-shed, I-Lobby=i-lobby, J-Warehouse=j-warehouse, L-Tire Shed=l-tire-shed",
};

const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(60, 0x11),
  Buffer.from([0xff, 0xda]),
  Buffer.from([0xff, 0xd9]),
]);

afterEach(() => vi.unstubAllGlobals());

describe("go2rtc frame grab", () => {
  it("reads the current frame from the bridge and does not call Alarm.com", async () => {
    const fetchMock = vi.fn(async (url: URL) => {
      expect(String(url)).toBe("http://go2rtc:1984/api/frame.jpeg?src=h-shed");
      expect(String(url)).not.toContain("alarm.com");
      return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const frame = await acquireGo2rtcFrame("h-shed", undefined, 1000, env);
    expect(frame.contentType).toBe("image/jpeg");
    expect(frame.bytes.equals(jpeg)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("says when the bridge answers with something that is not a picture", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>offline</html>", { status: 200, headers: { "Content-Type": "text/html" } })));
    await expect(acquireGo2rtcFrame("h-shed", undefined, 1000, env)).rejects.toThrow("The H-Shed camera did not return a picture.");
  });

  it("does not fetch a camera that is not one of the live streams", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(acquireGo2rtcFrame("not-a-camera", undefined, 1000, env)).rejects.toThrow("That live Alarm.com camera is not available.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not fetch when the bridge is not configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(acquireGo2rtcFrame("h-shed", undefined, 1000, {})).rejects.toThrow("The live Alarm.com camera bridge is not configured.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
