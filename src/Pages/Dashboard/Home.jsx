import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Activity,
    ArrowUpRight,
    Flame,
    Gamepad2,
    MessageSquareText,
    Search,
    ShieldCheck,
    Sparkles,
    Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import {
    computeLevelFromXp,
    getTodayKey,
    getSpotlightGameId,
} from "../../Components/games/arcadeProgression";
import { MEGA_GAMES_CATALOG } from "../../Components/games/megaSuite/megaRegistry";
import LiveAiCommandBar from "../../Components/LiveAiCommandBar";
import LiveStatusStrip from "../../Components/LiveStatusStrip";

function readMetric(key, fallback = 0) {
    const value = Number(sessionStorage.getItem(key));
    return Number.isFinite(value) ? value : fallback;
}

function getTimeOfDayGreeting() {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
}

function formatGameTitle(id) {
    if (!id) return "Spotlight Game";
    const found = MEGA_GAMES_CATALOG.find((g) => g.id === id);
    if (found?.title) return found.title;
    const map = {
        crownchess: "Crownfall Chess",
        subwaysurfers: "Tornado Surfers",
        vortexbastion: "Vortex Bastion",
        afterspace: "AFTERSPACE v3.0",
        neonblade: "Neon Blade",
        snake: "Super Snake",
    };
    return map[id] || id;
}

function readRecentChats() {
    try {
        const raw = JSON.parse(sessionStorage.getItem("recentChats") || "[]");
        return Array.isArray(raw) ? raw.slice(0, 4) : [];
    } catch {
        return [];
    }
}

