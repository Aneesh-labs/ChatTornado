import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Check, Layers, Pin, PinOff, Shuffle, X } from "lucide-react";
import { LOGIN_VARIANTS } from "../utils/loginVariant";

/**
 * Calm, unobtrusive switcher allowing visitors to:
 *  - Preview all 5 login page designs
 *  - Pin a single favorite ("Use only this login page")
 *  - Return to auto-rotate mode
 */
export default function LoginVariantSwitcher({
  activeId,
  pinnedId,
  onSelect,
  onTogglePin,
  onAutoRotate,
}) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  const active = LOGIN_VARIANTS.find((v) => v.id === activeId) || LOGIN_VARIANTS[0];
  const isPinnedCurrent = pinnedId === activeId;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClickOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  return (
    <div
      ref={panelRef}
      className="fixed bottom-4 left-4 z-40 hidden md:flex flex-col items-start gap-2"
    >
      {open && (
        <div
          role="dialog"
          aria-label="Login page design selector"
          className="w-[300px] rounded-2xl border border-white/[0.1] bg-[#0c0c0f]/95 backdrop-blur-2xl p-3.5 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-zinc-100"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
            <div>
              <p className="text-xs font-semibold tracking-tight text-zinc-100">
                Sign-in Style
              </p>
              <p className="text-[11px] text-zinc-400">
                {pinnedId ? "Pinned to your favorite" : "Auto-rotating each visit"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close style selector"
              className="grid h-6 w-6 place-items-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100 transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 space-y-1">
            {LOGIN_VARIANTS.map((variant) => {
              const isSelected = variant.id === activeId;
              const isPinned = variant.id === pinnedId;
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => onSelect(variant.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition cursor-pointer border ${
                    isSelected
                      ? "bg-white/[0.08] border-sky-400/40 text-white"
                      : "border-transparent text-zinc-300 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[11px] font-mono font-semibold border ${
                      isSelected
                        ? "border-sky-400/50 bg-sky-500/15 text-sky-300"
                        : "border-white/[0.08] bg-white/[0.03] text-zinc-400"
                    }`}
                  >
                    {variant.id}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium truncate">
                        {variant.name}
                      </span>
                      {isPinned && (
                        <Pin className="h-2.5 w-2.5 text-sky-300 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-500 truncate">
                      {variant.tagline}
                    </p>
                  </div>
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onTogglePin(activeId)}
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-medium transition cursor-pointer border ${
                isPinnedCurrent
                  ? "border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/20"
                  : "border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]"
              }`}
            >
              {isPinnedCurrent ? (
                <>
                  <PinOff className="h-3.5 w-3.5" />
                  <span>Unpin</span>
                </>
              ) : (
                <>
                  <Pin className="h-3.5 w-3.5" />
                  <span>Use only this</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onAutoRotate}
              disabled={pinnedId === null}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.07] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              title="Rotate automatically across all 5 sign-in pages"
            >
              <Shuffle className="h-3 w-3" />
              <span>Auto</span>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#0c0c0f]/80 hover:bg-[#141418]/90 backdrop-blur-xl px-3 py-1.5 text-[11px] font-medium text-zinc-300 hover:text-white shadow-lg transition cursor-pointer"
        title="Choose or pin your favorite sign-in page"
      >
        <Layers className="h-3.5 w-3.5 text-sky-400" />
        <span className="text-zinc-500">Style</span>
        <span className="text-zinc-100">{active.name}</span>
        {pinnedId !== null && (
          <Pin className="h-3 w-3 text-sky-300" aria-label="Pinned" />
        )}
      </button>
    </div>
  );
}

LoginVariantSwitcher.propTypes = {
  activeId: PropTypes.number.isRequired,
  pinnedId: PropTypes.number,
  onSelect: PropTypes.func.isRequired,
  onTogglePin: PropTypes.func.isRequired,
  onAutoRotate: PropTypes.func.isRequired,
};
