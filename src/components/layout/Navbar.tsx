import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ScaleStatus, YardSettings } from '@/types/scrap';
import { scaleService } from '@/services/scaleService';
import { storageService } from '@/services/storageService';
import { useAuth } from '@/context/AuthContext';
import { ScaleConfigModal } from '../scale/ScaleConfigModal';
import { ScaleQuickSwitcher } from '../scale/ScaleQuickSwitcher';
import { QuickSearchButton } from './QuickSearch';
import { MyPinDialog, StaffPinDialog } from '@/components/auth/PinDialogs';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { hasPageAccess, PATH_TO_PAGE_KEY } from '@/utils/pageAccess';
import { canOpenWorkspace } from '@/utils/workspaceSections';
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
  LogOut,
  Bell,
  Shield,
  Camera,
  BarChart3,
  ClipboardList,
  RadioTower,
  Search,
  BookOpen,
} from 'lucide-react';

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
  }, [location.pathname]);

  useEffect(() => {
    const unsubscribe = scaleService.subscribe((status) => {
      setScaleStatus(status);
    });
    // Role page access is edited in Settings on any workstation — keep nav in sync.
    const settingsUnsub = storageService.subscribe('mahaffeys_settings', () => {
      setSettings(storageService.getSettings());
    });
    return () => {
      unsubscribe();
      settingsUnsub();
    };
  }, []);

  const canOpen = (path: string) => {
    if (!user) return false;
    if (path === '/settings' || path === '/analytics') {
      return canOpenWorkspace(user.role, path === '/settings' ? 'settings' : 'analytics', settings.rolePageAccess);
    }
    return hasPageAccess(user.role, PATH_TO_PAGE_KEY[path] ?? 'dashboard', settings.rolePageAccess);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
    { label: 'Operations', path: '/operations', icon: RadioTower },
    { label: 'Scrap Metal Scale', path: '/intake', icon: Scale },
    { label: 'Bin Inspection', path: '/bin-inspection', icon: ClipboardList },
    { label: 'Junk Yard Cars', path: '/pull-a-part', icon: Car },
    { label: 'Public Inventory', path: '/inventory', icon: Wrench },
    { label: 'Compliance & NMVTIS', path: '/compliance', icon: ShieldCheck },
    { label: 'Cameras', path: '/cameras', icon: Camera },
    { label: 'Ticket Ledger', path: '/tickets', icon: Receipt },
    { label: 'Weight Tickets', path: '/weight-tickets', icon: Scale },
    { label: 'Containers', path: '/containers', icon: Truck },
    { label: 'Cash Drawer', path: '/cash-drawer', icon: Banknote },
    { label: 'Yard Map', path: '/yard-map', icon: Map },
    { label: 'Mill Shipments', path: '/shipments', icon: Truck },
    { label: 'Analytics', path: '/analytics', icon: BarChart3 },
    { label: 'Team Ops', path: '/team', icon: ClipboardList },
    { label: 'Fleet & Tools', path: '/fleet', icon: Wrench },
    { label: 'Learn', path: '/learn', icon: BookOpen },
    { label: 'Customers', path: '/customers', icon: Users },
    { label: 'Settings', path: '/settings', icon: Settings, badge: isAdmin ? pendingUsersCount : 0 },
  ].filter((item) => isAdmin || canOpen(item.path));

  const itemActive = (path: string) => path === '/learn'
    ? location.pathname === '/learn' || location.pathname.startsWith('/learn/')
    : location.pathname === path || (path === '/' && location.pathname === '/dashboard');

  const currentPage = navItems.find(item => itemActive(item.path))?.label ?? 'Mahaffeys';
  const mobileNavItems = navItems.filter((item) =>
    item.label.toLowerCase().includes(mobileNavQuery.trim().toLowerCase()),
  );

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

  return (
    <>
      <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-40 shadow-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 h-16">

            {/* Left Section: Mobile Menu Trigger + Logo */}
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">

              {/* Mobile / iPad Drawer Trigger */}
              <Sheet open={mobileMenuOpen} onOpenChange={handleMobileMenuChange}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="xl:hidden shrink-0 h-11 w-11 rounded-xl bg-emerald-600/15 border border-emerald-500/30 text-emerald-300 hover:text-white hover:bg-emerald-600/25 active:scale-95"
                    aria-label="Open main menu"
                  >
                    <Menu className="w-6 h-6" />
                  </Button>
                </SheetTrigger>

                <SheetContent side="left" onCloseAutoFocus={event => { if (searchOpen || configOpen) event.preventDefault(); }} className="h-dvh w-[92vw] max-w-[380px] gap-0 overflow-hidden bg-slate-950 text-slate-100 border-slate-800 p-0 pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)] flex flex-col [&>button]:top-[max(1rem,env(safe-area-inset-top))]">
                  <SheetHeader className="shrink-0 px-5 pt-5 pb-4 border-b border-slate-800 text-left bg-slate-900">
                    <div className="flex items-center gap-3 pr-10">
                      <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center shadow-md shadow-emerald-950/50">
                        <Scale className="w-6 h-6 text-white" />
                      </div>
                      <div className="min-w-0">
                        <SheetTitle className="text-lg font-extrabold text-white font-mono">
                          Main Menu
                        </SheetTitle>
                        <SheetDescription className="text-xs text-slate-400 font-medium truncate">
                          {settings.yardName}
                        </SheetDescription>
                      </div>
                    </div>
                  </SheetHeader>

                  <div className="shrink-0 p-3 border-b border-slate-800 bg-slate-900/60">
                    <label className="relative block">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                      <Input
                        type="search"
                        value={mobileNavQuery}
                        onChange={(event) => setMobileNavQuery(event.target.value)}
                        placeholder="Find a page..."
                        aria-label="Search menu pages"
                        className="h-12 pl-11 rounded-xl bg-slate-950 border-slate-700 text-base text-white placeholder:text-slate-400 focus-visible:ring-emerald-500"
                      />
                    </label>
                    <Button variant="ghost" className="mt-2 h-11 w-full justify-start rounded-xl text-emerald-300 hover:bg-slate-800 hover:text-white" onClick={() => {
                      handleMobileMenuChange(false);
                      setSearchOpen(true);
                    }}>
                      <Search className="mr-3 h-4 w-4" /> Search all yard records
                    </Button>
                  </div>

                  {/* Drawer Nav Items */}
                  <nav aria-label="Mobile navigation" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 space-y-1.5">
                    {mobileNavItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = itemActive(item.path);
                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={() => handleMobileMenuChange(false)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex min-h-12 items-center justify-between px-4 py-3 rounded-xl text-sm font-semibold transition-colors active:scale-[0.99] ${
                            isActive
                              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40'
                              : 'text-slate-200 bg-slate-900/50 border border-slate-800 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-3.5">
                            <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-emerald-400'}`} />
                            <span>{item.label}</span>
                          </div>

                          {item.badge && item.badge > 0 ? (
                            <Badge className="bg-amber-400 text-slate-950 font-bold text-xs min-w-6 h-6 justify-center px-1.5">
                              {item.badge}
                            </Badge>
                          ) : (
                            <ChevronRight className={`w-5 h-5 ${isActive ? 'text-emerald-100' : 'text-slate-600'}`} />
                          )}
                        </Link>
                      );
                    })}
                    {mobileNavItems.length === 0 && (
                      <div className="px-4 py-10 text-center">
                        <Search className="w-8 h-8 text-slate-600 mx-auto mb-3" />
                        <p className="text-sm font-semibold text-slate-300">No menu pages found</p>
                        <p className="text-xs text-slate-500 mt-1">Try a different search.</p>
                      </div>
                    )}
                  </nav>

                  {/* Drawer Footer */}
                  <div className="shrink-0 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-800 bg-slate-900 text-xs text-slate-400 space-y-3">
                    <Button variant="outline" className="h-11 w-full justify-start rounded-xl border-slate-700 bg-slate-950 text-emerald-300 hover:bg-slate-800 hover:text-white" onClick={() => {
                      handleMobileMenuChange(false);
                      setConfigOpen(true);
                    }}>
                      <Activity className="mr-3 h-5 w-5" /> Scale configuration · {scaleStatus.connected ? 'Online' : 'Offline'}
                    </Button>
                    <div className="flex justify-between items-center gap-3 px-1">
                      <span>Logged in as</span>
                      <span className="text-white font-bold truncate">{user?.fullName || "Operator"}</span>
                    </div>
                    <Button onClick={handleSignOut} variant="outline" className="w-full h-11 rounded-xl text-sm border-slate-700 text-red-400 hover:bg-red-950/40 hover:text-red-300">
                      <LogOut className="w-4 h-4 mr-2" /> Sign Out
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>

              {/* Logo */}
              <Link to="/" className="flex min-w-0 items-center gap-2 group">
                <div className="w-10 h-10 sm:w-12 sm:h-12 shrink-0 rounded-xl bg-slate-950/90 border border-slate-700/80 overflow-hidden shadow-md shadow-emerald-950/50 group-hover:scale-105 transition-transform">
                  <img src="/mahaffeys-logo.png" alt="Mahaffey's logo" className="h-full w-full object-contain p-1" />
                </div>
                <div className="min-w-0 sm:hidden">
                  <p className="truncate text-sm font-bold text-white">{currentPage}</p>
                  <p className="truncate text-[10px] text-emerald-300">Mahaffeys</p>
                </div>
                <div className="hidden sm:block">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-base sm:text-lg tracking-tight text-white font-mono">
                      Mahaffeys
                    </span>
                    <Badge variant="outline" className="hidden sm:inline-flex border-emerald-500/40 text-emerald-400 text-[10px] px-1.5 py-0 bg-emerald-950/40">
                      COMMAND
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-400 font-medium truncate max-w-[110px] sm:max-w-[180px]">
                    {settings.yardName}
                  </p>
                </div>
              </Link>
            </div>

            {/* Desktop Navigation Links. More stays outside the scroller so it cannot be clipped. */}
            <div className="hidden xl:flex min-w-0 flex-1 items-center gap-1 mx-4">
            <nav aria-label="Main navigation" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1 [scrollbar-width:thin]">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = itemActive(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 relative ${
                      isActive
                        ? 'bg-slate-800 text-amber-400 border border-slate-700/80 shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                    {item.badge && item.badge > 0 ? (
                      <span className="bg-amber-500 text-slate-950 font-extrabold text-[9px] px-1 rounded-full ml-0.5 animate-bounce">
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-9 shrink-0 rounded-lg px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white">
                  More <ChevronDown className="ml-1 h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-[70vh] w-64 overflow-y-auto border-slate-800 bg-slate-900 text-slate-100">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = itemActive(item.path);
                  return (
                    <DropdownMenuItem key={item.path} asChild className={`min-h-11 cursor-pointer rounded-lg text-sm ${isActive ? 'bg-slate-800 text-amber-300' : ''}`}>
                      <Link to={item.path}>
                        <Icon className="mr-2 h-4 w-4" />
                        {item.label}
                        {item.badge && item.badge > 0 ? <span className="ml-auto rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-slate-950">{item.badge}</span> : null}
                      </Link>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
            </div>

            {/* Right: Scale Live Status, Sync Status & User Profile Dropdown */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <div className="hidden sm:block"><QuickSearchButton open={searchOpen} onOpenChange={setSearchOpen} /></div>

              {/* Scale Quick Switcher */}
              <div className="hidden md:block"><ScaleQuickSwitcher /></div>

              {/* On phones scale configuration is available in the menu. */}
              <button
                onClick={() => setConfigOpen(true)}
                className="hidden sm:flex h-11 w-11 lg:w-auto items-center justify-center lg:justify-start gap-2 lg:px-2.5 rounded-xl bg-slate-800/90 border border-slate-700/80 hover:border-emerald-500/50 hover:bg-slate-800 transition-all text-left active:scale-95"
                aria-label={`Scale ${scaleStatus.connected ? (scaleStatus.isStable ? 'connected and stable' : 'connected, in motion') : 'offline'}. Open scale configuration`}
                title={scaleStatus.connected ? `${scaleStatus.weight.toLocaleString()} ${scaleStatus.unit} · ${scaleStatus.isStable ? 'Stable' : 'In motion'}` : 'Scale offline — open configuration'}
              >
                <Activity className={`w-5 h-5 lg:w-4 lg:h-4 ${scaleStatus.connected ? 'text-emerald-400' : 'text-amber-400'}`} />

                <div className="hidden lg:block text-xs">
                  <div className="flex items-center gap-1 font-semibold font-mono text-slate-100 text-[11px]">
                    <span>{scaleStatus.connected ? `${scaleStatus.weight.toLocaleString()} ${scaleStatus.unit}` : 'Scale offline'}</span>
                    <span
                      className={`text-[9px] px-1 rounded uppercase tracking-wider font-bold ${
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

              {/* Sync Status Indicator */}
              <SyncStatusIndicator />

              {/* Admin Pending Requests Notification Badge */}
              {isAdmin && pendingUsersCount > 0 && (
                <Link to="/settings?section=users" title="Pending User Requests" aria-label={`${pendingUsersCount} pending user requests`} className="hidden sm:block">
                  <Button size="icon" variant="outline" className="h-9 w-9 bg-amber-950/60 border-amber-500/50 text-amber-400 relative">
                    <Bell className="w-4 h-4" />
                    <span className="absolute -top-1 -right-1 bg-amber-500 text-slate-950 font-bold text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                      {pendingUsersCount}
                    </span>
                  </Button>
                </Link>
              )}

              {/* User Dropdown */}
              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" aria-label={`Account menu for ${user.fullName || user.username}`} className="h-11 px-2 gap-2 rounded-xl text-slate-200 hover:text-white hover:bg-slate-800">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600/20 border border-emerald-500/30 text-emerald-400 flex items-center justify-center font-bold text-xs">
                        {user.fullName ? user.fullName[0].toUpperCase() : 'U'}
                      </div>
                      <div className="hidden lg:block max-w-[120px] text-left">
                        <div className="truncate text-xs font-bold leading-none">{user.fullName}</div>
                        <div className="truncate text-[10px] text-slate-400 font-mono mt-0.5">
                          {roleBadgeLabels[user.role] || user.role}
                        </div>
                      </div>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="bg-slate-900 border-slate-800 text-slate-100 text-xs w-52">
                    <DropdownMenuLabel className="text-slate-400 font-mono text-[10px] uppercase">
                      User Account
                    </DropdownMenuLabel>
                    <div className="px-2 py-1 space-y-0.5">
                      <p className="font-bold text-white">{user.fullName}</p>
                      <p className="text-[10px] text-slate-400 font-mono">@{user.username}</p>
                      <Badge className="bg-emerald-950 text-emerald-400 border-emerald-500/40 text-[9px] mt-1">
                        {roleBadgeLabels[user.role] || user.role}
                      </Badge>
                    </div>
                    <DropdownMenuSeparator className="bg-slate-800" />
                    <DropdownMenuItem onClick={() => setMyPinOpen(true)} className="min-h-11 rounded-lg cursor-pointer text-sm">
                      My PIN
                    </DropdownMenuItem>
                    {(user.role === "admin" || user.role === "yard_manager") && (
                      <DropdownMenuItem onClick={() => setStaffPinOpen(true)} className="min-h-11 rounded-lg cursor-pointer text-sm">
                        Set someone's PIN
                      </DropdownMenuItem>
                    )}
                    {isAdmin && (
                      <>
                        <DropdownMenuItem onClick={() => navigate("/settings?section=users")} className="min-h-11 rounded-lg cursor-pointer text-sm">
                          <Shield className="w-3.5 h-3.5 mr-2 text-emerald-400" /> User Access Management
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => navigate("/settings")} className="min-h-11 rounded-lg cursor-pointer text-sm">
                          <Settings className="w-3.5 h-3.5 mr-2 text-slate-400" /> System Settings
                        </DropdownMenuItem>
                      </>
                    )}
                    <DropdownMenuSeparator className="bg-slate-800" />
                    <DropdownMenuItem onClick={handleSignOut} className="min-h-11 rounded-lg cursor-pointer text-sm text-red-400 focus:text-red-400">
                      <LogOut className="w-3.5 h-3.5 mr-2" /> Sign Out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button size="sm" onClick={() => navigate("/login")} className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs">
                  Sign In
                </Button>
              )}

            </div>

          </div>
        </div>

        {/* Quick Horizontal Scrollbar for iPads and Tablets */}
        <div className="hidden md:flex xl:hidden items-center gap-1 bg-slate-950 border-t border-slate-800/80 px-3 py-1.5 text-xs">
        <nav aria-label="Tablet navigation" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = itemActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-lg shrink-0 font-medium ${
                  isActive ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-11 shrink-0 rounded-lg px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white">
              More <ChevronDown className="ml-1 h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-[70vh] w-64 overflow-y-auto border-slate-800 bg-slate-900 text-slate-100">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = itemActive(item.path);
              return (
                <DropdownMenuItem key={item.path} asChild className={`min-h-11 cursor-pointer rounded-lg text-sm ${isActive ? 'bg-slate-800 text-amber-300' : ''}`}>
                  <Link to={item.path}><Icon className="mr-2 h-4 w-4" />{item.label}</Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </header>

      <ScaleConfigModal open={configOpen} onOpenChange={setConfigOpen} />
      <MyPinDialog open={myPinOpen} onOpenChange={setMyPinOpen} />
      <StaffPinDialog open={staffPinOpen} onOpenChange={setStaffPinOpen} />
    </>
  );
};