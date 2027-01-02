import React, { createContext, useContext, useEffect, useState } from "react";
import { AccountStatus, UserAccount, UserRole } from "@/types/scrap";
import { authService } from "@/services/authService";
import { sharedStorage } from "@/services/sharedStorage";
import { syncService } from "@/services/syncService";

interface AuthContextType {
  user: UserAccount | null;
  isAuthenticated: boolean;
  isApproved: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  serverError: string | null;
  hasAdminInSystem: boolean;
  pendingUsersCount: number;
  login: (username: string, password: string) => Promise<void>;
  loginWithPin: (username: string, pin: string) => Promise<void>;
  logout: () => Promise<void>;
  register: (data: { fullName: string; username: string; password: string; role: UserRole; email?: string }) => Promise<void>;
  setupAdmin: (data: { fullName: string; username: string; password: string; email?: string }) => Promise<void>;
  approveUser: (userId: string, assignedRole?: UserRole) => Promise<void>;
  rejectUser: (userId: string) => Promise<void>;
  updateUserStatus: (userId: string, status: AccountStatus) => Promise<void>;
  updateUserRole: (userId: string, role: UserRole) => Promise<void>;
  deleteUser: (userId: string) => Promise<void>;
  refreshUsers: () => Promise<void>;
  allUsers: UserAccount[];
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Office TV only needs the signed-in session and the summary endpoint, not the full ticket cache. */
function officeTvKiosk() {
  if (typeof window === "undefined") return false;
  return window.location.pathname === "/tv" || sessionStorage.getItem("office-tv-kiosk") === "1";
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [hasAdminInSystem, setHasAdminInSystem] = useState(false);
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);

  const syncState = () => {
    setUser(authService.getCurrentUser());
    setHasAdminInSystem(authService.hasAdmin());
    setAllUsers(authService.getUsers());
  };

  const refreshUsers = async () => {
    await authService.refreshUsers();
    if (authService.getCurrentUser()?.status === "approved" && sharedStorage.getStatus() !== "connected") {
      const updatedAt = await sharedStorage.hydrate();
      syncService.noteHydrated(updatedAt);
    }
    syncState();
  };

  useEffect(() => {
    const initialize = async () => {
      try {
        const status = await authService.initialize();
        if (status.user?.status === "approved" && !officeTvKiosk()) {
          const updatedAt = await sharedStorage.hydrate();
          syncService.noteHydrated(updatedAt);
          syncService.start();
        }
        syncState();
      } catch (error) {
        setServerError(error instanceof Error ? error.message : "Unable to reach the Mahaffeys server");
      } finally {
        setIsLoading(false);
      }
    };
    void initialize();

    return () => {
      syncService.stop();
    };
  }, []);

  const finishLogin = async (loggedInUser: { status: string }) => {
    if (loggedInUser.status === "approved" && !officeTvKiosk()) {
      const updatedAt = await sharedStorage.hydrate();
      syncService.noteHydrated(updatedAt);
      syncService.start();
    }
    syncState();
  };

  const login = async (username: string, password: string) => {
    await finishLogin(await authService.login(username, password));
  };

  const loginWithPin = async (username: string, pin: string) => {
    await finishLogin(await authService.loginWithPin(username, pin));
  };

  const logout = async () => {
    syncService.stop();
    await authService.logout();
    sharedStorage.disconnect();
    sharedStorage.clear();
    syncState();
  };

  const register = async (data: { fullName: string; username: string; password: string; role: UserRole; email?: string }) => {
    await authService.registerUser(data);
    syncState();
  };

  const setupAdmin = async (data: { fullName: string; username: string; password: string; email?: string }) => {
    await authService.setupInitialAdmin(data);
    const updatedAt = await sharedStorage.hydrate();
    syncService.noteHydrated(updatedAt);
    syncService.start();
    syncState();
  };

  const approveUser = async (userId: string, assignedRole?: UserRole) => {
    await authService.approveUser(userId, assignedRole);
    syncState();
  };

  const rejectUser = async (userId: string) => {
    await authService.rejectUser(userId);
    syncState();
  };

  const updateUserStatus = async (userId: string, status: AccountStatus) => {
    await authService.updateUserStatus(userId, status);
    syncState();
  };

  const updateUserRole = async (userId: string, role: UserRole) => {
    await authService.updateUserRole(userId, role);
    syncState();
  };

  const deleteUser = async (userId: string) => {
    await authService.deleteUser(userId);
    syncState();
  };

  const isAuthenticated = !!user;
  const isApproved = user?.status === "approved";
  const isAdmin = user?.role === "admin" && isApproved;
  const pendingUsersCount = allUsers.filter((account) => account.status === "pending").length;

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated,
      isApproved,
      isAdmin,
      isLoading,
      serverError,
      hasAdminInSystem,
      pendingUsersCount,
      login,
      loginWithPin,
      logout,
      register,
      setupAdmin,
      approveUser,
      rejectUser,
      updateUserStatus,
      updateUserRole,
      deleteUser,
      refreshUsers,
      allUsers,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};