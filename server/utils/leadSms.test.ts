import { afterEach, describe, expect, it, vi } from "vitest";
import { readSmsConfig, smsConfigured } from "./leadSms";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lead SMS config", () => {
  it("stays off until Twilio account, token, and from-number are all set", () => {
    vi.stubEnv("TWILIO_ACCOUNT_SID", "");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "");
    vi.stubEnv("TWILIO_FROM_NUMBER", "");
    expect(smsConfigured()).toBe(false);
    vi.stubEnv("TWILIO_ACCOUNT_SID", "ACxxx");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "token");
    vi.stubEnv("TWILIO_FROM_NUMBER", "+18035550100");
    expect(readSmsConfig()).toEqual({ accountSid: "ACxxx", authToken: "token", fromNumber: "+18035550100" });
    expect(smsConfigured()).toBe(true);
  });
});
