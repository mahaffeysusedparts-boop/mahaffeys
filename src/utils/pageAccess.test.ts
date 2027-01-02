import { describe, expect, it } from 'vitest';
import { effectivePageAccess, hasPageAccess, ROLE_PAGE_ACCESS } from './pageAccess';

describe('pricing view access', () => {
  it('includes pricing in every role default', () => {
    for (const pages of Object.values(ROLE_PAGE_ACCESS)) {
      expect(pages).toContain('pricing');
    }
  });

  it('keeps a saved role list and still grants pricing view', () => {
    const saved = ['dashboard', 'yard-map'];
    const pages = effectivePageAccess('yard_employee', { yard_employee: saved });
    expect(saved).toEqual(['dashboard', 'yard-map']);
    expect(pages).toEqual(['dashboard', 'yard-map', 'pricing', 'bins']);
    expect(pages).not.toContain('pull-a-part');
    expect(hasPageAccess('scale_operator', 'pricing', { scale_operator: ['dashboard', 'tickets'] })).toBe(true);
    expect(hasPageAccess('scale_operator', 'bins', { scale_operator: ['dashboard', 'tickets'] })).toBe(true);
    expect(hasPageAccess('scale_operator', 'intake', { scale_operator: ['dashboard', 'tickets'] })).toBe(false);
  });

  it('uses the built-in list, including pricing, when nothing custom is saved', () => {
    expect(effectivePageAccess('scale_operator')).toContain('intake');
    expect(effectivePageAccess('yard_employee')).toContain('pricing');
    expect(effectivePageAccess('yard_employee')).toContain('office-tv');
    expect(effectivePageAccess('scale_operator')).toContain('office-tv');
    expect(effectivePageAccess('yard_manager', { yard_manager: [] })).toContain('pricing');
  });

  it('gives office roles the leads page and leaves yard employees off it until settings says otherwise', () => {
    expect(effectivePageAccess('admin')).toContain('leads');
    expect(effectivePageAccess('yard_manager')).toContain('leads');
    expect(effectivePageAccess('scale_operator')).toContain('leads');
    expect(effectivePageAccess('yard_employee')).not.toContain('leads');
    expect(hasPageAccess('scale_operator', 'leads', { scale_operator: ['dashboard'] })).toBe(false);
  });
});
