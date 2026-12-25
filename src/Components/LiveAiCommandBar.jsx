import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import {
  ArrowUp,
  AudioLines,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Sparkles,
} from "lucide-react";
import { ArcadeLiveClient } from "../Services/arcadeAiService";

const QUICK_PROMPTS = [
  "Summarize my recent chats",
  "Brainstorm a project idea",
  "Debug a React hook issue",
  "Recommend a quick game",
];

/**
 * Refined Obsidian Studio — Live AI Command Bar & Voice Orb.
 * Connects directly to Gemini Live 1 (v1beta) via ArcadeLiveClient,
 * and hands off text prompts cleanly into Messages.
 */
export default function LiveAiCommandBar({ compact = false, onPromptSubmit }) {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [voiceState, setVoiceState] = useState("idle"); // idle | connecting | live | error
  const [transcript, setTranscript] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [muted, setMuted] = useState(false);
  const clientRef = useRef(null);

  useEffect(() => {
    return () => {
      try {
        clientRef.current?.disconnect?.();
      } catch {
        // ignore cleanup error
      }
      clientRef.current = null;
    };
  }, []);

  const handleSubmit = (textValue) => {
    const cleaned = (textValue ?? prompt).trim();
    if (!cleaned) return;
    if (onPromptSubmit) {
      onPromptSubmit(cleaned);
    } else {
      try {
        sessionStorage.setItem("pendingAiPrompt", cleaned);
      } catch {
        // ignore storage error
      }
      navigate("/messages");
    }
    setPrompt("");
  };

  const stopVoice = () => {
    try {
      clientRef.current?.disconnect?.();
    } catch {
      // ignore
    }
    clientRef.current = null;
    setVoiceState("idle");
    setMuted(false);
    setStatusNote("");
  };

  const toggleVoice = async () => {
    if (voiceState === "live" || voiceState === "connecting") {
      stopVoice();
      return;
    }

    setVoiceState("connecting");
    setTranscript("");
    setStatusNote("Connecting to Gemini Live 1...");

    const client = new ArcadeLiveClient({
      onStatus: (status) => {
        if (status === "connected") {
          setVoiceState("live");
          setStatusNote("Listening · Gemini Live 1");
        } else if (status === "reconnecting") {
          setStatusNote("Reconnecting...");
        } else if (status === "offline") {
          setVoiceState("error");
          setStatusNote("Voice requires an active Gemini Live key.");
        }
      },
      onInputTranscript: (text) => {
        if (text) setTranscript(text);
      },
      onOutputTranscript: (text) => {
        if (text) setTranscript(text);
      },
      onError: () => {
        setVoiceState("error");
        setStatusNote("Voice connection unavailable right now.");
      },
    });
    clientRef.current = client;

    try {
      const result = await client.connect({ gameId: "workspace" });
      if (!result?.ok) {
        setVoiceState("error");
        setStatusNote(result?.reason || "Voice unavailable — try text prompt.");
      }
    } catch {
      setVoiceState("error");
      setStatusNote("Microphone or Live API unavailable.");
    }
  };

  const toggleMute = () => {
    const stream = clientRef.current?.micStream;
    if (stream) {
      const next = !muted;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      setMuted(next);
    } else {
      setMuted((m) => !m);
    }
  };

  const isLive = voiceState === "live";
  const isConnecting = voiceState === "connecting";

  return (
    <div
      className={`rounded-2xl border border-white/[0.08] bg-[#101014]/90 backdrop-blur-xl transition-colors ${
        isLive ? "border-sky-400/40" : "hover:border-white/[0.14]"
      } ${compact ? "p-2.5" : "p-3.5 sm:p-4"}`}
    >
      <div className="flex items-center gap-3">
        {/* Voice Orb */}
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={isLive ? "End voice session" : "Start Gemini Live 1 voice session"}
          title={isLive ? "End voice session" : "Talk with Gemini Live 1"}
          className={`relative grid shrink-0 place-items-center rounded-full border transition-all duration-300 cursor-pointer ${
            compact ? "h-9 w-9" : "h-11 w-11"
          } ${
            isLive
              ? "border-sky-400/60 bg-sky-500/20 text-sky-300 shadow-[0_0_0_4px_rgba(56,189,248,0.12)]"
              : isConnecting
                ? "border-sky-400/40 bg-sky-500/10 text-sky-300"
                : "border-white/[0.12] bg-white/[0.05] text-zinc-200 hover:border-sky-400/40 hover:bg-sky-500/10 hover:text-sky-300"
          }`}
        >
          {isLive && (
            <span className="pointer-events-none absolute inset-0 rounded-full border border-sky-400/40 animate-ping" />
          )}
          {isConnecting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isLive ? (
            <AudioLines className="h-4.5 w-4.5" />
          ) : (
            <Mic className="h-4.5 w-4.5" />
          )}
        </button>

        {/* Prompt Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
          }}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/[0.07] bg-[#09090b]/80 px-3 py-2 focus-within:border-sky-400/40 transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-400/80" />
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              isLive
                ? "Listening... or type a follow-up"
                : "Ask Gemini 4 Hydrogen anything, or tap the mic..."
            }
            aria-label="Ask Gemini AI"
            className="min-w-0 flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!prompt.trim()}
            aria-label="Send prompt"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white disabled:bg-white/[0.06] disabled:text-zinc-500 transition cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </form>

        {/* Live Voice Controls */}
        {isLive && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              className={`grid h-9 w-9 place-items-center rounded-xl border transition cursor-pointer ${
                muted
                  ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                  : "border-white/[0.1] bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]"
              }`}
            >
              {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={stopVoice}
              aria-label="End voice call"
              className="grid h-9 w-9 place-items-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 transition cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Live status or transcript */}
      {(statusNote || transcript) && (
        <div className="mt-2.5 flex items-center justify-between gap-2 px-1 text-xs">
          <span
            className={`truncate ${
              voiceState === "error" ? "text-amber-300/90" : "text-sky-300/90"
            }`}
          >
            {transcript || statusNote}
          </span>
          {voiceState === "error" && (
            <button
              type="button"
              onClick={() => setStatusNote("")}
              className="text-[11px] text-zinc-500 hover:text-zinc-300 cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Quick Prompt Chips */}
      {!compact && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSubmit(chip)}
              className="rounded-lg border border-white/[0.07] bg-white/[0.025] hover:bg-white/[0.07] hover:border-white/[0.14] px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

LiveAiCommandBar.propTypes = {
  compact: PropTypes.bool,
  onPromptSubmit: PropTypes.func,
};
