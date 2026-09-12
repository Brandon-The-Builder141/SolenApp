"use client";

import { useEffect, useRef, useState } from "react";

export function useLocalVoice(
  onTranscript: (text: string) => void,
  onStatus?: (note: string | null) => void,
  onStart?: () => void
) {
  const [state, setState] = useState<"idle" | "requesting" | "listening" | "transcribing">("idle");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const active = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      if (recorder.current) {
        recorder.current.onstop = null;
        if (recorder.current.state !== "inactive") recorder.current.stop();
      }
      stream.current?.getTracks().forEach((track) => track.stop());
      request.current?.abort();
    };
  }, []);

  async function toggle() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      return;
    }
    if (active.current) return;
    active.current = true;
    setState("requesting");
    onStart?.();
    onStatus?.("Waiting for microphone...");
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")
        throw new Error(
          "Microphone recording requires a supported browser and HTTPS or localhost."
        );
      const audio = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (!mounted.current) {
        audio.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = audio;
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(
        (type) => MediaRecorder.isTypeSupported(type)
      );
      const recording = new MediaRecorder(audio, mimeType ? { mimeType } : undefined);
      recorder.current = recording;
      recording.onerror = () => {
        recording.onstop = null;
        if (timer.current) clearTimeout(timer.current);
        audio.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        active.current = false;
        if (mounted.current) {
          setState("idle");
          onStatus?.("Microphone recording failed. Check your input device and try again.");
        }
      };
      const chunks: Blob[] = [];
      recording.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recording.onstop = async () => {
        if (timer.current) clearTimeout(timer.current);
        audio.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        if (!mounted.current) return;
        setState("transcribing");
        onStatus?.("Transcribing locally...");
        const controller = new AbortController();
        request.current = controller;
        const timeout = setTimeout(() => controller.abort(), 95000);
        try {
          const response = await fetch("/api/voice/transcribe", {
            method: "POST",
            body: new Blob(chunks, { type: recording.mimeType }),
            signal: controller.signal,
            headers: { "Content-Type": recording.mimeType },
          });
          if (response.status === 404)
            throw new Error("The voice service is unavailable. Restart Solen's server and try again.");
          const result = await response.json().catch(() => {
            throw new Error("The voice service could not process this recording. Try again shortly.");
          });
          if (!response.ok) throw new Error(result.error || "Transcription failed.");
          if (mounted.current) {
            if (result.text?.trim()) {
              onStatus?.(null);
              onTranscript(result.text.trim());
            } else onStatus?.("No speech detected. Try again closer to the microphone.");
          }
        } catch (error) {
          if (mounted.current)
            onStatus?.(error instanceof Error ? error.message : "Transcription failed.");
        } finally {
          clearTimeout(timeout);
          active.current = false;
          if (mounted.current) setState("idle");
        }
      };
      recording.start();
      setState("listening");
      onStatus?.("Listening...");
      timer.current = setTimeout(() => {
        if (recording.state === "recording") recording.stop();
      }, 60000);
    } catch (error) {
      stream.current?.getTracks().forEach((track) => track.stop());
      active.current = false;
      if (mounted.current) {
        setState("idle");
        onStatus?.(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Microphone permission is blocked. Allow microphone access and try again."
            : error instanceof Error
              ? error.message
              : "Could not open the microphone."
        );
      }
    }
  }
  return { state, toggle };
}
