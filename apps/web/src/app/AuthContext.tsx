import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { apiFetch } from "../lib/api-client";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  emailVerified?: boolean;
  image?: string | null;
}

export interface MeProfile {
  user?: AuthUser;
  profile?: {
    id?: string;
    displayName?: string | null;
    bio?: string | null;
    headline?: string | null;
    skills?: string[];
    portfolioUrl?: string | null;
    githubUrl?: string | null;
    linkedinUrl?: string | null;
    location?: string | null;
    status?: string;
  } | null;
  platformRoles?: string[];
  companyMemberships?: Array<{
    id: string;
    companyId: string;
    role: string;
    status: string;
    company?: {
      id: string;
      name: string;
      slug: string;
      verificationStatus?: string;
      status?: string;
    };
  }>;
  memberships?: Array<{
    id: string;
    companyId: string;
    role: string;
    status: string;
    company?: {
      id: string;
      name: string;
      slug: string;
      verificationStatus?: string;
      status?: string;
    };
  }>;
  judgeAssignments?: Array<{
    id: string;
    competitionId: string;
    status: string;
  }>;
}

interface AuthContextValue {
  user: AuthUser | null;
  me: MeProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isPlatformAdmin: boolean;
  isSuperAdmin: boolean;
  hasCompanyAccess: boolean;
  hasJudgeAccess: boolean;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [me, setMe] = useState<MeProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const sessionRes = await apiFetch<{ user?: AuthUser } | null>(
        "/api/auth/get-session"
      );
      if (sessionRes?.user) {
        setUser(sessionRes.user);
        try {
          const meRes = await apiFetch<MeProfile>("/api/v1/me");
          setMe({
            ...meRes,
            companyMemberships:
              meRes.companyMemberships ?? meRes.memberships ?? [],
          });
        } catch {
          setMe(null);
        }
      } else {
        setUser(null);
        setMe(null);
      }
    } catch {
      setUser(null);
      setMe(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const signOut = useCallback(async () => {
    try {
      await apiFetch("/api/auth/sign-out", { method: "POST", body: {} });
    } finally {
      setUser(null);
      setMe(null);
    }
  }, []);

  const roles = me?.platformRoles ?? [];
  const isSuperAdmin = roles.includes("SUPER_ADMIN");
  const isPlatformAdmin = isSuperAdmin || roles.includes("PLATFORM_ADMIN");
  const hasCompanyAccess = (me?.companyMemberships ?? []).some(
    (m) => m.status === "ACTIVE"
  );
  const hasJudgeAccess = (me?.judgeAssignments ?? []).some(
    (j) => j.status === "ACTIVE"
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        me,
        isLoading,
        isAuthenticated: Boolean(user),
        isPlatformAdmin,
        isSuperAdmin,
        hasCompanyAccess,
        hasJudgeAccess,
        refreshSession,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
