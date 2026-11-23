export function getReportDisplayName(
  user: {
    first_name: string | null;
    last_name_paternal: string | null;
    last_name_maternal: string | null;
  },
  fallback: string
): string {
  const name = [
    user.first_name,
    user.last_name_paternal,
    user.last_name_maternal,
  ]
    .filter((part): part is string => Boolean(part?.trim()))
    .map((part) => part.trim())
    .join(" ");

  return name || fallback;
}

export function formatReportAuthorName(authorName: string): string {
  const nameParts = authorName.trim().split(/\s+/);
  if (nameParts.length < 2) {
    return authorName;
  }

  const lastName = nameParts[nameParts.length - 1];
  return `${nameParts[0]} ${lastName[0]}.`;
}

export function formatReportTime(createdAt: string): string {
  return new Date(createdAt)
    .toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    .toLowerCase();
}

export function formatScheduledDate(date: string): string {
  return new Date(date).toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}
