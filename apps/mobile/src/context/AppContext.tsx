import * as SecureStore from "expo-secure-store";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import { setUnauthorizedHandler } from "@/lib/api/client";
import { authService } from "@/services/auth-service";
import { applyTheme, type AppTheme } from "@/theme/tokens";
import type { AuthUser, Profile } from "@/types/domain";

const THEME_KEY = "vortex_theme";
const PERMISSION_REFRESH_THROTTLE_MS = 30_000;

function sortedArraysEqual(
  left: readonly string[] | undefined,
  right: readonly string[] | undefined,
): boolean {
  const a = [...(left ?? [])].sort();
  const b = [...(right ?? [])].sort();
  if (a.length !== b.length) return false;
  return a.every((value, idx) => value === b[idx]);
}

function authUsersEqual(left: AuthUser | null, right: AuthUser): boolean {
  if (!left) return false;
  return (
    left.id === right.id &&
    left.name === right.name &&
    left.email === right.email &&
    (left.phone ?? "") === (right.phone ?? "") &&
    left.role === right.role &&
    sortedArraysEqual(left.roles, right.roles) &&
    sortedArraysEqual(left.permissions, right.permissions)
  );
}

const EMPTY_PROFILE: Profile = {
  name: "Signed out",
  role: "Admin",
  initials: "—",
  description: "",
};

interface AppContextValue {
  activeProfile: Profile;
  authUser: AuthUser | null;
  theme: AppTheme;
  toggleTheme: () => void;
  isAuthenticated: boolean;
  isRestoringSession: boolean;
  mustChangePassword: boolean;
  login: (email: string, password: string) => Promise<{ mustChangePassword: boolean }>;
  changePassword: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshPermissions: (force?: boolean) => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: ReactNode }) {
  const [activeProfile, setActiveProfile] = useState<Profile>(EMPTY_PROFILE);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [theme, setTheme] = useState<AppTheme>("dark");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const isAuthenticatedRef = useRef(isAuthenticated);
  const authUserRef = useRef<AuthUser | null>(authUser);
  const mustChangePasswordRef = useRef(mustChangePassword);
  const lastRefreshAtRef = useRef(0);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  isAuthenticatedRef.current = isAuthenticated;
  authUserRef.current = authUser;
  mustChangePasswordRef.current = mustChangePassword;

  useEffect(() => {
    const clearSession = () => {
      lastRefreshAtRef.current = 0;
      refreshInFlightRef.current = null;
      setIsAuthenticated(false);
      setMustChangePassword(false);
      setActiveProfile(EMPTY_PROFILE);
      setAuthUser(null);
    };
    setUnauthorizedHandler(clearSession);

    SecureStore.getItemAsync(THEME_KEY).then((saved) => {
      if (saved === "light" || saved === "dark") {
        applyTheme(saved);
        setTheme(saved);
      }
    });

    authService
      .restoreSession()
      .then((session) => {
        if (session) {
          setActiveProfile(session.profile);
          setAuthUser(session.authUser);
          setMustChangePassword(session.mustChangePassword);
          setIsAuthenticated(true);
        }
      })
      .finally(() => setIsRestoringSession(false));
  }, []);

  const refreshPermissions = useCallback(async (force = false) => {
    if (!isAuthenticatedRef.current) return;
    if (!force && refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }
    const now = Date.now();
    if (!force && now - lastRefreshAtRef.current < PERMISSION_REFRESH_THROTTLE_MS) {
      return;
    }

    const run = authService
      .refreshSessionSilently()
      .then((session) => {
        if (!session || !isAuthenticatedRef.current) return;
        lastRefreshAtRef.current = Date.now();
        if (!authUsersEqual(authUserRef.current, session.authUser)) {
          setAuthUser(session.authUser);
          setActiveProfile(session.profile);
        }
        if (mustChangePasswordRef.current !== session.mustChangePassword) {
          setMustChangePassword(session.mustChangePassword);
        }
      })
      .finally(() => {
        if (refreshInFlightRef.current === run) {
          refreshInFlightRef.current = null;
        }
      });

    refreshInFlightRef.current = run;
    return run;
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void refreshPermissions();
      }
    });
    return () => subscription.remove();
  }, [isAuthenticated, refreshPermissions]);

  const value = useMemo(
    () => ({
      activeProfile,
      authUser,
      theme,
      toggleTheme: () => {
        const next = theme === "dark" ? "light" : "dark";
        applyTheme(next);
        setTheme(next);
        void SecureStore.setItemAsync(THEME_KEY, next);
      },
      isAuthenticated,
      isRestoringSession,
      mustChangePassword,
      login: async (email: string, password: string) => {
        const session = await authService.login(email, password);
        lastRefreshAtRef.current = Date.now();
        setActiveProfile(session.profile);
        setAuthUser(session.authUser);
        setMustChangePassword(session.mustChangePassword);
        setIsAuthenticated(true);
        return { mustChangePassword: session.mustChangePassword };
      },
      changePassword: async (password: string) => {
        await authService.changePassword(password);
        setMustChangePassword(false);
      },
      logout: async () => {
        await authService.logout();
        lastRefreshAtRef.current = 0;
        refreshInFlightRef.current = null;
        setIsAuthenticated(false);
        setMustChangePassword(false);
        setActiveProfile(EMPTY_PROFILE);
        setAuthUser(null);
      },
      refreshPermissions,
    }),
    [
      activeProfile,
      authUser,
      theme,
      isAuthenticated,
      isRestoringSession,
      mustChangePassword,
      refreshPermissions,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useAppContext must be used inside AppProvider");
  return value;
}
