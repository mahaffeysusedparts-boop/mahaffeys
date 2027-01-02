import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ScaleStatus, YardSettings } from '@/types/scrap';
import { scaleService } from '@/services/scaleService';
import { syncService } from '@/services/syncService';
import { storageService } from '@/services/storageService';
import { useAuth } from '@/context/AuthContext';
import { ScaleConfigModal } from '../scale/ScaleConfigModal';
import { ScaleQuickSwitcher } from '../scale/ScaleQuickSwitcher';
import { QuickSearchButton } from './QuickSearch';
import { MyPinDialog, StaffPinDialog } from '@/components/auth/PinDialogs';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import {
  canOpenNavPath,
  drawerGroupsFor,
  itemsForPaths,
  moreGroupsFor,
  moreMenuActive,
  navItemActive,
  navPageTitle,
  visibleNavItems,
  DESKTOP_PRIMARY_PATHS,
  PHONE_PRIMARY_PATHS,
  TABLET_PRIMARY_PATHS,
  type NavItem,
} from '@/utils/navConfig';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Scale,
  Car,
  DollarSign,
  Receipt,
  Users,
  Settings,
  ShieldCheck,
  Activity,
  Truck,
  Banknote,
  Map,
  Wrench,
  Menu,
  ChevronRight,
  ChevronDown,
  LayoutDashboard,
  Monitor,
  LogOut,
  Bell,
  Shield,
  Camera,
  BarChart3,
  ClipboardList,
  RadioTower,
  Search,
  BookOpen,
  Gavel,
  Home,
} from 'lucide-react';

const NAV_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  '/': LayoutDashboard,
  '/tv': Monitor,
  '/intake': Scale,
  '/customers': Users,
  '/tickets': Receipt,
  '/cash-drawer': Banknote,
  '/pull-a-part': Car,
  '/inventory': Wrench,
  '/bin-inspection': ClipboardList,
  '/weight-tickets': Scale,
  '/pricing': DollarSign,
  '/yard-map': Map,
  '/containers': Truck,
  '/operations': RadioTower,
  '/cameras': Camera,
  '/compliance': ShieldCheck,
  '/shipments': Truck,
  '/copart': Gavel,
  '/analytics': BarChart3,
  '/team': ClipboardList,
  '/fleet': Wrench,
  '/learn': BookOpen,
  '/settings': Settings,
};

