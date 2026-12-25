import React, { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Circle, X } from "lucide-react";

const STATUS_OPTIONS = [
  { id: "active", label: "Active", dot: "bg-emerald-400" },
  { id: "focused", label: "Focused", dot: "bg-sky-400" },
  { id: "voice", label: "In voice", dot: "bg-violet-400" },
  { id: "gaming", label: "Playing", dot: "bg-amber-400" },
  { id: "away", label: "Away", dot: "bg-zinc-500" },
];

const STATUS_KEY = "chattornado_user_status";
const NOTIF_READ_KEY = "chattornado_notif_read_ts";

function buildDefaultNotifications() {
  const streak = Math.max(1, Number(localStorage.getItem("arcade_streak") || 1));
  const msgToday = Number(sessionStorage.getItem("messagesToday") || 0);
  return [
    {
      id: "live-api",
      title: "Gemini Live 1 ready",
      detail: "Real-time voice & streaming chat are active on v1beta.",
      time: "Now",
    },
    {
      id: "arcade-streak",
      title: `${streak}-day Arcade streak`,
      detail: "Play today's spotlight game for 2× XP progress.",
      time: "Today",
    },
    {
      id: "messages-sync",
      title: msgToday > 0 ? `${msgToday} message${msgToday === 1 ? "" : "s"} today` : "Inbox synced",
      detail: "End-to-end encrypted messaging is connected.",
      time: "Live",
    },
  ];
}

/**
 * Ambient Presence Strip + Quick Status Chips + Refined Notification Center.
 */
export default function LiveStatusStrip() {
  const [statusId, setStatusId] = useState(() => {
    try {
      return localStorage.getItem(STATUS_KEY) || "active";
    } catch {
      return "active";
    }
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [hasUnread, setHasUnread] = useState(() => {
    try {
      return !localStorage.getItem(NOTIF_READ_KEY);
    } catch {
      return true;
    }
  });
  const [notifications] = useState(() => {
    try {
      return buildDefaultNotifications();
    } catch {
      return [];
    }
  });
  const panelRef = useRef(null);

  useEffect(() => {
    if (!notifOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setNotifOpen(false);
    };
    const onClickOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [notifOpen]);

  const handleStatusChange = (id) => {
    setStatusId(id);
    try {
      localStorage.setItem(STATUS_KEY, id);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent("chattornado:status-change", { detail: { status: id } }));
  };

  const markAllRead = () => {
    setHasUnread(false);
    try {
      localStorage.setItem(NOTIF_READ_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  const activeStatus = STATUS_OPTIONS.find((s) => s.id === statusId) || STATUS_OPTIONS[0];

  return (
    <div className="relative flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#101014]/75 px-3 py-2">
      {/* Status Chips */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Your status">
        <span className="hidden sm:inline text-[11px] font-medium text-zinc-500 mr-1">
          Status
        </span>
        {STATUS_OPTIONS.map((opt) => {
          const isCurrent = opt.id === statusId;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleStatusChange(opt.id)}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer border ${
                isCurrent
                  ? "border-white/[0.16] bg-white/[0.08] text-zinc-100"
                  : "border-transparent text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${opt.dot}`} />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right side: live label + notification bell */}
      <div ref={panelRef} className="relative flex items-center gap-2 ml-auto">
        <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
          <Circle className={`h-2 w-2 fill-current ${activeStatus.dot.replace("bg-", "text-")}`} />
          <span>{activeStatus.label}</span>
        </span>

        <button
          type="button"
          onClick={() => setNotifOpen((v) => !v)}
          aria-label="Open notifications"
          className="relative grid h-7 w-7 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
        >
          <Bell className="h-3.5 w-3.5" />
          {hasUnread && (
            <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-sky-400" />
          )}
        </button>

        {notifOpen && (
          <div
            role="dialog"
            aria-label="Notifications"
            className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-9 z-50 w-[min(320px,calc(100vw-24px))] rounded-2xl border border-white/[0.1] bg-[#0e0e12]/95 backdrop-blur-2xl p-3.5 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-zinc-100"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
              <span className="text-xs font-semibold">Activity</span>
              <div className="flex items-center gap-1.5">
                {hasUnread && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-sky-300 hover:bg-sky-500/10 transition cursor-pointer"
                  >
                    <CheckCheck className="h-3 w-3" />
                    <span>Mark read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                  className="grid h-6 w-6 place-items-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100 transition cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-2 space-y-1.5">
              {notifications.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-100">
                      {item.title}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500">
                      {item.time}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400 leading-snug">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
