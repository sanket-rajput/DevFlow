import type { AclScope } from '../schemas/common.js';

/**
 * Checks whether an item belonging to `itemProject` and tagged with `itemGroups`
 * is visible under the caller's `AclScope`.
 *
 * Mirrors the PostgreSQL RPC predicate:
 *   project_key = ANY(allowed_projects)
 *   AND (cardinality(acl_groups) = 0 OR acl_groups && allowed_groups)
 */
export function hasAclAccess(
  itemProject: string,
  itemGroups: readonly string[],
  scope: AclScope,
): boolean {
  if (!scope.allowed_projects.includes(itemProject)) {
    return false;
  }

  if (itemGroups.length === 0) {
    return true;
  }

  if (scope.allowed_groups.length === 0) {
    return false;
  }

  return itemGroups.some((group) => scope.allowed_groups.includes(group));
}
