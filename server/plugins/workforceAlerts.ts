import { definePlugin } from "nitro";
import { isDatabaseConfigured } from "../utils/backups";
import { maybeSendWorkforceAlerts } from "../utils/workforceAlerts";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export default definePlugin(() => {
  if (!isDatabaseConfigured()) return;
  const run = () => {
    void maybeSendWorkforceAlerts();
  };
  const boot = setTimeout(run, 20_000);
  const timer = setInterval(run, FIFTEEN_MINUTES);
  if (typeof boot.unref === "function") boot.unref();
  if (typeof timer.unref === "function") timer.unref();
});
