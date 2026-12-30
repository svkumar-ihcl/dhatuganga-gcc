"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { PROMO_TYPES } from "@/lib/catalog";
import type { StoreWishlistItem } from "@/lib/wishlistService";
import type { SmartInsightsPayload } from "@/lib/insightsService";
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
import { WhatsAppShareButton } from "@/components/WhatsAppShareButton";
import { formatWhatsAppMessage } from "@/lib/whatsappClient";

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
  order?: StoreOrderView | null;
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
  initialInsights,
}: {
  initialData: StoreDashboardData;
  sessionUser: SessionUser | null;
  initialWishlist?: StoreWishlistItem[];
  wishlistTableReady?: boolean;
  initialInsights?: SmartInsightsPayload;
}) {
  const router = useRouter();
  const [data, setData] = useState<StoreDashboardData>(initialData);
  const [, setWishlistItems] =
    useState<StoreWishlistItem[]>(initialWishlist);
  const [activeView, setActiveView] = useState<
    "voice" | "inventory" | "upsells"
  >("voice");
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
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
  const [showDebug, setShowDebug] = useState(false);

  // Neural TTS + Browser Web Speech API (STT) state
  const [speechSupported, setSpeechSupported] = useState(false);
  const [voiceAudioReply, setVoiceAudioReply] = useState(true);
  const [voicePersona, setVoicePersona] = useState<"male" | "female">("male");
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioCacheRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveReadyRef = useRef(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micContextRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const liveSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const liveAssistantBufRef = useRef("");
  const liveAssistantMsgIdRef = useRef<string | null>(null);
  const liveUserBufRef = useRef("");
  const liveUserMsgIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const cartRef = useRef<CartLineState[]>(cart);
  cartRef.current = cart;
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
      Boolean(
        (typeof navigator !== "undefined" &&
          navigator.mediaDevices?.getUserMedia) ||
          win.SpeechRecognition ||
          win.webkitSpeechRecognition
      )
    );

    return () => {
      if (cartFeedbackTimerRef.current) {
        clearTimeout(cartFeedbackTimerRef.current);
      }
      recognitionRef.current?.abort();
      ttsAbortRef.current?.abort();
      stopMicCapture();
      if (liveWsRef.current) {
        try {
          liveWsRef.current.close();
        } catch {
          // ignore
        }
        liveWsRef.current = null;
        liveReadyRef.current = false;
      }
      for (const s of liveSourcesRef.current) {
        try {
          s.stop();
        } catch {
          // ignore
        }
      }
      liveSourcesRef.current.clear();
      if (audioSourceRef.current) {
        try {
          audioSourceRef.current.stop();
        } catch {
          // ignore already stopped source
        }
        audioSourceRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
      }
    };
  }, []);

  const liveTdraStatus = useMemo(
    () =>
      evaluateTdraCompliance({
        storeName: data.selectedStore.name,
        voiceOptIn: data.selectedStore.voiceOptIn,
        overrideGstHour: simulatedGstHour,
        demoBypass: data.tdraStatus?.demoBypass,
      }),
    [
      data.selectedStore.name,
      data.selectedStore.voiceOptIn,
      data.tdraStatus?.demoBypass,
      simulatedGstHour,
    ]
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
      stopMicCapture();
      if (liveWsRef.current) {
        try {
          liveWsRef.current.close();
        } catch {
          // ignore
        }
        liveWsRef.current = null;
        liveReadyRef.current = false;
      }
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
    if (!cartOpen && !mobileDrawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCartOpen(false);
        setMobileDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cartOpen, mobileDrawerOpen]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  function handleHamburgerClick() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileDrawerOpen((prev) => !prev);
    } else {
      setSidebarExpanded((prev) => !prev);
    }
  }

  function selectNavView(view: "voice" | "inventory" | "upsells") {
    setActiveView(view);
    setMobileDrawerOpen(false);
  }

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

  function stopMicCapture() {
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcessorRef.current.onaudioprocess = null;
      micProcessorRef.current = null;
    }
    if (micContextRef.current && micContextRef.current.state !== "closed") {
      void micContextRef.current.close().catch(() => undefined);
      micContextRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
  }

  function clearLiveAudioQueue() {
    for (const src of liveSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    liveSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
  }

  async function scheduleLivePcmChunk(base64Pcm: string, sampleRate = 24000) {
    const ctx = await getOrUnlockAudioContext();
    if (!ctx) return;

    const binary = atob(base64Pcm);
    const byteLen = binary.length;
    const pcmBytes = new Uint8Array(byteLen);
    for (let i = 0; i < byteLen; i++) {
      pcmBytes[i] = binary.charCodeAt(i);
    }

    const int16 = new Int16Array(
      pcmBytes.buffer,
      pcmBytes.byteOffset,
      Math.floor(pcmBytes.byteLength / 2)
    );
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, sampleRate);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.02, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startTime + audioBuffer.duration;
    liveSourcesRef.current.add(source);
    setIsSpeaking(true);

    source.onended = () => {
      liveSourcesRef.current.delete(source);
      if (liveSourcesRef.current.size === 0) {
        setIsSpeaking(false);
      }
    };

    source.start(startTime);
  }

  async function ensureLiveSession(): Promise<WebSocket> {
    if (
      liveWsRef.current &&
      liveWsRef.current.readyState === WebSocket.OPEN &&
      liveReadyRef.current
    ) {
      return liveWsRef.current;
    }

    const tokenRes = await fetch("/api/voice-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: data.selectedStore.id,
        language: voiceLang,
        overrideGstHour: simulatedGstHour,
        voiceGender: voicePersona,
        cart: cartRef.current.map((c) => ({
          skuId: c.skuId,
          qty: c.qty,
          promotionId: c.promotionId,
        })),
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      useServerTts?: boolean;
      provider?: string;
      wsUrl?: string;
      model?: string;
      voiceName?: string;
      systemInstruction?: string;
      tools?: unknown[];
      error?: string;
    };

    if (tokenRes.ok && tokenData.useServerTts) {
      throw new Error(`Using server TTS (${tokenData.provider ?? "voicebox"})`);
    }

    if (!tokenRes.ok || !tokenData.wsUrl) {
      const err = new Error(
        tokenData.error ?? `Failed to mint live token (HTTP ${tokenRes.status}).`
      ) as Error & { statusCode?: number };
      err.statusCode = tokenRes.status;
      throw err;
    }

    return new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(tokenData.wsUrl!);
      liveWsRef.current = ws;
      liveReadyRef.current = false;

      const setupTimeout = setTimeout(() => {
        if (!liveReadyRef.current) {
          ws.close();
          reject(new Error("Gemini Live WebSocket setup timed out."));
        }
      }, 4_500);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            setup: {
              model: tokenData.model,
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: tokenData.voiceName ?? "Achird",
                    },
                  },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction: {
                parts: [{ text: tokenData.systemInstruction ?? "" }],
              },
              tools: tokenData.tools ?? [],
            },
          })
        );
      };

      ws.onmessage = async (evt) => {
        const rawText =
          evt.data instanceof Blob ? await evt.data.text() : String(evt.data);
        let msg: {
          setupComplete?: Record<string, unknown>;
          serverContent?: {
            interrupted?: boolean;
            turnComplete?: boolean;
            inputTranscription?: { text?: string };
            outputTranscription?: { text?: string };
            modelTurn?: {
              parts?: Array<{
                text?: string;
                inlineData?: { mimeType?: string; data?: string };
              }>;
            };
          };
          toolCall?: {
            functionCalls?: Array<{
              id?: string;
              name?: string;
              args?: Record<string, unknown>;
            }>;
          };
        };

        try {
          msg = JSON.parse(rawText);
        } catch {
          return;
        }

        if (msg.setupComplete) {
          clearTimeout(setupTimeout);
          liveReadyRef.current = true;
          resolve(ws);
          return;
        }

        const sc = msg.serverContent;
        if (sc) {
          if (sc.interrupted) {
            clearLiveAudioQueue();
            setIsSpeaking(false);
          }

          const inText = sc.inputTranscription?.text;
          if (inText) {
            liveUserBufRef.current += inText;
            const cleanUser = sanitizeForSpeech(liveUserBufRef.current);
            if (!liveUserMsgIdRef.current) {
              const id = `u-live-${Date.now()}`;
              liveUserMsgIdRef.current = id;
              setMessages((prev) => [
                ...prev,
                { id, role: "user", text: cleanUser },
              ]);
            } else {
              const targetId = liveUserMsgIdRef.current;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId ? { ...m, text: cleanUser } : m
                )
              );
            }
          }

          const outText = sc.outputTranscription?.text;
          if (outText) {
            liveAssistantBufRef.current += outText;
            const cleanOut = sanitizeForSpeech(liveAssistantBufRef.current);
            if (!liveAssistantMsgIdRef.current) {
              const id = `a-live-${Date.now()}`;
              liveAssistantMsgIdRef.current = id;
              setMessages((prev) => [
                ...prev,
                { id, role: "assistant", text: cleanOut },
              ]);
            } else {
              const targetId = liveAssistantMsgIdRef.current;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId ? { ...m, text: cleanOut } : m
                )
              );
            }
            setCallingAgent(false);
          }

          if (sc.modelTurn?.parts && voiceAudioReply) {
            for (const part of sc.modelTurn.parts) {
              if (part.inlineData?.data) {
                const rateMatch = (part.inlineData.mimeType ?? "").match(
                  /rate=(\d+)/
                );
                const rate = rateMatch ? Number(rateMatch[1]) : 24000;
                void scheduleLivePcmChunk(part.inlineData.data, rate);
              }
            }
          }

          if (sc.turnComplete) {
            liveAssistantBufRef.current = "";
            liveAssistantMsgIdRef.current = null;
            liveUserBufRef.current = "";
            liveUserMsgIdRef.current = null;
            inFlightRef.current = false;
            setCallingAgent(false);
          }
        }

        if (msg.toolCall?.functionCalls?.length) {
          try {
            const toolRes = await fetch("/api/voice-tool", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                storeId: data.selectedStore.id,
                language: voiceLang,
                cart: cartRef.current.map((c) => ({
                  skuId: c.skuId,
                  qty: c.qty,
                  promotionId: c.promotionId,
                })),
                toolCalls: msg.toolCall.functionCalls,
              }),
            });

            const toolPayload = (await toolRes.json()) as {
              functionResponses?: unknown[];
              updatedCart?: CartLineState[] | null;
              createdOrder?: StoreOrderView | null;
              createdWishlistItem?: StoreWishlistItem | null;
              cartConfirmed?: boolean;
            };

            if (toolPayload.updatedCart && !toolPayload.createdOrder) {
              setCart(toolPayload.updatedCart);
            }
            if (toolPayload.createdWishlistItem) {
              setWishlistItems((prev) => [
                toolPayload.createdWishlistItem!,
                ...prev,
              ]);
            }
            if (toolPayload.createdOrder) {
              if (toolPayload.cartConfirmed) {
                setCart([]);
              }
              setOrderMessage(
                `Order #${toolPayload.createdOrder.storeOrderNumber} confirmed in Supabase via Gemini Live (${formatAed(
                  toolPayload.createdOrder.totalAed
                )} incl. 5% VAT).`
              );
              setData((prev) => ({
                ...prev,
                recentOrders: [toolPayload.createdOrder!, ...prev.recentOrders],
              }));
              const confirmedOrder = toolPayload.createdOrder;
              setMessages((prev) => {
                const targetId = liveAssistantMsgIdRef.current;
                if (targetId && prev.some((m) => m.id === targetId)) {
                  return prev.map((m) =>
                    m.id === targetId ? { ...m, order: confirmedOrder } : m
                  );
                }
                return [
                  ...prev,
                  {
                    id: `a-order-${Date.now()}`,
                    role: "assistant",
                    text: `Order #${confirmedOrder.storeOrderNumber} confirmed.`,
                    order: confirmedOrder,
                  },
                ];
              });
            }

            if (
              ws.readyState === WebSocket.OPEN &&
              toolPayload.functionResponses
            ) {
              ws.send(
                JSON.stringify({
                  toolResponse: {
                    functionResponses: toolPayload.functionResponses,
                  },
                })
              );
            }
          } catch (toolErr) {
            console.error("[voice-live] Tool execution error:", toolErr);
          }
        }
      };

      ws.onerror = () => {
        inFlightRef.current = false;
        setCallingAgent(false);
        if (!liveReadyRef.current) {
          clearTimeout(setupTimeout);
          reject(new Error("Gemini Live WebSocket connection failed."));
        }
      };

      ws.onclose = () => {
        liveReadyRef.current = false;
        inFlightRef.current = false;
        setCallingAgent(false);
        if (liveWsRef.current === ws) {
          liveWsRef.current = null;
        }
      };
    });
  }

  async function sendVoiceTurn(userText?: string) {
    if (inFlightRef.current || callingAgent) return;
    inFlightRef.current = true;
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
    void getOrUnlockAudioContext();

    // Try direct Gemini Live WebSocket first for sub-second streaming Achird audio.
    try {
      const ws = await ensureLiveSession();
      liveAssistantBufRef.current = "";
      liveAssistantMsgIdRef.current = null;
      const promptText =
        userText ??
        "Start the outbound replenishment call now with the warm bilingual Hindi and Arabic greeting mixed with English, check our low stock, and make 1 smart local suggestion.";

      ws.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: promptText }] }],
            turnComplete: true,
          },
        })
      );
      return;
    } catch (liveErr) {
      const statusCode =
        typeof liveErr === "object" &&
        liveErr !== null &&
        "statusCode" in liveErr
          ? (liveErr as { statusCode?: number }).statusCode
          : undefined;
      if (statusCode === 403 || statusCode === 401) {
        const msg =
          liveErr instanceof Error ? liveErr.message : "TDRA check failed.";
        setVoiceError(msg);
        setCallingAgent(false);
        inFlightRef.current = false;
        return;
      }
      // Fall back cleanly to SSE /api/voice-sim if WebSocket is unavailable.
      console.warn("[voice-live] Falling back to /api/voice-sim SSE:", liveErr);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45_000);

    try {
      const res = await fetch("/api/voice-sim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          storeId: data.selectedStore.id,
          language: voiceLang,
          overrideGstHour: simulatedGstHour,
          stream: false,
          voiceGender: voicePersona,
          includeAudio: false,
          messages: nextMessages
            .filter((m) => !m.isError && !m.text.startsWith("Error:"))
            .map((m) => ({ role: m.role, text: m.text })),
          cart: cart.map((c) => ({
            skuId: c.skuId,
            qty: c.qty,
            promotionId: c.promotionId,
          })),
        }),
      });

      type VoiceSimMetaPayload = {
        reply?: string;
        language?: SupportedVoiceLanguage;
        toolTrace?: VoiceChatMessage["toolTrace"];
        createdOrder?: StoreOrderView | null;
        createdWishlistItem?: StoreWishlistItem | null;
        cartConfirmed?: boolean;
        updatedCart?: CartLineState[] | null;
        error?: string;
      };

      const applyMetaPayload = (payload: VoiceSimMetaPayload): string | null => {
        if (!payload.reply) {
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
            order: payload.createdOrder ?? null,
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

        setCallingAgent(false);
        return cleanReply;
      };

      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || !contentType.includes("text/event-stream") || !res.body) {
        const rawText = await res.text();
        let payload: VoiceSimMetaPayload = {};
        try {
          payload = rawText ? (JSON.parse(rawText) as VoiceSimMetaPayload) : {};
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
        const cleanReply = applyMetaPayload(payload);
        if (voiceAudioReply && cleanReply) {
          void playNeuralVoice(cleanReply, payload.language ?? voiceLang);
        }
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let latestReplyText: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIdx = buffer.indexOf("\n\n");
        while (boundaryIdx !== -1) {
          const rawEvent = buffer.slice(0, boundaryIdx);
          buffer = buffer.slice(boundaryIdx + 2);
          boundaryIdx = buffer.indexOf("\n\n");

          let eventName = "message";
          const dataLines: string[] = [];
          for (const line of rawEvent.split("\n")) {
            if (line.startsWith("event:")) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataLines.push(line.slice(5).trim());
            }
          }

          const rawJson = dataLines.join("\n");
          if (!rawJson) continue;

          if (eventName === "meta") {
            const meta = JSON.parse(rawJson) as VoiceSimMetaPayload;
            latestReplyText = applyMetaPayload(meta);
          } else if (eventName === "audio" && voiceAudioReply) {
            const audioEvt = JSON.parse(rawJson) as { audioBase64?: string };
            if (audioEvt.audioBase64) {
              const binary = atob(audioEvt.audioBase64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
              }
              const cacheKey = latestReplyText
                ? `${voicePersona}:${latestReplyText}`
                : undefined;
              await playAudioBytes(bytes.buffer, cacheKey);
            }
          } else if (
            eventName === "audio_fallback" ||
            eventName === "audio_error"
          ) {
            const errEvt = JSON.parse(rawJson) as {
              reason?: string;
              error?: string;
            };
            console.warn(
              "[voice-sim] Audio skipped gracefully:",
              errEvt.reason ?? errEvt.error ?? "TTS unavailable"
            );
            setIsSpeaking(false);
          }
        }
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error && err.name === "AbortError"
          ? "Voice AI request timed out after 45 seconds. Please try again."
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
      inFlightRef.current = false;
      setCallingAgent(false);
    }
  }

  sendVoiceTurnRef.current = sendVoiceTurn;

  async function getOrUnlockAudioContext(): Promise<AudioContext | null> {
    if (typeof window === "undefined") return null;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtxCtor) return null;

    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioCtxCtor();
    }
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }

  function stopSpeaking() {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    clearLiveAudioQueue();

    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch {
        // ignore already stopped source
      }
      audioSourceRef.current.onended = null;
      audioSourceRef.current = null;
    }
    setIsSpeaking(false);
  }

  async function playAudioBytes(arrayBuffer: ArrayBuffer, cacheKey?: string) {
    if (cacheKey) {
      audioCacheRef.current.set(cacheKey, arrayBuffer.slice(0));
    }

    const ctx = await getOrUnlockAudioContext();
    if (!ctx) {
      setIsSpeaking(false);
      return;
    }

    stopSpeaking();
    setIsSpeaking(true);

    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(ctx.destination);
      source.onended = () => {
        if (audioSourceRef.current === source) {
          audioSourceRef.current = null;
        }
        setIsSpeaking(false);
      };
      audioSourceRef.current = source;
      source.start(0);
    } catch (err) {
      setIsSpeaking(false);
      setVoiceError(
        err instanceof Error ? err.message : "Audio playback failed."
      );
    }
  }

  async function playNeuralVoice(text: string, _codeSwitchLang: string) {
    const cleanText = sanitizeForSpeech(text);
    if (!cleanText) return;

    const cacheKey = `${voicePersona}:${cleanText}`;
    const cached = audioCacheRef.current.get(cacheKey);
    if (cached) {
      await playAudioBytes(cached, cacheKey);
      return;
    }

    stopSpeaking();

    const abortController = new AbortController();
    ttsAbortRef.current = abortController;
    setIsSpeaking(true);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abortController.signal,
        body: JSON.stringify({
          text: cleanText,
          voiceGender: voicePersona,
        }),
      });

      if (!res.ok) {
        throw new Error(`TTS returned HTTP ${res.status}`);
      }

      const audioBuffer = await res.arrayBuffer();
      if (abortController.signal.aborted) return;

      await playAudioBytes(audioBuffer, cacheKey);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      console.warn(
        "[tts] Replay audio skipped gracefully:",
        err instanceof Error ? err.message : err
      );
      setIsSpeaking(false);
    }
  }

  async function startListening() {
    if (callingAgent || isListening) return;

    stopSpeaking();
    setVoiceError(null);
    setInterimTranscript("");

    // Primary path: Stream raw 16kHz PCM directly to Gemini Live WebSocket.
    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.getUserMedia
    ) {
      try {
        await getOrUnlockAudioContext();
        const ws = await ensureLiveSession();
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });

        micStreamRef.current = stream;
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtxCtor) throw new Error("AudioContext unsupported");

        const micCtx = new AudioCtxCtor();
        micContextRef.current = micCtx;
        const source = micCtx.createMediaStreamSource(stream);
        const processor = micCtx.createScriptProcessor(2048, 1, 1);
        micProcessorRef.current = processor;

        const targetRate = 16000;
        const ratio = micCtx.sampleRate / targetRate;

        processor.onaudioprocess = (event) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const input = event.inputBuffer.getChannelData(0);
          const outLen = Math.floor(input.length / ratio);
          if (outLen <= 0) return;

          const pcm16 = new Int16Array(outLen);
          for (let i = 0; i < outLen; i++) {
            const sample = input[Math.floor(i * ratio)];
            const clamped = Math.max(-1, Math.min(1, sample));
            pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
          }

          const bytes = new Uint8Array(pcm16.buffer);
          let binary = "";
          for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
          }

          ws.send(
            JSON.stringify({
              realtimeInput: {
                mediaChunks: [
                  {
                    mimeType: "audio/pcm;rate=16000",
                    data: btoa(binary),
                  },
                ],
              },
            })
          );
        };

        source.connect(processor);
        processor.connect(micCtx.destination);
        setIsListening(true);
        return;
      } catch (err) {
        stopMicCapture();
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? (err as { statusCode?: number }).statusCode
            : undefined;
        if (statusCode === 403 || statusCode === 401) {
          setVoiceError(
            err instanceof Error ? err.message : "TDRA compliance check failed."
          );
          return;
        }
        // Fall through to Web Speech API if mic/WebSocket setup fails
      }
    }

    const win = window as unknown as {
      SpeechRecognition?: BrowserSpeechRecognitionCtor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
    };
    const SpeechRecCtor =
      win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setVoiceError(
        "Microphone capture is not supported in this browser."
      );
      return;
    }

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
    if (micStreamRef.current) {
      stopMicCapture();
      setIsListening(false);
      if (
        liveWsRef.current &&
        liveWsRef.current.readyState === WebSocket.OPEN
      ) {
        liveWsRef.current.send(
          JSON.stringify({ realtimeInput: { audioStreamEnd: true } })
        );
      }
      return;
    }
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

  const renderSidebarContent = (collapsed: boolean) => (
    <>
      <div className="gmail-nav-group">
        <button
          type="button"
          className={`gmail-nav-item ${
            activeView === "voice" ? "gmail-nav-item-active" : ""
          }`}
          onClick={() => selectNavView("voice")}
          title="Voice AI"
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
          </svg>
          {!collapsed && <span className="gmail-nav-label">Voice AI</span>}
        </button>

        <button
          type="button"
          className={`gmail-nav-item ${
            activeView === "inventory" ? "gmail-nav-item-active" : ""
          }`}
          onClick={() => selectNavView("inventory")}
          title={`Inventory (${lowStockItems.length} low stock)`}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M16.5 9.4 7.55 4.24" />
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <polyline points="3.29 7 12 12 20.71 7" />
            <line x1="12" x2="12" y1="22" y2="12" />
          </svg>
          {!collapsed && (
            <>
              <span className="gmail-nav-label">Inventory</span>
              <span className="gmail-nav-badge">{lowStockItems.length}</span>
            </>
          )}
        </button>

        <button
          type="button"
          className={`gmail-nav-item ${
            activeView === "upsells" ? "gmail-nav-item-active" : ""
          }`}
          onClick={() => selectNavView("upsells")}
          title={`Upsells & Promos (${data.promotions.length})`}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
            <path d="M7 7h.01" />
          </svg>
          {!collapsed && (
            <>
              <span className="gmail-nav-label">Upsells &amp; Promos</span>
              <span className="gmail-nav-badge">{data.promotions.length}</span>
            </>
          )}
        </button>
      </div>

      <div>
        <div className="gmail-nav-divider" />
        <div className="gmail-nav-group">
          <Link
            href="/"
            className="gmail-nav-item"
            title="Home"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
            {!collapsed && <span className="gmail-nav-label">Home</span>}
          </Link>

          <Link
            href="/admin"
            className="gmail-nav-item"
            title="Store Admin"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect width="7" height="9" x="3" y="3" rx="1" />
              <rect width="7" height="5" x="14" y="3" rx="1" />
              <rect width="7" height="9" x="14" y="12" rx="1" />
              <rect width="7" height="5" x="3" y="16" rx="1" />
            </svg>
            {!collapsed && <span className="gmail-nav-label">Store Admin</span>}
          </Link>

          {!collapsed && sessionUser && (
            <div className="gmail-role-box">Role: {sessionUser.role}</div>
          )}

          {sessionUser && (
            <button
              type="button"
              className="gmail-nav-item"
              disabled={loggingOut}
              onClick={handleLogout}
              title="Logout"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" x2="9" y1="12" y2="12" />
              </svg>
              {!collapsed && (
                <span className="gmail-nav-label">
                  {loggingOut ? "Logging out..." : "Logout"}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="gmail-shell">
      {/* Gmail-Style Top App Bar */}
      <header className="gmail-appbar">
        <div className="gmail-appbar-left">
          <button
            type="button"
            className="gmail-menu-btn"
            onClick={handleHamburgerClick}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileDrawerOpen || sidebarExpanded}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="4" x2="20" y1="6" y2="6" />
              <line x1="4" x2="20" y1="12" y2="12" />
              <line x1="4" x2="20" y1="18" y2="18" />
            </svg>
          </button>

          <div className="gmail-brand-block">
            <span className="gmail-brand-mark">DG</span>
            <span className="gmail-brand-title">Dhatuganga</span>
            {sessionUser?.role === "store_owner" ? (
              <span className="gmail-store-pill">
                {data.selectedStore.name} ({data.selectedStore.emirate})
              </span>
            ) : (
              <select
                id="storeSelector"
                aria-label="Select Baqala"
                className="gmail-store-select"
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
            )}
          </div>
        </div>

        <div className="header-actions-wrap">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setShowDebug((prev) => !prev)}
            style={{ fontSize: 12, padding: "6px 10px" }}
            aria-pressed={showDebug}
          >
            {showDebug ? "Hide Debug" : "Debug"}
          </button>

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

      {/* Mobile Overlay Drawer (< lg) */}
      {mobileDrawerOpen && (
        <div
          className="gmail-mobile-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Store Navigation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileDrawerOpen(false);
            }
          }}
        >
          <aside className="gmail-mobile-drawer">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      <div className="gmail-body">
        {/* Desktop Collapsible Left Rail (>= lg) */}
        <aside
          className={`gmail-sidebar ${
            sidebarExpanded ? "" : "gmail-sidebar-collapsed"
          }`}
          aria-label="Store Sidebar Navigation"
        >
          {renderSidebarContent(!sidebarExpanded)}
        </aside>

        <main className="gmail-main">
          {/* View 1 (Default): Intact Test Live Gemini AI Agent */}
          <div
            className={
              activeView === "voice"
                ? "store-voice-centered"
                : "store-tab-panel-hidden"
            }
          >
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

            {/* Verified Pill (Default) or TDRA Debug Controls */}
            {!showDebug ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginBottom: 14,
                }}
              >
                <span className="badge-ok">
                  ✓ Verified • {activeLangMeta.label}
                </span>
                {!liveTdraStatus.allowed && (
                  <span className="badge-warn">{liveTdraStatus.reason}</span>
                )}
              </div>
            ) : (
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
                    <option value="21">
                      {liveTdraStatus.demoBypass
                        ? "Test 21:00 GST (Demo 24/7 Allowed)"
                        : "Test 21:00 GST (TDRA Blocked)"}
                    </option>
                  </select>
                </div>

                {liveTdraStatus.demoBypass && (
                  <div style={{ marginBottom: 8 }}>
                    <span className="pill pill-green" style={{ fontSize: 11 }}>
                      Demo Mode: 24/7 Calling Enabled
                    </span>
                  </div>
                )}

                <div
                  className={`alert ${
                    liveTdraStatus.allowed ? "alert-success" : "alert-error"
                  }`}
                >
                  {liveTdraStatus.reason}
                </div>
              </div>
            )}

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
                style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
              >
                {(isListening || isSpeaking) && (
                  <span className="voice-wave-bars" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                  </span>
                )}
                <span>
                  {isListening
                    ? `Listening (${activeLangMeta.speechLocale}) — Tap/Release to Send`
                    : isSpeaking
                    ? "Agent Speaking..."
                    : `Hold / Click to Speak (${activeLangMeta.speechLocale})`}
                </span>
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
                    {msg.order && (
                      <div className="chat-receipt-card">
                        <div className="chat-receipt-row">
                          <strong>Order #{msg.order.storeOrderNumber}</strong>
                          <span className="badge-ok">Confirmed</span>
                        </div>
                        <div className="chat-receipt-row">
                          <span>Subtotal</span>
                          <span>{formatAed(msg.order.subtotalAed)}</span>
                        </div>
                        {msg.order.discountAed > 0 && (
                          <div className="chat-receipt-row" style={{ color: "#047857", fontWeight: 700 }}>
                            <span>Slab Discount Saved</span>
                            <span>-{formatAed(msg.order.discountAed)}</span>
                          </div>
                        )}
                        <div className="chat-receipt-row">
                          <span>5% UAE VAT</span>
                          <span>{formatAed(msg.order.vatAed)}</span>
                        </div>
                        <div className="chat-receipt-total">
                          <span>Grand Total</span>
                          <span>{formatAed(msg.order.totalAed)}</span>
                        </div>
                        <div style={{ marginTop: 8 }}>
                          <WhatsAppShareButton
                            storeId={data.selectedStore.id}
                            phoneE164={data.selectedStore.phoneE164}
                            assetType="order_receipt"
                            label="Send Receipt on WhatsApp"
                            compact
                            fallbackText={formatWhatsAppMessage({
                              type: "order_receipt",
                              storeName: data.selectedStore.name,
                              order: {
                                storeOrderNumber: msg.order.storeOrderNumber,
                                subtotalAed: msg.order.subtotalAed,
                                discountAed: msg.order.discountAed,
                                vatAed: msg.order.vatAed,
                                totalAed: msg.order.totalAed,
                                items: msg.order.items.map((it) => ({
                                  qty: it.qty,
                                  unitLabel: "unit",
                                  skuName: it.skuName,
                                  lineTotalAed: it.lineTotalAed,
                                })),
                              },
                            })}
                          />
                        </div>
                      </div>
                    )}
                    {msg.toolTrace && msg.toolTrace.length > 0 && (
                      <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {showDebug &&
                          msg.toolTrace.map((t, idx) => (
                            <span key={`${msg.id}-${idx}`} className="tool-trace-chip">
                              Tool: {t.tool}
                            </span>
                          ))}
                        {msg.toolTrace.some(
                          (t) =>
                            t.tool === "send_whatsapp_asset" &&
                            Boolean(t.result?.ok)
                        ) && (
                          <span className="badge-ok">WhatsApp Sent</span>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Quick Reply & Input */}
            <div style={{ marginTop: 10 }}>
              <div className="quick-chip-row">
                {[
                  "Low stock check",
                  "Aaj ke offers",
                  "Send price list on WhatsApp",
                  "Confirm order",
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="quick-chip-btn"
                    disabled={callingAgent}
                    onClick={() => sendVoiceTurn(chip)}
                  >
                    {chip}
                  </button>
                ))}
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

        {/* View 2: Store Inventory & Daily Demand */}
        <div
          className={
            activeView === "inventory"
              ? "store-tab-wide"
              : "store-tab-panel-hidden"
          }
        >
          {initialInsights && initialInsights.recommendations.length > 0 && (
            <section
              className="card"
              style={{
                marginBottom: 16,
                borderColor: "#b7dfc9",
                background: "var(--primary-soft)",
              }}
            >
              <div className="card-header" style={{ marginBottom: 10 }}>
                <div>
                  <span className="brand-eyebrow">
                    Proactive Smart Insights
                  </span>
                  <h2 className="card-title" style={{ marginTop: 6 }}>
                    Upcoming Event &amp; Festival Stocking Alerts
                  </h2>
                  <p className="card-subtitle">
                    Top 3 recommended SKUs based on upcoming GCC demand spikes
                    and active supplier slabs.
                  </p>
                </div>
              </div>
              <div className="sku-list">
                {initialInsights.recommendations.map((rec) => (
                  <div key={rec.skuId} className="sku-card">
                    <div className="sku-card-top">
                      <span className="sku-card-title">{rec.skuName}</span>
                      <span className="badge-ok">
                        {rec.eventTitle} • {rec.demandMultiplier}x
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {rec.whyMessage}
                      {rec.promoSummary ? ` (${rec.promoSummary})` : ""}
                    </div>
                    <div className="sku-card-bottom">
                      <div className="sku-card-meta">
                        <span>
                          Stock:{" "}
                          <strong>
                            {rec.currentStockQty} {rec.unitLabel}
                          </strong>{" "}
                          ({rec.daysRemaining}d left)
                        </span>
                        <span>
                          Unit: <strong>{formatAed(rec.unitPriceAed)}</strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn-inline"
                        onClick={() => {
                          setCart((prev) => {
                            const nextLine: CartLineState = {
                              skuId: rec.skuId,
                              skuName: rec.skuName,
                              unitLabel: rec.unitLabel,
                              qty: rec.recommendedQty,
                              unitPriceAed: rec.unitPriceAed,
                              discountPct: rec.discountPct,
                              promotionId: rec.promotionId,
                              platformCommissionPct: rec.promotionId ? 2.5 : 0,
                            };
                            const exists = prev.some(
                              (c) => c.skuId === rec.skuId
                            );
                            return exists
                              ? prev.map((c) =>
                                  c.skuId === rec.skuId ? nextLine : c
                                )
                              : [...prev, nextLine];
                          });
                          triggerCartFeedback(rec.skuName);
                        }}
                      >
                        + Add {rec.recommendedQty} {rec.unitLabel} to Cart
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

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

            <div className="gmail-scroll-list">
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
        </div>

        {/* View 3: Active Supplier Upsells & Cross-Sells */}
        <div
          className={
            activeView === "upsells"
              ? "store-tab-wide"
              : "store-tab-panel-hidden"
          }
        >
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

            <div className="gmail-scroll-list">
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
        </div>
        </main>
      </div>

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
