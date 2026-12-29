import { query, withTransaction } from './db';
import { lockFinancialState, putState, stateValue } from './financialState';
import { SCALE_ZEROS_STATE_KEY, normalizeScaleZeros, type ScaleZeroMap, type ScaleZeroRecord } from '../../src/utils/scaleZeros';

export async function readScaleZeros(): Promise<ScaleZeroMap> {
  const result = await query('SELECT value FROM app_state WHERE key=$1', [SCALE_ZEROS_STATE_KEY]);
  return normalizeScaleZeros(result.rows[0]?.value);
}

export async function saveScaleZero(input: {
  scaleId: string;
  offsetLbs: number;
  setBy: string;
  setById: string;
}): Promise<ScaleZeroRecord> {
  return withTransaction(async (client) => {
    await lockFinancialState(client);
    const current = normalizeScaleZeros(await stateValue(client, SCALE_ZEROS_STATE_KEY, {}));
    const record: ScaleZeroRecord = {
      scaleId: input.scaleId,
      offsetLbs: input.offsetLbs,
      setBy: input.setBy,
      setById: input.setById,
      setAt: new Date().toISOString(),
    };
    current[input.scaleId] = record;
    await putState(client, SCALE_ZEROS_STATE_KEY, current, input.setById);
    return record;
  });
}
