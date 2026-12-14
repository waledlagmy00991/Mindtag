/**
 * Determines whether the authenticated account is a University-provisioned account
 * (added by Admin/Doctor in the university system) or a self-registered Personal account.
 */
export function isUniversityAccount(user: any | null | undefined): boolean {
  if (!user) return false;
  if (typeof user.isUniversityAccount === 'boolean') return user.isUniversityAccount;
  if (user.accountType === 'University') return true;
  if (user.accountType === 'Personal') return false;
  if (user.role && user.role !== 'Student') return true;
  return Boolean(user.studentId);
}
