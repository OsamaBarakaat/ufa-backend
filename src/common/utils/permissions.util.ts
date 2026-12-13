/**
 * Computes effective permission codes for a user by merging their Role
 * permissions with any individual UserPermission overrides.
 */
export function resolveEffectivePermissions(
  rolePermissions: { permission: { code: string } }[],
  userOverrides: { granted: boolean; permission: { code: string } }[] = [],
): string[] {
  const set = new Set(rolePermissions.map((rp) => rp.permission.code));
  for (const ov of userOverrides) {
    if (ov.granted) {
      set.add(ov.permission.code);
    } else {
      set.delete(ov.permission.code);
    }
  }
  return Array.from(set);
}
