/**
 * Mobile navigation permissions. Explicit profile module permissions take
 * precedence; otherwise apply conservative role defaults. Supabase RLS remains
 * the data-access security boundary.
 */
const ALL_MODULES = ["dashboard", "leads", "tasks", "call_centre", "whatsapp"];

export function getEffectiveModules(
  role: string | null | undefined,
  modulePermissions: string[] | null | undefined
): string[] {
  if (Array.isArray(modulePermissions) && modulePermissions.length > 0) {
    return modulePermissions;
  }

  const normalizedRole = (role || "").trim().toLowerCase().replace(/[ -]+/g, "_");
  if (["admin", "administrator", "super_admin", "manager", "marketing_manager", "business_development_manager"].includes(normalizedRole)) {
    return [...ALL_MODULES];
  }
  if (["salesperson", "business_development_officer", "call_center_manager", "call_centre_manager"].includes(normalizedRole)) {
    return ["dashboard", "leads", "tasks", "call_centre", "whatsapp"];
  }
  return ["dashboard"];
}
