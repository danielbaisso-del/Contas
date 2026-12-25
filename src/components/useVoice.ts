import { useEffect, useRef, useState } from "react";

export interface VoiceClip {
  mime: string;
  data: string;
}

const MAX_AUDIO_MS = 60_000;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Não consegui ler o áudio."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Escuta a pessoa. Onde o navegador transcreve, mostra o texto na hora e continua ouvindo entre as pausas.
 * Onde não transcreve, grava até um minuto e entrega o áudio para a IA.
 */
export function useVoice({ onText, onDone, onAudio, onNotice }: { onText: (text: string) => void; onDone: (text: string) => void; onAudio: (clip: VoiceClip) => void; onNotice: (notice: string | null) => void }) {
  const [listening, setListening] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const discard = useRef<(() => void) | null>(null);
  const handlers = useRef({ onText, onDone, onAudio, onNotice });
  handlers.current = { onText, onDone, onAudio, onNotice };

  useEffect(() => () => discard.current?.(), []);

  function finish() {
    stop.current = null;
    discard.current = null;
    setListening(false);
    handlers.current.onNotice(null);
  }

  async function record() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      finish();
      handlers.current.onNotice("Este navegador não ouve áudio. Escreva no campo abaixo.");
      return;
    }
    let cancelled = false;
    discard.current = () => { cancelled = true; };
    stop.current = () => { cancelled = true; finish(); };
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      finish();
      handlers.current.onNotice("Não consegui usar o microfone. Permita o acesso ou escreva.");
      return;
    }
    if (cancelled) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    const timer = window.setTimeout(() => recorder.stop(), MAX_AUDIO_MS);
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = () => {
      window.clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      if (cancelled) return;
      finish();
      const blob = new Blob(chunks, { type: recorder.mimeType });
      if (blob.size < 1_000) {
        handlers.current.onNotice("Não ouvi nada. Toque em Falar e tente de novo.");
        return;
      }
      void toBase64(blob).then((data) => handlers.current.onAudio({ mime: recorder.mimeType, data }), () => handlers.current.onNotice("Não consegui ler o áudio. Tente de novo ou escreva."));
    };
    stop.current = () => { if (recorder.state !== "inactive") recorder.stop(); };
    discard.current = () => { cancelled = true; if (recorder.state !== "inactive") recorder.stop(); };
    recorder.start();
    setListening(true);
    handlers.current.onNotice("Estou ouvindo. Conte tudo e toque em Parar e enviar.");
  }

  function transcribe(Recognizer: new () => SpeechRecognition) {
    let said = "";
    let stopped = false;
    let cancelled = false;
    let engine: SpeechRecognition;

    const round = () => {
      let current = "";
      let failure = "";
      engine = new Recognizer();
      engine.lang = "pt-BR";
      engine.interimResults = true;
      engine.continuous = false;
      engine.onresult = (event) => {
        current = "";
        for (let index = 0; index < event.results.length; index += 1) current += event.results[index]?.[0]?.transcript ?? "";
        if (!cancelled) handlers.current.onText(`${said} ${current}`.trim());
      };
      engine.onerror = (event) => { failure = String((event as Event & { error?: string }).error ?? "erro"); };
      engine.onend = () => {
        if (cancelled) return;
        said = `${said} ${current}`.trim();
        if (failure === "not-allowed") {
          finish();
          handlers.current.onNotice("Não consegui usar o microfone. Permita o acesso ou escreva.");
          return;
        }
        if (failure && failure !== "no-speech" && failure !== "aborted" && !said && !stopped) {
          void record();
          return;
        }
        // Uma pausa não encerra: só o silêncio de uma rodada inteira ou o botão.
        if (current.trim() && !failure && !stopped) {
          round();
          return;
        }
        finish();
        if (said) handlers.current.onDone(said);
        else handlers.current.onNotice("Não ouvi nada. Toque em Falar e tente de novo.");
      };
      engine.start();
    };

    stop.current = () => { stopped = true; engine.stop(); };
    discard.current = () => { cancelled = true; engine.stop(); };
    setListening(true);
    handlers.current.onNotice("Estou ouvindo. Pode contar várias coisas; toque em Parar e enviar quando acabar.");
    round();
  }

  function toggle() {
    if (stop.current) {
      stop.current();
      return;
    }
    const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (Recognizer) transcribe(Recognizer);
    else void record();
  }

  return { listening, toggle };
}
