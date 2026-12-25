import { gatewayUrl } from "../../lib/api/gateway";

let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesBound = false;
let activeFallbackAudio: HTMLAudioElement | null = null;

/** Strip parenthetical glosses/notes so TTS speaks the clean vocabulary word. */
export function sanitizeSpeechText(text: string): string {
  const stripped = text
    .replace(/\([^()]*\)/g, " ")
    .replace(/（[^（）]*）/g, " ")
    .replace(/\[[^[\]]*\]/g, " ")
    .replace(/「[^「」]*」/g, " ")
    .replace(/"[^"]*"/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripped || text.trim();
}

/** Auto-detect spoken language for Japanese, Vietnamese, Korean, Chinese, or English text. */
export function detectSpeechLang(text: string): string {
  if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(text)) return "ja-JP";
  if (/[\uac00-\ud7af]/.test(text)) return "ko-KR";
  if (/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(text)) return "vi-VN";
  return "en-US";
}

function ensureVoices() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const list = window.speechSynthesis.getVoices();
  if (list.length > 0) cachedVoices = list;
  if (!voicesBound) {
    voicesBound = true;
    window.speechSynthesis.onvoiceschanged = () => {
      cachedVoices = window.speechSynthesis.getVoices() || [];
    };
  }
}

export function stopSpeechAudio() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  if (activeFallbackAudio) {
    activeFallbackAudio.pause();
    activeFallbackAudio = null;
  }
}

/**
 * Pronounces flashcard text using the browser's Web Speech API (instant, zero-latency),
 * falling back to `/v1/tts` when `speechSynthesis` is unavailable and a token is provided.
 */
export function speakCardText(
  text: string,
  options?: { lang?: string; rate?: number; token?: string },
): boolean {
  const clean = sanitizeSpeechText(text);
  if (!clean || typeof window === "undefined") return false;
  const lang = options?.lang ?? detectSpeechLang(clean);

  if ("speechSynthesis" in window) {
    ensureVoices();
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = lang;
    utterance.rate = options?.rate ?? 0.94;
    utterance.pitch = 1;

    const prefix = lang.split("-")[0]?.toLowerCase() ?? "";
    const voice =
      cachedVoices.find((v) => v.lang?.toLowerCase() === lang.toLowerCase()) ||
      cachedVoices.find((v) => v.lang?.toLowerCase().startsWith(prefix)) ||
      cachedVoices.find((v) => v.default) ||
      cachedVoices[0];
    if (voice) utterance.voice = voice;

    try {
      synth.cancel();
    } catch {
      // ignore
    }
    synth.speak(utterance);
    return true;
  }

  if (options?.token) {
    const url = `${gatewayUrl}/v1/tts?text=${encodeURIComponent(clean)}&lang=${encodeURIComponent(lang)}`;
    void fetch(url, { headers: { Authorization: `Bearer ${options.token}` } })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob) return;
        stopSpeechAudio();
        const objectUrl = URL.createObjectURL(blob);
        const audio = new Audio(objectUrl);
        activeFallbackAudio = audio;
        audio.onended = () => URL.revokeObjectURL(objectUrl);
        audio.onerror = () => URL.revokeObjectURL(objectUrl);
        void audio.play().catch(() => URL.revokeObjectURL(objectUrl));
      })
      .catch(() => {});
    return true;
  }

  return false;
}
