import React, { useMemo, useState, useEffect } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
    BarChart3,
    Compass,
    Gamepad2,
    Globe,
    Home,
    LogOut,
    Maximize2,
    MessageSquareText,
    Minimize2,
    Radio,
    Search,
    Settings,
    Shield,
    Smartphone,
    UserRound,
    WifiOff,
} from "lucide-react";
import { clearAdminSession } from "../../utils/adminSession";
import PortfolioOnboardingModal from "../../Components/PortfolioOnboardingModal";
import AndroidAppDownloadModal from "../../Components/AndroidAppDownloadModal";
import CommandPaletteModal from "../../Components/CommandPaletteModal";

const navItems = [
    { to: "/home", label: "Home", icon: Home, badge: null },
    { to: "/messages", label: "Messages", icon: MessageSquareText, badge: "Live" },
    { to: "/darkweb", label: "Peer Mesh", icon: Globe, badge: "P2P", mobileOnly: true },
    { to: "/arcade", label: "Arcade", icon: Gamepad2, badge: null },
    { to: "/insights", label: "Insights", icon: BarChart3, badge: null },
    { to: "/profile", label: "Profile", icon: UserRound, badge: null },
    { to: "/settings", label: "Settings", icon: Settings, badge: null },
];

export default function DashboardLayout() {
    const navigate = useNavigate();
    const [username, setUsername] = useState(() => sessionStorage.getItem("username") || "Member");
    const [role] = useState(() => {
        try {
            const token = sessionStorage.getItem("token");
            if (token) {
                const p = JSON.parse(atob(token.split(".")[1]));
                return p.role || sessionStorage.getItem("role") || "USER";
            }
        } catch {
            return sessionStorage.getItem("role") || "USER";
        }
        return sessionStorage.getItem("role") || "USER";
    });
    const [showOnboarding, setShowOnboarding] = useState(() => {
        return sessionStorage.getItem("onboardingCompleted") !== "true";
    });
    const [isMobileChatActive, setIsMobileChatActive] = useState(false);
    const [showAndroidModal, setShowAndroidModal] = useState(false);
    const [cmdOpen, setCmdOpen] = useState(false);
    const [appFullscreen, setAppFullscreen] = useState(false);
    const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));

    const toggleAppFullscreen = async () => {
        try {
            if (document.fullscreenElement) {
                await document.exitFullscreen();
            } else if (document.documentElement?.requestFullscreen) {
                await document.documentElement.requestFullscreen();
            }
        } catch {
            // ignore fullscreen rejection
        }
    };

    useEffect(() => {
        const onFs = () => setAppFullscreen(Boolean(document.fullscreenElement));
        document.addEventListener("fullscreenchange", onFs);
        return () => document.removeEventListener("fullscreenchange", onFs);
    }, []);

    useEffect(() => {
        const onOnline = () => setIsOnline(true);
        const onOffline = () => setIsOnline(false);
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === "k") {
                e.preventDefault();
                setCmdOpen((v) => !v);
            }
        };
        const onOpenCmd = () => setCmdOpen(true);
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", onOffline);
        window.addEventListener("keydown", onKey);
        window.addEventListener("chattornado:open-command-palette", onOpenCmd);
        return () => {
            window.removeEventListener("online", onOnline);
            window.removeEventListener("offline", onOffline);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("chattornado:open-command-palette", onOpenCmd);
        };
    }, []);

    const isAdmin = Boolean(
        role === "SUPER_ADMIN" ||
        sessionStorage.getItem("role") === "SUPER_ADMIN" ||
        username === "BlackShadow-ChatTornado"
    );

    const activeNavItems = useMemo(() => {
        const base = [...navItems];
        if (isAdmin) {
            base.push({
                to: "/admin",
                label: "Admin",
                icon: Shield,
                badge: "Owner",
                isAdminOnly: true,
            });
        }
        return base;
    }, [isAdmin]);

    useEffect(() => {
        const handleMobileChatChange = (e) => {
            setIsMobileChatActive(Boolean(e.detail?.open));
        };
        window.addEventListener("chattornado_chat_open", handleMobileChatChange);
        return () => window.removeEventListener("chattornado_chat_open", handleMobileChatChange);
    }, []);

    useEffect(() => {
        const syncState = () => {
            setUsername(sessionStorage.getItem("username") || "Member");
            setShowOnboarding(sessionStorage.getItem("onboardingCompleted") !== "true");
        };
        const handleOpenOnboarding = () => setShowOnboarding(true);

        window.addEventListener("sessionStorageUpdate", syncState);
        window.addEventListener("openPortfolioOnboarding", handleOpenOnboarding);
        window.addEventListener("vortex_open_tour", handleOpenOnboarding);
        return () => {
            window.removeEventListener("sessionStorageUpdate", syncState);
            window.removeEventListener("openPortfolioOnboarding", handleOpenOnboarding);
            window.removeEventListener("vortex_open_tour", handleOpenOnboarding);
        };
    }, []);

    useEffect(() => {
        window.scrollTo(0, 0);
        const handleWindowScroll = () => {
            if (window.scrollY !== 0 || window.scrollX !== 0) {
                window.scrollTo(0, 0);
            }
        };
        window.addEventListener("scroll", handleWindowScroll, { passive: true });
        return () => window.removeEventListener("scroll", handleWindowScroll);
    }, []);

    const initial = username.trim().charAt(0).toUpperCase() || "M";

    const handleLogout = () => {
        clearAdminSession();
        sessionStorage.clear();
        window.dispatchEvent(new Event("sessionStorageUpdate"));
        navigate("/", { replace: true });
    };

    return (
        <div className="relative flex h-screen h-[100dvh] w-full overflow-hidden bg-[#09090b] text-zinc-100 selection:bg-sky-500/30 selection:text-white">
            <PortfolioOnboardingModal
                isOpen={showOnboarding}
                onClose={() => setShowOnboarding(false)}
                onComplete={() => setShowOnboarding(false)}
            />
            <AndroidAppDownloadModal
                isOpen={showAndroidModal}
                onClose={() => setShowAndroidModal(false)}
            />
            <CommandPaletteModal
                isOpen={cmdOpen}
                onClose={() => setCmdOpen(false)}
                isAdmin={isAdmin}
                onCycleAccent={() => {}}
                onOpenAndroid={() => setShowAndroidModal(true)}
                onOpenTour={() => setShowOnboarding(true)}
            />

            {/* Refined Obsidian Studio single subtle top-left radial glow */}
            <div className="pointer-events-none absolute -top-48 left-1/4 h-[420px] w-[620px] rounded-full bg-sky-500/[0.045] blur-[140px]" />

            {/* Desktop Obsidian Sidebar */}
            <aside className="relative z-10 hidden w-[252px] shrink-0 border-r border-white/[0.07] bg-[#0c0c0f] p-3.5 lg:flex lg:flex-col h-full overflow-hidden">
                {/* Brand Header */}
                <div className="flex items-center justify-between gap-2 px-2 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.12] bg-white/[0.05] text-sky-400">
                            <Radio className="h-4 w-4" />
                            <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-[1.5px] border-[#0c0c0f] bg-emerald-400" />
                        </div>
                        <div className="min-w-0">
                            <span className="block truncate text-sm font-semibold tracking-tight text-zinc-100">
                                ChatTornado
                            </span>
                            <span className="block truncate text-[10px] text-zinc-500">
                                Gemini Live 1
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={toggleAppFullscreen}
                        title={appFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                        aria-label={appFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 transition cursor-pointer"
                    >
                        {appFullscreen ? <Minimize2 className="h-3.5 w-3.5 text-sky-400" /> : <Maximize2 className="h-3.5 w-3.5" />}
                    </button>
                </div>

                {/* Search / Command Bar Trigger */}
                <div className="mt-2 px-0.5">
                    <button
                        type="button"
                        onClick={() => setCmdOpen(true)}
                        className="w-full flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#131317] hover:bg-[#18181d] hover:border-white/[0.14] px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                        title="Open command palette (Ctrl+K)"
                    >
                        <span className="flex items-center gap-2">
                            <Search className="h-3.5 w-3.5 text-zinc-500" />
                            <span>Search...</span>
                        </span>
                        <kbd className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                            ⌘K
                        </kbd>
                    </button>
                </div>

                {/* Navigation */}
                <nav className="mt-4 flex flex-1 flex-col gap-0.5 min-h-0 overflow-y-auto custom-scrollbar pr-0.5" aria-label="Dashboard navigation">
                    {activeNavItems.filter((item) => !item.mobileOnly).map(({ to, label, icon: Icon, badge, isAdminOnly }) => (
                        <NavLink
                            key={to}
                            to={to}
                            className={({ isActive }) =>
                                [
                                    "group relative flex min-h-[38px] items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors outline-none focus-visible:ring-1 focus-visible:ring-sky-400/60",
                                    isActive
                                        ? "bg-white/[0.08] text-white"
                                        : isAdminOnly
                                            ? "text-amber-300/80 hover:bg-amber-500/10 hover:text-amber-200"
                                            : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100",
                                ].join(" ")
                            }
                        >
                            {({ isActive }) => (
                                <>
                                    {isActive && (
                                        <span
                                            className={`absolute left-0 top-2 bottom-2 w-[2px] rounded-full ${
                                                isAdminOnly ? "bg-amber-400" : "bg-sky-400"
                                            }`}
                                        />
                                    )}
                                    <Icon
                                        className={`h-4 w-4 shrink-0 transition-colors ${
                                            isActive
                                                ? isAdminOnly
                                                    ? "text-amber-300"
                                                    : "text-sky-400"
                                                : "text-zinc-500 group-hover:text-zinc-300"
                                        }`}
                                    />
                                    <span className="truncate flex-1">{label}</span>
                                    {badge && (
                                        <span
                                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                                isAdminOnly
                                                    ? "bg-amber-500/15 text-amber-300"
                                                    : "bg-sky-500/12 text-sky-300"
                                            }`}
                                        >
                                            {badge}
                                        </span>
                                    )}
                                </>
                            )}
                        </NavLink>
                    ))}
                </nav>

                {/* Understated Footer Utilities (Calm Demo & Tour + Android App) */}
                <div className="mt-auto space-y-1 border-t border-white/[0.07] pt-3">
                    <button
                        type="button"
                        onClick={() => setShowOnboarding(true)}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100 transition cursor-pointer"
                        title="Open guided tour & demo workspace"
                    >
                        <Compass className="h-3.5 w-3.5 text-zinc-500" />
                        <span>Tour &amp; Demo</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowAndroidModal(true)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100 transition cursor-pointer"
                        title="Download Android App (APK & QR)"
                    >
                        <span className="flex items-center gap-2.5">
                            <Smartphone className="h-3.5 w-3.5 text-zinc-500" />
                            <span>Android app</span>
                        </span>
                        <span className="font-mono text-[10px] text-zinc-600">APK</span>
                    </button>

                    {/* User Row */}
                    <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-[#131317] p-2.5">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.1] bg-white/[0.06] text-xs font-semibold text-zinc-100">
                            {initial}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-zinc-100">{username}</p>
                            <p className="flex items-center gap-1 text-[10px] text-zinc-500">
                                <Shield className="h-2.5 w-2.5 text-emerald-400 shrink-0" />
                                <span className="truncate">End-to-end encrypted</span>
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleLogout}
                        className="flex min-h-[36px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.07] bg-transparent text-xs font-medium text-zinc-400 transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-200 cursor-pointer"
                    >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign out</span>
                    </button>
                </div>
            </aside>

            {/* Main Stage */}
            <main
                id="main-content"
                className={`relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden h-full ${
                    isMobileChatActive ? "pb-0" : "pb-[calc(56px+env(safe-area-inset-bottom))]"
                } lg:pb-0`}
                role="main"
            >
                {/* Mobile Top Bar */}
                {!isMobileChatActive && (
                    <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0c0c0f]/95 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-xl lg:hidden">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.1] bg-white/[0.05] text-sky-400">
                                <Radio className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm font-semibold tracking-tight truncate text-zinc-100">
                                    ChatTornado
                                </p>
                                <p className="text-[10px] text-zinc-500 truncate">Gemini Live 1</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            <button
                                type="button"
                                onClick={() => setCmdOpen(true)}
                                className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-300 active:scale-95 transition"
                                aria-label="Search"
                                title="Search (⌘K)"
                            >
                                <Search className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowOnboarding(true)}
                                className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-300 active:scale-95 transition"
                                aria-label="Tour and demo"
                                title="Tour & Demo"
                            >
                                <Compass className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowAndroidModal(true)}
                                className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-300 active:scale-95 transition"
                                aria-label="Android app"
                                title="Android app"
                            >
                                <Smartphone className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-400 active:scale-95 transition"
                                aria-label="Sign out"
                                title="Sign out"
                            >
                                <LogOut className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                )}

                {!isOnline && (
                    <div className="mx-3 mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 flex items-center justify-center gap-2">
                        <WifiOff className="h-3.5 w-3.5 shrink-0" />
                        <span>You are offline. Changes will sync when reconnected.</span>
                    </div>
                )}

                <Outlet />

                {/* Mobile Bottom Navigation */}
                {!isMobileChatActive && (
                    <nav
                        className="fixed bottom-0 inset-x-0 z-50 flex h-[56px] items-center justify-around overflow-x-auto no-scrollbar border-t border-white/[0.07] bg-[#0c0c0f]/95 px-1 backdrop-blur-xl lg:hidden"
                        aria-label="Mobile dashboard navigation"
                    >
                        {activeNavItems
                            .filter((item) => !item.mobileOnly || item.to === "/darkweb" || item.isAdminOnly)
                            .map(({ to, label, icon: Icon }) => (
                                <NavLink
                                    key={to}
                                    to={to}
                                    className={({ isActive }) =>
                                        [
                                            "flex h-full flex-1 min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-[9px] font-medium transition-colors active:scale-95 touch-manipulation",
                                            isActive
                                                ? "text-sky-400"
                                                : "text-zinc-500 hover:text-zinc-200",
                                        ].join(" ")
                                    }
                                >
                                    {({ isActive }) => (
                                        <>
                                            <div className={`p-1 rounded-md transition-colors ${isActive ? "bg-sky-500/12" : ""}`}>
                                                <Icon className="h-4 w-4 shrink-0" />
                                            </div>
                                            <span className="truncate max-w-[48px] leading-tight text-[9px]">
                                                {label.split(" ")[0]}
                                            </span>
                                        </>
                                    )}
                                </NavLink>
                            ))}
                    </nav>
                )}
            </main>
        </div>
    );
}