export const Navbar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAdmin, pendingUsersCount, logout } = useAuth();
  const [scaleStatus, setScaleStatus] = useState<ScaleStatus>(scaleService.getStatus());
  const [settings, setSettings] = useState<YardSettings>(storageService.getSettings());
  const [configOpen, setConfigOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileNavQuery, setMobileNavQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [myPinOpen, setMyPinOpen] = useState(false);
  const [staffPinOpen, setStaffPinOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileNavQuery('');
    syncService.setLivePace(['/intake', '/weight-tickets', '/bin-inspection'].includes(location.pathname));
  }, [location.pathname]);

  useEffect(() => {
    const unsubscribe = scaleService.subscribe((status) => {
      setScaleStatus(status);
    });
    const settingsUnsub = storageService.subscribe('mahaffeys_settings', () => {
      setSettings(storageService.getSettings());
    });
    return () => {
      unsubscribe();
      settingsUnsub();
    };
  }, []);

  const canOpen = (path: string) => canOpenNavPath(path, user?.role, isAdmin, settings.rolePageAccess);
  const navItems = visibleNavItems(user?.role, isAdmin, settings.rolePageAccess).map((item) => (
    item.path === '/settings' ? { ...item, badge: isAdmin ? pendingUsersCount : 0 } : item
  ));
  const desktopItems = itemsForPaths(navItems, DESKTOP_PRIMARY_PATHS);
  const tabletItems = itemsForPaths(navItems, TABLET_PRIMARY_PATHS);
  const phoneItems = itemsForPaths(navItems, PHONE_PRIMARY_PATHS);
  const groupedMore = moreGroupsFor(navItems);
  const moreActive = moreMenuActive(location.pathname, navItems);
  const drawerGroups = drawerGroupsFor(navItems, mobileNavQuery);
  const currentPage = navPageTitle(location.pathname, navItems);
  const settingsItem = navItems.find((item) => item.path === '/settings');

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  const handleMobileMenuChange = (open: boolean) => {
    setMobileMenuOpen(open);
    if (!open) setMobileNavQuery('');
  };

  const roleBadgeLabels: Record<string, string> = {
    admin: 'Admin',
    yard_manager: 'Yard Mgr',
    scale_operator: 'Scale Tech',
    yard_employee: 'Yard Employee',
  };

  const itemBadge = (item: NavItem & { badge?: number }) => item.badge && item.badge > 0 ? item.badge : 0;

  const renderDesktopLink = (item: NavItem) => {
    const Icon = NAV_ICONS[item.path] ?? LayoutDashboard;
    const isActive = navItemActive(item.path, location.pathname);
    return (
      <Link
        key={item.path}
        to={item.path}
        aria-current={isActive ? 'page' : undefined}
        className={`flex h-11 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xs font-semibold transition-colors ${
          isActive
            ? 'bg-slate-800 text-amber-400 border border-slate-700/80 shadow-sm'
            : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
        }`}
      >
        <Icon className={`h-4 w-4 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
        <span>{item.shortLabel}</span>
      </Link>
    );
  };

  const menuButton = (
    <SheetTrigger asChild>
      <Button
        variant="ghost"
        className="h-11 shrink-0 gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-600/15 px-3 text-sm font-semibold text-emerald-300 hover:bg-emerald-600/25 hover:text-white active:scale-95"
        aria-label="Open main menu"
      >
        <Menu className="h-5 w-5" />
        Menu
      </Button>
    </SheetTrigger>
  );

  return (
    <>
      <Sheet open={mobileMenuOpen} onOpenChange={handleMobileMenuChange}>
      <header className="staff-navbar sticky top-0 z-40 border-b border-slate-800 bg-slate-900 text-white shadow-xl">
        <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-4 xl:px-4">
          <div className="flex h-16 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <SheetContent
                  side="left"
                  onOpenAutoFocus={(event) => event.preventDefault()}
                  onCloseAutoFocus={(event) => { if (searchOpen || configOpen) event.preventDefault(); }}
                  className="flex h-dvh w-[92vw] max-w-[380px] flex-col gap-0 overflow-hidden border-slate-800 bg-slate-950 p-0 pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)] text-slate-100 [&>button]:top-[max(1rem,env(safe-area-inset-top))]"
                >
                  <SheetHeader className="shrink-0 border-b border-slate-800 bg-slate-900 px-5 pb-4 pt-5 text-left">
                    <div className="flex items-center gap-3 pr-10">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 shadow-md shadow-emerald-950/50">
                        <Scale className="h-6 w-6 text-white" />
                      </div>
                      <div className="min-w-0">
                        <SheetTitle className="font-mono text-lg font-extrabold text-white">
                          Main Menu
                        </SheetTitle>
                        <SheetDescription className="truncate text-xs font-medium text-slate-400">
                          {settings.yardName}
                        </SheetDescription>
                      </div>
                    </div>
                  </SheetHeader>

                  <div className="shrink-0 border-b border-slate-800 bg-slate-900/60 p-3">
                    <label className="relative block">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input
                        type="search"
                        value={mobileNavQuery}
                        onChange={(event) => setMobileNavQuery(event.target.value)}
                        placeholder="Find a page..."
                        aria-label="Search menu pages"
                        className="h-12 rounded-xl border-slate-700 bg-slate-950 pl-11 text-base text-white placeholder:text-slate-400 focus-visible:ring-emerald-500"
                      />
                    </label>
                    <Button variant="ghost" className="mt-2 h-11 w-full justify-start rounded-xl text-emerald-300 hover:bg-slate-800 hover:text-white" onClick={() => {
                      handleMobileMenuChange(false);
                      setSearchOpen(true);
                    }}>
                      <Search className="mr-3 h-4 w-4" /> Search all yard records
                    </Button>
                  </div>

                  <nav aria-label="Mobile navigation" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
                    {drawerGroups.map((group) => (
                      <div key={group.id} className="space-y-1.5">
                        <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">{group.label}</p>
                        {group.items.map((item) => {
                          const Icon = NAV_ICONS[item.path] ?? LayoutDashboard;
                          const isActive = navItemActive(item.path, location.pathname);
                          const badge = itemBadge(item);
                          return (
                            <Link
                              key={item.path}
                              to={item.path}
                              onClick={() => handleMobileMenuChange(false)}
                              aria-current={isActive ? 'page' : undefined}
                              className={`flex min-h-12 items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold transition-colors active:scale-[0.99] ${
                                isActive
                                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40'
                                  : 'border border-slate-800 bg-slate-900/50 text-slate-200 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              <div className="flex items-center gap-3.5">
                                <Icon className={`h-5 w-5 shrink-0 ${isActive ? 'text-white' : 'text-emerald-400'}`} />
                                <span>{item.label}</span>
                              </div>
                              {badge > 0 ? (
                                <Badge className="h-6 min-w-6 justify-center bg-amber-400 px-1.5 text-xs font-bold text-slate-950">
                                  {badge}
                                </Badge>
                              ) : (
                                <ChevronRight className={`h-5 w-5 ${isActive ? 'text-emerald-100' : 'text-slate-600'}`} />
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    ))}
                    {drawerGroups.length === 0 && (
                      <div className="px-4 py-10 text-center">
                        <Search className="mx-auto mb-3 h-8 w-8 text-slate-600" />
                        <p className="text-sm font-semibold text-slate-300">No menu pages found</p>
                        <p className="mt-1 text-xs text-slate-500">Try a different search.</p>
                      </div>
                    )}
                  </nav>

                  <div className="shrink-0 space-y-3 border-t border-slate-800 bg-slate-900 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-xs text-slate-400">
                    <Button variant="outline" className="h-11 w-full justify-start rounded-xl border-slate-700 bg-slate-950 text-emerald-300 hover:bg-slate-800 hover:text-white" onClick={() => {
                      handleMobileMenuChange(false);
                      setConfigOpen(true);
                    }}>
                      <Activity className="mr-3 h-5 w-5" /> Scale configuration · {scaleStatus.connected ? 'Online' : 'Offline'}
                    </Button>
                    <div className="flex items-center justify-between gap-3 px-1">
                      <span>Logged in as</span>
                      <span className="truncate font-bold text-white">{user?.fullName || 'Operator'}</span>
                    </div>
                    <Button onClick={handleSignOut} variant="outline" className="h-11 w-full rounded-xl border-slate-700 text-sm text-red-400 hover:bg-red-950/40 hover:text-red-300">
                      <LogOut className="mr-2 h-4 w-4" /> Sign Out
                    </Button>
                  </div>
                </SheetContent>

              <Link to="/" className="group flex min-w-0 items-center gap-2">
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950/90 shadow-md shadow-emerald-950/50 transition-transform group-hover:scale-105 sm:h-12 sm:w-12">
                  <img src="/mahaffeys-logo.png" alt="Mahaffey's logo" className="h-full w-full object-contain p-1" />
                </div>
                <div className="min-w-0 md:hidden">
                  <p className="truncate text-sm font-bold text-white">{currentPage}</p>
                  <p className="truncate text-[10px] text-emerald-300">Mahaffeys</p>
                </div>
                <div className="hidden md:block">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-base font-extrabold tracking-tight text-white">
                      Mahaffeys
                    </span>
                  </div>
                  <p className="hidden max-w-[140px] truncate text-[11px] font-medium text-slate-400 min-[1440px]:block">
                    {settings.yardName}
                  </p>
                </div>
              </Link>
            </div>

            <nav aria-label="Tablet navigation" className="mx-1 hidden min-w-0 flex-1 items-center justify-center gap-0.5 md:flex xl:hidden">
              {tabletItems.map((item) => {
                const Icon = NAV_ICONS[item.path] ?? LayoutDashboard;
                const isActive = navItemActive(item.path, location.pathname);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl px-2 text-sm font-semibold ${
                      isActive
                        ? 'border border-slate-700/80 bg-slate-800 text-amber-400'
                        : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
                    <span>{item.shortLabel}</span>
                  </Link>
                );
              })}
              {menuButton}
            </nav>

            <div className="mx-2 hidden min-w-0 items-center gap-1 xl:flex">
              <nav aria-label="Main navigation" className="flex items-center gap-0.5">
                {desktopItems.map(renderDesktopLink)}
              </nav>
              {groupedMore.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      aria-current={moreActive ? 'page' : undefined}
                      className={`h-11 shrink-0 rounded-lg px-2.5 text-sm font-semibold hover:bg-slate-800 hover:text-white ${
                        moreActive ? 'border border-slate-700/80 bg-slate-800 text-amber-400' : 'text-slate-200'
                      }`}
                    >
                      More <ChevronDown className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="max-h-[70vh] w-64 overflow-y-auto border-slate-800 bg-slate-900 text-slate-100">
                    {groupedMore.map((group, index) => (
                      <React.Fragment key={group.id}>
                        {index > 0 && <DropdownMenuSeparator className="bg-slate-800" />}
                        <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {group.label}
                        </DropdownMenuLabel>
                        {group.items.map((item) => {
                          const Icon = NAV_ICONS[item.path] ?? LayoutDashboard;
                          const isActive = navItemActive(item.path, location.pathname);
                          return (
                            <DropdownMenuItem key={item.path} asChild className={`min-h-11 cursor-pointer rounded-lg text-sm ${isActive ? 'bg-slate-800 text-amber-300' : ''}`}>
                              <Link to={item.path} aria-current={isActive ? 'page' : undefined}>
                                <Icon className="mr-2 h-4 w-4" />
                                {item.label}
                              </Link>
                            </DropdownMenuItem>
                          );
                        })}
                      </React.Fragment>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1">
              <QuickSearchButton open={searchOpen} onOpenChange={setSearchOpen} />
              {canOpen('/settings') && (
                <Link
                  to="/settings"
                  aria-label="Settings"
                  title="Settings"
                  aria-current={navItemActive('/settings', location.pathname) ? 'page' : undefined}
                  className={`relative hidden h-11 w-11 items-center justify-center rounded-lg hover:bg-slate-800 hover:text-white xl:inline-flex ${
                    navItemActive('/settings', location.pathname) ? 'bg-slate-800 text-amber-400' : 'text-slate-200'
                  }`}
                >
                  <Settings className="h-4 w-4" />
                  {settingsItem && itemBadge(settingsItem) > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-slate-950">{itemBadge(settingsItem)}</span>
                  ) : null}
                </Link>
              )}

              <div className="hidden md:block"><ScaleQuickSwitcher /></div>

              <button
                onClick={() => setConfigOpen(true)}
                className="hidden h-11 items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-800/90 px-2.5 text-left transition-all hover:border-emerald-500/50 hover:bg-slate-800 active:scale-95 md:flex"
                aria-label={`Scale ${scaleStatus.connected ? (scaleStatus.isStable ? 'connected and stable' : 'connected, in motion') : 'offline'}. Open scale configuration`}
                title={scaleStatus.connected ? `${scaleStatus.weight.toLocaleString()} ${scaleStatus.unit} · ${scaleStatus.isStable ? 'Stable' : 'In motion'}` : 'Scale offline — open configuration'}
              >
                <Activity className={`h-4 w-4 ${scaleStatus.connected ? 'text-emerald-400' : 'text-amber-400'}`} />
                <div className="text-xs">
                  <div className="flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-100">
                    <span>{scaleStatus.connected ? `${scaleStatus.weight.toLocaleString()} ${scaleStatus.unit}` : 'Scale offline'}</span>
                    <span
                      className={`hidden rounded px-1 text-[9px] font-bold uppercase tracking-wider min-[1440px]:inline ${
                        scaleStatus.connected && scaleStatus.isStable
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {!scaleStatus.connected ? 'OFFLINE' : scaleStatus.isStable ? 'STABLE' : 'MOTION'}
                    </span>
                  </div>
                </div>
              </button>

              <SyncStatusIndicator />

              {isAdmin && pendingUsersCount > 0 && (
                <Link to="/settings?section=users" title="Pending User Requests" aria-label={`${pendingUsersCount} pending user requests`} className="hidden sm:block">
                  <Button size="icon" variant="outline" className="relative h-9 w-9 border-amber-500/50 bg-amber-950/60 text-amber-400">
                    <Bell className="h-4 w-4" />
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-slate-950">
                      {pendingUsersCount}
                    </span>
                  </Button>
                </Link>
              )}

              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" aria-label={`Account menu for ${user.fullName || user.username}`} className="h-11 gap-2 rounded-xl px-2 text-slate-200 hover:bg-slate-800 hover:text-white">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-600/20 text-xs font-bold text-emerald-400">
                        {user.fullName ? user.fullName[0].toUpperCase() : 'U'}
                      </div>
                      <div className="hidden max-w-[120px] text-left 2xl:block">
                        <div className="truncate text-xs font-bold leading-none">{user.fullName}</div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                          {roleBadgeLabels[user.role] || user.role}
                        </div>
                      </div>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52 border-slate-800 bg-slate-900 text-xs text-slate-100">
                    <DropdownMenuLabel className="font-mono text-[10px] uppercase text-slate-400">
                      User Account
                    </DropdownMenuLabel>
                    <div className="space-y-0.5 px-2 py-1">
                      <p className="font-bold text-white">{user.fullName}</p>
                      <p className="font-mono text-[10px] text-slate-400">@{user.username}</p>
                      <Badge className="mt-1 border-emerald-500/40 bg-emerald-950 text-[9px] text-emerald-400">
                        {roleBadgeLabels[user.role] || user.role}
                      </Badge>
                    </div>
                    <DropdownMenuSeparator className="bg-slate-800" />
                    <DropdownMenuItem onClick={() => setMyPinOpen(true)} className="min-h-11 cursor-pointer rounded-lg text-sm">
                      My PIN
                    </DropdownMenuItem>
                    {(user.role === 'admin' || user.role === 'yard_manager') && (
                      <DropdownMenuItem onClick={() => setStaffPinOpen(true)} className="min-h-11 cursor-pointer rounded-lg text-sm">
                        Set someone's PIN
                      </DropdownMenuItem>
                    )}
                    {isAdmin && (
                      <>
                        <DropdownMenuItem onClick={() => navigate('/settings?section=users')} className="min-h-11 cursor-pointer rounded-lg text-sm">
                          <Shield className="mr-2 h-3.5 w-3.5 text-emerald-400" /> User Access Management
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => navigate('/settings')} className="min-h-11 cursor-pointer rounded-lg text-sm">
                          <Settings className="mr-2 h-3.5 w-3.5 text-slate-400" /> System Settings
                        </DropdownMenuItem>
                      </>
                    )}
                    <DropdownMenuSeparator className="bg-slate-800" />
                    <DropdownMenuItem onClick={handleSignOut} className="min-h-11 cursor-pointer rounded-lg text-sm text-red-400 focus:text-red-400">
                      <LogOut className="mr-2 h-3.5 w-3.5" /> Sign Out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button size="sm" onClick={() => navigate('/login')} className="bg-emerald-600 text-xs text-white hover:bg-emerald-500">
                  Sign In
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      <nav
        aria-label="Phone navigation"
        className="staff-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="flex gap-1 px-1 py-1">
          {phoneItems.map((item) => {
            const Icon = item.path === '/' ? Home : (NAV_ICONS[item.path] ?? LayoutDashboard);
            const isActive = navItemActive(item.path, location.pathname);
            const label = item.path === '/' ? 'Home' : item.shortLabel;
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-12 flex-1 flex-col items-center justify-center rounded-xl px-1 text-[11px] font-semibold ${
                  isActive ? 'bg-slate-800 text-amber-400' : 'text-slate-300'
                }`}
              >
                <Icon className={`mb-0.5 h-5 w-5 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
                {label}
              </Link>
            );
          })}
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label="Open main menu"
              className="flex min-h-12 flex-1 flex-col items-center justify-center rounded-xl px-1 text-[11px] font-semibold text-slate-300"
            >
              <Menu className="mb-0.5 h-5 w-5 text-slate-400" />
              Menu
            </button>
          </SheetTrigger>
        </div>
      </nav>
      </Sheet>

      <ScaleConfigModal open={configOpen} onOpenChange={setConfigOpen} />
      <MyPinDialog open={myPinOpen} onOpenChange={setMyPinOpen} />
      <StaffPinDialog open={staffPinOpen} onOpenChange={setStaffPinOpen} />
    </>
  );
};
