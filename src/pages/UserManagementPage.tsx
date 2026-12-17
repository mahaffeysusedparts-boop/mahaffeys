import React, { useMemo, useState } from "react";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/context/AuthContext";
import { authService } from "@/services/authService";
import { storageService } from "@/services/storageService";
import { effectivePageAccess, PAGE_LABELS } from "@/utils/pageAccess";
import { UserAccount, UserRole, AccountStatus } from "@/types/scrap";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Users,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  UserCheck,
  UserX,
  Trash2,
  ShieldAlert,
  Search,
  UserPlus,
  Lock,
  KeyRound,
  Shield,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

export default function UserManagementPage({ embedded = false }: { embedded?: boolean }) {
  const { allUsers, approveUser, rejectUser, updateUserStatus, updateUserRole, deleteUser, refreshUsers, user: currentUser } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const [roleEdits, setRoleEdits] = useState<Record<string, UserRole>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ fullName: "", username: "", email: "", password: "", role: "scale_operator" as UserRole });

  const pendingUsers = allUsers.filter((u) => u.status === "pending");
  const activeUsers = allUsers.filter((u) => u.status !== "pending");

  const filteredActiveUsers = activeUsers.filter(
    (u) =>
      u.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.email && u.email.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleApprove = async (userId: string, currentReqRole: UserRole) => {
    try {
      const assignedRole = roleEdits[userId] || currentReqRole;
      await approveUser(userId, assignedRole);
      toast.success("User account approved successfully!");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to approve user");
    }
  };

  const handleReject = async (userId: string) => {
    try {
      await rejectUser(userId);
      toast.info("User access request rejected");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to reject user");
    }
  };

  const handleStatusToggle = async (userId: string, currentStatus: AccountStatus) => {
    const newStatus = currentStatus === "approved" ? "disabled" : "approved";
    try {
      await updateUserStatus(userId, newStatus);
      toast.success(`User status updated to ${newStatus.toUpperCase()}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update user status");
    }
  };

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    try {
      await updateUserRole(userId, newRole);
      toast.success(`User role updated to ${newRole.replace("_", " ").toUpperCase()}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update user role");
    }
  };

  const handleDelete = async (userId: string, userName: string) => {
    if (confirm(`Are you sure you want to permanently delete user account "${userName}"?`)) {
      try {
        await deleteUser(userId);
        toast.info(`User account "${userName}" deleted`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to delete user");
      }
    }
  };

  const roleLabels: Record<UserRole, string> = {
    admin: "Administrator",
    yard_manager: "Yard Manager",
    scale_operator: "Scale Operator",
    yard_employee: "Yard Employee",
  };

  const roleDescriptions: Record<UserRole, string> = {
    admin: "Everything — users, settings, server admin, and all operations.",
    yard_manager: "Full operations oversight. Can view prices; an administrator changes them.",
    scale_operator: "Scale desk: intake, tickets, cash drawer, customers, cameras, and pricing.",
    yard_employee: "Yard floor: dashboard, yard map, pull-a-part, containers, and pricing.",
  };

  // At-a-glance effective permissions per role (respects Settings overrides).
  const rolePermissions = useMemo(() => {
    const overrides = storageService.getSettings().rolePageAccess;
    return (Object.keys(roleLabels) as UserRole[]).map((role) => ({
      role,
      label: roleLabels[role],
      description: roleDescriptions[role],
      pages: effectivePageAccess(role, overrides),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreateAccount = async () => {
    const { fullName, username, password, email, role } = createForm;
    if (!fullName.trim() || !username.trim() || password.length < 8) {
      toast.error("Full name, username, and an 8-character password are required");
      return;
    }
    setCreating(true);
    try {
      await authService.createUser({ fullName: fullName.trim(), username: username.trim(), password, role, email: email.trim() || undefined });
      await refreshUsers();
      toast.success(`${roleLabels[role]} account created`, { description: `${username.trim()} is approved and ready to sign in.` });
      setCreateOpen(false);
      setCreateForm({ fullName: "", username: "", email: "", password: "", role: "scale_operator" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create account");
    } finally {
      setCreating(false);
    }
  };

  const adminCount = allUsers.filter((u) => u.role === "admin" && u.status === "approved").length;
  const managerCount = allUsers.filter((u) => u.role === "yard_manager" && u.status === "approved").length;
  const operatorCount = allUsers.filter((u) => u.role === "scale_operator" && u.status === "approved").length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {!embedded && <Navbar />}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-3.5 rounded-2xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30">
              <Users className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  User access
                </h1>
                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-xs">
                  ADMIN SECURITY
                </Badge>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Approve new operator accounts, assign workstation roles, and manage system permissions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={() => setCreateOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5"
            >
              <UserPlus className="w-4 h-4" /> Create Account
            </Button>
            <Badge variant="outline" className="border-slate-700 bg-slate-950 text-slate-300 text-xs px-3 py-1 font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 mr-1.5 inline" /> Primary Admin Lock Active
            </Badge>
          </div>
        </div>

        {/* Key Metrics Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="bg-slate-900 border-slate-800 text-white">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Total Accounts</p>
                <p className="text-3xl font-black text-white font-mono mt-1">{allUsers.length}</p>
                <p className="text-[11px] text-slate-500 mt-1">Registered in system</p>
              </div>
              <div className="p-3 rounded-2xl bg-slate-800 text-slate-300 border border-slate-700">
                <Users className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900 border-amber-500/30 text-white">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Pending Approvals</p>
                <p className="text-3xl font-black text-amber-400 font-mono mt-1">{pendingUsers.length}</p>
                <p className="text-[11px] text-amber-300/80 mt-1">
                  {pendingUsers.length > 0 ? "Requires Admin Action" : "Queue Empty"}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <Clock className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900 border-slate-800 text-white">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Scale Operators</p>
                <p className="text-3xl font-black text-emerald-400 font-mono mt-1">{operatorCount}</p>
                <p className="text-[11px] text-slate-500 mt-1">Active intake techs</p>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <UserCheck className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900 border-slate-800 text-white">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Administrators</p>
                <p className="text-3xl font-black text-purple-300 font-mono mt-1">{adminCount}</p>
                <p className="text-[11px] text-slate-500 mt-1">Full system privilege</p>
              </div>
              <div className="p-3 rounded-2xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <Shield className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* SECTION 0: Role Permission Reference */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
          <CardHeader className="py-4 px-6 bg-slate-950/80 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-sky-400" />
              <div>
                <CardTitle className="text-base font-bold text-white">Role Permission Reference</CardTitle>
                <CardDescription className="text-xs text-slate-400">
                  What each role can open today — assign with confidence below, or fine-tune in Settings → Role Page Access
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {rolePermissions.map(({ role, label, description, pages }) => (
              <div key={role} className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-black text-white">{label}</p>
                  <Badge variant="outline" className="border-slate-700 text-slate-400 text-[10px] font-mono shrink-0">
                    {pages.length} PAGES
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{description}</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {pages.slice(0, 8).map((page) => (
                    <span key={page} className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                      {PAGE_LABELS[page]}
                    </span>
                  ))}
                  {pages.length > 8 && (
                    <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                      +{pages.length - 8} more
                    </span>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* SECTION 1: Pending Approval Queue */}
        <Card className="bg-slate-900 border-2 border-amber-500/40 text-white shadow-xl overflow-hidden">
          <CardHeader className="py-4 px-6 bg-slate-950/80 border-b border-slate-800 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-400" />
              <div>
                <CardTitle className="text-base font-bold text-white">
                  Pending Account Approval Requests ({pendingUsers.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-400">
                  Operators requesting access to Mahaffeys workstations
                </CardDescription>
              </div>
            </div>

            {pendingUsers.length > 0 && (
              <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40 text-xs animate-pulse">
                ACTION REQUIRED
              </Badge>
            )}
          </CardHeader>

          <CardContent className="p-0">
            {pendingUsers.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-xs">
                No pending access requests. All registered operators are reviewed.
              </div>
            ) : (
              <Table>
                <TableHeader className="bg-slate-950">
                  <TableRow className="border-slate-800 text-xs">
                    <TableHead className="text-slate-400">Full Name</TableHead>
                    <TableHead className="text-slate-400">Username</TableHead>
                    <TableHead className="text-slate-400">Assigned Role</TableHead>
                    <TableHead className="text-slate-400">Request Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingUsers.map((p) => (
                    <TableRow key={p.id} className="border-slate-800 hover:bg-slate-800/40 text-xs font-mono">
                      <TableCell className="font-sans font-bold text-white">{p.fullName}</TableCell>
                      <TableCell className="text-amber-300 font-bold">{p.username}</TableCell>
                      <TableCell className="font-sans">
                        <Select
                          value={roleEdits[p.id] || p.role}
                          onValueChange={(val) => setRoleEdits({ ...roleEdits, [p.id]: val as UserRole })}
                        >
                          <SelectTrigger className="bg-slate-950 border-slate-800 text-white text-xs h-8 w-44">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-slate-900 border-slate-800 text-white text-xs">
                            <SelectItem value="yard_employee">Yard Employee</SelectItem>
                            <SelectItem value="scale_operator">Scale Operator</SelectItem>
                            <SelectItem value="yard_manager">Yard Manager</SelectItem>
                            <SelectItem value="admin">Administrator</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-slate-400">{new Date(p.createdAt).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button
                          size="sm"
                          onClick={() => handleApprove(p.id, p.role)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReject(p.id)}
                          className="border-slate-700 bg-slate-800 text-red-400 hover:bg-red-950 text-xs gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* SECTION 2: Active User Accounts Directory */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-xl overflow-hidden">
          <CardHeader className="py-4 px-6 bg-slate-950/80 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-400" />
              <div>
                <CardTitle className="text-base font-bold text-white">
                  Workstation User Directory ({activeUsers.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-400">
                  Manage assigned roles, toggle status, or remove operator profiles
                </CardDescription>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
              <Input
                placeholder="Search user name or username..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-slate-950 border-slate-800 text-xs pl-8 w-60"
              />
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <Table>
              <TableHeader className="bg-slate-950">
                <TableRow className="border-slate-800 text-xs">
                  <TableHead className="text-slate-400">User Full Name</TableHead>
                  <TableHead className="text-slate-400">Username</TableHead>
                  <TableHead className="text-slate-400">Role Privilege</TableHead>
                  <TableHead className="text-slate-400">Status</TableHead>
                  <TableHead className="text-slate-400">Created Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredActiveUsers.map((u) => {
                  const isSelf = currentUser?.id === u.id;

                  return (
                    <TableRow key={u.id} className="border-slate-800 hover:bg-slate-800/40 text-xs font-mono">
                      <TableCell className="font-sans font-bold text-white flex items-center gap-2">
                        {u.fullName} {isSelf && <Badge variant="outline" className="text-[9px] border-emerald-500/40 text-emerald-400">CURRENT USER</Badge>}
                      </TableCell>

                      <TableCell className="text-amber-300 font-bold">{u.username}</TableCell>

                      <TableCell className="font-sans">
                        <Select
                          value={u.role}
                          onValueChange={(val) => handleRoleChange(u.id, val as UserRole)}
                          disabled={isSelf}
                        >
                          <SelectTrigger className="bg-slate-950 border-slate-800 text-white text-xs h-8 w-44">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-slate-900 border-slate-800 text-white text-xs">
                            <SelectItem value="yard_employee">Yard Employee</SelectItem>
                            <SelectItem value="scale_operator">Scale Operator</SelectItem>
                            <SelectItem value="yard_manager">Yard Manager</SelectItem>
                            <SelectItem value="admin">Administrator</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>

                      <TableCell className="font-sans">
                        {u.status === "approved" && (
                          <Badge className="bg-emerald-950 text-emerald-300 border-emerald-800 text-[10px]">
                            ACTIVE
                          </Badge>
                        )}
                        {u.status === "disabled" && (
                          <Badge className="bg-rose-950 text-rose-300 border-rose-800 text-[10px]">
                            DISABLED
                          </Badge>
                        )}
                        {u.status === "rejected" && (
                          <Badge variant="outline" className="text-red-400 border-red-800 text-[10px]">
                            REJECTED
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell className="text-slate-400">{new Date(u.createdAt).toLocaleDateString()}</TableCell>

                      <TableCell className="text-right space-x-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isSelf}
                          onClick={() => handleStatusToggle(u.id, u.status)}
                          className={`h-7 text-xs ${
                            u.status === "approved"
                              ? "text-rose-400 hover:text-rose-300"
                              : "text-emerald-400 hover:text-emerald-300"
                          }`}
                        >
                          {u.status === "approved" ? "Disable" : "Enable"}
                        </Button>

                        {!isSelf && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(u.id, u.fullName)}
                            className="h-7 w-7 p-0 text-slate-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Create Account Dialog */}
        <Dialog open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) setCreating(false); }}>
          <DialogContent className="bg-slate-900 border-slate-800 text-slate-100 sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-white">
                <UserPlus className="w-5 h-5 text-emerald-400" /> Create Staff Account
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400">
                The account is created approved and ready to sign in immediately — no pending queue.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3.5 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-full-name" className="text-xs text-slate-300">Full name</Label>
                <Input id="new-full-name" value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} placeholder="" className="bg-slate-950 border-slate-700 text-white text-sm" />
                <p className="mt-1 text-[11px] text-slate-400">The person’s real name.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="new-username" className="text-xs text-slate-300">Username</Label>
                  <Input id="new-username" value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} placeholder="" className="bg-slate-950 border-slate-700 text-white text-sm" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-email" className="text-xs text-slate-300">Email (optional)</Label>
                  <Input id="new-email" type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} placeholder="" className="bg-slate-950 border-slate-700 text-white text-sm" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-password" className="text-xs text-slate-300">Temporary password (min 8 characters)</Label>
                <Input id="new-password" type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} placeholder="" className="bg-slate-950 border-slate-700 text-white text-sm" />
                <p className="mt-1 text-[11px] text-slate-400">At least 8 characters. The box is empty until you type.</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-300">Role &amp; permissions</Label>
                <Select value={createForm.role} onValueChange={(value) => setCreateForm({ ...createForm, role: value as UserRole })}>
                  <SelectTrigger className="bg-slate-950 border-slate-700 text-white text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent className="bg-slate-900 border-slate-800 text-white text-sm">
                    {(Object.keys(roleLabels) as UserRole[]).map((role) => (
                      <SelectItem key={role} value={role}>
                        {roleLabels[role]} — {roleDescriptions[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)} className="border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800 text-xs">Cancel</Button>
              <Button onClick={handleCreateAccount} disabled={creating} className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5">
                <UserCheck className="w-4 h-4" /> {creating ? "Creating…" : "Create Account"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}