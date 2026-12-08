/** Alarm.com website used when the phone app is not available. */
export const ALARM_COM_WEB_URL = "https://www.alarm.com/login";

/**
 * Custom URL scheme registered by the Alarm.com iOS app.
 * Opening it launches the app; iOS stays on this page when the app is not installed.
 */
export const ALARM_COM_APP_URL = "alarmcom://";

export function isAppleTouchDevice(userAgent: string, platform = "", maxTouchPoints = 0) {
  if (/iPad|iPhone|iPod/i.test(userAgent)) return true;
  // iPadOS 13 and later sends a desktop Macintosh user agent.
  return platform === "MacIntel" && maxTouchPoints > 1;
}

export interface AlarmComLiveViewActions {
  appleTouch: boolean;
  openWebTab: (url: string) => void;
  openSameTab: (url: string) => void;
  /** Called only on iPhone/iPad, before the app URL is opened. */
  scheduleFallback: (openWebsite: () => void) => void;
}

/**
 * Desktop opens the Alarm.com website in a new tab.
 * iPhone and iPad try the Alarm.com app, then the website if the app does not open.
 */
export function openAlarmComLiveView(actions: AlarmComLiveViewActions) {
  if (!actions.appleTouch) {
    actions.openWebTab(ALARM_COM_WEB_URL);
    return;
  }
  actions.scheduleFallback(() => actions.openSameTab(ALARM_COM_WEB_URL));
  actions.openSameTab(ALARM_COM_APP_URL);
}
