import { definePlugin } from 'nitro';
import { peopleCounterEnabled, readStoredConfig, syncWorkerDays, workerFetch } from '../utils/peopleCounter';

/**
 * Copies daily counts off the isolated counter. Failures stay here and never
 * enter scale, intake, or weigh-photo requests.
 */
export default definePlugin(() => {
  if (!peopleCounterEnabled()) {
    console.log('[people-counter] disabled');
    return;
  }

  const tick = async () => {
    try {
      const config = await readStoredConfig();
      await workerFetch('/config', { method: 'PUT', body: JSON.stringify(config) });
      await syncWorkerDays();
    } catch (error) {
      console.warn('[people-counter] sync skipped:', error instanceof Error ? error.message : error);
    }
  };

  void tick();
  setInterval(() => { void tick(); }, 10_000);
});
