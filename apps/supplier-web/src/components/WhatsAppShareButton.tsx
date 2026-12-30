"use client";

import { useState } from "react";
import {
  type WhatsAppShareType,
  buildWhatsAppDeepLink,
} from "@/lib/whatsappClient";

interface WhatsAppShareButtonProps {
  storeId: string;
  phoneE164: string;
  assetType: WhatsAppShareType;
  label: string;
  fallbackText: string;
  compact?: boolean;
  onSent?: (statusText: string) => void;
}

export function WhatsAppShareButton({
  storeId,
  phoneE164,
  assetType,
  label,
  fallbackText,
  compact = false,
  onSent,
}: WhatsAppShareButtonProps) {
  const [sending, setSending] = useState(false);
  const [sentBadge, setSentBadge] = useState<string | null>(null);

  async function handleClick() {
    setSending(true);
    try {
      const res = await fetch("/api/whatsapp/send-asset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          assetType,
          phoneE164,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        mode?: "cloud_api" | "mock_log";
        status?: string;
        preview?: string;
      };

      if (res.ok && payload.mode === "cloud_api") {
        setSentBadge("Sent via WhatsApp API");
        onSent?.("Sent automatically via Meta WhatsApp Cloud API.");
        return;
      }

      // Instant fallback: open wa.me pre-filled with formatted message
      const deepLink = buildWhatsAppDeepLink(
        phoneE164,
        payload.preview || fallbackText
      );
      window.open(deepLink, "_blank", "noopener,noreferrer");
      setSentBadge("Opened WhatsApp");
      onSent?.("Opened WhatsApp with formatted message.");
    } catch {
      const deepLink = buildWhatsAppDeepLink(phoneE164, fallbackText);
      window.open(deepLink, "_blank", "noopener,noreferrer");
      setSentBadge("Opened WhatsApp");
    } finally {
      setSending(false);
    }
  }

  return (
    <button
      type="button"
      className="wa-btn"
      disabled={sending}
      onClick={() => void handleClick()}
      style={
        compact
          ? { padding: "6px 10px", fontSize: 12 }
          : undefined
      }
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </svg>
      <span>{sending ? "Sending..." : sentBadge ?? label}</span>
    </button>
  );
}
