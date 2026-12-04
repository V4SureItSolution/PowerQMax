export const SG_TIMEZONE = "Asia/Singapore";

/**
 * Returns current YYYY-MM-DD in Singapore Time (SGT, UTC+8).
 */
export function getSingaporeToday(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SG_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const map = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Returns numeric { year, month (0-11), day } in Singapore Time.
 */
export function getSingaporeDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SG_TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const map = {};
  parts.forEach((p) => {
    map[p.type] = parseInt(p.value, 10);
  });
  return {
    year: map.year,
    month: map.month - 1,
    day: map.day,
  };
}

/**
 * Formats live time in Singapore Time (e.g., "10:15:32 AM SGT").
 */
export function formatSingaporeTime(date = new Date()) {
  return (
    new Intl.DateTimeFormat("en-SG", {
      timeZone: SG_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(date) + " SGT"
  );
}

/**
 * Formats date in Singapore Time (e.g., "Wed, 02 Dec 2026").
 */
export function formatSingaporeDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-SG", {
    timeZone: SG_TIMEZONE,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}
