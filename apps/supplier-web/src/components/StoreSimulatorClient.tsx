"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { PROMO_TYPES } from "@/lib/catalog";
import { PortalNav } from "./PortalNav";
import { MyWishlistCard } from "./MyWishlistCard";
import type { StoreWishlistItem } from "@/lib/wishlistService";
import {
  calculateCartTotals,
  calculateTierPromotionImpact,
  formatAed,
} from "@/lib/pricing";
import type {
  StoreDashboardData,
  StoreInventoryView,
  StoreOrderView,
  StorePromotionView,
  SupportedVoiceLanguage,
} from "@/lib/storeService";
import { evaluateTdraCompliance } from "@/lib/tdra";
import { sanitizeForSpeech } from "@/lib/speechSanitizer";

interface CartLineState {
  skuId: string;
  skuName: string;
  unitLabel: string;
  qty: number;
  unitPriceAed: number;
  discountPct: number;
  promotionId: string | null;
  platformCommissionPct: number;
}

interface VoiceChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  isError?: boolean;
  toolTrace?: Array<{
    tool: string;
    args: Record<string, unknown>;
    result: Record<string, unknown>;
  }>;
}

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

const VOICE_LANGUAGES: Array<{
  code: SupportedVoiceLanguage;
  speechLocale: string;
  label: string;
  sampleConfirm: string;
}> = [
  {
    code: "hi",
    speechLocale: "hi-IN",
    label: "हिन्दी (Hindi)",
    sampleConfirm: "Haan, confirm order karo.",
  },
  {
    code: "ml",
    speechLocale: "ml-IN",
    label: "മലയാളം (Malayalam)",
    sampleConfirm: "അതെ, ഓർഡർ കൺഫേം ചെയ്യൂ.",
  },
  {
    code: "ar",
    speechLocale: "ar-AE",
    label: "العربية (Arabic)",
    sampleConfirm: "نعم، اعتمد الطلب.",
  },
  {
    code: "en",
    speechLocale: "en-IN",
    label: "English",
    sampleConfirm: "Confirm order",
  },
];

