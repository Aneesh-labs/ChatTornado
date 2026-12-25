import React, { useEffect, useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Layers,
  MessageSquare,
  Pin,
  PinOff,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";

import LoginDesktop1 from "./LoginDesktop";
import LoginDesktop2 from "./LoginDesktop2";
import LoginDesktop3 from "./LoginDesktop3";
import LoginDesktop4 from "./LoginDesktop4";
import LoginMobile from "./LoginMobile";
import DemoAccessModal from "../Components/DemoAccessModal";
import AndroidAppDownloadModal from "../Components/AndroidAppDownloadModal";
import LoginVariantSwitcher from "../Components/LoginVariantSwitcher";
import {
  LOGIN_VARIANTS,
  getPinnedVariantId,
  resolveInitialVariantId,
  setPinnedVariantId,
} from "../utils/loginVariant";
import soundEngine from "../utils/soundEffects";

const VARIANT_COMPONENTS = {
  1: LoginDesktop1,
  2: LoginDesktop2,
  3: LoginDesktop3,
  4: LoginDesktop4,
  5: LoginMobile,
};

const QUICK_HIGHLIGHTS = [
  {
    icon: MessageSquare,
    title: "Private Chat & Calls",
    detail: "Fast direct messages, group rooms, and device-to-device file transfers.",
    tone: "text-sky-300",
  },
  {
    icon: Bot,
    title: "Gemini 4 & Live 1",
    detail: "Streaming answers, voice sessions, and real-time assistance inside chat.",
    tone: "text-sky-300",
  },
  {
    icon: Gamepad2,
    title: "53 Arcade Games",
    detail: "Play 3D runners, chess, tower defense, and co-op games right inside.",
    tone: "text-zinc-200",
  },
  {
    icon: ShieldCheck,
    title: "Built-in Privacy",
    detail: "End-to-end encryption, vanish mode, and quick lock work out of the box.",
    tone: "text-emerald-300",
  },
];

export default function Login() {
  const [isMobileViewport] = useState(
    typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false
  );
  const [activeId, setActiveId] = useState(() => resolveInitialVariantId(isMobileViewport));
  const [pinnedId, setPinnedId] = useState(() => getPinnedVariantId());
  const [isDemoOpen, setIsDemoOpen] = useState(false);
  const [isApkOpen, setIsApkOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [mobileStyleOpen, setMobileStyleOpen] = useState(false);

  useEffect(() => {
    const handlePromptDemo = () => setIsDemoOpen(true);
    window.addEventListener("vortex_prompt_demo_name", handlePromptDemo);
    return () => window.removeEventListener("vortex_prompt_demo_name", handlePromptDemo);
  }, []);

  const openDemo = () => {
    soundEngine?.play?.("cyber_chirp");
    setIsDemoOpen(true);
  };

  const handleSelectVariant = (id) => {
    setActiveId(id);
  };

  const handleTogglePin = (id) => {
    if (pinnedId === id) {
      setPinnedVariantId(null);
      setPinnedId(null);
    } else {
      setPinnedVariantId(id);
      setPinnedId(id);
      setActiveId(id);
    }
  };

  const handleAutoRotate = () => {
    setPinnedVariantId(null);
    setPinnedId(null);
  };

  const ActiveComponent = VARIANT_COMPONENTS[activeId] || LoginDesktop2;

  return (
    <div className="relative h-[100dvh] w-full overflow-y-auto overflow-x-hidden bg-[#09090b] custom-scrollbar">
      {/* Desktop Top-Right Controls: calm, understated Obsidian Studio pills */}
      <div className="hidden md:flex fixed top-4 right-5 z-40 items-center gap-2">
        <button
          type="button"
          onClick={() => setInfoOpen((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/[0.1] bg-[#0c0c0f]/80 hover:bg-[#141418]/90 backdrop-blur-xl text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
        >
          <span>Overview</span>
          {infoOpen ? (
            <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsApkOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/[0.1] bg-[#0c0c0f]/80 hover:bg-[#141418]/90 backdrop-blur-xl text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-zinc-400" />
          <span>Android</span>
        </button>

        <button
          type="button"
          onClick={openDemo}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition cursor-pointer"
          title="Try ChatTornado instantly with a 3-day demo workspace"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Try Demo</span>
        </button>
      </div>

      {/* Overview Drawer */}
      {infoOpen && (
        <div
          role="dialog"
          aria-label="ChatTornado overview"
          className="fixed z-50 top-14 right-4 left-4 md:left-auto md:w-[420px] rounded-2xl border border-white/[0.1] bg-[#0c0c0f]/95 backdrop-blur-2xl p-4 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-zinc-100"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div>
              <div className="text-sm font-semibold tracking-tight">Inside ChatTornado</div>
              <div className="text-xs text-zinc-400">Messaging, live AI, and arcade in one studio</div>
            </div>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              aria-label="Close overview"
              className="w-7 h-7 rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-white flex items-center justify-center cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {QUICK_HIGHLIGHTS.map(({ icon: Icon, title, detail, tone }) => (
              <div key={title} className="p-3 rounded-xl border border-white/[0.07] bg-white/[0.025]">
                <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-100">
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${tone}`} />
                  <span>{title}</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 leading-snug">{detail}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-400">Explore with a 3-day demo</span>
            <button
              type="button"
              onClick={() => {
                setInfoOpen(false);
                openDemo();
              }}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer transition"
            >
              Launch Demo
            </button>
          </div>
        </div>
      )}

      {/* Mobile Style Picker Popover */}
      {mobileStyleOpen && (
        <div
          role="dialog"
          aria-label="Sign-in style selector"
          className="md:hidden fixed z-50 bottom-16 left-3 right-3 rounded-2xl border border-white/[0.1] bg-[#0c0c0f]/95 backdrop-blur-2xl p-3.5 shadow-2xl text-zinc-100"
        >
          <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
            <span className="text-xs font-semibold">Sign-in Style</span>
            <button
              type="button"
              onClick={() => setMobileStyleOpen(false)}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-1">
            {LOGIN_VARIANTS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => handleSelectVariant(v.id)}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs transition cursor-pointer border ${
                  v.id === activeId
                    ? "bg-white/[0.08] border-sky-400/40 text-white"
                    : "border-transparent text-zinc-300 hover:bg-white/[0.04]"
                }`}
              >
                <span>{v.id}. {v.name}</span>
                {v.id === pinnedId && <Pin className="w-3 h-3 text-sky-300" />}
              </button>
            ))}
          </div>
          <div className="mt-2.5 pt-2 border-t border-white/[0.08] flex gap-2">
            <button
              type="button"
              onClick={() => handleTogglePin(activeId)}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] py-2 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              {pinnedId === activeId ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              <span>{pinnedId === activeId ? "Unpin" : "Use only this"}</span>
            </button>
            {pinnedId !== null && (
              <button
                type="button"
                onClick={handleAutoRotate}
                className="px-3 py-2 rounded-xl border border-white/[0.08] text-xs text-zinc-400 cursor-pointer"
              >
                Auto
              </button>
            )}
          </div>
        </div>
      )}

      {/* Desktop Calm Login Style Switcher & Pin Control */}
      <LoginVariantSwitcher
        activeId={activeId}
        pinnedId={pinnedId}
        onSelect={handleSelectVariant}
        onTogglePin={handleTogglePin}
        onAutoRotate={handleAutoRotate}
      />

      {/* Mobile Compact Bottom Action Bar */}
      <div className="md:hidden fixed bottom-3 left-3 right-3 z-40 flex items-center gap-1.5 p-1.5 rounded-2xl border border-white/[0.1] bg-[#0c0c0f]/90 backdrop-blur-xl shadow-2xl">
        <button
          type="button"
          onClick={openDemo}
          className="flex-1 py-2 px-3 rounded-xl bg-zinc-100 text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Try Demo</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileStyleOpen((v) => !v)}
          className="py-2 px-2.5 rounded-xl border border-white/[0.1] bg-white/[0.04] text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
          aria-label="Switch login style"
        >
          <Layers className="w-3.5 h-3.5 text-sky-400" />
          <span>Style</span>
        </button>
        <button
          type="button"
          onClick={() => setIsApkOpen(true)}
          aria-label="Android App"
          className="py-2 px-2.5 rounded-xl border border-white/[0.1] bg-white/[0.04] text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-zinc-300" />
        </button>
      </div>

      {/* Render the selected / auto-rotated login page */}
      <ActiveComponent key={activeId} />

      <DemoAccessModal isOpen={isDemoOpen} onClose={() => setIsDemoOpen(false)} />
      <AndroidAppDownloadModal isOpen={isApkOpen} onClose={() => setIsApkOpen(false)} />
    </div>
  );
}
