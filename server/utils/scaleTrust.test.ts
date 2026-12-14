import { describe, expect, it } from 'vitest';
import { decideScalePoll } from './scaleConnection';
import { pickShedDeviceId } from './shedCamera';
import { buildOwnerDigest, msUntilOwnerDigest } from './ownerDigest';
import { decodeBackupCell } from './restoreBackup';
import { canonicalBackupTables } from './buyingPriceSchema';
import { yardDate } from '../../src/utils/yardDates';

const fallback = { type: 'serial' as const, path: '/dev/ttyS4', baudRate: 9600 };

describe('separate platform scales', () => {
  it('does not give a second platform the host scale reading', () => {
    const other = decideScalePoll({ scaleId: 'small', connectionType: 'SERVER' }, fallback);
    expect(other.kind).toBe('offline');
    const host = decideScalePoll({ scaleId: 'truck', connectionType: 'SERVER', hostFallback: '1' }, fallback);
    expect(host).toMatchObject({ kind: 'connect', key: 'serial:/dev/ttyS4:9600' });
    const ownPort = decideScalePoll({ scaleId: 'north', connectionType: 'SERVER', portName: '/dev/ttyS5', baudRate: '2400' }, fallback);
    expect(ownPort).toMatchObject({ kind: 'connect', key: 'serial:/dev/ttyS5:2400' });
  });
});

describe('shed camera', () => {
  it('uses the scale load camera, then a camera named shed', () => {
    const cameras = [
      { deviceId: 'front', name: 'Front gate', isActive: true },
      { deviceId: 'shed-1', name: 'Shed', isActive: true },
    ];
    expect(pickShedDeviceId([{ id: 'truck', evidenceCameras: { load: 'adc-mapped' } }], cameras, 'truck')).toBe('mapped');
    expect(pickShedDeviceId([{ id: 'truck' }], cameras, 'truck')).toBe('shed-1');
    expect(pickShedDeviceId([], [{ deviceId: 'front', name: 'Front gate', isActive: true }], null)).toBeNull();
  });
});

describe('owner digest', () => {
  it('summarizes the Lancaster day without seller details', () => {
    const ticket = { status: 'COMPLETED', createdAt: '2026-12-09T00:30:00.000Z', finalPayout: 40, customerName: 'Hidden Seller' };
    const digest = buildOwnerDigest(
      [ticket],
      [{ detectedAt: '2026-12-09T00:30:00.000Z', direction: 'ADDED', deltaLbs: 5000 }],
      new Date('2026-12-09T00:40:00.000Z'),
    );
    expect(digest.date).toBe('2026-12-08');
    expect(digest.body).toContain('1 paid ticket');
    expect(digest.body).toContain('5,000 lb on');
    expect(digest.body).not.toContain('Hidden');
  });

  it('waits until 7:00pm America/New_York', () => {
    const before = msUntilOwnerDigest(new Date('2026-12-08T23:30:00.000Z'));
    const target = new Date(Date.parse('2026-12-08T23:30:00.000Z') + before);
    expect(yardDate(target)).toBe('2026-12-08');
    expect(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false, minute: '2-digit' }).format(target)).toContain('19');
    const after = msUntilOwnerDigest(new Date('2026-12-09T01:00:00.000Z'));
    expect(yardDate(new Date(Date.parse('2026-12-09T01:00:00.000Z') + after))).toBe('2026-12-09');
  });
});

describe('safe backup contents', () => {
  it('includes accounts, PINs, photos, audit, and learn tables', () => {
    for (const table of ['users', 'user_pins', 'audit_log', 'media_uploads', 'learn_resources', 'learn_seed_markers']) {
      expect(canonicalBackupTables).toContain(table);
    }
  });

  it('turns stored photo bytes back into a buffer', () => {
    const decoded = decodeBackupCell('bytea', { base64: Buffer.from('shed').toString('base64') });
    expect(Buffer.isBuffer(decoded)).toBe(true);
    expect((decoded as Buffer).toString()).toBe('shed');
    expect(decodeBackupCell('text', 'keep')).toBe('keep');
  });
});