export function StoreSimulatorClient({
  initialData,
  sessionUser,
  initialWishlist = [],
  wishlistTableReady = true,
}: {
  initialData: StoreDashboardData;
  sessionUser: SessionUser | null;
  initialWishlist?: StoreWishlistItem[];
  wishlistTableReady?: boolean;
}) {
  const [data, setData] = useState<StoreDashboardData>(initialData);
  const [wishlistItems, setWishlistItems] =
    useState<StoreWishlistItem[]>(initialWishlist);
  const [loadingStore, setLoadingStore] = useState(false);

  // Cart state
  const [cart, setCart] = useState<CartLineState[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartPulse, setCartPulse] = useState(false);
  const [cartToast, setCartToast] = useState<string | null>(null);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const cartFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  // Voice simulator state
  const [voiceLang, setVoiceLang] = useState<SupportedVoiceLanguage>(
    initialData.selectedStore.preferredLanguage
  );
  const [simulatedGstHour, setSimulatedGstHour] = useState<number | null>(null);
  const [messages, setMessages] = useState<VoiceChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [callingAgent, setCallingAgent] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Neural TTS + Browser Web Speech API (STT) state
  const [speechSupported, setSpeechSupported] = useState(false);
  const [voiceAudioReply, setVoiceAudioReply] = useState(true);
  const [voicePersona, setVoicePersona] = useState<"male" | "female">("male");
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const finalTranscriptRef = useRef("");
  const pointerDownAtRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);
  const sendVoiceTurnRef = useRef<(userText?: string) => Promise<void>>(
    async () => {}
  );

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: BrowserSpeechRecognitionCtor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
    };
    setSpeechSupported(
      Boolean(win.SpeechRecognition || win.webkitSpeechRecognition)
    );

    return () => {
      if (cartFeedbackTimerRef.current) {
        clearTimeout(cartFeedbackTimerRef.current);
      }
      recognitionRef.current?.abort();
      ttsAbortRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const liveTdraStatus = useMemo(
    () =>
      evaluateTdraCompliance({
        storeName: data.selectedStore.name,
        voiceOptIn: data.selectedStore.voiceOptIn,
        overrideGstHour: simulatedGstHour,
      }),
    [data.selectedStore.name, data.selectedStore.voiceOptIn, simulatedGstHour]
  );

  const cartSummary = useMemo(() => calculateCartTotals(cart), [cart]);

  const lowStockItems = useMemo(
    () => data.inventory.filter((item) => item.isLowStock),
    [data.inventory]
  );

  async function refreshStore(storeId: string) {
    setLoadingStore(true);
    try {
      const res = await fetch(
        `/api/store?storeId=${encodeURIComponent(storeId)}`
      );
      if (!res.ok) throw new Error("Failed to load store data.");
      const next = (await res.json()) as StoreDashboardData;
      setData(next);
      setVoiceLang(next.selectedStore.preferredLanguage);
      setCart([]);
      setMessages([]);
      setOrderMessage(null);
      setOrderError(null);
      setVoiceError(null);
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : "Could not load store."
      );
    } finally {
      setLoadingStore(false);
    }
  }

  async function handleToggleVoiceOptIn() {
    const nextOptIn = !data.selectedStore.voiceOptIn;
    try {
      const res = await fetch("/api/store", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: data.selectedStore.id,
          voiceOptIn: nextOptIn,
        }),
      });
      const payload = (await res.json()) as {
        store?: StoreDashboardData["selectedStore"];
        error?: string;
      };
      if (!res.ok || !payload.store) {
        throw new Error(payload.error ?? "Failed to update TDRA opt-in.");
      }
      setData((prev) => ({
        ...prev,
        selectedStore: payload.store!,
        stores: prev.stores.map((s) =>
          s.id === payload.store!.id ? payload.store! : s
        ),
      }));
      setVoiceError(null);
    } catch (err) {
      setVoiceError(
        err instanceof Error ? err.message : "Failed to update TDRA opt-in."
      );
    }
  }

  async function handleSelectLanguage(lang: SupportedVoiceLanguage) {
    setVoiceLang(lang);
    await fetch("/api/store", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: data.selectedStore.id,
        preferredLanguage: lang,
      }),
    }).catch(() => undefined);
  }

  useEffect(() => {
    if (!cartOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCartOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cartOpen]);

  function triggerCartFeedback(itemLabel: string) {
    setCartPulse(false);
    requestAnimationFrame(() => setCartPulse(true));
    setCartToast(`Added ${itemLabel} to Cart`);
    if (cartFeedbackTimerRef.current) {
      clearTimeout(cartFeedbackTimerRef.current);
    }
    cartFeedbackTimerRef.current = setTimeout(() => {
      setCartPulse(false);
      setCartToast(null);
    }, 1800);
  }

  function addInventoryItemToCart(item: StoreInventoryView, qty: number) {
    if (qty <= 0) return;
    setOrderMessage(null);
    setOrderError(null);

    // Automatically match any active promotion if qty meets targetPromoQty
    const matchingPromo = data.promotions
      .filter((p) => p.skuId === item.skuId && qty >= p.targetPromoQty)
      .sort((a, b) => b.discountPct - a.discountPct)[0];

    setCart((prev) => {
      const nextLine: CartLineState = {
        skuId: item.skuId,
        skuName: item.nameEn,
        unitLabel: item.unitLabel,
        qty,
        unitPriceAed: item.unitPriceAed,
        discountPct: matchingPromo ? matchingPromo.discountPct : 0,
        promotionId: matchingPromo ? matchingPromo.id : null,
        platformCommissionPct: matchingPromo
          ? matchingPromo.platformCommissionPct
          : 0,
      };
      const exists = prev.some((c) => c.skuId === item.skuId);
      if (exists) {
        return prev.map((c) => (c.skuId === item.skuId ? nextLine : c));
      }
      return [...prev, nextLine];
    });
    triggerCartFeedback(item.nameEn);
  }

  function acceptPromotionUpsell(promo: StorePromotionView) {
    setOrderMessage(null);
    setOrderError(null);
    setCart((prev) => {
      const nextLine: CartLineState = {
        skuId: promo.skuId,
        skuName: promo.skuName,
        unitLabel: promo.unitLabel,
        qty: promo.targetPromoQty,
        unitPriceAed: promo.unitPriceAed,
        discountPct: promo.discountPct,
        promotionId: promo.id,
        platformCommissionPct: promo.platformCommissionPct,
      };
      const exists = prev.some((c) => c.skuId === promo.skuId);
      if (exists) {
        return prev.map((c) => (c.skuId === promo.skuId ? nextLine : c));
      }
      return [...prev, nextLine];
    });
    triggerCartFeedback(promo.skuName);
  }

  function removeFromCart(skuId: string) {
    setCart((prev) => prev.filter((c) => c.skuId !== skuId));
  }

  async function handleConfirmCartOrder() {
    if (cart.length === 0) return;
    setPlacingOrder(true);
    setOrderMessage(null);
    setOrderError(null);

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: data.selectedStore.id,
          sourceChannel: "APP",
          items: cart.map((c) => ({
            skuId: c.skuId,
            qty: c.qty,
            promotionId: c.promotionId,
          })),
        }),
      });
      const payload = (await res.json()) as {
        order?: StoreOrderView;
        error?: string;
      };
      if (!res.ok || !payload.order) {
        throw new Error(payload.error ?? "Failed to place order.");
      }

      setCart([]);
      setOrderMessage(
        `Order #${payload.order.storeOrderNumber} confirmed in Supabase (${formatAed(
          payload.order.totalAed
        )} incl. 5% VAT).`
      );
      setData((prev) => ({
        ...prev,
        recentOrders: [payload.order!, ...prev.recentOrders],
      }));
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : "Order confirmation failed."
      );
    } finally {
      setPlacingOrder(false);
    }
  }

  async function sendVoiceTurn(userText?: string) {
    setCallingAgent(true);
    setVoiceError(null);

    const nextMessages: VoiceChatMessage[] = userText
      ? [
          ...messages,
          {
            id: `u-${Date.now()}`,
            role: "user",
            text: userText,
          },
        ]
      : messages;

    if (userText) {
      setMessages(nextMessages);
      setChatInput("");
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20_000);

    try {
      const res = await fetch("/api/voice-sim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          storeId: data.selectedStore.id,
          language: voiceLang,
          overrideGstHour: simulatedGstHour,
          messages: nextMessages
            .filter((m) => !m.isError)
            .map((m) => ({ role: m.role, text: m.text })),
          cart: cart.map((c) => ({
            skuId: c.skuId,
            qty: c.qty,
            promotionId: c.promotionId,
          })),
        }),
      });

      const rawText = await res.text();
      let payload: {
        reply?: string;
        language?: SupportedVoiceLanguage;
        toolTrace?: VoiceChatMessage["toolTrace"];
        createdOrder?: StoreOrderView | null;
        createdWishlistItem?: StoreWishlistItem | null;
        cartConfirmed?: boolean;
        updatedCart?: CartLineState[] | null;
        error?: string;
      } = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
      } catch {
        payload = {
          error: `Unexpected server response (${res.status}): ${rawText.slice(
            0,
            180
          )}`,
        };
      }

      if (!res.ok || !payload.reply) {
        throw new Error(
          payload.error ?? `Voice AI request failed (HTTP ${res.status}).`
        );
      }

      const cleanReply = sanitizeForSpeech(payload.reply);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: cleanReply,
          toolTrace: payload.toolTrace,
        },
      ]);

      if (payload.updatedCart && !payload.createdOrder) {
        setCart(payload.updatedCart);
      }

      if (payload.createdWishlistItem) {
        setWishlistItems((prev) => [payload.createdWishlistItem!, ...prev]);
      }

      if (payload.createdOrder) {
        if (payload.cartConfirmed) {
          setCart([]);
        }
        setOrderMessage(
          `Order #${payload.createdOrder.storeOrderNumber} confirmed in Supabase via Voice AI (${formatAed(
            payload.createdOrder.totalAed
          )} incl. 5% VAT).`
        );
        setData((prev) => ({
          ...prev,
          recentOrders: [payload.createdOrder!, ...prev.recentOrders],
        }));
      }

      if (voiceAudioReply) {
        void playNeuralVoice(cleanReply, payload.language ?? voiceLang);
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error && err.name === "AbortError"
          ? "Voice AI request timed out after 20 seconds. Please try again."
          : err instanceof Error
          ? err.message
          : "Voice simulator error.";
      setVoiceError(errorMessage);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: `Error: ${errorMessage}`,
          isError: true,
        },
      ]);
    } finally {
      clearTimeout(timeoutId);
      setCallingAgent(false);
    }
  }

  sendVoiceTurnRef.current = sendVoiceTurn;

  function stopSpeaking() {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }

  function speakWithBrowserFallback(cleanText: string, speechLocale: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setIsSpeaking(false);
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = speechLocale;
    utterance.rate = 1.0;

    const voices = synth.getVoices();
    const langPrefix = speechLocale.split("-")[0].toLowerCase();
    const matchedVoice =
      voices.find(
        (v) => v.lang.toLowerCase() === speechLocale.toLowerCase()
      ) ?? voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    synth.speak(utterance);
  }

  async function playNeuralVoice(text: string, codeSwitchLang: string) {
    const cleanText = sanitizeForSpeech(text);
    if (!cleanText) return;

    stopSpeaking();

    const abortController = new AbortController();
    ttsAbortRef.current = abortController;
    setIsSpeaking(true);

    const localeMeta =
      VOICE_LANGUAGES.find((l) => l.code === codeSwitchLang) ?? activeLangMeta;

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abortController.signal,
        body: JSON.stringify({
          text: cleanText,
          codeSwitchLang,
          voiceGender: voicePersona,
        }),
      });

      if (!res.ok) {
        throw new Error(`TTS returned HTTP ${res.status}`);
      }

      const audioBlob = await res.blob();
      if (abortController.signal.aborted) return;

      const objectUrl = URL.createObjectURL(audioBlob);
      audioUrlRef.current = objectUrl;

      const audio = new Audio(objectUrl);
      audioRef.current = audio;

      audio.onended = () => {
        if (audioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          audioUrlRef.current = null;
        }
        if (audioRef.current === audio) {
          audioRef.current = null;
        }
        setIsSpeaking(false);
      };

      audio.onerror = () => {
        if (audioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          audioUrlRef.current = null;
        }
        setIsSpeaking(false);
      };

      await audio.play();
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      // Silent last-resort browser SpeechSynthesis fallback if /api/tts fails
      speakWithBrowserFallback(cleanText, localeMeta.speechLocale);
    }
  }

  function startListening() {
    if (callingAgent || isListening) return;

    const win = window as unknown as {
      SpeechRecognition?: BrowserSpeechRecognitionCtor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
    };
    const SpeechRecCtor =
      win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setVoiceError(
        "Web Speech API (SpeechRecognition) is not supported in this browser. Try Chrome or Edge on desktop/Android."
      );
      return;
    }

    stopSpeaking();
    setVoiceError(null);
    setInterimTranscript("");
    finalTranscriptRef.current = "";

    const recognition = new SpeechRecCtor();
    recognition.lang = activeLangMeta.speechLocale;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? "";
        if (res.isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interim += transcript;
        }
      }

      if (finalChunk.trim()) {
        finalTranscriptRef.current = `${finalTranscriptRef.current} ${finalChunk}`.trim();
      }
      setInterimTranscript(
        (finalTranscriptRef.current + " " + interim).trim()
      );
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      setVoiceError(`Microphone error (${event.error}). Check mic permission.`);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      const spoken = finalTranscriptRef.current.trim();
      finalTranscriptRef.current = "";
      setInterimTranscript("");
      recognitionRef.current = null;

      if (spoken) {
        void sendVoiceTurnRef.current(spoken);
      }
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    try {
      recognition.start();
    } catch (err) {
      setIsListening(false);
      setVoiceError(
        err instanceof Error ? err.message : "Could not start microphone."
      );
    }
  }

  function stopListening() {
    recognitionRef.current?.stop();
  }

  function handleMicPointerDown() {
    if (callingAgent) return;
    pointerDownAtRef.current = Date.now();
    if (!isListening) {
      suppressNextClickRef.current = true;
      startListening();
    }
  }

  function handleMicPointerUp() {
    const downAt = pointerDownAtRef.current;
    pointerDownAtRef.current = null;
    if (downAt !== null && Date.now() - downAt >= 350 && isListening) {
      suppressNextClickRef.current = true;
      stopListening();
    }
  }

  function handleMicClick() {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }

  const activeLangMeta =
    VOICE_LANGUAGES.find((l) => l.code === voiceLang) ?? VOICE_LANGUAGES[0];

  return (
    <div className="portal-shell">
      <header className="topbar store-topbar">
        <div>
          <span className="brand-eyebrow">
            GCC Baqala App • Store &amp; Voice AI Simulator
          </span>
          <h1>Baqala Replenishment &amp; Upsell</h1>
          <p>
            Live Supabase store inventory (&lt; 4 days remaining alerts),
            supplier volume-tier &amp; new-brand cross-sell upsells in AED + 5%
            UAE VAT, and multilingual Gemini AI voice simulator.
          </p>
        </div>

        <div className="header-actions-wrap">
          <PortalNav activePath="/store" sessionUser={sessionUser} />
          <button
            type="button"
            className={`cart-trigger-btn ${
              cartPulse ? "cart-trigger-pulse" : ""
            }`}
            onClick={() => setCartOpen(true)}
            aria-label="Open Order Cart"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            <span className="cart-count-badge">{cart.length}</span>
            <span className="cart-total-label">
              {formatAed(cartSummary.totalAed)}
            </span>
          </button>
        </div>
      </header>

      {cartToast && (
        <div className="cart-toast-pill" role="status" aria-live="polite">
          {cartToast}
        </div>
      )}

      {/* Store Selector Bar */}
      <section className="store-toolbar-modern" aria-label="Store Selector">
        <div className="store-select-group">
          {sessionUser?.role === "store_owner" ? (
            <div className="store-locked-badge">
              <span>
                {data.selectedStore.name} ({data.selectedStore.emirate})
              </span>
            </div>
          ) : (
            <>
              <label
                htmlFor="storeSelector"
                style={{ fontWeight: 700, fontSize: 13 }}
              >
                Select Baqala:
              </label>
              <select
                id="storeSelector"
                value={data.selectedStore.id}
                disabled={loadingStore}
                onChange={(e) => refreshStore(e.target.value)}
              >
                {data.stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name} ({store.emirate})
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="store-pills-row">
          <span className="pill">
            Owner: {data.selectedStore.ownerName} •{" "}
            {data.selectedStore.phoneE164}
          </span>
          <span
            className={`pill ${
              lowStockItems.length > 0 ? "" : "pill-green"
            }`}
          >
            Low Stock (&lt; 4d): {lowStockItems.length} SKUs
          </span>
          <span className="pill pill-green">
            Active Promos: {data.promotions.length}
          </span>
        </div>
      </section>

      <main className="store-grid-layout">
        {/* Main Column (order-2 on mobile, order-1 col-span-7 on desktop) */}
        <div className="store-main-col">
          {/* 1. Store Inventory & Low-Stock Alerts */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  Store Inventory &amp; Daily Demand
                </h2>
                <p className="card-subtitle">
                  SKUs with under 4 days remaining trigger replenishment alerts.
                </p>
              </div>
              <span className="pill">
                {data.inventory.length} SKUs • Scroll
              </span>
            </div>

            <div className="store-scroll-list">
              <div className="sku-list">
                {data.inventory.map((item) => {
                  const isCritical =
                    !item.isNewLaunch && item.isLowStock && item.daysRemaining < 2;
                  const cardVariant = item.isNewLaunch
                    ? ""
                    : isCritical
                      ? "sku-card-urgent"
                      : item.isLowStock
                        ? "sku-card-low"
                        : "";

                  return (
                    <div key={item.id} className={`sku-card ${cardVariant}`}>
                      <div className="sku-card-top">
                        <span className="sku-card-title">{item.nameEn}</span>
                        {item.isNewLaunch ? (
                          <span className="badge-cross-sell">New Launch</span>
                        ) : isCritical ? (
                          <span className="badge-urgent">
                            Critical • {item.daysRemaining}d left
                          </span>
                        ) : item.isLowStock ? (
                          <span className="badge-low">
                            Low Stock • {item.daysRemaining}d left
                          </span>
                        ) : (
                          <span className="badge-ok">
                            {item.daysRemaining}d cover
                          </span>
                        )}
                      </div>

                      <div className="sku-card-bottom">
                        <div className="sku-card-meta">
                          <span>
                            Stock:{" "}
                            <strong>
                              {item.currentStockQty} {item.unitLabel}
                            </strong>
                          </span>
                          <span>
                            Demand: {item.avgDailySalesQty}/{item.unitLabel}/day
                          </span>
                          <span>
                            Unit:{" "}
                            <strong>
                              {formatAed(item.unitPriceAed)}/{item.unitLabel}
                            </strong>
                          </span>
                        </div>

                        {item.recommendedOrderQty > 0 && (
                          <button
                            type="button"
                            className="btn-ghost sku-order-btn"
                            onClick={() =>
                              addInventoryItemToCart(
                                item,
                                item.recommendedOrderQty
                              )
                            }
                          >
                            + Order {item.recommendedOrderQty} {item.unitLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 2. Active Supplier Volume-Tier & Cross-Sell Promos */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  Active Supplier Upsells &amp; Cross-Sells
                </h2>
                <p className="card-subtitle">
                  Detected directly from Supabase `supplier_promotions`. Click
                  Accept Upsell to update your cart with deterministic AED + 5%
                  VAT pricing.
                </p>
              </div>
              <span className="pill">
                {data.promotions.length} Promos • Scroll
              </span>
            </div>

            <div className="store-scroll-list">
              <div className="offer-list">
              {data.promotions.map((promo) => {
                const isCrossSell =
                  promo.promoType === PROMO_TYPES.NEW_BRAND_BONUS;
                const impact =
                  !isCrossSell && promo.targetPromoQty > promo.triggerMinQty
                    ? calculateTierPromotionImpact({
                        unitPriceAed: promo.unitPriceAed,
                        triggerQty: promo.triggerMinQty,
                        promoQty: promo.targetPromoQty,
                        discountPct: promo.discountPct,
                      })
                    : null;

                const inCartWithPromo = cart.some(
                  (c) => c.promotionId === promo.id
                );

                return (
                  <article key={promo.id} className="offer-card">
                    <div className="offer-top">
                      <div>
                        <span
                          className={
                            isCrossSell ? "badge-cross-sell" : "badge-ok"
                          }
                        >
                          {isCrossSell
                            ? "NEW BRAND CROSS-SELL"
                            : "VOLUME TIER UPSELL"}
                        </span>
                        <h3 className="offer-title" style={{ marginTop: 6 }}>
                          {promo.skuName}
                        </h3>
                        <div className="offer-supplier">
                          {promo.supplierName} — {promo.pitchHintEn}
                        </div>
                      </div>

                      <button
                        type="button"
                        className="btn-inline"
                        onClick={() => acceptPromotionUpsell(promo)}
                      >
                        {inCartWithPromo ? "Accepted ✓" : "Accept Upsell"}
                      </button>
                    </div>

                    <div className="offer-metrics">
                      <div className="metric-item">
                        <span>Target Qty</span>
                        <strong>
                          {promo.targetPromoQty} {promo.unitLabel}
                        </strong>
                      </div>
                      <div className="metric-item">
                        <span>Discount</span>
                        <strong>{promo.discountPct}% off</strong>
                      </div>
                      <div className="metric-item">
                        <span>Unit Price</span>
                        <strong>{formatAed(promo.unitPriceAed)}</strong>
                      </div>
                      <div className="metric-item">
                        <span>Promo Total (incl. 5% VAT)</span>
                        <strong>
                          {impact
                            ? formatAed(impact.promoTierOrder.totalAed)
                            : formatAed(
                                calculateCartTotals([
                                  {
                                    skuId: promo.skuId,
                                    skuName: promo.skuName,
                                    unitLabel: promo.unitLabel,
                                    qty: promo.targetPromoQty,
                                    unitPriceAed: promo.unitPriceAed,
                                    discountPct: promo.discountPct,
                                    promotionId: promo.id,
                                  },
                                ]).totalAed
                              )}
                        </strong>
                      </div>
                    </div>
                  </article>
                );
              })}
              </div>
            </div>
          </section>

          {/* My Wishlist (Back-in-Stock & Demand Capture) */}
          <MyWishlistCard
            storeId={data.selectedStore.id}
            items={wishlistItems}
            tableReady={wishlistTableReady}
            onItemsChange={setWishlistItems}
          />

          {/* Confirmed Orders Persisted in Supabase */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  Recent Confirmed Orders ({data.recentOrders.length})
                </h2>
                <p className="card-subtitle">
                  Live rows from Supabase `orders` &amp; `order_items`.
                </p>
              </div>
            </div>

            {data.recentOrders.length === 0 ? (
              <p className="card-subtitle">
                No orders yet for {data.selectedStore.name}. Confirm from the
                cart or via the Voice AI simulator.
              </p>
            ) : (
              <div className="form-stack">
                {data.recentOrders.map((order) => (
                  <div key={order.id} className="offer-card">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <span className="status-badge status-active">
                          {order.sourceChannel} • {order.status}
                        </span>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: "var(--text)",
                            marginTop: 4,
                          }}
                        >
                          Order #{order.storeOrderNumber} •{" "}
                          {order.fulfillmentStatus}
                        </div>
                      </div>
                      <strong style={{ fontSize: 16 }}>
                        {formatAed(order.totalAed)}
                      </strong>
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--text-muted)",
                        marginTop: 8,
                      }}
                    >
                      {order.items
                        .map(
                          (it) =>
                            `${it.qty} ${it.unitLabel} ${it.skuName}${
                              it.discountAed > 0
                                ? ` (-${formatAed(it.discountAed)})`
                                : ""
                            }`
                        )
                        .join(" • ")}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--text-muted)",
                        marginTop: 4,
                      }}
                    >
                      Subtotal: {formatAed(order.subtotalAed)} • Discount: -
                      {formatAed(order.discountAed)} • 5% VAT:{" "}
                      {formatAed(order.vatAed)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column (order-1 on mobile, order-2 col-span-5 sticky on desktop): Intact Test Live Gemini AI Agent */}
        <div className="store-voice-col">
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Test Live Gemini AI Agent</h2>
                <p className="card-subtitle">
                  Interactive multilingual voice simulator powered by{" "}
                  <code>/api/voice-sim</code> with zero LLM math &amp; UAE TDRA
                  compliance.
                </p>
              </div>
            </div>

            {/* TDRA Opt-in & Calling Hours Controls */}
            <div className="preview-box" style={{ marginBottom: 14 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 8,
                }}
              >
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={data.selectedStore.voiceOptIn}
                    onChange={handleToggleVoiceOptIn}
                  />
                  TDRA Voice Call Opt-In (`voice_opt_in`)
                </label>

                <select
                  aria-label="Simulate GST Calling Hour"
                  value={simulatedGstHour === null ? "live" : String(simulatedGstHour)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSimulatedGstHour(val === "live" ? null : Number(val));
                  }}
                  style={{
                    padding: "5px 8px",
                    borderRadius: 6,
                    border: "1px solid var(--border)",
                    fontSize: 12,
                  }}
                >
                  <option value="live">Clock: Live GST</option>
                  <option value="10">Test 10:00 GST (Allowed)</option>
                  <option value="21">Test 21:00 GST (TDRA Blocked)</option>
                </select>
              </div>

              <div
                className={`alert ${
                  liveTdraStatus.allowed ? "alert-success" : "alert-error"
                }`}
              >
                {liveTdraStatus.reason}
              </div>
            </div>

            {/* Language & Voice Persona Selector */}
            <div style={{ marginBottom: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "var(--text-muted)",
                  }}
                >
                  Agent Spoken Language:
                </span>

                <select
                  aria-label="Voice Persona"
                  value={voicePersona}
                  onChange={(e) =>
                    setVoicePersona(
                      e.target.value === "female" ? "female" : "male"
                    )
                  }
                  style={{
                    padding: "5px 8px",
                    borderRadius: 6,
                    border: "1px solid var(--border)",
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  <option value="male">Warm Male — Sales Rep</option>
                  <option value="female">Friendly Female — Order Desk</option>
                </select>
              </div>
              <div className="lang-pills">
                {VOICE_LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    className={`lang-pill ${
                      voiceLang === lang.code ? "lang-pill-active" : ""
                    }`}
                    onClick={() => handleSelectLanguage(lang.code)}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="btn-primary"
              disabled={callingAgent}
              onClick={() => sendVoiceTurn()}
              style={{ marginBottom: 10 }}
            >
              {callingAgent
                ? "Gemini AI Agent Running Tools..."
                : messages.length === 0
                ? `Start AI Replenishment Call (${activeLangMeta.code.toUpperCase()})`
                : "Ask Agent to Re-Check Stock & Promos"}
            </button>

            {/* Browser Mic (SpeechRecognition) + Voice Audio Reply (speechSynthesis) */}
            <div className="voice-controls-bar">
              <button
                type="button"
                className={`btn-mic ${isListening ? "btn-mic-listening" : ""}`}
                disabled={callingAgent || !speechSupported}
                onPointerDown={handleMicPointerDown}
                onPointerUp={handleMicPointerUp}
                onClick={handleMicClick}
                title={`Web Speech API (${activeLangMeta.speechLocale})`}
              >
                {isListening
                  ? `Listening (${activeLangMeta.speechLocale}) — Tap/Release to Send`
                  : `Hold / Click to Speak (${activeLangMeta.speechLocale})`}
              </button>

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={voiceAudioReply}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setVoiceAudioReply(next);
                      if (!next) stopSpeaking();
                    }}
                  />
                  Voice Audio Reply
                </label>

                {isSpeaking && (
                  <>
                    <span className="speaking-pulse-pill">Speaking...</span>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={stopSpeaking}
                    >
                      Stop Audio
                    </button>
                  </>
                )}
              </div>
            </div>

            {!speechSupported && (
              <div className="card-subtitle" style={{ marginBottom: 8 }}>
                Microphone speech-to-text requires Chrome or Edge Web Speech
                API; you can still type or use quick replies below.
              </div>
            )}

            {isListening && (
              <div className="voice-interim-pill">
                <strong>Listening ({activeLangMeta.speechLocale}):</strong>{" "}
                {interimTranscript || "Speak now (e.g. 'confirm order')..."}
              </div>
            )}

            {voiceError && (
              <div className="alert alert-error" style={{ marginBottom: 10 }}>
                {voiceError}
              </div>
            )}

            {/* Conversation Transcript */}
            <div
              className="chat-box"
              dir={voiceLang === "ar" ? "rtl" : "ltr"}
            >
              {messages.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Click <strong>Start AI Replenishment Call</strong> or{" "}
                  <strong>Hold / Click to Speak</strong> to talk with Gemini in{" "}
                  {activeLangMeta.label} ({activeLangMeta.speechLocale}). Saying{" "}
                  <em>&ldquo;confirm order&rdquo;</em> persists your current cart
                  to Supabase.
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`chat-bubble ${
                      msg.role === "user"
                        ? "chat-bubble-user"
                        : "chat-bubble-assistant"
                    }`}
                  >
                    <div style={{ whiteSpace: "pre-wrap" }}>{msg.text}</div>
                    {msg.role === "assistant" && !msg.isError && (
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ fontSize: 11, padding: "2px 7px" }}
                          onClick={() =>
                            void playNeuralVoice(msg.text, voiceLang)
                          }
                        >
                          Replay Voice ({voicePersona === "male" ? "Male" : "Female"})
                        </button>
                      </div>
                    )}
                    {msg.toolTrace && msg.toolTrace.length > 0 && (
                      <div style={{ marginTop: 6 }}>
                        {msg.toolTrace.map((t, idx) => (
                          <span key={`${msg.id}-${idx}`} className="tool-trace-chip">
                            Tool: {t.tool}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Quick Reply & Input */}
            <div style={{ marginTop: 10 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={callingAgent}
                  onClick={() => sendVoiceTurn(activeLangMeta.sampleConfirm)}
                  style={{ fontSize: 12 }}
                >
                  Quick Reply: &ldquo;{activeLangMeta.sampleConfirm}&rdquo;
                </button>
                {cart.length > 0 && (
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={callingAgent}
                    onClick={() => sendVoiceTurn("confirm order")}
                    style={{ fontSize: 12 }}
                  >
                    Voice Confirm Cart ({formatAed(cartSummary.totalAed)})
                  </button>
                )}
              </div>

              <form
                className="chat-input-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (chatInput.trim()) {
                    sendVoiceTurn(chatInput.trim());
                  }
                }}
              >
                <input
                  type="text"
                  dir={voiceLang === "ar" ? "rtl" : "ltr"}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Reply as the baqala store owner..."
                />
                <button
                  type="submit"
                  className="btn-inline"
                  disabled={callingAgent || !chatInput.trim()}
                >
                  Send
                </button>
              </form>
            </div>
          </section>
        </div>
      </main>

      {/* Slide-Over Order Cart Drawer */}
      {cartOpen && (
        <div
          className="cart-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Order Cart"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setCartOpen(false);
            }
          }}
        >
          <div className="cart-drawer-panel">
            <div className="cart-drawer-header">
              <div>
                <h2 className="card-title">Order Cart (AED + 5% UAE VAT)</h2>
                <p className="card-subtitle">
                  Calculated deterministically in integer fils and saved to
                  PostgreSQL `orders` &amp; `order_items`.
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost"
                aria-label="Close Cart"
                onClick={() => setCartOpen(false)}
                style={{ padding: "4px 10px", fontSize: 16 }}
              >
                ✕
              </button>
            </div>

            <div className="cart-drawer-body">
              {cart.length === 0 ? (
                <p className="card-subtitle">
                  Cart is empty. Add a low-stock SKU or click{" "}
                  <strong>Accept Upsell</strong>.
                </p>
              ) : (
                <div className="form-stack">
                  {cartSummary.lines.map((line) => (
                    <div key={line.skuId} className="inv-row">
                      <div>
                        <strong>{line.skuName}</strong>
                        <div
                          style={{ fontSize: 12, color: "var(--text-muted)" }}
                        >
                          {line.qty} {line.unitLabel} ×{" "}
                          {formatAed(line.unitPriceAed)}
                          {line.discountPct > 0
                            ? ` (-${line.discountPct}% / -${formatAed(
                                line.discountAed
                              )})`
                            : ""}
                        </div>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <strong>{formatAed(line.netLineAed)}</strong>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => removeFromCart(line.skuId)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="preview-box">
                    <div className="preview-line">
                      <span>Gross Subtotal</span>
                      <strong>{formatAed(cartSummary.grossSubtotalAed)}</strong>
                    </div>
                    <div className="preview-line">
                      <span>Supplier Discounts</span>
                      <strong>-{formatAed(cartSummary.discountAed)}</strong>
                    </div>
                    <div className="preview-line">
                      <span>Net Taxable Subtotal</span>
                      <strong>{formatAed(cartSummary.netSubtotalAed)}</strong>
                    </div>
                    <div className="preview-line">
                      <span>UAE VAT (5%)</span>
                      <strong>{formatAed(cartSummary.vatAed)}</strong>
                    </div>
                    <div className="preview-total">
                      <span>Grand Total</span>
                      <span>{formatAed(cartSummary.totalAed)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn-primary"
                    disabled={placingOrder}
                    onClick={handleConfirmCartOrder}
                  >
                    {placingOrder
                      ? "Saving Order to Supabase..."
                      : `Confirm Order (${formatAed(cartSummary.totalAed)})`}
                  </button>
                </div>
              )}

              {orderError && (
                <div className="alert alert-error" style={{ marginTop: 10 }}>
                  {orderError}
                </div>
              )}
              {orderMessage && (
                <div className="alert alert-success" style={{ marginTop: 10 }}>
                  {orderMessage}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
