export function isUserActiveOrSuspensionExpired(user: {
  status: string;
  suspended_until: Date | null;
}, now = new Date()): boolean {
  return (
    user.status === 'ACTIVE' ||
    (user.status === 'SUSPENDED' &&
      user.suspended_until !== null &&
      user.suspended_until <= now)
  );
}
