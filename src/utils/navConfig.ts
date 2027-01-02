import { UserRole } from '@/types/scrap';
import { canOpenWorkspace } from '@/utils/workspaceSections';
import { hasPageAccess, PATH_TO_PAGE_KEY, type PageAccessOverrides } from '@/utils/pageAccess';

export type NavGroupId = 'daily' | 'scale-desk' | 'yard' | 'office' | 'settings';

export interface NavItem {
  label: string;
  shortLabel: string;
  path: string;
  group: NavGroupId;
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', shortLabel: 'Dashboard', path: '/', group: 'daily' },
  { label: 'Office TV', shortLabel: 'Office TV', path: '/tv', group: 'office' },
  { label: 'Scrap Metal Scale', shortLabel: 'Scale', path: '/intake', group: 'daily' },
  { label: 'Customers', shortLabel: 'Customers', path: '/customers', group: 'daily' },
  { label: 'Ticket Ledger', shortLabel: 'Tickets', path: '/tickets', group: 'daily' },
  { label: 'Cash Drawer', shortLabel: 'Cash', path: '/cash-drawer', group: 'daily' },
  { label: 'Junk Yard Cars', shortLabel: 'Yard Cars', path: '/pull-a-part', group: 'daily' },
  { label: 'Public Inventory', shortLabel: 'Inventory', path: '/inventory', group: 'daily' },
  { label: 'Bin Inspection', shortLabel: 'Bin Inspection', path: '/bin-inspection', group: 'scale-desk' },
  { label: 'Weight Tickets', shortLabel: 'Weight Tickets', path: '/weight-tickets', group: 'scale-desk' },
  { label: 'Pricing', shortLabel: 'Pricing', path: '/pricing', group: 'scale-desk' },
  { label: 'Material Bins', shortLabel: 'Bins', path: '/bins', group: 'yard' },
  { label: 'Yard Map', shortLabel: 'Yard Map', path: '/yard-map', group: 'yard' },
  { label: 'Containers', shortLabel: 'Containers', path: '/containers', group: 'yard' },
  { label: 'Operations', shortLabel: 'Operations', path: '/operations', group: 'yard' },
  { label: 'IP Cameras', shortLabel: 'IP Cameras', path: '/cameras', group: 'yard' },
  { label: 'Compliance & NMVTIS', shortLabel: 'Compliance', path: '/compliance', group: 'office' },
  { label: 'Mill Shipments', shortLabel: 'Mill Shipments', path: '/shipments', group: 'office' },
  { label: 'Copart', shortLabel: 'Copart', path: '/copart', group: 'office' },
  { label: 'Analytics', shortLabel: 'Analytics', path: '/analytics', group: 'office' },
  { label: 'Team Ops', shortLabel: 'Team Ops', path: '/team', group: 'office' },
  { label: 'Fleet & Tools', shortLabel: 'Fleet & Tools', path: '/fleet', group: 'office' },
  { label: 'Learn', shortLabel: 'Learn', path: '/learn', group: 'office' },
  { label: 'Settings', shortLabel: 'Settings', path: '/settings', group: 'settings' },
];

export const DESKTOP_PRIMARY_PATHS = ['/', '/intake', '/customers', '/tickets', '/cash-drawer', '/pull-a-part', '/inventory'] as const;
export const TABLET_PRIMARY_PATHS = ['/intake', '/tickets', '/customers', '/cash-drawer'] as const;
export const PHONE_PRIMARY_PATHS = ['/', '/intake', '/tickets', '/customers'] as const;

export const MORE_GROUPS: Array<{ id: Exclude<NavGroupId, 'daily' | 'settings'>; label: string; paths: string[] }> = [
  { id: 'scale-desk', label: 'Scale desk', paths: ['/bin-inspection', '/weight-tickets', '/pricing'] },
  { id: 'yard', label: 'Yard', paths: ['/bins', '/yard-map', '/containers', '/operations', '/cameras'] },
  { id: 'office', label: 'Office', paths: ['/tv', '/compliance', '/shipments', '/copart', '/analytics', '/team', '/fleet', '/learn'] },
];

