import { describe, expect, it } from 'vitest';
import {
  DESKTOP_PRIMARY_PATHS,
  PHONE_PRIMARY_PATHS,
  TABLET_PRIMARY_PATHS,
  canOpenNavPath,
  drawerGroupsFor,
  itemsForPaths,
  moreGroupsFor,
  moreMenuActive,
  navContainsLeads,
  navItemActive,
  navPageTitle,
  showQuickSearchPage,
  showStaffInventoryNav,
  visibleNavItems,
} from './navConfig';

describe('staff navigation structure', () => {
  it('keeps the approved desktop, tablet, and phone primary paths', () => {
    expect([...DESKTOP_PRIMARY_PATHS]).toEqual(['/', '/intake', '/customers', '/tickets', '/cash-drawer', '/pull-a-part', '/inventory']);
    expect([...TABLET_PRIMARY_PATHS]).toEqual(['/intake', '/tickets', '/customers', '/cash-drawer']);
    expect([...PHONE_PRIMARY_PATHS]).toEqual(['/', '/intake', '/tickets', '/customers']);
  });

  it('groups More into Scale desk, Yard, and Office', () => {
    const groups = moreGroupsFor(visibleNavItems('admin', true));
    expect(groups.map((group) => group.label)).toEqual(['Scale desk', 'Yard', 'Office']);
    expect(groups[0].items.map((item) => item.label)).toEqual(['Bin Inspection', 'Weight Tickets', 'Pricing']);
    expect(groups[1].items.map((item) => item.label)).toEqual(['Material Bins', 'Yard Map', 'Containers', 'Operations', 'IP Cameras']);
    expect(groups[2].items.map((item) => item.shortLabel)).toEqual([
      'Office TV', 'Compliance', 'Mill Shipments', 'Copart', 'Analytics', 'Team Ops', 'Fleet & Tools', 'Learn',
    ]);
  });

  it('leaves Leads out of every nav list', () => {
    const items = visibleNavItems('admin', true);
    expect(navContainsLeads(items)).toBe(false);
    expect(navContainsLeads(itemsForPaths(items, DESKTOP_PRIMARY_PATHS))).toBe(false);
    expect(navContainsLeads(moreGroupsFor(items).flatMap((group) => group.items))).toBe(false);
    expect(navContainsLeads(drawerGroupsFor(items).flatMap((group) => group.items))).toBe(false);
    expect(items.some((item) => item.path === '/leads')).toBe(false);
  });

  it('hides pages a role cannot open', () => {
    const employee = visibleNavItems('yard_employee', false);
    expect(itemsForPaths(employee, DESKTOP_PRIMARY_PATHS).map((item) => item.shortLabel)).toEqual([
      'Dashboard', 'Yard Cars', 'Inventory',
    ]);
    expect(itemsForPaths(employee, TABLET_PRIMARY_PATHS)).toEqual([]);
    expect(itemsForPaths(employee, PHONE_PRIMARY_PATHS).map((item) => item.path)).toEqual(['/']);
    expect(canOpenNavPath('/intake', 'yard_employee', false)).toBe(false);
    expect(canOpenNavPath('/pricing', 'yard_employee', false)).toBe(true);

    const scaleTech = visibleNavItems('scale_operator', false);
    expect(itemsForPaths(scaleTech, DESKTOP_PRIMARY_PATHS).map((item) => item.shortLabel)).toEqual([
      'Dashboard', 'Scale', 'Customers', 'Tickets', 'Cash',
    ]);
    expect(scaleTech.some((item) => item.path === '/leads')).toBe(false);
  });
});

describe('nav active states', () => {
  it('marks nested yard, inventory, learn, and team pages active', () => {
    expect(navItemActive('/', '/dashboard')).toBe(true);
    expect(navItemActive('/pull-a-part', '/yard-vehicles/car-1')).toBe(true);
    expect(navItemActive('/inventory', '/inventory/vehicle/1HGCM')).toBe(true);
    expect(navItemActive('/learn', '/learn/guide-1')).toBe(true);
    expect(navItemActive('/team', '/team/employees/emp-1')).toBe(true);
    expect(navItemActive('/tickets', '/weight-tickets')).toBe(false);
  });

  it('highlights More when the open page lives in a More group', () => {
    const items = visibleNavItems('admin', true);
    expect(moreMenuActive('/customers', items)).toBe(false);
    expect(moreMenuActive('/intake', items)).toBe(false);
    expect(moreMenuActive('/bin-inspection', items)).toBe(true);
    expect(moreMenuActive('/weight-tickets', items)).toBe(true);
    expect(moreMenuActive('/cameras', items)).toBe(true);
    expect(moreMenuActive('/learn/guide-1', items)).toBe(true);
    expect(moreMenuActive('/leads', items)).toBe(false);
  });

  it('keeps Leads out of quick-search page shortcuts', () => {
    expect(showQuickSearchPage('/leads')).toBe(false);
    expect(showQuickSearchPage('/customers')).toBe(true);
  });

  it('still titles the Leads page after Leads left the menu', () => {
    expect(navPageTitle('/leads', visibleNavItems('admin', true))).toBe('Car Leads');
    expect(navPageTitle('/inventory/vehicle/1HGCM', visibleNavItems('admin', true))).toBe('Public Inventory');
  });
});

describe('public inventory staff navigation', () => {
  it('shows staff navigation only for an approved signed-in user', () => {
    expect(showStaffInventoryNav(null)).toBe(false);
    expect(showStaffInventoryNav({ status: 'pending' })).toBe(false);
    expect(showStaffInventoryNav({ status: 'approved' })).toBe(true);
  });
});
