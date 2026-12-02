/** Stored role codes (fixed) and what each one may see in the interface. Real enforcement lives in database policies. */
export const ROLES = ["admin", "staff", "developer", "viewer", "org_manager", "org_entry"] as const;
export type AppRole = (typeof ROLES)[number];

export const ROLE_LABELS: Record<AppRole, { ar: string; en: string }> = {
  admin: { ar: "مدير المكتب", en: "Office Director" },
  staff: { ar: "موظف المكتب", en: "Office Staff" },
  developer: { ar: "مطوّر", en: "Developer" },
  viewer: { ar: "اطلاع", en: "Viewer" },
  org_manager: { ar: "مسؤول المؤسسة", en: "Institution Manager" },
  org_entry: { ar: "مُدخل المؤسسة", en: "Institution Data Entry" },
};

export const ORG_ROLES: AppRole[] = ["org_manager", "org_entry"];
export const isOrgRole = (r: AppRole | null | undefined) => !!r && ORG_ROLES.includes(r);
export const roleNeedsOrg = isOrgRole;
export const roleNeedsExpiry = (r: AppRole) => r === "developer";

export type Profile = {
  role: AppRole | null;
  org_id: string | null;
  is_active: boolean;
  expires_at: string | null;
  must_change_password: boolean;
  display_name: string | null;
  preferred_lang: string | null;
};

/** A profile is usable only when active and not past its expiry date. */
export function isProfileActive(p: Pick<Profile, "is_active" | "expires_at"> | null | undefined, now = new Date()): boolean {
  if (!p || !p.is_active) return false;
  return !p.expires_at || new Date(p.expires_at) > now;
}

export type AccountStatus = "active" | "disabled" | "expired";
export function accountStatus(p: Pick<Profile, "is_active" | "expires_at">, now = new Date()): AccountStatus {
  if (!p.is_active) return "disabled";
  if (p.expires_at && new Date(p.expires_at) <= now) return "expired";
  return "active";
}

/** Sidebar section ids visible per role. */
const TOOLS = ["upload", "terminology", "audit", "organizations", "users"];
export function canSeeSection(role: AppRole | null, id: string): boolean {
  if (!role) return false;
  if (role === "admin") return true;
  if (id === "users") return false;
  if (isOrgRole(role)) return false;
  if (role === "staff") return !TOOLS.includes(id);
  if (role === "developer") return !TOOLS.includes(id) || id !== "organizations";
  /* viewer */ return !TOOLS.includes(id);
}

/** Office inbox for incoming submissions. */
export const canSeeSubmissions = (r: AppRole | null) => r === "admin" || r === "staff" || r === "developer";
/** Editing buttons in office sections (developer is limited to the test institution by the database). */
export const canEditOffice = (r: AppRole | null) => r === "admin" || r === "staff" || r === "developer";
