import { UserRole } from '@/types/scrap';

/**
 * Per-role page permissions.
 *
 * Defaults ship conservative; admins can override each role's access in
 * Settings (persisted into the synced yard settings). Admins always have
 * access to everything and cannot be locked out.
 */

export const PAGE_KEYS = [
  'dashboard', 'office-tv', 'operations', 'operations-review', 'intake', 'bin-inspection', 'bins', 'scale-log', 'tickets', 'cash-drawer', 'customers', 'leads', 'cameras',
  'yard-map', 'pull-a-part', 'containers', 'public-inventory', 'compliance', 'pricing', 'shipments', 'copart',
  'reports', 'team', 'learn', 'system-status', 'users', 'server-admin', 'settings', 'fleet',
] as const;

export type PageKey = (typeof PAGE_KEYS)[number];

export const PAGE_LABELS: Record<PageKey, string> = {
  dashboard: 'Dashboard',
  'office-tv': 'Office TV',
  operations: 'Operations',
  'operations-review': 'Operations Review',
  intake: 'Intake (Scale)',
  'bin-inspection': 'Bin Inspection',
  bins: 'Material Bins',
  'scale-log': 'Scale Log',
  tickets: 'Tickets',
  'cash-drawer': 'Cash Drawer',
  customers: 'Customers',
  leads: 'Car Leads',
  cameras: 'Cameras',
  'yard-map': 'Yard Map',
  'pull-a-part': 'Pull-a-part',
  containers: 'Containers',
  'public-inventory': 'Public inventory',
  compliance: 'Compliance & NMVTIS',
  pricing: 'Pricing',
  shipments: 'Mill Shipments',
  copart: 'Copart',
  reports: 'Reports',
  team: 'Team Ops',
  learn: 'Learn',
    'system-status': 'System Status',
    users: 'User Access',
    'server-admin': 'Server Admin',
    settings: 'Settings',
    fleet: 'Fleet & Tools',
};

/** Conservative defaults — nothing changes for existing admin/manager users. */
export const ROLE_PAGE_ACCESS: Record<UserRole, PageKey[]> = {
  admin: [...PAGE_KEYS],
  yard_manager: [...PAGE_KEYS],
  scale_operator: ['dashboard', 'office-tv', 'intake', 'bin-inspection', 'bins', 'scale-log', 'tickets', 'cash-drawer', 'customers', 'leads', 'cameras', 'pricing', 'learn'],
  yard_employee: ['dashboard', 'office-tv', 'bin-inspection', 'bins', 'yard-map', 'pull-a-part', 'containers', 'public-inventory', 'fleet', 'pricing', 'learn'],
};

/**
 * Pages every employee can open even when Settings has a custom list for their role.
 * Pricing view and material bins stay open so a saved list is not rewritten and is not missing the new page.
 * Scanning a bin QR still works for any signed-in staff even if the overview is later turned off.
 */
const ALWAYS_VIEWABLE: readonly PageKey[] = ['pricing', 'bins'];

/** Route path → page key (used by the Navbar to hide links a role cannot open). */
export const PATH_TO_PAGE_KEY: Record<string, PageKey> = {
  '/': 'dashboard',
  '/dashboard': 'dashboard',
  '/tv': 'office-tv',
  '/operations': 'operations',
  '/intake': 'intake',
  '/bin-inspection': 'bin-inspection',
  '/bins': 'bins',
  '/bins/print': 'bins',
  '/scale-log': 'scale-log',
  '/tickets': 'tickets',
  '/weight-tickets': 'tickets',
  '/cash-drawer': 'cash-drawer',
  '/customers': 'customers',
  '/leads': 'leads',
  '/cameras': 'cameras',
  '/yard-map': 'yard-map',
  '/pull-a-part': 'pull-a-part',
  '/containers': 'containers',
  '/inventory': 'public-inventory',
  '/compliance': 'compliance',
  '/pricing': 'pricing',
  '/shipments': 'shipments',
  '/copart': 'copart',
  '/reports': 'reports',
  '/team': 'team',
  '/learn': 'learn',
    '/fleet': 'fleet',
    '/system-status': 'system-status',
  '/users': 'users',
  '/server-admin': 'server-admin',
  '/settings': 'settings',
};

export type PageAccessOverrides = Partial<Record<UserRole, string[]>>;

/** Effective access list for a role: admin overrides, else the shipped defaults. */
export function effectivePageAccess(role: UserRole, overrides?: PageAccessOverrides): PageKey[] {
  if (role === 'admin') return [...PAGE_KEYS];
  const custom = overrides?.[role];
  const granted = Array.isArray(custom) && custom.length > 0
    ? custom.filter((key): key is PageKey => (PAGE_KEYS as readonly string[]).includes(key))
    : [...ROLE_PAGE_ACCESS[role]];
  for (const page of ALWAYS_VIEWABLE) {
    if (!granted.includes(page)) granted.push(page);
  }
  return granted;
}

export function hasPageAccess(role: UserRole, pageKey: PageKey, overrides?: PageAccessOverrides): boolean {
  return effectivePageAccess(role, overrides).includes(pageKey);
}
