export const TDRA_TIMEZONE = "Asia/Dubai"; // GST (UTC+4)
export const TDRA_START_HOUR_GST = 9; // 09:00 GST inclusive
export const TDRA_END_HOUR_GST = 18; // 18:00 GST exclusive

export interface TdraEvaluation {
  allowed: boolean;
  voiceOptIn: boolean;
  withinCallingHours: boolean;
  demoBypass: boolean;
  gstHour: number;
  gstMinute: number;
  formattedGstTime: string;
  reason: string;
}

export function isTdraDemoBypassEnabled(): boolean {
  const serverFlag =
    typeof process !== "undefined" ? process.env?.TDRA_DEMO_BYPASS : undefined;
  const publicFlag =
    typeof process !== "undefined"
      ? process.env?.NEXT_PUBLIC_TDRA_DEMO_BYPASS
      : undefined;

  if (serverFlag !== undefined && serverFlag !== "") {
    return serverFlag.trim().toLowerCase() === "true";
  }
  if (publicFlag !== undefined && publicFlag !== "") {
    return publicFlag.trim().toLowerCase() === "true";
  }
  return false;
}

export function getGstClock(now: Date = new Date()): {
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
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "00";

  const rawHour = Number(pick("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(pick("minute"));
  const formatted = `${String(hour).padStart(2, "0")}:${pick("minute")} GST`;

  return { hour, minute, formatted };
}

/**
 * Enforces UAE TDRA telemarketing rules:
 * 1) Store must have explicit `voiceOptIn === true`.
 * 2) Calling hour in GST (Asia/Dubai, UTC+4) must be within 09:00-18:00.
 */
export function evaluateTdraCompliance(params: {
  storeName: string;
  voiceOptIn: boolean;
  overrideGstHour?: number | null;
  demoBypass?: boolean;
  now?: Date;
}): TdraEvaluation {
  const clock = getGstClock(params.now);
  const gstHour =
    typeof params.overrideGstHour === "number" &&
    Number.isInteger(params.overrideGstHour) &&
    params.overrideGstHour >= 0 &&
    params.overrideGstHour <= 23
      ? params.overrideGstHour
      : clock.hour;
  const gstMinute =
    typeof params.overrideGstHour === "number" ? 0 : clock.minute;
  const formattedGstTime =
    typeof params.overrideGstHour === "number"
      ? `${String(gstHour).padStart(2, "0")}:00 GST (Simulated)`
      : clock.formatted;

  const withinCallingHours =
    gstHour >= TDRA_START_HOUR_GST && gstHour < TDRA_END_HOUR_GST;
  const demoBypass = Boolean(params.demoBypass || isTdraDemoBypassEnabled());

  if (!params.voiceOptIn) {
    return {
      allowed: false,
      voiceOptIn: false,
      withinCallingHours,
      demoBypass,
      gstHour,
      gstMinute,
      formattedGstTime,
      reason: `TDRA Blocked: "${params.storeName}" has voice_opt_in disabled. Enable opt-in before calling.`,
    };
  }

  if (demoBypass) {
    return {
      allowed: true,
      voiceOptIn: true,
      withinCallingHours,
      demoBypass: true,
      gstHour,
      gstMinute,
      formattedGstTime,
      reason: `Demo Mode: 24/7 Calling Enabled (${formattedGstTime}; TDRA 09:00-18:00 GST window bypassed).`,
    };
  }

  if (!withinCallingHours) {
    return {
      allowed: false,
      voiceOptIn: true,
      withinCallingHours: false,
      demoBypass: false,
      gstHour,
      gstMinute,
      formattedGstTime,
      reason: `TDRA Blocked: ${formattedGstTime} is outside UAE permitted calling hours (09:00-18:00 GST).`,
    };
  }

  return {
    allowed: true,
    voiceOptIn: true,
    withinCallingHours: true,
    demoBypass: false,
    gstHour,
    gstMinute,
    formattedGstTime,
    reason: `TDRA Compliant: Opted in and ${formattedGstTime} is within 09:00-18:00 GST.`,
  };
}
