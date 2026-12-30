import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireUser, readBody, getQuery, getRouterParam, createMaterialBin, applyMaterialBinWeight, correctMaterialBin, listMaterialBins } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  readBody: vi.fn(),
  getQuery: vi.fn(),
  getRouterParam: vi.fn(),
  createMaterialBin: vi.fn(),
  applyMaterialBinWeight: vi.fn(),
  correctMaterialBin: vi.fn(),
  listMaterialBins: vi.fn(),
}));

vi.mock('nitro', () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock('nitro/h3', () => ({
  readBody,
  getQuery,
  getRouterParam,
  createError: ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode, statusMessage }),
}));
vi.mock('./auth', () => ({ requireUser }));
vi.mock('./materialBins', () => ({
  createMaterialBin,
  applyMaterialBinWeight,
  correctMaterialBin,
  listMaterialBins,
  listBinMaterials: vi.fn(),
  getMaterialBinByCode: vi.fn(),
  listMaterialBinEvents: vi.fn(),
  updateMaterialBin: vi.fn(),
  setMaterialBinArchived: vi.fn(),
  lookupWeightTicketsForBin: vi.fn(),
}));

import listRoute from '../routes/api/material-bins/index.get';
import createRoute from '../routes/api/material-bins/index.post';
import weightRoute from '../routes/api/material-bins/[code]/weight.post';
import correctRoute from '../routes/api/material-bins/[code]/correct.post';

const list = listRoute as unknown as (event: object) => Promise<Record<string, unknown>>;
const create = createRoute as unknown as (event: object) => Promise<unknown>;
const weigh = weightRoute as unknown as (event: object) => Promise<unknown>;
const correct = correctRoute as unknown as (event: object) => Promise<unknown>;

const staff = { id: 'staff', fullName: 'Yard Hand', role: 'yard_employee' };

beforeEach(() => {
  vi.clearAllMocks();
  requireUser.mockResolvedValue(staff);
  getQuery.mockReturnValue({});
  getRouterParam.mockReturnValue('k7m2p9xq4w');
  readBody.mockResolvedValue({});
});

describe('material bin routes', () => {
  it('lists bins for any signed-in staff member', async () => {
    listMaterialBins.mockResolvedValue([{ code: 'k7m2p9xq4w' }]);
    await expect(list({})).resolves.toEqual({ bins: [{ code: 'k7m2p9xq4w' }] });
    expect(requireUser).toHaveBeenCalled();
    expect(listMaterialBins).toHaveBeenCalledWith(false);
  });

  it('creates a bin and records weight through the signed-in user', async () => {
    readBody.mockResolvedValue({ name: 'Copper #1 bin A', materialId: 'cu1' });
    createMaterialBin.mockResolvedValue({ code: 'k7m2p9xq4w' });
    await create({});
    expect(createMaterialBin).toHaveBeenCalledWith({ name: 'Copper #1 bin A', materialId: 'cu1' }, staff);

    readBody.mockResolvedValue({ action: 'ADD', amountLbs: 25 });
    applyMaterialBinWeight.mockResolvedValue({ bin: { currentLbs: 25 } });
    await weigh({});
    expect(applyMaterialBinWeight).toHaveBeenCalledWith('k7m2p9xq4w', { action: 'ADD', amountLbs: 25 }, staff);
  });

  it('sends history corrections through the admin-only helper', async () => {
    readBody.mockResolvedValue({ note: 'Wrong pile', balanceLbs: 10 });
    correctMaterialBin.mockResolvedValue({ bin: { currentLbs: 10 } });
    await correct({});
    expect(correctMaterialBin).toHaveBeenCalledWith('k7m2p9xq4w', { note: 'Wrong pile', balanceLbs: 10 }, staff);
  });
});
