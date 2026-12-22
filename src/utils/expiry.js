// Shared, date-only expiry helpers.
// Expiry dates from Supabase are calendar dates (YYYY-MM-DD).
// All comparisons use UTC day numbers built from the date parts, so local
// time and daylight-saving changes cannot shift a batch into the wrong day.

export const MS_PER_DAY = 1000 * 60 * 60 * 24;

export const EXPIRY_STATUS = {
  expired: {
    key: "expired",
    label: "EXPIRED",
    level: "error",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
    dotClass: "bg-red-500",
  },
  critical: {
    key: "critical",
    label: "CRITICAL",
    level: "error",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200",
    dotClass: "bg-orange-500",
  },
  warning: {
    key: "warning",
    label: "WARNING",
    level: "warning",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
    dotClass: "bg-amber-500",
  },
  upcoming: {
    key: "upcoming",
    label: "UPCOMING",
    level: "info",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    dotClass: "bg-blue-500",
  },
  safe: {
    key: "safe",
    label: "SAFE",
    level: "success",
    badgeClass: "bg-green-50 text-green-700 border-green-200",
    dotClass: "bg-green-500",
  },
  unknown: {
    key: "unknown",
    label: "UNKNOWN",
    level: "neutral",
    badgeClass: "bg-gray-100 text-gray-600 border-gray-200",
    dotClass: "bg-gray-400",
  },
};

export function parseDateParts(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

// Number of whole days since 1970-01-01 for a calendar date (no time/timezone).
export function dateToDayNumber(dateStr) {
  const parts = parseDateParts(dateStr);
  if (!parts) return null;
  return Math.floor(Date.UTC(parts.y, parts.m - 1, parts.d) / MS_PER_DAY);
}

// Today's calendar date in the user's local timezone, as a day number.
export function todayDayNumber(now = new Date()) {
  return Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS_PER_DAY
  );
}

// Days until expiry. 0 means valid today; negative means already expired.
export function daysRemaining(expiryDate, todayNumber = todayDayNumber()) {
  const expiryNumber = dateToDayNumber(expiryDate);
  if (expiryNumber === null) return null;
  return expiryNumber - todayNumber;
}

// A medicine is valid through its expiry date and expired from the next day.
export function classifyExpiry(expiryDate, todayNumber = todayDayNumber()) {
  const days = daysRemaining(expiryDate, todayNumber);
  if (days === null) return { ...EXPIRY_STATUS.unknown, days: null };

  let key = "safe";
  if (days < 0) key = "expired";
  else if (days <= 30) key = "critical";
  else if (days <= 60) key = "warning";
  else if (days <= 90) key = "upcoming";

  return { ...EXPIRY_STATUS[key], days };
}

export function formatDateOnly(dateStr) {
  const parts = parseDateParts(dateStr);
  if (!parts) return "-";
  const date = new Date(parts.y, parts.m - 1, parts.d);
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDaysRemaining(days) {
  if (days === null || days === undefined) return "Unknown";
  if (days < 0) {
    const n = Math.abs(days);
    return `${n} day${n === 1 ? "" : "s"} ago`;
  }
  if (days === 0) return "Expires today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(value) {
  const number = Number(value);
  return currencyFormatter.format(Number.isFinite(number) ? number : 0);
}

function escapeCsvValue(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename, headers, rows) {
  const lines = [headers, ...rows].map((row) =>
    row.map(escapeCsvValue).join(",")
  );
  // Add a BOM so Excel opens UTF-8 text correctly.
  const blob = new Blob(["\uFEFF", lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
