export const TDRA_TIMEZONE = "Asia/Dubai"; // GST (UTC+4)
export const TDRA_CALLING_START_HOUR = 9; // 09:00 GST inclusive
export const TDRA_CALLING_END_HOUR = 18; // 18:00 GST exclusive

export interface TdraStoreConsent {
  storeId: string;
  storeName: string;
  tdraOptIn: boolean;
}

export interface TdraEligibilityResult {
  allowed: boolean;
  reason: string;
  gstTimestamp: string;
  gstHour: number;
  gstMinute: number;
}

export class TdraComplianceError extends Error {
  public readonly code = "TDRA_COMPLIANCE_BLOCKED";
  public readonly eligibility: TdraEligibilityResult;

  constructor(eligibility: TdraEligibilityResult) {
    super(eligibility.reason);
    this.name = "TdraComplianceError";
    this.eligibility = eligibility;
  }
}

export function getGstClockParts(date: Date = new Date()): {
  hour: number;
  minute: number;
  formatted: string;
} {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: TDRA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "00";

  const rawHour = Number(lookup("hour"));
  // Intl hour12:false can occasionally return 24 for midnight in some locales.
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(lookup("minute"));
  const formatted = `${lookup("year")}-${lookup("month")}-${lookup("day")} ${String(
    hour
  ).padStart(2, "0")}:${lookup("minute")}:${lookup("second")} GST`;

  return { hour, minute, formatted };
}

/**
 * Enforces UAE TDRA telemarketing compliance:
 * - Store must have explicit opt-in (`tdraOptIn === true`).
 * - Outbound calls are only allowed between 09:00 and 18:00 GST (Asia/Dubai).
 */
export function checkTdraCallingEligibility(
  store: TdraStoreConsent,
  now: Date = new Date()
): TdraEligibilityResult {
  const { hour, minute, formatted } = getGstClockParts(now);

  if (!store.tdraOptIn) {
    return {
      allowed: false,
      reason: `TDRA block: Store "${store.storeName}" (${store.storeId}) has not opted in to outbound replenishment calls.`,
      gstTimestamp: formatted,
      gstHour: hour,
      gstMinute: minute,
    };
  }

  const withinWindow =
    hour >= TDRA_CALLING_START_HOUR && hour < TDRA_CALLING_END_HOUR;

  if (!withinWindow) {
    return {
      allowed: false,
      reason: `TDRA block: Current time (${formatted}) is outside UAE permitted calling hours (09:00-18:00 GST).`,
      gstTimestamp: formatted,
      gstHour: hour,
      gstMinute: minute,
    };
  }

  return {
    allowed: true,
    reason: `TDRA compliant: Store opted in and current time (${formatted}) is within 09:00-18:00 GST.`,
    gstTimestamp: formatted,
    gstHour: hour,
    gstMinute: minute,
  };
}

export function assertTdraCallingAllowed(
  store: TdraStoreConsent,
  now: Date = new Date()
): TdraEligibilityResult {
  const result = checkTdraCallingEligibility(store, now);
  if (!result.allowed) {
    throw new TdraComplianceError(result);
  }
  return result;
}
