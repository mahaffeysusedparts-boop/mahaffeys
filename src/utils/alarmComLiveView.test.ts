import { describe, expect, it, vi } from "vitest";
import { ALARM_COM_APP_URL, ALARM_COM_WEB_URL, isAppleTouchDevice, openAlarmComLiveView } from "./alarmComLiveView";

describe("Alarm.com live view target", () => {
  it("treats iPhone, iPod, and iPad user agents as the app path", () => {
    expect(isAppleTouchDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(true);
    expect(isAppleTouchDevice("Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)")).toBe(true);
    expect(isAppleTouchDevice("Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)")).toBe(true);
  });

  it("treats an iPad that identifies as a Mac as the app path", () => {
    expect(isAppleTouchDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5)).toBe(true);
  });

  it("keeps a desktop browser on the website", () => {
    expect(isAppleTouchDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Win32", 0)).toBe(false);
    expect(isAppleTouchDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0)).toBe(false);
  });

  it("opens a new tab on the office PC", () => {
    const openWebTab = vi.fn();
    const openSameTab = vi.fn();
    const scheduleFallback = vi.fn();
    openAlarmComLiveView({ appleTouch: false, openWebTab, openSameTab, scheduleFallback });
    expect(openWebTab).toHaveBeenCalledWith(ALARM_COM_WEB_URL);
    expect(openSameTab).not.toHaveBeenCalled();
    expect(scheduleFallback).not.toHaveBeenCalled();
  });

  it("tries the iOS app and schedules the website fallback", () => {
    const openWebTab = vi.fn();
    const openSameTab = vi.fn();
    const scheduleFallback = vi.fn();
    openAlarmComLiveView({ appleTouch: true, openWebTab, openSameTab, scheduleFallback });
    expect(openWebTab).not.toHaveBeenCalled();
    expect(scheduleFallback).toHaveBeenCalledOnce();
    expect(openSameTab).toHaveBeenCalledWith(ALARM_COM_APP_URL);
    const openWebsite = scheduleFallback.mock.calls[0][0] as () => void;
    openWebsite();
    expect(openSameTab).toHaveBeenLastCalledWith(ALARM_COM_WEB_URL);
  });
});