export const DRAWER_GROUPS: Array<{ id: NavGroupId; label: string }> = [
  { id: 'daily', label: 'Daily work' },
  { id: 'scale-desk', label: 'Scale desk' },
  { id: 'yard', label: 'Yard' },
  { id: 'office', label: 'Office' },
  { id: 'settings', label: 'Settings' },
];

export function canOpenNavPath(
  path: string,
  role: UserRole | undefined,
  isAdmin: boolean,
  overrides?: PageAccessOverrides,
): boolean {
  if (!role) return false;
  if (isAdmin) return true;
  if (path === '/settings' || path === '/analytics') {
    return canOpenWorkspace(role, path === '/settings' ? 'settings' : 'analytics', overrides);
  }
  const key = PATH_TO_PAGE_KEY[path];
  if (!key) return false;
  return hasPageAccess(role, key, overrides);
}

export function visibleNavItems(
  role: UserRole | undefined,
  isAdmin: boolean,
  overrides?: PageAccessOverrides,
): NavItem[] {
  return NAV_ITEMS.filter((item) => canOpenNavPath(item.path, role, isAdmin, overrides));
}

export function itemsForPaths(items: NavItem[], paths: readonly string[]): NavItem[] {
  return paths.map((path) => items.find((item) => item.path === path)).filter((item): item is NavItem => !!item);
}

export function moreGroupsFor(items: NavItem[]) {
  return MORE_GROUPS
    .map((group) => ({
      ...group,
      items: itemsForPaths(items, group.paths),
    }))
    .filter((group) => group.items.length > 0);
}

export function drawerGroupsFor(items: NavItem[], query = '') {
  const needle = query.trim().toLowerCase();
  return DRAWER_GROUPS
    .map((group) => ({
      ...group,
      items: items.filter((item) => item.group === group.id && (
        !needle
        || item.label.toLowerCase().includes(needle)
        || item.shortLabel.toLowerCase().includes(needle)
      )),
    }))
    .filter((group) => group.items.length > 0);
}

export function navItemActive(path: string, pathname: string): boolean {
  if (path === '/') return pathname === '/' || pathname === '/dashboard';
  if (path === '/learn') return pathname === '/learn' || pathname.startsWith('/learn/');
  if (path === '/pricing') return pathname === '/pricing';
  if (path === '/pull-a-part') return pathname === '/pull-a-part' || pathname.startsWith('/yard-vehicles/');
  if (path === '/inventory') return pathname === '/inventory' || pathname.startsWith('/inventory/');
  if (path === '/team') return pathname === '/team' || pathname.startsWith('/team/');
  if (path === '/bins') return pathname === '/bins' || pathname.startsWith('/bins/');
  return pathname === path;
}

export function moreMenuActive(pathname: string, items: NavItem[]): boolean {
  return moreGroupsFor(items).some((group) => group.items.some((item) => navItemActive(item.path, pathname)));
}

export function navPageTitle(pathname: string, items: NavItem[]): string {
  if (pathname === '/leads') return 'Car Leads';
  return items.find((item) => navItemActive(item.path, pathname))?.label ?? 'Mahaffeys';
}

export function showStaffInventoryNav(user: { status?: string } | null | undefined): boolean {
  return user?.status === 'approved';
}

export const QUICK_SEARCH_HIDDEN_PATHS = ['/dashboard', '/leads'] as const;

export function showQuickSearchPage(path: string): boolean {
  return !(QUICK_SEARCH_HIDDEN_PATHS as readonly string[]).includes(path);
}

export function navContainsLeads(items: Array<{ path: string; label: string }>): boolean {
  return items.some((item) => item.path === '/leads' || item.label === 'Leads');
}