export default function Home() {
    const navigate = useNavigate();
    const [snapshot, setSnapshot] = useState(() => ({
        username: sessionStorage.getItem("username") || "Member",
        totalMessages: readMetric("totalMessages"),
        messagesToday: readMetric("messagesToday"),
        recentChats: readRecentChats(),
    }));

    useEffect(() => {
        const sync = () => {
            setSnapshot({
                username: sessionStorage.getItem("username") || "Member",
                totalMessages: readMetric("totalMessages"),
                messagesToday: readMetric("messagesToday"),
                recentChats: readRecentChats(),
            });
        };

        sync();
        window.addEventListener("storage", sync);
        window.addEventListener("sessionStorageUpdate", sync);
        return () => {
            window.removeEventListener("storage", sync);
            window.removeEventListener("sessionStorageUpdate", sync);
        };
    }, []);

    const greeting = useMemo(() => getTimeOfDayGreeting(), []);

    const arcadeMeta = useMemo(() => {
        let xp = 0;
        let streak = 1;
        let recent = [];
        try {
            xp = Number(localStorage.getItem("arcade_xp") || 0);
            streak = Math.max(1, Number(localStorage.getItem("arcade_streak") || 1));
            const raw = JSON.parse(localStorage.getItem("arcade_recent") || "[]");
            if (Array.isArray(raw)) recent = raw;
        } catch {
            // ignore storage errors
        }
        const lv = computeLevelFromXp(xp);
        const allIds = [
            "crownchess",
            "subwaysurfers",
            "vortexbastion",
            "afterspace",
            "neonblade",
            "snake",
            ...MEGA_GAMES_CATALOG.map((g) => g.id),
        ];
        const spotlightId = getSpotlightGameId(getTodayKey(), allIds);
        return { xp, lv, streak, recent, spotlightId, spotlightTitle: formatGameTitle(spotlightId) };
    }, []);

    const metrics = [
        {
            label: "Total messages",
            value: Number(snapshot.totalMessages || 0).toLocaleString(),
            meta: "Synced",
            icon: MessageSquareText,
        },
        {
            label: "Messages today",
            value: Number(snapshot.messagesToday || 0).toLocaleString(),
            meta: "Live",
            icon: Zap,
        },
        {
            label: "Arcade streak",
            value: `${arcadeMeta.streak}d`,
            meta: `Lv.${arcadeMeta.lv.level}`,
            icon: Flame,
        },
        {
            label: "Privacy",
            value: "Active",
            meta: "E2EE",
            icon: ShieldCheck,
        },
    ];

    const xpProgressPct = Math.max(
        4,
        Math.min(100, Math.round(((arcadeMeta.lv.xpIntoLevel || 0) / Math.max(1, arcadeMeta.lv.xpForNext || 100)) * 100))
    );

    return (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-7 lg:px-8 pb-24 lg:pb-10 custom-scrollbar">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
                {/* Ambient Presence & Smart Status Strip */}
                <LiveStatusStrip />

                {/* Header Row */}
                <motion.header
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
                >
                    <div>
                        <p className="text-xs font-medium text-zinc-500">Workspace</p>
                        <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-100">
                            {greeting}, {snapshot.username}
                        </h1>
                        <p className="mt-1 text-sm text-zinc-400">
                            Talk with Gemini Live 1, jump into encrypted chats, or launch an arcade match.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => navigate("/messages")}
                            className="inline-flex items-center gap-2 rounded-lg bg-zinc-100 hover:bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition cursor-pointer"
                        >
                            <MessageSquareText className="h-3.5 w-3.5" />
                            <span>Open Messages</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => window.dispatchEvent(new CustomEvent("chattornado:open-command-palette"))}
                            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] bg-[#131317] hover:bg-[#19191f] px-3 py-2 text-xs font-medium text-zinc-300 transition cursor-pointer"
                        >
                            <Search className="h-3.5 w-3.5 text-zinc-400" />
                            <span>Search</span>
                            <kbd className="rounded border border-white/[0.08] bg-white/[0.04] px-1 py-0.5 font-mono text-[10px] text-zinc-500">
                                ⌘K
                            </kbd>
                        </button>
                    </div>
                </motion.header>

                {/* Live AI Command Bar & Voice Orb */}
                <LiveAiCommandBar />

                {/* Compact Live Metrics Row */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Workspace metrics">
                    {metrics.map(({ label, value, meta, icon: Icon }) => (
                        <div
                            key={label}
                            className="rounded-2xl border border-white/[0.07] bg-[#101014]/90 p-4 transition-colors hover:border-white/[0.14]"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <Icon className="h-4 w-4 text-zinc-500" />
                                <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                                    {meta}
                                </span>
                            </div>
                            <p className="mt-4 text-2xl font-semibold tracking-tight text-zinc-100 tabular-nums">
                                {value}
                            </p>
                            <p className="mt-0.5 text-xs text-zinc-500">{label}</p>
                        </div>
                    ))}
                </section>

                {/* Balanced Bento Grid */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* Recent Chats / Quick Access */}
                    <div className="lg:col-span-5 rounded-2xl border border-white/[0.07] bg-[#101014]/90 p-5 flex flex-col justify-between gap-4">
                        <div>
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-sm font-semibold text-zinc-100">
                                    {snapshot.recentChats.length > 0 ? "Recent chats" : "Quick actions"}
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => navigate("/messages")}
                                    className="text-[11px] font-medium text-sky-400 hover:text-sky-300 transition cursor-pointer"
                                >
                                    {snapshot.recentChats.length > 0 ? "View all" : "Open Messages"}
                                </button>
                            </div>

                            {snapshot.recentChats.length > 0 ? (
                                <div className="mt-3.5 space-y-2">
                                    {snapshot.recentChats.map((chat) => {
                                        const initials = String(chat.username || "M").trim().charAt(0).toUpperCase();
                                        return (
                                            <button
                                                key={chat.id}
                                                type="button"
                                                onClick={() => {
                                                    try {
                                                        sessionStorage.setItem("pendingSelectChatId", String(chat.id));
                                                    } catch {
                                                        // ignore
                                                    }
                                                    navigate("/messages");
                                                }}
                                                className="w-full flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.06] hover:border-white/[0.12] px-3.5 py-2.5 text-left transition cursor-pointer group"
                                            >
                                                <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.05] text-xs font-semibold text-zinc-100">
                                                    {chat.is_bot ? <Sparkles className="h-3.5 w-3.5 text-sky-400" /> : initials}
                                                    {chat.status === "online" && (
                                                        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#101014] bg-emerald-400" />
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5">
                                                        <p className="text-xs font-medium text-zinc-100 truncate">
                                                            {chat.username}
                                                        </p>
                                                        {chat.is_bot && (
                                                            <span className="rounded bg-sky-500/12 px-1 py-0.5 text-[9px] font-medium text-sky-300">
                                                                AI
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] text-zinc-500 truncate">
                                                        {chat.last_message || (chat.is_group ? "Group conversation" : "Open thread")}
                                                    </p>
                                                </div>
                                                <ArrowUpRight className="h-4 w-4 text-zinc-600 group-hover:text-zinc-200 transition shrink-0" />
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="mt-3.5 space-y-2">
                                    {[
                                        {
                                            title: "Start a chat or AI thread",
                                            sub: "Direct messages, groups, and Gemini 4 Hydrogen",
                                            icon: Sparkles,
                                            action: () => navigate("/messages"),
                                        },
                                        {
                                            title: "Browse 53 Arcade games",
                                            sub: "3D runners, chess, strategy, and co-op",
                                            icon: Gamepad2,
                                            action: () => navigate("/arcade"),
                                        },
                                        {
                                            title: "Review insights & activity",
                                            sub: "Usage trends, streaks, and response stats",
                                            icon: Activity,
                                            action: () => navigate("/insights"),
                                        },
                                    ].map((item) => {
                                        const Icon = item.icon;
                                        return (
                                            <button
                                                key={item.title}
                                                type="button"
                                                onClick={item.action}
                                                className="w-full flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.06] hover:border-white/[0.12] px-3.5 py-3 text-left transition cursor-pointer group"
                                            >
                                                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-sky-400">
                                                    <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-medium text-zinc-100 truncate">
                                                        {item.title}
                                                    </p>
                                                    <p className="text-[11px] text-zinc-500 truncate">
                                                        {item.sub}
                                                    </p>
                                                </div>
                                                <ArrowUpRight className="h-4 w-4 text-zinc-600 group-hover:text-zinc-200 transition shrink-0" />
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Pinned Arcade Spotlight */}
                    <div className="lg:col-span-4 rounded-2xl border border-white/[0.07] bg-[#101014]/90 p-5 flex flex-col justify-between gap-4">
                        <div>
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-sm font-semibold text-zinc-100">Arcade spotlight</h2>
                                <span className="rounded-md bg-sky-500/12 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                                    2× XP
                                </span>
                            </div>

                            <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#09090b]/80 p-4">
                                <p className="text-[11px] text-zinc-500">Featured today</p>
                                <p className="mt-1 text-lg font-semibold tracking-tight text-zinc-100">
                                    {arcadeMeta.spotlightTitle}
                                </p>
                                <p className="mt-1 text-xs text-zinc-400">
                                    {arcadeMeta.lv.rankTitle} · {arcadeMeta.xp.toLocaleString()} XP total
                                </p>

                                <div className="mt-3.5">
                                    <div className="flex justify-between text-[11px] text-zinc-500 mb-1.5">
                                        <span>Level {arcadeMeta.lv.level}</span>
                                        <span className="font-mono">{xpProgressPct}%</span>
                                    </div>
                                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                                        <div
                                            className="h-full rounded-full bg-sky-400 transition-all duration-500"
                                            style={{ width: `${xpProgressPct}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => navigate(`/arcade?game=${encodeURIComponent(arcadeMeta.spotlightId)}`)}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.05] hover:bg-white/[0.09] px-3.5 py-2.5 text-xs font-medium text-zinc-100 transition cursor-pointer"
                        >
                            <Gamepad2 className="h-4 w-4 text-sky-400" />
                            <span>Play {arcadeMeta.spotlightTitle}</span>
                        </button>
                    </div>

                    {/* System Status */}
                    <div className="lg:col-span-3 rounded-2xl border border-white/[0.07] bg-[#101014]/90 p-5 flex flex-col justify-between gap-4">
                        <div>
                            <h2 className="text-sm font-semibold text-zinc-100">System status</h2>
                            <p className="mt-0.5 text-xs text-zinc-500">Real-time health</p>

                            <div className="mt-4 space-y-2.5">
                                {[
                                    {
                                        title: "AI Engine",
                                        sub: "Gemini 4 Hydrogen · Live 1",
                                        state: "Ready",
                                        dot: "bg-sky-400",
                                    },
                                    {
                                        title: "Vault Privacy",
                                        sub: "Argon2id + AES-256",
                                        state: "Protected",
                                        dot: "bg-emerald-400",
                                    },
                                    {
                                        title: "Sync Health",
                                        sub: "Auto-reconnect WebSocket",
                                        state: "Connected",
                                        dot: "bg-emerald-400",
                                    },
                                    {
                                        title: "Direct Media",
                                        sub: "Encrypted WebRTC",
                                        state: "Ready",
                                        dot: "bg-zinc-400",
                                    },
                                ].map((item) => (
                                    <div
                                        key={item.title}
                                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
                                    >
                                        <div className="min-w-0">
                                            <p className="text-xs font-medium text-zinc-200 truncate">
                                                {item.title}
                                            </p>
                                            <p className="text-[10px] text-zinc-500 truncate">
                                                {item.sub}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <span className="text-[10px] text-zinc-400">{item.state}</span>
                                            <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </div>
    );
}
