import { describe, expect, it } from 'vitest';
import { DEFAULT_CUSTOMER_ID_STATE, DEFAULT_YARD_NAME, staffVehiclePath } from './staffLinks';

describe('staff links and yard defaults', () => {
  it('opens a yard car on the staff record', () => {
    expect(staffVehiclePath('veh-1')).toBe('/yard-vehicles/veh-1');
  });

  it('names the yard and uses South Carolina for a new customer ID', () => {
    expect(DEFAULT_YARD_NAME).toBe("Mahaffey's Used Cars & Parts");
    expect(DEFAULT_CUSTOMER_ID_STATE).toBe('SC');
  });
});
