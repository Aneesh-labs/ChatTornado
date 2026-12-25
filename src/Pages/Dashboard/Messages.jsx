import P2PTransfersDrawer from "../../Components/P2PTransfersDrawer";
import AndroidAppDownloadModal from "../../Components/AndroidAppDownloadModal";
import SafetyNumberModal from "../../Components/SafetyNumberModal";
import { ensureIdentityKeypair, setRuntimeIdentity, setRuntimePeerPublicKey, getRuntimePeerPublicKey, getPeerTrustStatus, encryptMessageE2EE, isE2EETextEnabledForChat, setE2EETextEnabledForChat, E2EE_MSG_PREFIX } from "../../Services/e2eeIdentity";
import p2pEngine, { TRANSFER_STATES } from "../../Services/webrtc/p2pTransferEngine";
import { listOutboxTransfers } from "../../Services/db";
import React, {
    useState,
    useRef,
    useEffect,
    useCallback,
    useMemo
} from "react";
import ErrorBoundary from "../../Components/ErrorBoundary";
import GhostChatOverlay from "./messages/GhostChatOverlay";

import API from "../../Services/API";
import { createWebSocket } from "../../Services/WebSocket";
import { handleP2PSignal } from "../../Services/p2p";
import { requestNotificationPermission, showMessageNotification } from "../../Services/notifications";
import { isAdminUnlocked, touchAdminSession } from "../../utils/adminSession";

import {
    AnimatePresence,
    LayoutGroup,
    motion
} from "framer-motion";

import {
    ThemeContext,
    THEMES,
    getMyUserId,
    avatarFor,
    fmtDate,
    areIdsEqual
} from "./messages/constants";

import { useIsMobile } from "./messages/useMediaQuery";
import Sidebar from "./messages/Sidebar";
import ChatWindow from "./messages/ChatWindow";
import EmptyState from "./messages/EmptyState";
import RightPanel from "./messages/RightPanel";
import WallpaperLayer from "./messages/WallpaperLayer";
import CommandPalette from "./messages/CommandPalette";
import CallOverlay from "./messages/CallOverlay";
import IncomingCallToasts from "./messages/IncomingCallToasts";
import MediaPermissionModal from "./messages/MediaPermissionModal";
import PerformanceMonitor, { usePerformanceMonitor } from "./messages/PerformanceMonitor";
import ConversationDNAPanel from "./messages/ConversationDNAPanel";
import RealityForksModal from "./messages/RealityForksModal";
import FutureMessagesModal from "./messages/FutureMessagesModal";
import StreakModal from "./messages/StreakModal";
import WatchTogetherOverlay from "./messages/WatchTogetherOverlay";
import VanishModeOverlay from "./messages/VanishModeOverlay";
import EphemeralStatusModal from "./messages/EphemeralStatusModal";
import { getLocalStatusStory } from "../../Services/db";
import { recordMessageSent } from "../../Services/streakService";
import { soundEngine } from "../../utils/soundEffects";
import { isDecoyMode, isVaultChat, getVaultChatIds } from "../../Services/vaultService";
import { VOICE_FILTERS, applyVoiceFilter } from "../../Services/audioVoiceFilters";
import { cacheOfflineMessages, getOfflineMessages, queueOfflineMessage, flushOfflineQueue } from "../../Services/db";

import { selectRelevantVaultContext } from "../../Services/vortex/vaultService";
import { getSelectedGoogleModel } from "./messages/GoogleModelModal";

/* ==========================================================================
   SECURITY & UTILITY FUNCTIONS
   ========================================================================== */

/** Sanitize user input to trim whitespace without corrupting valid markdown, quotes, or code */
const sanitizeInput = (input) => {
    if (typeof input !== "string") return "";
    return input.trim();
};

/** Validate and sanitize message content before sending */
const validateMessage = (text) => {
    const MAX_LENGTH = 4000;
    const MIN_LENGTH = 1;

    // Structured payloads (P2P zero-server media, voice notes, attachments) must preserve JSON & URLs
    if (typeof text === "string" && (
        text.startsWith("⚡ P2P_MEDIA") ||
        text.startsWith("🎤 Voice Message") ||
        text.startsWith("📎")
    )) {
        return { valid: true, text: text.trim() };
    }

    const sanitized = sanitizeInput(text);
    if (sanitized.length < MIN_LENGTH) return { valid: false, error: "Message cannot be empty" };
    if (sanitized.length > MAX_LENGTH) return { valid: false, error: `Message exceeds ${MAX_LENGTH} character limit` };
    return { valid: true, text: sanitized };
};

/** Rate limiter for message sending */
const createRateLimiter = (maxRequests = 15, windowMs = 60000) => {
    const timestamps = [];
    return () => {
        const now = Date.now();
        while (timestamps.length > 0 && timestamps[0] < now - windowMs) {
            timestamps.shift();
        }
        if (timestamps.length >= maxRequests) {
            return { allowed: false, retryAfter: Math.ceil((timestamps[0] + windowMs - now) / 1000) };
        }
        timestamps.push(now);
        return { allowed: true };
    };
};

/** Secure UUID generator fallback */
const generateSecureId = () => {
    if (globalThis.crypto?.randomUUID) {
        return globalThis.crypto.randomUUID();
    }
    return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 11)}-${Math.random().toString(36).slice(2, 11)}`;
};

/* ==========================================================================
   MAIN MESSAGES ORCHESTRATION CONTAINER
   ========================================================================== */
const Messages = () => {
    // ── Core Domain State ──────────────────────────────────────────────────────
    const [users, setUsers] = useState([]);
    const [activeUsers, setActiveUsers] = useState([]);
    const [connectionStatuses, setConnectionStatuses] = useState({});
    const [messages, setMessages] = useState([]);
    const [selectedUser, setSelectedUser] = useState(null);
    const [unreadCounts, setUnreadCounts] = useState({});
    const [pinnedChats, setPinnedChats] = useState(new Set());
    const [typingUsers, setTypingUsers] = useState(new Set());
    const [onlineUserIds, setOnlineUserIds] = useState(new Set());

    // ── Layout UI State ────────────────────────────────────────────────────────
    const isMobile = useIsMobile();
    const isLowPerformance = usePerformanceMonitor();
    const [mobileView, setMobileView] = useState("list");
    const [rightPanelOpen, setRightPanelOpen] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [replyingTo, setReplyingTo] = useState(null);
    const [selectedMsgIds, setSelectedMsgIds] = useState(new Set());
    const [selectionMode, setSelectionMode] = useState(false);
    const [theme, setTheme] = useState("dark");
    const [wallpaper, setWallpaper] = useState("none");
    const [showScrollBtn, setShowScrollBtn] = useState(false);
    const [socketReady, setSocketReady] = useState(false);
    const [call, setCall] = useState(null);
    const [incomingCalls, setIncomingCalls] = useState([]);
    const [mediaConsentModal, setMediaConsentModal] = useState({ open: false, isVideo: false, onGrant: null });
    const [isMuted, setIsMuted] = useState(false);
    const [isCameraOff, setIsCameraOff] = useState(false);
    const [aiMode, setAiMode] = useState(() => {
        return isAdminUnlocked() ? "ADMIN" : "DEFAULT";
    });
    const [isReloading, setIsReloading] = useState(false);
    const [isRefreshingSidebar, setIsRefreshingSidebar] = useState(false);

    useEffect(() => {
        const handleAdminUnlock = () => {
            setAiMode("ADMIN");
            setCallNotice("👑 Executive Admin Mode Activated: VORTEX-9 elevated permissions enabled.");
        };
        const handleAdminRevoke = () => {
            setAiMode("DEFAULT");
        };
        window.addEventListener("vortex_admin_activated", handleAdminUnlock);
        window.addEventListener("vortex_admin_revoked", handleAdminRevoke);
        return () => {
            window.removeEventListener("vortex_admin_activated", handleAdminUnlock);
            window.removeEventListener("vortex_admin_revoked", handleAdminRevoke);
        };
    }, []);
    const [ghostChat, setGhostChat] = useState({
        open: false,
        connected: false,
        invited: false,
        user: null,
        messages: [],
        typing: false,
    });
    const [callNotice, setCallNotice] = useState("");
    useEffect(() => {
        const unsub = p2pEngine.subscribe((event, data) => {
            if (event === "incoming_transfer") {
                soundEngine?.play?.("quantum_ping");
                setIncomingTransferToast(data);
            } else if (event === "transfer_state") {
                if (data.state === TRANSFER_STATES.COMPLETED || data.state === TRANSFER_STATES.DECLINED || data.state === TRANSFER_STATES.CANCELLED) {
                    setIncomingTransferToast((prev) => (prev?.transferId === data.transferId ? null : prev));
                }
            }
        });
        return () => unsub();
    }, []);

    const flushP2POutbox = useCallback((onlineIdSet) => {
        listOutboxTransfers().then((pendingTransfers) => {
            if (!pendingTransfers || pendingTransfers.length === 0) return;
            for (const item of pendingTransfers) {
                if (item.file && item.recipientId) {
                    const isPeerOnline = onlineIdSet instanceof Set
                        ? onlineIdSet.has(Number(item.recipientId)) || onlineIdSet.has(String(item.recipientId))
                        : areIdsEqual(onlineIdSet, item.recipientId);
                    if (isPeerOnline) {
                        console.log(`[P2P Outbox] Auto-flushing queued file ${item.filename} to peer ${item.recipientId}`);
                        p2pEngine.sendFile(item.file, item.recipientId, {
                            transferId: item.transferId,
                            filename: item.filename,
                            mimeType: item.mimeType,
                            sha256: item.sha256
                        }).catch((e) => console.warn("Auto-flush P2P transfer error:", e));
                    }
                }
            }
        }).catch(() => {});
    }, []);

    const [securityStatus, setSecurityStatus] = useState("SECURE");

    // ── Integrated Features State (DNA, Reality Forks, Future Messages) ────────
    const [activeBranch, setActiveBranch] = useState(null);
    const [dnaPanelOpen, setDnaPanelOpen] = useState(false);
    const [realityForksModalOpen, setRealityForksModalOpen] = useState(false);
    const [futureMessagesModalOpen, setFutureMessagesModalOpen] = useState(false);
    const [forkSourceMessage, setForkSourceMessage] = useState(null);
    const [futureMessagePrefill, setFutureMessagePrefill] = useState("");

    // ── Viral Addiction Features (Streaks, Watch Together, Vanish Mode) ────────
    const [streakModalUser, setStreakModalUser] = useState(null);
    const [watchPartyOpen, setWatchPartyOpen] = useState(false);
    const [vanishModeActive, setVanishModeActive] = useState(false);
    const [statusStoryModal, setStatusStoryModal] = useState({ isOpen: false, mode: "view", targetUser: null });

    // ── Decoy Mode & Ghost Vault Real-Time Synchronization ─────────────────────
    const [decoyActive, setDecoyActive] = useState(() => isDecoyMode());
    const [vaultChatIds, setVaultChatIds] = useState(() => getVaultChatIds());

    // ── Sci-Fi Holographic HUD Telemetry & Scanline Filter ─────────────────────
    const [holoScanlines, setHoloScanlines] = useState(() => localStorage.getItem("tornado_holo_scanlines") === "true");
    const [quantumPing, setQuantumPing] = useState(14);
    const [p2pDrawerOpen, setP2pDrawerOpen] = useState(false);
    const [androidModalOpen, setAndroidModalOpen] = useState(false);
    const [incomingTransferToast, setIncomingTransferToast] = useState(null);
    const [localIdentity, setLocalIdentity] = useState(null);
    const [safetyModalOpen, setSafetyModalOpen] = useState(false);
    const [peerTrustState, setPeerTrustState] = useState(null);
    const [e2eeTextEnabled, setE2eeTextEnabled] = useState(false);
    const [peerPubKeyVersion, setPeerPubKeyVersion] = useState(0);

    useEffect(() => {
        if (!callNotice) return;
        const timer = setTimeout(() => {
            setCallNotice("");
        }, 6000);
        return () => clearTimeout(timer);
    }, [callNotice]);

    useEffect(() => {
        const interval = setInterval(() => {
            setQuantumPing(Math.floor(11 + Math.random() * 8));
        }, 3500);
        return () => clearInterval(interval);
    }, []);

    // ── Operational Refs ───────────────────────────────────────────────────────
    const myUserId = useRef(getMyUserId());
    const socketRef = useRef(null);
    const usersRef = useRef([]);
    const ghostUserRef = useRef(null);
    const messagesEndRef = useRef(null);
    const scrollContainerRef = useRef(null);
    const pendingTempIds = useRef(new Set());
    const typingTimeouts = useRef({});
    const peerRef = useRef(null);
    const callStartTimeRef = useRef(null);
    const iceCandidateQueue = useRef([]);
    const callSignalRef = useRef(null);
    const sendMessageRef = useRef(null);
    const rateLimiterRef = useRef(createRateLimiter(15, 60000));
    const token = sessionStorage.getItem("token");

    const activeUserRef = useRef(selectedUser);
    const selectedUserRef = activeUserRef;

    // Initialize local device ECDH P-256 Identity Keypair & register public key
    useEffect(() => {
        const uid = myUserId.current;
        if (!uid || !token) return;
        let cancelled = false;
        ensureIdentityKeypair(uid).then((identity) => {
            if (cancelled || !identity) return;
            setLocalIdentity(identity);
            setRuntimeIdentity(identity);
            p2pEngine.setIdentity(identity);
            API.post("/users/e2ee-key", { public_key: identity.publicJwkStr, token }).catch(() => {});
        }).catch((err) => console.warn("[E2EE] Identity init skipped:", err));
        return () => { cancelled = true; };
    }, [token]);

    // Sync peer public keys from p2pEngine live updates
    useEffect(() => {
        return p2pEngine.subscribe((evt) => {
            if (evt === "peer_pubkey_updated") {
                setPeerPubKeyVersion((v) => v + 1);
            }
        });
    }, []);

    // Fetch & evaluate selected peer trust status + per-chat E2EE text preference
    const refreshSelectedPeerKey = useCallback(async (peerId) => {
        if (!peerId || !token) return null;
        try {
            const res = await API.get(`/users/${peerId}/e2ee-key`, { params: { token } });
            if (res.data?.e2ee_public_key) {
                setRuntimePeerPublicKey(peerId, res.data.e2ee_public_key);
                p2pEngine.setPeerPublicKey(peerId, res.data.e2ee_public_key);
                setPeerPubKeyVersion((v) => v + 1);
                return res.data.e2ee_public_key;
            }
        } catch { }
        return null;
    }, [token]);

    useEffect(() => {
        if (!selectedUser?.id || selectedUser.is_bot || selectedUser.is_group) {
            setPeerTrustState(null);
            setE2eeTextEnabled(false);
            return;
        }
        setE2eeTextEnabled(isE2EETextEnabledForChat(selectedUser.id));
        const cached = selectedUser.e2ee_public_key || getRuntimePeerPublicKey(selectedUser.id);
        if (selectedUser.e2ee_public_key) {
            setRuntimePeerPublicKey(selectedUser.id, selectedUser.e2ee_public_key);
            p2pEngine.setPeerPublicKey(selectedUser.id, selectedUser.e2ee_public_key);
        } else if (!cached) {
            refreshSelectedPeerKey(selectedUser.id);
        }
    }, [selectedUser?.id, selectedUser?.is_bot, selectedUser?.is_group, selectedUser?.e2ee_public_key, refreshSelectedPeerKey]);

    useEffect(() => {
        if (!selectedUser?.id || selectedUser.is_bot || selectedUser.is_group || !localIdentity?.publicJwk) {
            setPeerTrustState(null);
            return;
        }
        const peerPub = getRuntimePeerPublicKey(selectedUser.id) || selectedUser.e2ee_public_key;
        getPeerTrustStatus(myUserId.current, localIdentity.publicJwk, selectedUser.id, peerPub)
            .then(setPeerTrustState)
            .catch(() => {});
    }, [selectedUser?.id, selectedUser?.is_bot, selectedUser?.is_group, selectedUser?.e2ee_public_key, localIdentity, peerPubKeyVersion]);


    useEffect(() => {
        usersRef.current = users;
    }, [users]);

    useEffect(() => {
        activeUserRef.current = selectedUser;
    }, [selectedUser]);

    useEffect(() => {
        const handleVaultToggle = (e) => {
            const isDecoy = Boolean(e.detail?.decoy);
            setDecoyActive(isDecoy);
            if (isDecoy) {
                // Instantly switch away ONLY from secret vault chats if currently opened
                if (selectedUserRef.current && isVaultChat(selectedUserRef.current.id)) {
                    const safeFallback = activeUsers.find((u) => !isVaultChat(u.id)) || 
                                         users.find((u) => !isVaultChat(u.id));
                    setSelectedUser(safeFallback || null);
                    setCallNotice("🚨 Decoy Mode Active: Secret vault chats concealed.");
                }
            }
        };
        const handleVaultChatsChange = () => {
            setVaultChatIds(getVaultChatIds());
        };
        window.addEventListener("vortex_vault_toggled", handleVaultToggle);
        window.addEventListener("vortex_vault_chats_changed", handleVaultChatsChange);
        return () => {
            window.removeEventListener("vortex_vault_toggled", handleVaultToggle);
            window.removeEventListener("vortex_vault_chats_changed", handleVaultChatsChange);
        };
    }, [activeUsers, users]);

    useEffect(() => {
        const handleSelectBot = () => {
            const bot = (Array.isArray(users) ? users : []).find((u) => u.is_bot || u.username === "VORTEX-9") || 
                        (Array.isArray(activeUsers) ? activeUsers : []).find((u) => u.is_bot || u.username === "VORTEX-9") || {
                id: 7,
                username: "VORTEX-9",
                email: "vortex9@system.bot",
                avatar: "https://api.dicebear.com/7.x/bottts/svg?seed=VORTEX9&backgroundColor=080b1e",
                avatar_url: "https://api.dicebear.com/7.x/bottts/svg?seed=VORTEX9&backgroundColor=080b1e",
                status: "online",
                is_bot: true,
                custom_status: "Gemini Live 1 Online"
            };
            setSelectedUser(bot);
            setCallNotice("Gemini AI selected.");
        };
        window.addEventListener("vortex_select_bot", handleSelectBot);
        return () => window.removeEventListener("vortex_select_bot", handleSelectBot);
    }, [users, activeUsers]);

    // Persist a lightweight recent chats list for the Home workspace bento grid
    useEffect(() => {
        if (!Array.isArray(activeUsers) || activeUsers.length === 0) return;
        try {
            const snapshot = activeUsers.slice(0, 6).map((u) => ({
                id: u.id,
                username: u.username || "Member",
                last_message: u.last_message || u.custom_status || "",
                is_bot: Boolean(u.is_bot || u.username === "VORTEX-9"),
                is_group: Boolean(u.is_group),
                status: u.status || "offline",
            }));
            sessionStorage.setItem("recentChats", JSON.stringify(snapshot));
            window.dispatchEvent(new Event("sessionStorageUpdate"));
        } catch {
            // ignore storage errors
        }
    }, [activeUsers]);

    // Honor pending chat selection launched from Home's Recent Chats card
    useEffect(() => {
        let pendingId = null;
        try {
            pendingId = sessionStorage.getItem("pendingSelectChatId");
        } catch {
            return;
        }
        if (!pendingId) return;
        const pool = [...(Array.isArray(activeUsers) ? activeUsers : []), ...(Array.isArray(users) ? users : [])];
        const target = pool.find((u) => areIdsEqual(u.id, pendingId));
        if (target) {
            try {
                sessionStorage.removeItem("pendingSelectChatId");
            } catch {
                // ignore
            }
            setSelectedUser(target);
        }
    }, [activeUsers, users]);

    const currentTheme = useMemo(() => THEMES[theme] || THEMES.dark, [theme]);

    /* ── Security: Token validation ───────────────────────────────────────── */
    const validateToken = useCallback(() => {
        const t = sessionStorage.getItem("token");
        if (!t || t.length < 20) {
            setSecurityStatus("TOKEN_INVALID");
            return false;
        }
        return true;
    }, []);

    /* ── Derived Data (DEFINED BEFORE CALLBACKS THAT USE THEM) ────────────── */
    const isUserOnline = useCallback((u) => {
        if (!u) return false;
        if (u.is_bot || u.username === "VORTEX-9" || (u.username && u.username.toUpperCase().includes("VORTEX"))) {
            return true;
        }
        return onlineUserIds.has(u.id) || onlineUserIds.has(Number(u.id)) || onlineUserIds.has(String(u.id));
    }, [onlineUserIds]);

    const enrichedUsers = useMemo(() => {
        const base = users.map((u) => ({
            ...u,
            avatar: u.avatar || avatarFor(u.id),
            status: isUserOnline(u) ? "online" : "offline",
        }));
        if (decoyActive) {
            return base.filter((u) => !isVaultChat(u.id));
        }
        return base;
    }, [users, isUserOnline, decoyActive, vaultChatIds]);

    const enrichedActiveUsers = useMemo(() => {
        const base = activeUsers.map((u) => ({
            ...u,
            avatar: u.avatar || avatarFor(u.id),
            status: isUserOnline(u) ? "online" : "offline",
        }));
        if (decoyActive) {
            return base.filter((u) => !isVaultChat(u.id));
        }
        return base;
    }, [activeUsers, isUserOnline, decoyActive, vaultChatIds]);


    const enrichedSelected = useMemo(() => {
        if (!selectedUser) return null;
        // Prefer finding in activeUsers, fallback to global
        const found = enrichedActiveUsers.find((u) => areIdsEqual(u.id, selectedUser.id)) || enrichedUsers.find((u) => areIdsEqual(u.id, selectedUser.id));
        return found || selectedUser;
    }, [enrichedActiveUsers, enrichedUsers, selectedUser]);

    const isCurrentSelectedFriend = useMemo(() => {
        if (!enrichedSelected || enrichedSelected.is_bot || enrichedSelected.is_group || enrichedSelected.username === "VORTEX-9") {
            return false;
        }
        const conn = connectionStatuses && (connectionStatuses[enrichedSelected.id] || connectionStatuses[String(enrichedSelected.id)] || connectionStatuses[Number(enrichedSelected.id)]);
        if (conn?.status === "accepted") return true;
        if (enrichedSelected.is_friend || enrichedSelected.is_connected) return true;
        if (activeUsers && activeUsers.some((u) => areIdsEqual(u.id, enrichedSelected.id))) return true;
        return false;
    }, [enrichedSelected, connectionStatuses, activeUsers]);

    const groupedMessages = useMemo(() => {
        const result = [];
        let lastDate = "";

        messages.forEach((msg, i) => {
            if (!msg) return;
            const createdAt = msg.created_at || new Date().toISOString();
            const dateStr = fmtDate(createdAt);
            if (dateStr !== lastDate) {
                result.push({ type: "divider", label: dateStr, key: `d-${dateStr}` });
                lastDate = dateStr;
            }

            const prev = messages[i - 1];
            if (prev) {
                const prevCreatedAt = prev.created_at || createdAt;
                const diff = new Date(createdAt) - new Date(prevCreatedAt);
                if (diff >= 3600000) { // 1 hour gap between consecutive messages
                    // Collect text of the previous completed session
                    let prevSessionText = "";
                    let k = i - 1;
                    while (k >= 0) {
                        const m = messages[k];
                        if (k < i - 1) {
                            const nextM = messages[k + 1];
                            const currMTime = nextM?.created_at ? new Date(nextM.created_at) : new Date();
                            const prevMTime = m?.created_at ? new Date(m.created_at) : new Date();
                            if (currMTime - prevMTime >= 3600000) break;
                        }
                        if (m?.message && !m.message.startsWith('⚡') && !m.message.startsWith('🎮') && !m.message.startsWith('🔊')) {
                            const sender = areIdsEqual(m.sender_id, myUserId.current) ? "Me" : "Them";
                            prevSessionText = `${sender}: ${m.message}\n` + prevSessionText;
                        }
                        k--;
                    }
                    result.push({
                        type: "session_divider",
                        sessionText: prevSessionText,
                        key: `session-gap-${msg.id || msg.temp_id || i}`
                    });
                }
            }

            const showAvatar = !prev || !areIdsEqual(prev.sender_id, msg.sender_id);
            result.push({ type: "message", msg, showAvatar, key: msg.stream_id || msg.id || msg.temp_id || `msg-${i}` });
        });
        return result;
    }, [messages]);

    /* ── WebRTC / Call Logic ────────────────────────────────────────────── */
    const sendSignal = useCallback((receiverId, signal) => {
        if (!validateToken()) return false;
        if (socketRef.current?.readyState !== WebSocket.OPEN) return false;
        try {
            socketRef.current.send(JSON.stringify({ type: "signal", receiver_id: receiverId, signal }));
            return true;
        } catch {
            return false;
        }
    }, [validateToken]);

    const drainQueuedCandidates = useCallback(async (peer) => {
        if (!peer || !peer.remoteDescription) return;
        const queue = [...iceCandidateQueue.current];
        iceCandidateQueue.current = [];
        for (const cand of queue) {
            try {
                await peer.addIceCandidate(cand);
            } catch (err) {
                console.warn("Failed to add queued ICE candidate:", err);
            }
        }
    }, []);

    const closeCall = useCallback((notify = true) => {
        const active = peerRef.current;
        const callUser = call?.user;
        const duration = callStartTimeRef.current ? Math.floor((Date.now() - callStartTimeRef.current) / 1000) : 0;
        callStartTimeRef.current = null;

        if (notify && callUser?.id && !callUser?.is_bot) {
            sendSignal(callUser.id, { type: "hangup" });
        }
        active?.getSenders().forEach((sender) => {
            try { sender.track?.stop(); } catch { }
        });
        call?.localStream?.getTracks().forEach((track) => {
            try { track.stop(); } catch { }
        });
        active?.close();
        peerRef.current = null;
        iceCandidateQueue.current = [];
        setCall(null);
        setIsMuted(false);
        setIsCameraOff(false);

        if (typeof window !== "undefined" && "speechSynthesis" in window) {
            try { window.speechSynthesis.cancel(); } catch { }
        }

        // Auto post-call recap if call lasted >= 15 seconds
        if (callUser && !callUser.is_bot && duration >= 15) {
            setTimeout(() => {
                const mins = Math.floor(duration / 60);
                const secs = duration % 60;
                const durStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
                sendMessageRef.current?.(
                    `📝 **VORTEX Call Debrief & Action Items**\n\n` +
                    `• **Duration**: ${durStr}\n` +
                    `• **Call Security**: WebRTC End-to-End Encrypted Session\n` +
                    `• **Summary**: Real-time voice session concluded cleanly.\n` +
                    `• **Action Items**: Conversation audio & sync log updated in DNA record.\n\n` +
                    `*Tip: Use Reality Forks to branch this discussion or encrypted vaults to archive key details.*`
                );
            }, 600);
        }
    }, [call, sendSignal]);

    const createPeer = useCallback((user, video, stream) => {
        const turnUrl = import.meta.env.VITE_TURN_URL;
        const iceServers = [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" },
            { urls: "stun:stun2.l.google.com:19302" },
            { urls: "stun:stun3.l.google.com:19302" },
            { urls: "stun:stun4.l.google.com:19302" },
            { urls: "stun:global.stun.twilio.com:3478" },
            { urls: "stun:stun.services.mozilla.com" },
            ...(turnUrl ? [{
                urls: turnUrl,
                username: import.meta.env.VITE_TURN_USERNAME,
                credential: import.meta.env.VITE_TURN_CREDENTIAL
            }] : [])
        ];

        const peer = new RTCPeerConnection({
            iceServers,
            iceCandidatePoolSize: 10,
            bundlePolicy: "max-bundle",
            rtcpMuxPolicy: "require"
        });
        if (stream) {
            stream.getTracks().forEach((track) => peer.addTrack(track, stream));
        }

        peer.onicecandidate = ({ candidate }) => {
            if (candidate && user?.id) {
                sendSignal(user.id, { type: "candidate", candidate });
            }
        };

        peer.ontrack = (event) => {
            setCall((current) => {
                if (!current) return current;
                callStartTimeRef.current = callStartTimeRef.current || Date.now();
                let remoteStream = current.remoteStream;
                if (event.streams && event.streams[0]) {
                    remoteStream = event.streams[0];
                } else {
                    if (!remoteStream) remoteStream = new MediaStream();
                    if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
                        remoteStream.addTrack(event.track);
                    }
                }
                return { ...current, remoteStream, status: "connected" };
            });
        };

        peer.oniceconnectionstatechange = () => {
            if (peer.iceConnectionState === "connected" || peer.iceConnectionState === "completed") {
                setCall((current) => current ? { ...current, status: "connected" } : current);
            } else if (peer.iceConnectionState === "failed") {
                closeCall(false);
            }
        };

        peer.onconnectionstatechange = () => {
            if (peer.connectionState === "connected") {
                setCall((current) => current ? { ...current, status: "connected" } : current);
            } else if (["failed", "closed"].includes(peer.connectionState)) {
                closeCall(false);
            }
        };

        peerRef.current = peer;
        setCall((current) => ({ ...(current || {}), user, video, localStream: stream, status: current?.status || "calling" }));
        return peer;
    }, [closeCall, sendSignal]);

    const startCall = useCallback(async (video) => {
        if (video === "ai") {
            setCallNotice("");
            callStartTimeRef.current = Date.now();
            const vortexPeer = {
                id: "vortex_voice",
                username: "VORTEX-9 AI",
                is_bot: true,
                avatar_url: "/vortex_avatar.png",
            };
            setCall({
                user: vortexPeer,
                status: "connected",
                video: false,
                isAiCall: true,
            });
            if (typeof window !== "undefined" && "speechSynthesis" in window) {
                const welcomeUtter = new SpeechSynthesisUtterance("Hello! I am VORTEX-9 in real-time voice mode. I am ready to assist you.");
                welcomeUtter.rate = 1.05;
                window.speechSynthesis.speak(welcomeUtter);
            }
            return;
        }
        setCallNotice("");
        if (!enrichedSelected) {
            setCallNotice("Select a conversation before initiating a call.");
            return;
        }
        if (enrichedSelected?.id === myUserId.current) {
            setCallNotice("⚠️ Cannot call your own account. To test peer-to-peer calling, please open an Incognito window with another user (e.g. Priyanshu or Test), or start a Live AI Voice Call with VORTEX-9.");
            return;
        }
        if (!socketReady) {
            setCallNotice("Waiting for secure connection. Please try again shortly.");
            return;
        }
        if (!navigator.mediaDevices?.getUserMedia) {
            setCallNotice("Browser requires HTTPS for media access.");
            return;
        }
        try {
            setIsMuted(false);
            setIsCameraOff(false);
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                        sampleRate: 48000,
                        channelCount: 1, // Mono channel ensures browser & hardware Acoustic Echo Cancellation (AEC)
                    },
                    video: video ? {
                        width: { ideal: 1280, max: 1920 },
                        height: { ideal: 720, max: 1080 },
                        frameRate: { ideal: 30, max: 60 },
                        facingMode: "user"
                    } : false,
                });
            } catch {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: Boolean(video) });
            }
            const peer = createPeer(enrichedSelected, video, stream);
            const offer = await peer.createOffer();
            await peer.setLocalDescription(offer);
            sendSignal(enrichedSelected.id, { type: "offer", offer, video });
        } catch (error) {
            setCallNotice(`Call failed: ${error.name || "Media permission denied"}.`);
            closeCall(false);
        }
    }, [closeCall, createPeer, enrichedSelected, sendSignal, socketReady]);

    const startGhostChat = useCallback(() => {

        if (!enrichedSelected) return;

        if (!socketRef.current) return;

        if (socketRef.current.readyState !== WebSocket.OPEN) return;

        setGhostChat({
            open: true,
            connected: false,
            invited: false,
            user: enrichedSelected,
            messages: [],
            typing: false,
        });

        ghostUserRef.current = enrichedSelected;

        socketRef.current.send(JSON.stringify({
            type: "ghost_start",
            receiver_id: enrichedSelected.id,
        }));

    }, [enrichedSelected]);

    const acceptCall = useCallback(async () => {
        if (!call?.offer) return;
        try {
            setIsMuted(false);
            setIsCameraOff(false);
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                        sampleRate: 48000,
                        channelCount: 1, // Mono channel ensures browser & hardware Acoustic Echo Cancellation (AEC)
                    },
                    video: call.video ? {
                        width: { ideal: 1280, max: 1920 },
                        height: { ideal: 720, max: 1080 },
                        frameRate: { ideal: 30, max: 60 },
                        facingMode: "user"
                    } : false,
                });
            } catch {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: Boolean(call.video) });
            }
            const peer = createPeer(call.user, call.video, stream);
            await peer.setRemoteDescription(new RTCSessionDescription(call.offer));
            await drainQueuedCandidates(peer);
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            sendSignal(call.user.id, { type: "answer", answer });
            setCall({
                user: call.user,
                video: call.video,
                localStream: stream,
                status: "connected"
            });
        } catch (error) {
            console.error("Failed to answer call:", error);
            setCallNotice("Failed to answer call.");
            closeCall();
        }
    }, [call, closeCall, createPeer, drainQueuedCandidates, sendSignal]);

    const handleToggleMute = useCallback(() => {
        setIsMuted((prev) => {
            const next = !prev;
            call?.localStream?.getAudioTracks().forEach((track) => {
                track.enabled = !next;
            });
            return next;
        });
    }, [call?.localStream]);

    const handleToggleVideo = useCallback(() => {
        setIsCameraOff((prev) => {
            const next = !prev;
            call?.localStream?.getVideoTracks().forEach((track) => {
                track.enabled = !next;
            });
            return next;
        });
    }, [call?.localStream]);

    const handleCallSignal = useCallback(async ({ sender_id, signal }) => {
        if (!signal) return;
        if (sender_id === myUserId.current) {
            return; // Discard any self loopback signal
        }
        if (signal.type === "offline" || signal.type === "error") {
            setCallNotice(signal.message || "Call cannot be connected.");
            closeCall(false);
            return;
        }
        if (signal.type === "offer") {
            const caller = users.find((u) => u.id === sender_id) || { id: sender_id, username: `User-${sender_id}` };
            const isCurrentlyInCall = Boolean(call && (call.status === "connected" || call.status === "calling" || call.status === "ringing"));
            
            if (isCurrentlyInCall) {
                // Send call waiting notice back to caller immediately
                sendSignal(sender_id, {
                    type: "call_waiting_notice",
                    message: "The other person is on a call. A call request is sent to them and is waiting..."
                });
            }

            const newIncomingCall = {
                id: `call_${sender_id}_${Date.now()}`,
                senderId: sender_id,
                user: caller,
                video: Boolean(signal.video),
                offer: signal.offer,
                timestamp: Date.now(),
                expiresAt: Date.now() + 30000,
                toastDismissed: false,
                isCallWaiting: isCurrentlyInCall,
            };

            setIncomingCalls((prev) => [newIncomingCall, ...prev.filter((c) => c.senderId !== sender_id)]);
            return;
        }

        if (signal.type === "call_waiting_notice") {
            setCall((current) => current ? { ...current, isWaitingOnAnotherCall: true, status: "call_waiting" } : current);
            return;
        }

        if (signal.type === "hangup" || signal.type === "reject" || signal.type === "call_cancelled") {
            setIncomingCalls((prev) => prev.filter((c) => c.senderId !== sender_id));
            if (call?.user?.id === sender_id) {
                closeCall(false);
            }
            return;
        }
        if (signal.type === "answer") {
            if (peerRef.current) {
                await peerRef.current.setRemoteDescription(new RTCSessionDescription(signal.answer));
                await drainQueuedCandidates(peerRef.current);
                setCall((current) => current ? { ...current, status: "connected" } : current);
            }
            return;
        }
        if (signal.type === "candidate" && signal.candidate) {
            const cand = new RTCIceCandidate(signal.candidate);
            if (peerRef.current && peerRef.current.remoteDescription && peerRef.current.remoteDescription.type) {
                try {
                    await peerRef.current.addIceCandidate(cand);
                } catch (e) {
                    console.warn("Failed to add ICE candidate:", e);
                }
            } else {
                iceCandidateQueue.current.push(cand);
            }
            return;
        }
    }, [closeCall, drainQueuedCandidates, users]);
    callSignalRef.current = handleCallSignal;

    /* ── Incoming Call Waiting & Lift / Decline Actions ──────────────────── */
    const liftIncomingCall = useCallback(async (callId) => {
        const targetCall = incomingCalls.find((c) => c.id === callId);
        if (!targetCall) return;

        // If currently on an active call, terminate previous call first cleanly
        if (call) {
            closeCall(true);
        }

        // Remove from incoming queue
        setIncomingCalls((prev) => prev.filter((c) => c.id !== callId));

        try {
            setIsMuted(false);
            setIsCameraOff(false);
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                        sampleRate: 48000,
                        channelCount: 1, // Mono channel ensures browser & hardware Acoustic Echo Cancellation (AEC)
                    },
                    video: targetCall.video ? {
                        width: { ideal: 1280, max: 1920 },
                        height: { ideal: 720, max: 1080 },
                        frameRate: { ideal: 30, max: 60 },
                        facingMode: "user"
                    } : false,
                });
            } catch {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: Boolean(targetCall.video) });
            }

            const peer = createPeer(targetCall.user, targetCall.video, stream);
            await peer.setRemoteDescription(new RTCSessionDescription(targetCall.offer));
            await drainQueuedCandidates(peer);
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            sendSignal(targetCall.user.id, { type: "answer", answer });
            setCall({
                user: targetCall.user,
                video: targetCall.video,
                localStream: stream,
                status: "connected"
            });
        } catch (err) {
            console.error("Failed to lift incoming call:", err);
            setCallNotice("Failed to lift call. Please grant camera and microphone access.");
            closeCall(false);
        }
    }, [incomingCalls, call, closeCall, createPeer, drainQueuedCandidates, sendSignal]);

    const declineIncomingCall = useCallback((callId) => {
        const targetCall = incomingCalls.find((c) => c.id === callId);
        if (targetCall) {
            sendSignal(targetCall.user.id, { type: "reject" });
        }
        setIncomingCalls((prev) => prev.filter((c) => c.id !== callId));
    }, [incomingCalls, sendSignal]);

    const dismissIncomingCallToast = useCallback((callId) => {
        // Dismiss top-right toast notification after 30s, leaving in-chat live call banner active
        setIncomingCalls((prev) => prev.map((c) => c.id === callId ? { ...c, toastDismissed: true } : c));
    }, []);

    const activeIncomingCallForCurrentChat = useMemo(() => {
        if (!enrichedSelected?.id) return null;
        return incomingCalls.find((c) => c.senderId === enrichedSelected.id) || null;
    }, [incomingCalls, enrichedSelected?.id]);

    /* ── Keyboard Navigation ──────────────────────────────────────────────── */
    useEffect(() => {
        const handleGlobalKeydown = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setSearchOpen(true);
            }
            if (e.key === "Escape") {
                setSearchOpen(false);
                setSettingsOpen(false);
                if (selectionMode) {
                    setSelectionMode(false);
                    setSelectedMsgIds(new Set());
                    return;
                }
                if (rightPanelOpen) {
                    setRightPanelOpen(false);
                    return;
                }
                if (isMobile && mobileView === "chat") {
                    setMobileView("list");
                }
            }
        };
        window.addEventListener("keydown", handleGlobalKeydown);
        return () => window.removeEventListener("keydown", handleGlobalKeydown);
    }, [isMobile, mobileView, rightPanelOpen, selectionMode]);

    /* ── Scroll Management ────────────────────────────────────────────────── */
    useEffect(() => {
        requestNotificationPermission();
    }, []);

    // Broadcast mobile chat open state to DashboardLayout to hide/show navigation dock
    useEffect(() => {
        const isChatOpen = Boolean(isMobile && selectedUser && mobileView === "chat");
        window.dispatchEvent(new CustomEvent("chattornado_chat_open", { detail: { open: isChatOpen } }));
        return () => {
            window.dispatchEvent(new CustomEvent("chattornado_chat_open", { detail: { open: false } }));
        };
    }, [isMobile, selectedUser, mobileView]);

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

    const scrollToBottom = useCallback((behavior = "smooth") => {
        const container = scrollContainerRef.current;
        if (container) {
            if (behavior === "auto") {
                container.scrollTop = container.scrollHeight;
            } else {
                try {
                    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
                } catch {
                    container.scrollTop = container.scrollHeight;
                }
            }
        }
        if (messagesEndRef.current) {
            try {
                messagesEndRef.current.scrollIntoView({ behavior: behavior === "auto" ? "auto" : "smooth", block: "end" });
            } catch {
                // Ignore fallback
            }
        }
    }, []);

    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container) return;
        const handleScroll = () => {
            const isScrolledUp = container.scrollHeight - container.scrollTop - container.clientHeight > 180;
            setShowScrollBtn(isScrolledUp);
        };
        container.addEventListener("scroll", handleScroll, { passive: true });
        return () => container.removeEventListener("scroll", handleScroll);
    }, [selectedUser]);

    useEffect(() => {
        if (!selectedUser) return;
        setMessages([]);
        if (!validateToken()) return;
        const url = activeBranch?.id
            ? `/api/branches/${activeBranch.id}/messages`
            : selectedUser.is_group 
                ? `/api/groups/${selectedUser.id}/messages` 
                : `/messages/${selectedUser.id}`;
        API.get(url, { params: { token } })
            .then((res) => {
                setMessages(res.data || []);
                requestAnimationFrame(() => scrollToBottom("auto"));
            })
            .catch((err) => {
                if (err.response?.status === 401) {
                    setSecurityStatus("SESSION_EXPIRED");
                }
            });
        setUnreadCounts((prev) => ({ ...prev, [selectedUser.id]: 0, [String(selectedUser.id)]: 0, [Number(selectedUser.id)]: 0 }));
    }, [selectedUser, activeBranch, token, scrollToBottom, validateToken]);

    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container || messages.length === 0) return;
        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 250;
        if (isNearBottom) scrollToBottom("smooth");
    }, [messages.length, scrollToBottom]);

    useEffect(() => {
        if (!Array.isArray(messages) || messages.length === 0) return;
        const total = messages.length;
        sessionStorage.setItem("totalMessages", String(total));
        const todayStr = new Date().toISOString().slice(0, 10);
        const todayCount = messages.filter((m) => m?.created_at && String(m.created_at).slice(0, 10) === todayStr).length;
        sessionStorage.setItem("messagesToday", String(todayCount));
        window.dispatchEvent(new Event("sessionStorageUpdate"));
    }, [messages]);

    const reloadMessages = useCallback(async (showFeedback = true) => {
        if (!selectedUser?.id) return;
        if (!validateToken()) return;
        if (showFeedback) setIsReloading(true);
        try {
            const url = activeBranch?.id
                ? `/api/branches/${activeBranch.id}/messages`
                : selectedUser.is_group 
                    ? `/api/groups/${selectedUser.id}/messages` 
                    : `/messages/${selectedUser.id}`;
            const res = await API.get(url, { params: { token } });
            setMessages(res.data || []);
            requestAnimationFrame(() => scrollToBottom("smooth"));
            setUnreadCounts((prev) => ({ ...prev, [selectedUser.id]: 0, [String(selectedUser.id)]: 0, [Number(selectedUser.id)]: 0 }));
        } catch (err) {
            console.error("Failed to reload chat messages:", err);
            if (err.response?.status === 401) {
                setSecurityStatus("SESSION_EXPIRED");
            }
        } finally {
            if (showFeedback) {
                setTimeout(() => {
                    setIsReloading(false);
                }, 400);
            }
        }
    }, [selectedUser, activeBranch, token, validateToken, scrollToBottom]);

    const refreshSidebar = useCallback(async () => {
        if (!validateToken()) return;
        setIsRefreshingSidebar(true);
        try {
            const [resGlobal, resActive, resStatuses] = await Promise.all([
                API.get("/users", { params: { token } }),
                API.get("/connections/active", { params: { token } }),
                API.get("/connections/all", { params: { token } }),
            ]);
            const freshUsers = resGlobal.data || [];
            const active = resActive.data || [];
            [...freshUsers, ...active].forEach((u) => {
                if (u?.id && u?.e2ee_public_key) {
                    setRuntimePeerPublicKey(u.id, u.e2ee_public_key);
                    p2pEngine.setPeerPublicKey(u.id, u.e2ee_public_key);
                }
            });
            setUsers(freshUsers);
            setActiveUsers(active);
            setConnectionStatuses(resStatuses.data || {});
        } catch (err) {
            console.error("Failed to refresh sidebar conversations:", err);
            if (err.response?.status === 401) {
                setSecurityStatus("SESSION_EXPIRED");
            }
        } finally {
            setTimeout(() => {
                setIsRefreshingSidebar(false);
            }, 400);
        }
    }, [token, validateToken]);

    /* ── User Fetching ────────────────────────────────────────────────────── */
    useEffect(() => {
        const fetchUsers = async () => {
            if (!validateToken()) return;
            try {
                // Fetch global users
                const resGlobal = await API.get("/users", { params: { token } });
                const freshUsers = resGlobal.data || [];
                setUsers(freshUsers);

                // Fetch active chats
                const resActive = await API.get("/connections/active", { params: { token } });
                const active = resActive.data || [];
                [...freshUsers, ...active].forEach((u) => {
                    if (u?.id && u?.e2ee_public_key) {
                        setRuntimePeerPublicKey(u.id, u.e2ee_public_key);
                        p2pEngine.setPeerPublicKey(u.id, u.e2ee_public_key);
                    }
                });
                setActiveUsers(active);

                // Fetch connection statuses for global tab
                const resStatuses = await API.get("/connections/all", { params: { token } });
                setConnectionStatuses(resStatuses.data || {});

                setSelectedUser((prev) => {
                    const decoy = isDecoyMode();
                    const availableActive = decoy ? active.filter((u) => !isVaultChat(u.id)) : active;
                    if (!prev && availableActive.length > 0) return availableActive[0];
                    if (!prev) return null;
                    if (decoy && isVaultChat(prev.id)) {
                        return availableActive[0] || null;
                    }
                    const stillExists = availableActive.find((u) => u.id === prev.id);
                    return stillExists ? prev : (availableActive[0] || null);
                });
            } catch (err) {
                if (err.response?.status === 401) {
                    setSecurityStatus("SESSION_EXPIRED");
                }
            }
        };
        fetchUsers();
    }, [token, validateToken]);

    const handleRequestConnection = async (receiverId) => {
        try {
            const token = sessionStorage.getItem("token");
            await API.post("/connections/request", { receiver_id: receiverId }, { params: { token } });
            setConnectionStatuses((prev) => ({
                ...prev,
                [receiverId]: { status: "pending", is_sender: true }
            }));
            setCallNotice("Connection request sent!");
        } catch (err) {
            setCallNotice(err.response?.data?.detail || "Failed to send request.");
        }
    };

    const handleAcceptConnection = async (userId, connectionId) => {
        try {
            const token = sessionStorage.getItem("token");
            const connId = connectionId || connectionStatuses[userId]?.connection_id;
            if (!connId) {
                // If connId not in map, re-fetch pending or attempt action
                const pendingRes = await API.get("/connections/pending", { params: { token } });
                const found = (pendingRes.data || []).find((p) => p.sender?.id === userId);
                if (found) {
                    await API.post(`/connections/${found.connection_id}/action`, { action: "accept" }, { params: { token } });
                }
            } else {
                await API.post(`/connections/${connId}/action`, { action: "accept" }, { params: { token } });
            }

            setConnectionStatuses((prev) => ({
                ...prev,
                [userId]: { ...prev[userId], status: "accepted" }
            }));

            const targetUser = users.find((u) => u.id === userId);
            if (targetUser) {
                setActiveUsers((prev) => {
                    if (prev.find((u) => u.id === userId)) return prev;
                    return [...prev, targetUser];
                });
                setSelectedUser(targetUser);
            }
            setCallNotice("Chat connection accepted!");
        } catch (err) {
            setCallNotice(err.response?.data?.detail || "Failed to accept request.");
        }
    };

    /* ── WebSocket Connection ───────────────────────────────────────────── */
    useEffect(() => {
        let ws = null;
        let reconnectTimer = null;
        let heartbeatTimer = null;
        let disposed = false;
        let reconnectAttempts = 0;

        const connect = () => {
            if (disposed || !validateToken()) return;
            ws = createWebSocket(reconnectAttempts);
            if (!ws) return;
            socketRef.current = ws;

            ws.onopen = () => {
                reconnectAttempts = 0;
                setSocketReady(true);
                flushOfflineQueue((text, opts) => sendMessageRef.current?.(text, { ...opts, _fromOfflineFlush: true }));
                setSecurityStatus("SECURE");
                setCallNotice((prev) => (prev.includes("Real-time connection") ? "" : prev));

                if (heartbeatTimer) clearInterval(heartbeatTimer);
                heartbeatTimer = setInterval(() => {
                    if (ws && ws.readyState === WebSocket.OPEN) {
                        try {
                            ws.send(JSON.stringify({ type: "ping" }));
                        } catch (err) {
                            // ignore send error
                        }
                    } else if (ws && (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING)) {
                        if (!disposed) connect();
                    }
                }, 15000);
            };

            ws.onmessage = (event) => {
                try {
                    const packet = JSON.parse(event.data);
                    if (packet.type === "pong") return;

                    if (packet.type === "status_p2p_request") {
                        const targetRequesterId = packet.requester_id;
                        if (targetRequesterId && ws.readyState === WebSocket.OPEN) {
                            getLocalStatusStory().then((story) => {
                                ws.send(JSON.stringify({
                                    type: "status_p2p_response",
                                    requester_id: targetRequesterId,
                                    items: story?.items || []
                                }));
                            }).catch(() => {
                                ws.send(JSON.stringify({
                                    type: "status_p2p_response",
                                    requester_id: targetRequesterId,
                                    items: []
                                }));
                            });
                        }
                        return;
                    }

                    if (packet.type === "error") {
                        setCallNotice(packet.message || "Message delivery failed.");
                        if (packet.temp_id) {
                            pendingTempIds.current.delete(packet.temp_id);
                            setMessages((prev) => prev.map((m) =>
                                areIdsEqual(m.temp_id, packet.temp_id)
                                    ? { ...m, status: "failed", errorMessage: packet.message || "Delivery failed" }
                                    : m
                            ));
                        }
                        return;
                    }

                    // ==========================
                    // Ghost Chat
                    // ==========================

                    if (packet.type === "ghost_invite") {

                        const user = usersRef.current.find(u => areIdsEqual(u.id, packet.sender_id)) || { id: packet.sender_id, username: "Unknown User" };
                        console.log("Ghost packet:", packet);
                        console.log("Users:", users);
                        console.log(
                            "Found user:",
                            users.find(u => Number(u.id) === Number(packet.sender_id))
                        );
                        setGhostChat({
                            open: true,
                            connected: false,
                            invited: true,
                            user,
                            messages: [],
                            typing: false,
                        });

                        ghostUserRef.current = user;

                        return;
                    }

                    if (packet.type === "ghost_connected") {

                        setGhostChat(prev => ({
                            ...prev,
                            connected: true,
                            invited: false,
                        }));

                        return;
                    }

                    if (packet.type === "ghost_message") {
                        const newMsgId = packet.id || generateSecureId();
                        setGhostChat(prev => {
                            const exists = prev.messages.some(m => String(m.id) === String(newMsgId));
                            if (exists) return prev;
                            return {
                                ...prev,
                                messages: [
                                    ...prev.messages,
                                    {
                                        id: newMsgId,
                                        text: packet.message || "",
                                        senderId: packet.sender_id,
                                        selfDestruct: packet.selfDestruct ? Number(packet.selfDestruct) : null,
                                        isBurn: Boolean(packet.burn),
                                        drawing: packet.drawing || null,
                                        image: packet.image || null,
                                        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                        reactions: {},
                                        read: false,
                                    },
                                ],
                            };
                        });

                        return;
                    }

                    if (packet.type === "ghost_reaction") {
                        setGhostChat(prev => ({
                            ...prev,
                            messages: prev.messages.map(m => {
                                if (String(m.id) === String(packet.message_id)) {
                                    const nextReactions = { ...m.reactions };
                                    nextReactions[packet.emoji] = (nextReactions[packet.emoji] || 0) + 1;
                                    return { ...m, reactions: nextReactions };
                                }
                                return m;
                            }),
                        }));
                        return;
                    }

                    if (packet.type === "ghost_burn" || packet.type === "ghost_delete") {
                        setGhostChat(prev => ({
                            ...prev,
                            messages: prev.messages.filter(m => String(m.id) !== String(packet.message_id)),
                        }));
                        return;
                    }

                    if (packet.type === "ghost_typing") {

                        setGhostChat(prev => ({
                            ...prev,
                            typing: true,
                        }));

                        return;
                    }

                    if (packet.type === "ghost_stop_typing") {

                        setGhostChat(prev => ({
                            ...prev,
                            typing: false,
                        }));

                        return;
                    }

                    if (packet.type === "ghost_closed") {

                        setGhostChat({
                            open: false,
                            connected: false,
                            invited: false,
                            user: null,
                            messages: [],
                            typing: false,
                        });

                        ghostUserRef.current = null;

                        return;
                    }

                    if (packet.type === "connection_request") {
                        setConnectionStatuses((prev) => ({
                            ...prev,
                            [packet.sender.id]: { status: "pending", is_sender: false }
                        }));
                        showMessageNotification(packet.sender.username, "Sent you a chat request!");
                        return;
                    }

                    if (packet.type === "connection_accepted") {
                        setConnectionStatuses((prev) => ({
                            ...prev,
                            [packet.user.id]: { status: "accepted", is_sender: true }
                        }));
                        setActiveUsers((prev) => {
                            if (prev.find(u => u.id === packet.user.id)) return prev;
                            return [...prev, packet.user];
                        });
                        showMessageNotification(packet.user.username, "Accepted your chat request!");
                        return;
                    }

                    if (packet.type === "online_users") {
                        const rawUsers = packet.users || [];
                        const idSet = new Set();
                        rawUsers.forEach((id) => {
                            const num = Number(id);
                            if (!isNaN(num)) idSet.add(num);
                            idSet.add(String(id));
                        });
                        setOnlineUserIds(idSet);
                        flushP2POutbox(idSet);
                        return;
                    }
                    if (packet.type === "user_status_update") {
                        if (packet.status === "online") flushP2POutbox(packet.user_id);
                        setUsers((prev) => prev.map((u) => {
                            if (areIdsEqual(u.id, packet.user_id)) {
                                return { ...u, status: packet.status, custom_status: packet.custom_status };
                            }
                            return u;
                        }));
                        setActiveUsers((prev) => prev.map((u) => {
                            if (areIdsEqual(u.id, packet.user_id)) {
                                return { ...u, status: packet.status, custom_status: packet.custom_status };
                            }
                            return u;
                        }));
                        return;
                    }
                    if (packet.type === "group_message") {
                        const isForCurrentChat = Boolean(
                            selectedUserRef.current?.is_group && 
                            areIdsEqual(selectedUserRef.current?.id, packet.group_id)
                        );
                        if (isForCurrentChat) {
                            setMessages((prev) => {
                                const existingIndex = prev.findIndex((m) => areIdsEqual(m.id, packet.id) || (packet.stream_id && areIdsEqual(m.id, packet.stream_id)));
                                const tempIndex = prev.findIndex((m) => {
                                    if (packet.temp_id && areIdsEqual(m.temp_id, packet.temp_id)) return true;
                                    if (
                                        !m.id &&
                                        areIdsEqual(m.sender_id, packet.sender_id) &&
                                        m.message === packet.message &&
                                        Math.abs(new Date(m.created_at).getTime() - new Date(packet.created_at || Date.now()).getTime()) < 15000
                                    ) return true;
                                    return false;
                                });

                                if (tempIndex !== -1) {
                                    const updated = [...prev];
                                    updated[tempIndex] = { ...packet, temp_id: undefined };
                                    return updated;
                                }
                                if (existingIndex !== -1) {
                                    const updated = [...prev];
                                    updated[existingIndex] = { ...updated[existingIndex], ...packet };
                                    return updated;
                                }
                                if (packet.temp_id) {
                                    pendingTempIds.current.delete(packet.temp_id);
                                }
                                const isDuplicate = prev.some((m) =>
                                    areIdsEqual(m.id, packet.id) ||
                                    (areIdsEqual(m.sender_id, packet.sender_id) && m.message === packet.message && Math.abs(new Date(m.created_at).getTime() - new Date(packet.created_at || Date.now()).getTime()) < 5000)
                                );
                                if (isDuplicate) return prev;
                                return [...prev, packet];
                            });
                        }

                        if (!areIdsEqual(packet.sender_id, myUserId.current)) {
                            showMessageNotification(packet.sender_name || "Group", packet.message || "New message in group");
                        }
                        return;
                    }
                    if (packet.type === "chat_cleared") {
                        if (areIdsEqual(selectedUserRef.current?.id, packet.cleared_by) || areIdsEqual(selectedUserRef.current?.id, packet.partner_id)) {
                            setMessages([]);
                        }
                        return;
                    }
                    if (packet.type === "signal") {
                        callSignalRef.current?.(packet);
                        return;
                    }
                    if (packet.type === "typing_start" || packet.type === "typing") {
                        const sid = Number(packet.sender_id);
                        const strId = String(packet.sender_id);
                        setTypingUsers((prev) => {
                            const next = new Set(prev);
                            if (!isNaN(sid)) next.add(sid);
                            next.add(strId);
                            return next;
                        });
                        if (typingTimeouts.current[sid]) clearTimeout(typingTimeouts.current[sid]);
                        const isBotTyping = Boolean(
                            selectedUserRef.current &&
                            (selectedUserRef.current.is_bot || selectedUserRef.current.username === "VORTEX-9") &&
                            areIdsEqual(selectedUserRef.current.id, packet.sender_id)
                        );
                        typingTimeouts.current[sid] = setTimeout(() => {
                            setTypingUsers((prev) => {
                                const next = new Set(prev);
                                if (!isNaN(sid)) next.delete(sid);
                                next.delete(strId);
                                return next;
                            });
                        }, isBotTyping ? 15000 : 3500);
                        return;
                    }
                    if (packet.type === "typing_stop" || packet.type === "stop_typing") {
                        const sid = Number(packet.sender_id);
                        const strId = String(packet.sender_id);
                        if (typingTimeouts.current[sid]) clearTimeout(typingTimeouts.current[sid]);
                        setTypingUsers((prev) => {
                            const next = new Set(prev);
                            if (!isNaN(sid)) next.delete(sid);
                            next.delete(strId);
                            return next;
                        });
                        return;
                    }
                    if (packet.type?.startsWith("p2p_")) {
                        handleP2PSignal(packet, ws);
                        return;
                    }
                    if (packet.type === "message_edited") {
                        setMessages((prev) => prev.map((m) => {
                            if (areIdsEqual(m.id, packet.message_id)) {
                                return { ...m, message: packet.new_text, is_edited: true };
                            }
                            return m;
                        }));
                        return;
                    }
                    if (packet.type === "message_deleted" || packet.type === "delete_message") {
                        setMessages((prev) => prev.filter((m) => !areIdsEqual(m.id, packet.message_id)));
                        setSelectedMsgIds((prev) => {
                            const next = new Set(prev);
                            next.delete(packet.message_id);
                            next.delete(String(packet.message_id));
                            next.delete(Number(packet.message_id));
                            return next;
                        });
                        return;
                    }
                    if (packet.type === "capsule_unlocked") {
                        setMessages((prev) => prev.map((m) => {
                            if (areIdsEqual(m.id, packet.message_id)) {
                                return { ...m, is_locked: false, message: packet.message ?? m.message };
                            }
                            return m;
                        }));
                        return;
                    }
                    if (packet.type === "game_update" || packet.type === "game_move") {
                        const incomingGame = packet.game_data;
                        if (incomingGame) {
                            setMessages((prev) => prev.map((m) => {
                                const isMatch = (packet.message_id != null && areIdsEqual(m.id, packet.message_id)) ||
                                    (packet.game_id && typeof m.message === "string" && m.message.includes(`"id":"${packet.game_id}"`)) ||
                                    (incomingGame?.id && typeof m.message === "string" && m.message.includes(`"id":"${incomingGame.id}"`));
                                if (isMatch) {
                                    return {
                                        ...m,
                                        message: "🎮 GAME:" + JSON.stringify(incomingGame)
                                    };
                                }
                                return m;
                            }));
                        }
                        return;
                    }
                    if (packet.type === "reaction") {
                        setMessages((prev) => prev.map((m) => {
                            if (!areIdsEqual(m.id, packet.message_id)) return m;
                            if (Array.isArray(packet.reactions)) {
                                return { ...m, reactions: packet.reactions };
                            }
                            const reactionsList = m.reactions || [];
                            const existing = reactionsList.find((r) => r.glyph === packet.emoji);
                            if (existing) {
                                return {
                                    ...m,
                                    reactions: reactionsList.map((r) =>
                                        r.glyph === packet.emoji
                                            ? { ...r, users: [...new Set([...r.users, packet.sender_id])] }
                                            : r
                                    ),
                                };
                            }
                            return { ...m, reactions: [...reactionsList, { glyph: packet.emoji, users: [packet.sender_id] }] };
                        }));
                        return;
                    }
                    if (packet.type === "read_receipt") {
                        setMessages((prev) =>
                            prev.map((m) =>
                                areIdsEqual(m.receiver_id, packet.reader_id)
                                    ? { ...m, read_state: "read", readState: "read" }
                                    : m
                            )
                        );
                        return;
                    }
                    if (packet.type === "ai_stream_start") {
                        if (packet.sender_id) {
                            setTypingUsers((prev) => {
                                const next = new Set(prev);
                                next.delete(packet.sender_id);
                                next.delete(Number(packet.sender_id));
                                next.delete(String(packet.sender_id));
                                return next;
                            });
                        }
                        const currentChat = selectedUserRef.current;
                        const isAiChat = Boolean(currentChat && (currentChat.is_bot || currentChat.username === "VORTEX-9" || currentChat.username?.toUpperCase?.().includes("VORTEX") || areIdsEqual(currentChat.id, packet.sender_id)));
                        const streamKey = packet.stream_id || packet.message_id;
                        if (isAiChat && streamKey) {
                            setMessages((prev) => {
                                const exists = prev.some((m) => areIdsEqual(m.id, streamKey) || (m.stream_id && areIdsEqual(m.stream_id, streamKey)));
                                if (exists) {
                                    return prev.map((m) =>
                                        (areIdsEqual(m.id, streamKey) || (m.stream_id && areIdsEqual(m.stream_id, streamKey)))
                                            ? { ...m, stream_id: streamKey, is_streaming: true }
                                            : m
                                    );
                                }
                                return [
                                    ...prev,
                                    {
                                        id: streamKey,
                                        stream_id: streamKey,
                                        sender_id: packet.sender_id,
                                        receiver_id: myUserId.current,
                                        branch_id: packet.branch_id ?? null,
                                        message: "",
                                        created_at: packet.created_at || new Date().toISOString(),
                                        is_shielded: false,
                                        is_locked: false,
                                        is_streaming: true,
                                        read_state: "sent",
                                        reactions: []
                                    }
                                ];
                            });
                        }
                        return;
                    }
                    if (packet.type === "ai_stream_chunk") {
                        const currentChat = selectedUserRef.current;
                        const isAiChat = Boolean(currentChat && (currentChat.is_bot || currentChat.username === "VORTEX-9" || currentChat.username?.toUpperCase?.().includes("VORTEX") || (packet.sender_id != null && areIdsEqual(currentChat.id, packet.sender_id))));
                        const streamKey = packet.stream_id || packet.message_id;
                        if (isAiChat && streamKey) {
                            setMessages((prev) => {
                                const exists = prev.some((m) => areIdsEqual(m.id, streamKey) || (m.stream_id && areIdsEqual(m.stream_id, streamKey)));
                                if (!exists) {
                                    return [
                                        ...prev,
                                        {
                                            id: streamKey,
                                            stream_id: streamKey,
                                            sender_id: packet.sender_id || currentChat.id,
                                            receiver_id: myUserId.current,
                                            branch_id: packet.branch_id ?? null,
                                            message: packet.chunk || "",
                                            created_at: new Date().toISOString(),
                                            is_shielded: false,
                                            is_locked: false,
                                            is_streaming: true,
                                            read_state: "sent",
                                            reactions: []
                                        }
                                    ];
                                }
                                return prev.map((m) => {
                                    if (areIdsEqual(m.id, streamKey) || (m.stream_id && areIdsEqual(m.stream_id, streamKey))) {
                                        return {
                                            ...m,
                                            stream_id: m.stream_id || streamKey,
                                            message: (m.message || "") + (packet.chunk || ""),
                                            is_streaming: true
                                        };
                                    }
                                    return m;
                                });
                            });
                        }
                        return;
                    }
                    if (packet.type === "ai_stream_done") {
                        if (packet.sender_id) {
                            setTypingUsers((prev) => {
                                const next = new Set(prev);
                                next.delete(packet.sender_id);
                                next.delete(Number(packet.sender_id));
                                next.delete(String(packet.sender_id));
                                return next;
                            });
                        }
                        const currentChat = selectedUserRef.current;
                        const isAiChat = Boolean(currentChat && (currentChat.is_bot || currentChat.username === "VORTEX-9" || currentChat.username?.toUpperCase?.().includes("VORTEX") || areIdsEqual(currentChat.id, packet.sender_id)));
                        const streamKey = packet.stream_id || packet.message_id;
                        if (isAiChat) {
                            setMessages((prev) => {
                                const targetIds = [packet.message_id, packet.stream_id].filter(Boolean);
                                const exists = prev.some((m) => targetIds.some((tid) => areIdsEqual(m.id, tid) || (m.stream_id && areIdsEqual(m.stream_id, tid))));
                                if (!exists && packet.full_text) {
                                    return [
                                        ...prev,
                                        {
                                            id: packet.message_id,
                                            stream_id: streamKey,
                                            sender_id: packet.sender_id || currentChat.id,
                                            receiver_id: packet.receiver_id || myUserId.current,
                                            branch_id: packet.branch_id ?? null,
                                            message: packet.full_text,
                                            created_at: new Date().toISOString(),
                                            is_shielded: false,
                                            is_locked: false,
                                            is_streaming: false,
                                            read_state: "sent",
                                            reactions: []
                                        }
                                    ];
                                }
                                return prev.map((m) => {
                                    if (targetIds.some((tid) => areIdsEqual(m.id, tid) || (m.stream_id && areIdsEqual(m.stream_id, tid)))) {
                                        const resolvedMsg = (packet.full_text && String(packet.full_text).trim())
                                            ? packet.full_text
                                            : m.message;
                                        return {
                                            ...m,
                                            id: packet.message_id ?? m.id,
                                            stream_id: m.stream_id || streamKey,
                                            message: resolvedMsg,
                                            is_streaming: false
                                        };
                                    }
                                    return m;
                                });
                            });
                        }
                        return;
                    }
                    if (packet.type === "message") {
                        const currentChat = selectedUserRef.current;
                        const isAiChat = Boolean(
                            currentChat &&
                            (currentChat.is_bot || currentChat.username === "VORTEX-9" || areIdsEqual(currentChat.id, packet.sender_id) || areIdsEqual(currentChat.id, packet.receiver_id))
                        );
                        const isCurrentDirectChat = Boolean(
                            currentChat &&
                            !currentChat.is_group &&
                            (
                                (isAiChat && (areIdsEqual(packet.sender_id, currentChat.id) || areIdsEqual(packet.receiver_id, currentChat.id) || currentChat.is_bot || currentChat.username === "VORTEX-9")) ||
                                (areIdsEqual(packet.sender_id, currentChat.id) && areIdsEqual(packet.receiver_id, myUserId.current)) ||
                                (areIdsEqual(packet.sender_id, myUserId.current) && areIdsEqual(packet.receiver_id, currentChat.id)) ||
                                (packet.temp_id && pendingTempIds.current.has(packet.temp_id))
                            )
                        );

                        if (isCurrentDirectChat) {
                            setMessages((prev) => {
                                const existingIndex = prev.findIndex((m) =>
                                    areIdsEqual(m.id, packet.id) ||
                                    (packet.stream_id && (areIdsEqual(m.id, packet.stream_id) || (m.stream_id && areIdsEqual(m.stream_id, packet.stream_id))))
                                );
                                const tempIndex = prev.findIndex((m) => {
                                    if (packet.temp_id && areIdsEqual(m.temp_id, packet.temp_id)) return true;
                                    if (
                                        !m.id &&
                                        areIdsEqual(m.sender_id, packet.sender_id) &&
                                        m.message === packet.message &&
                                        Math.abs(new Date(m.created_at).getTime() - new Date(packet.created_at || Date.now()).getTime()) < 15000
                                    ) return true;
                                    return false;
                                });

                                const isMatchingImage = (msg1, msg2) => {
                                    if (!msg1 || !msg2) return false;
                                    const s1 = String(msg1).trim();
                                    const s2 = String(msg2).trim();
                                    if (s1 === s2) return true;
                                    const u1 = s1.match(/\/uploads\/[^\s\)]+/i);
                                    const u2 = s2.match(/\/uploads\/[^\s\)]+/i);
                                    return Boolean(u1 && u2 && u1[0] === u2[0]);
                                };

                                if (tempIndex !== -1) {
                                    const updated = [...prev];
                                    updated[tempIndex] = { ...packet, temp_id: undefined };
                                    return updated;
                                }

                                if (existingIndex !== -1) {
                                    const updated = [...prev];
                                    const existing = updated[existingIndex];
                                    updated[existingIndex] = {
                                        ...existing,
                                        ...packet,
                                        stream_id: existing?.stream_id || packet.stream_id,
                                        is_streaming: false
                                    };
                                    return updated;
                                }

                                if (packet.temp_id) {
                                    pendingTempIds.current.delete(packet.temp_id);
                                }
                                const isDuplicate = prev.some((m) =>
                                    areIdsEqual(m.id, packet.id) ||
                                    (areIdsEqual(m.sender_id, packet.sender_id) && 
                                        (m.message === packet.message || isMatchingImage(m.message, packet.message)) && 
                                        Math.abs(new Date(m.created_at).getTime() - new Date(packet.created_at || Date.now()).getTime()) < 15000)
                                );
                                if (isDuplicate) return prev;
                                return [...prev, packet];
                            });
                        }

                        // Handle unread counts and notifications
                        const isFromCurrentUser = areIdsEqual(packet.sender_id, myUserId.current);
                        const isFromSelected = Boolean(currentChat && !currentChat.is_group && areIdsEqual(packet.sender_id, currentChat.id));

                        if (!isFromCurrentUser) {
                            const senderObj = usersRef.current.find((u) => areIdsEqual(u.id, packet.sender_id));
                            const senderName = senderObj?.username || "Friend";
                            let notificationBody = packet.message || "New message";
                            if (packet.is_shielded) {
                                notificationBody = packet.shield_mode === 'timelock' ? "🔒 Sent a Timelocked Capsule" : "🛡️ Sent a Shielded Message";
                            }
                            showMessageNotification(senderName, notificationBody);
                        }
                        if (!isFromCurrentUser && !isFromSelected) {
                            setUnreadCounts((prev) => ({
                                ...prev,
                                [packet.sender_id]: (prev[packet.sender_id] || 0) + 1,
                            }));
                        }
                        return;
                    }
                } catch (error) {
                    console.warn("WebSocket message error:", error);
                }
            };

            ws.onclose = () => {
                setSocketReady(false);
                setOnlineUserIds(new Set());
                setTypingUsers(new Set());
                setMessages((prev) => prev.some((m) => m.is_streaming)
                    ? prev.map((m) => (m.is_streaming ? { ...m, is_streaming: false } : m))
                    : prev
                );
                if (heartbeatTimer) clearInterval(heartbeatTimer);
                if (!disposed) {
                    reconnectAttempts += 1;
                    // Only show warning banner if disconnected across multiple attempts (>6s)
                    // so transient network blips and background wake-ups reconnect seamlessly without jarring the user
                    if (reconnectAttempts >= 3) {
                        setCallNotice("Real-time connection interrupted. Reconnecting...");
                    }
                    const delay = Math.min(1000 * Math.pow(1.3, reconnectAttempts - 1), 5000);
                    reconnectTimer = window.setTimeout(connect, delay);
                }
            };

            ws.onerror = () => {
                setSecurityStatus("CONNECTION_ERROR");
                try {
                    if (ws && ws.readyState === WebSocket.OPEN) {
                        ws.close();
                    }
                } catch (e) {
                    // ignore
                }
            };
        };

        const handleOnline = () => {
            if (!disposed && (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN)) {
                connect();
            }
        };

        const handleVisibilityOrFocus = () => {
            if (disposed) return;
            if (document.visibilityState === "visible") {
                if (!socketRef.current || socketRef.current.readyState === WebSocket.CLOSED || socketRef.current.readyState === WebSocket.CLOSING) {
                    connect();
                } else if (socketRef.current.readyState === WebSocket.OPEN) {
                    try {
                        socketRef.current.send(JSON.stringify({ type: "ping" }));
                    } catch (e) {
                        connect();
                    }
                }
            }
        };

        window.addEventListener("online", handleOnline);
        document.addEventListener("visibilitychange", handleVisibilityOrFocus);
        window.addEventListener("focus", handleVisibilityOrFocus);

        connect();

        return () => {
            disposed = true;
            window.removeEventListener("online", handleOnline);
            document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
            window.removeEventListener("focus", handleVisibilityOrFocus);
            if (heartbeatTimer) clearInterval(heartbeatTimer);
            if (reconnectTimer) window.clearTimeout(reconnectTimer);
            Object.values(typingTimeouts.current).forEach(clearTimeout);
            ws?.close();
        };
    }, [validateToken]);

    /* ── Message Sending (with rate limiting & sanitization) ────────────── */
    const sendMessage = useCallback((text, options = {}) => {
        const activeChat = activeUserRef.current || selectedUser;
        const targetReceiverId = options.receiver_id ?? activeChat?.id;
        const currentTarget = activeChat && (!options.receiver_id || areIdsEqual(activeChat.id, options.receiver_id))
            ? activeChat
            : (usersRef.current.find((u) => areIdsEqual(u.id, targetReceiverId)) || activeChat);

        if (!currentTarget && !targetReceiverId) {
            setCallNotice("Please select a conversation to send a message.");
            return false;
        }
        const validation = validateMessage(text);
        if (!validation.valid) {
            setCallNotice(validation.error);
            return false;
        }
        const rateCheck = rateLimiterRef.current();
        if (!rateCheck.allowed) {
            setCallNotice(`Rate limit exceeded. Try again in ${rateCheck.retryAfter}s.`);
            return false;
        }
        const temp_id = options.temp_id || generateSecureId();
        const isBotTarget = Boolean(
            currentTarget?.is_bot ||
            currentTarget?.username?.toUpperCase?.() === "VORTEX-9" ||
            currentTarget?.username?.toUpperCase?.() === "VORTEX9"
        );

        let activeAiMode = options.ai_mode || aiMode;
        if (isAdminUnlocked()) {
            activeAiMode = "ADMIN";
            touchAdminSession();
        } else if (activeAiMode === "ADMIN") {
            activeAiMode = "DEFAULT";
        }
        const activeAiModel = options.ai_model || getSelectedGoogleModel();

        const sendAiViaRestFallback = async () => {
            const botId = currentTarget?.id || targetReceiverId;
            setMessages((prev) => {
                if (prev.some((m) => areIdsEqual(m.temp_id, temp_id))) return prev;
                return [...prev, {
                    temp_id,
                    sender_id: myUserId.current,
                    receiver_id: targetReceiverId,
                    branch_id: activeBranch?.id || null,
                    message: validation.text,
                    created_at: new Date().toISOString(),
                    status: "sending",
                    ...options,
                }];
            });
            setTypingUsers((prev) => {
                const next = new Set(prev);
                if (botId != null) {
                    if (!isNaN(Number(botId))) next.add(Number(botId));
                    next.add(String(botId));
                }
                return next;
            });
            try {
                const token = sessionStorage.getItem("token");
                const resolvedReceiverId = (!isNaN(Number(targetReceiverId)) && Number(targetReceiverId) > 0)
                    ? Number(targetReceiverId)
                    : (!isNaN(Number(botId)) && Number(botId) > 0)
                        ? Number(botId)
                        : (usersRef.current.find(u => u.is_bot)?.id || 7);

                const res = await API.post("/messages/send", {
                    receiver_id: resolvedReceiverId,
                    message: validation.text,
                    temp_id,
                    is_shielded: options.is_shielded || false,
                    shield_mode: options.shield_mode,
                    unlock_at: options.unlock_at,
                    ai_mode: activeAiMode,
                    ai_model: activeAiModel,
                    ai_sync: true,
                }, { params: { token }, timeout: 35000 });

                setMessages((prev) => {
                    let next = prev.map((m) =>
                        areIdsEqual(m.temp_id, temp_id)
                            ? { ...m, ...res.data, status: "sent", temp_id: undefined }
                            : m
                    );
                    const botMsg = res.data?.bot_message;
                    if (botMsg && botMsg.id && !next.some((m) => areIdsEqual(m.id, botMsg.id))) {
                        next = [...next, botMsg];
                    }
                    return next;
                });
            } catch (restErr) {
                console.error("[AI REST FALLBACK ERROR]", restErr);
                setMessages((prev) => prev.map((m) =>
                    areIdsEqual(m.temp_id, temp_id)
                        ? { ...m, status: "failed", errorMessage: restErr.response?.data?.detail || "AI transmission failed. Tap retry." }
                        : m
                ));
                setCallNotice("AI transmission interrupted. Tap retry.");
            } finally {
                setTypingUsers((prev) => {
                    const next = new Set(prev);
                    if (botId != null) {
                        next.delete(Number(botId));
                        next.delete(String(botId));
                    }
                    return next;
                });
            }
        };

        if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
            if (isBotTarget && !options._fromOfflineFlush) {
                sendAiViaRestFallback();
                setReplyingTo(null);
                return true;
            }
            if (options._fromOfflineFlush) return false;
            queueOfflineMessage({
                temp_id,
                receiver_id: targetReceiverId,
                message: validation.text,
                created_at: new Date().toISOString(),
                ...options,
            });
            setCallNotice("Reconnecting... Message queued and will auto-send immediately.");
            setMessages((prev) => {
                if (prev.some((m) => areIdsEqual(m.temp_id, temp_id))) return prev;
                return [...prev, {
                    temp_id,
                    sender_id: myUserId.current,
                    receiver_id: targetReceiverId,
                    message: validation.text,
                    created_at: new Date().toISOString(),
                    status: "pending_offline",
                    ...options,
                }];
            });
            return true;
        }
        pendingTempIds.current.add(temp_id);

        // Handle Group Message Send
        if (currentTarget?.is_group) {
            const optimisticMessage = {
                temp_id,
                sender_id: myUserId.current,
                sender_name: "You",
                group_id: currentTarget.id,
                branch_id: activeBranch?.id || null,
                message: validation.text,
                created_at: new Date().toISOString(),
                ...options
            };
            setMessages((prev) => [...prev, optimisticMessage]);

            const outgoingPayload = {
                type: "group_message",
                temp_id,
                group_id: currentTarget.id,
                branch_id: activeBranch?.id || null,
                message: validation.text,
            };

            try {
                socketRef.current.send(JSON.stringify(outgoingPayload));
            } catch (err) {
                console.error("[WS GROUP SEND ERROR]", err);
                pendingTempIds.current.delete(temp_id);
                setMessages((prev) => prev.map((m) =>
                    areIdsEqual(m.temp_id, temp_id)
                        ? { ...m, status: "failed", errorMessage: "Network error sending group message" }
                        : m
                ));
                setCallNotice("Failed to send message: network error. Tap retry.");
                return false;
            }
            setReplyingTo(null);
            return true;
        }

        // Add optimistic message immediately
        const optimisticMessage = {
            temp_id,
            sender_id: myUserId.current,
            receiver_id: currentTarget.id,
            branch_id: activeBranch?.id || null,
            message: validation.text,
            created_at: new Date().toISOString(),
            is_locked: options.shield_mode === 'timelock',
            status: "sending",
            ...options
        };
        setMessages((prev) => [...prev, optimisticMessage]);

        // Record streak progress for peer conversations
        if (!currentTarget?.is_bot && !currentTarget?.is_group && currentTarget?.id) {
            recordMessageSent(currentTarget.id);
        }

        let vaultContext = null;
        if (isBotTarget) {
            try {
                vaultContext = selectRelevantVaultContext(validation.text);
            } catch (err) {
                console.warn("[VortexVault] Context selection skipped:", err);
            }
        }

        const outgoingPayload = {
            temp_id,
            receiver_id: currentTarget.id,
            branch_id: activeBranch?.id || null,
            message: validation.text,
            ai_mode: activeAiMode,
            ai_model: activeAiModel,
            vault_context: vaultContext,
            ...options
        };

        const peerPubForChat = getRuntimePeerPublicKey(targetReceiverId) || currentTarget?.e2ee_public_key;
        const shouldEncryptText = Boolean(
            !currentTarget?.is_bot &&
            currentTarget?.username !== "VORTEX-9" &&
            !currentTarget?.is_group &&
            !options._skipE2eeText &&
            isE2EETextEnabledForChat(targetReceiverId) &&
            localIdentity?.privateKey &&
            peerPubForChat &&
            !String(validation.text).startsWith("⚡ P2P_MEDIA") &&
            !String(validation.text).startsWith("🎮 GAME:") &&
            !String(validation.text).startsWith("🔊 SOUND:") &&
            !String(validation.text).startsWith(E2EE_MSG_PREFIX)
        );

        const dispatchOverSocket = async () => {
            try {
                let wirePayload = outgoingPayload;
                if (shouldEncryptText) {
                    const cipherText = await encryptMessageE2EE(
                        validation.text,
                        localIdentity.privateKey,
                        peerPubForChat,
                        myUserId.current,
                        targetReceiverId
                    );
                    wirePayload = { ...outgoingPayload, message: cipherText, e2ee_encrypted: true };
                }
                console.log(
                    `%c[WS SEND]%c To: ${currentTarget?.username} (ID: ${targetReceiverId}) | Mode: %c${wirePayload.ai_mode}%c${shouldEncryptText ? " [E2EE]" : ""}`,
                    "background: #059669; color: white; font-weight: bold; padding: 2px 6px; border-radius: 3px;",
                    "",
                    "color: #34d399; font-weight: bold;",
                    "",
                    wirePayload
                );
                socketRef.current.send(JSON.stringify(wirePayload));
            } catch (err) {
                console.error("[WS SEND ERROR]", err);
                pendingTempIds.current.delete(temp_id);
                if (isBotTarget) {
                    sendAiViaRestFallback();
                    return;
                }
                setMessages((prev) => prev.map((m) =>
                    areIdsEqual(m.temp_id, temp_id)
                        ? { ...m, status: "failed", errorMessage: "Network error sending message" }
                        : m
                ));
                setCallNotice("Failed to send message: network error. Tap retry.");
            }
        };

        dispatchOverSocket();
        setReplyingTo(null);
        return true;
    }, [selectedUser, aiMode, activeBranch, localIdentity]);
    sendMessageRef.current = sendMessage;

    const handleQuickAiPrompt = useCallback((promptText) => {
        const cleaned = typeof promptText === "string" ? promptText.trim() : "";
        if (!cleaned) return;
        const bot = (Array.isArray(users) ? users : []).find((u) => u.is_bot || u.username === "VORTEX-9") ||
            (Array.isArray(activeUsers) ? activeUsers : []).find((u) => u.is_bot || u.username === "VORTEX-9") || {
                id: 7,
                username: "VORTEX-9",
                email: "vortex9@system.bot",
                avatar: "https://api.dicebear.com/7.x/bottts/svg?seed=VORTEX9&backgroundColor=080b1e",
                avatar_url: "https://api.dicebear.com/7.x/bottts/svg?seed=VORTEX9&backgroundColor=080b1e",
                status: "online",
                is_bot: true,
                custom_status: "Gemini Live 1 Online",
            };
        setSelectedUser(bot);
        activeUserRef.current = bot;
        setTimeout(() => {
            sendMessageRef.current?.(cleaned, { receiver_id: bot.id });
        }, 120);
    }, [users, activeUsers]);

    // Consume prompts launched from Home's LiveAiCommandBar
    useEffect(() => {
        let pendingPrompt = null;
        try {
            pendingPrompt = sessionStorage.getItem("pendingAiPrompt");
            if (pendingPrompt) {
                sessionStorage.removeItem("pendingAiPrompt");
            }
        } catch {
            return;
        }
        if (pendingPrompt && pendingPrompt.trim()) {
            handleQuickAiPrompt(pendingPrompt);
        }
    }, [handleQuickAiPrompt]);

    /* ── Message Retry (via WebSocket or Guaranteed REST Fallback) ─────── */
    const retryMessage = useCallback(async (failedMsg) => {
        if (!failedMsg || !failedMsg.temp_id) return;
        const temp_id = failedMsg.temp_id;
        const currentTarget = activeUserRef.current || selectedUser;
        const targetId = failedMsg.receiver_id || failedMsg.group_id || currentTarget?.id;

        // Mark status as sending
        setMessages((prev) => prev.map((m) =>
            areIdsEqual(m.temp_id, temp_id)
                ? { ...m, status: "sending", errorMessage: null }
                : m
        ));
        pendingTempIds.current.add(temp_id);

        // Try WebSocket first if connected
        if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
            const outgoingPayload = {
                type: failedMsg.group_id ? "group_message" : "message",
                temp_id,
                receiver_id: targetId,
                group_id: failedMsg.group_id,
                message: failedMsg.message,
                ai_mode: failedMsg.ai_mode || aiMode,
                ai_model: failedMsg.ai_model,
                is_shielded: failedMsg.is_shielded || false,
                shield_mode: failedMsg.shield_mode,
                unlock_at: failedMsg.unlock_at
            };
            try {
                socketRef.current.send(JSON.stringify(outgoingPayload));
                return true;
            } catch (wsErr) {
                console.warn("WebSocket retry send failed, falling back to REST...", wsErr);
            }
        }

        // REST fallback
        const isBotRetry = Boolean(
            currentTarget?.is_bot ||
            currentTarget?.username?.toUpperCase?.() === "VORTEX-9" ||
            currentTarget?.username?.toUpperCase?.() === "VORTEX9"
        );
        try {
            const token = sessionStorage.getItem("token");
            const res = await API.post("/messages/send", {
                receiver_id: targetId,
                message: failedMsg.message,
                temp_id: temp_id,
                is_shielded: failedMsg.is_shielded || false,
                shield_mode: failedMsg.shield_mode,
                unlock_at: failedMsg.unlock_at,
                ai_mode: failedMsg.ai_mode || aiMode,
                ai_model: failedMsg.ai_model || getSelectedGoogleModel(),
                ai_sync: isBotRetry
            }, { params: { token }, timeout: isBotRetry ? 35000 : 12000 });

            if (res.data?.id) {
                setMessages((prev) => {
                    let next = prev.map((m) =>
                        areIdsEqual(m.temp_id, temp_id)
                            ? { ...m, ...res.data, status: "sent", temp_id: undefined }
                            : m
                    );
                    const botMsg = res.data?.bot_message;
                    if (botMsg && botMsg.id && !next.some((m) => areIdsEqual(m.id, botMsg.id))) {
                        next = [...next, botMsg];
                    }
                    return next;
                });
                pendingTempIds.current.delete(temp_id);
                return true;
            }
        } catch (restErr) {
            console.error("REST message retry failed:", restErr);
            pendingTempIds.current.delete(temp_id);
            setMessages((prev) => prev.map((m) =>
                areIdsEqual(m.temp_id, temp_id)
                    ? { ...m, status: "failed", errorMessage: restErr.response?.data?.detail || "Retry failed" }
                    : m
            ));
        }
    }, [aiMode, selectedUser]);

    /* ── Reactions ──────────────────────────────────────────────────────── */
    const addReaction = useCallback((messageId, emoji) => {
        const safeEmoji = sanitizeInput(emoji).slice(0, 10);
        if (!safeEmoji) return;
        const myId = myUserId.current;

        // Optimistic update supporting toggling off if already reacted
        setMessages((prev) => prev.map((m) => {
            if (m.id !== messageId) return m;
            const reactionsList = m.reactions || [];
            const existing = reactionsList.find((r) => r.glyph === safeEmoji);

            let updated;
            if (existing && existing.users?.includes(myId)) {
                // User already reacted with this emoji -> toggle off
                updated = reactionsList
                    .map((r) => r.glyph === safeEmoji ? { ...r, users: r.users.filter((id) => id !== myId) } : r)
                    .filter((r) => r.users && r.users.length > 0);
            } else if (existing) {
                // Add user to existing emoji
                updated = reactionsList.map((r) =>
                    r.glyph === safeEmoji
                        ? { ...r, users: [...new Set([...r.users, myId])] }
                        : r
                );
            } else {
                // Add new emoji reaction
                updated = [...reactionsList, { glyph: safeEmoji, users: [myId] }];
            }
            return { ...m, reactions: updated };
        }));

        if (socketRef.current?.readyState === WebSocket.OPEN && selectedUser?.id) {
            try {
                socketRef.current.send(JSON.stringify({
                    type: "reaction",
                    message_id: messageId,
                    receiver_id: selectedUser.id,
                    emoji: safeEmoji
                }));
            } catch (err) {
                console.warn("Failed to transmit reaction over WebSocket:", err);
            }
        } else if (selectedUser?.id && token) {
            API.post(`/messages/${messageId}/reaction`, { reaction: safeEmoji }, { params: { token } })
                .catch((err) => console.warn("Failed to post reaction via REST fallback:", err));
        }
    }, [selectedUser, token]);

    const handleGameMove = useCallback((messageId, updatedGame, partnerId) => {
        if (!messageId || !updatedGame) return;

        // 1. Optimistically update local message in state in-place
        setMessages((prev) => prev.map((m) => {
            const isMatch = (messageId != null && String(m.id) === String(messageId)) ||
                (updatedGame?.id && typeof m.message === "string" && m.message.includes(`"id":"${updatedGame.id}"`));
            if (isMatch) {
                return {
                    ...m,
                    message: "🎮 GAME:" + JSON.stringify(updatedGame)
                };
            }
            return m;
        }));

        // 2. Transmit real-time move over WebSocket
        const targetUserId = partnerId || activeUserRef.current?.id || selectedUser?.id;
        if (socketRef.current?.readyState === WebSocket.OPEN && targetUserId) {
            try {
                socketRef.current.send(JSON.stringify({
                    type: "game_move",
                    message_id: messageId,
                    receiver_id: targetUserId,
                    game_id: updatedGame?.id,
                    game_data: updatedGame
                }));
            } catch (err) {
                console.warn("Failed to transmit game move over WebSocket:", err);
            }
        }
    }, [selectedUser]);

    const togglePin = useCallback((userId) => {
        setPinnedChats((prev) => {
            const next = new Set(prev);
            if (next.has(userId)) next.delete(userId);
            else next.add(userId);
            return next;
        });
    }, []);

    const selectUser = useCallback((user) => {
        if (!user) return;
        if (isDecoyMode() && isVaultChat(user.id)) {
            setCallNotice("🔒 Protected conversation is hidden in Decoy Mode.");
            return;
        }
        setSelectedUser(user);
        setActiveBranch(null);
        setSelectionMode(false);
        setSelectedMsgIds(new Set());
        if (isMobile) setMobileView("chat");
    }, [isMobile]);

    // ── Integrated Features Handlers ──────────────────────────────────────────
    const handleOpenDNA = useCallback(() => {
        setDnaPanelOpen(true);
    }, []);

    const handleOpenRealityForks = useCallback((sourceMsg = null) => {
        setForkSourceMessage(sourceMsg);
        setRealityForksModalOpen(true);
    }, []);

    const handleOpenFutureMessages = useCallback((prefill = "") => {
        setFutureMessagePrefill(typeof prefill === "string" ? prefill : "");
        setFutureMessagesModalOpen(true);
    }, []);

    const handleSelectBranch = useCallback((branch) => {
        setActiveBranch(branch);
    }, []);

    const handleForkFromMessage = useCallback((msg) => {
        setForkSourceMessage(msg);
        setRealityForksModalOpen(true);
    }, []);

    const handleBackToList = useCallback(() => {
        setMobileView("list");
        setRightPanelOpen(false);
        setSelectionMode(false);
        setSelectedMsgIds(new Set());
    }, []);

    const handleOpenSearch = useCallback(() => setSearchOpen(true), []);
    const handleCloseSearch = useCallback(() => setSearchOpen(false), []);
    const handleJumpToMessage = useCallback((msgId) => {
        if (!msgId) return;
        setSearchOpen(false);
        setTimeout(() => {
            const el = document.getElementById(`msg-${msgId}`);
            if (el) {
                const container = scrollContainerRef.current;
                if (container) {
                    const topPos = el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
                    container.scrollTo({ top: Math.max(0, topPos), behavior: "smooth" });
                }
                el.classList.add("ring-2", "ring-cyan-400", "bg-cyan-500/20", "rounded-2xl", "transition-all", "duration-500");
                setTimeout(() => {
                    el.classList.remove("ring-2", "ring-cyan-400", "bg-cyan-500/20");
                }, 2500);
            }
        }, 150);
    }, []);
    const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
    const handleCloseRightPanel = useCallback(() => setRightPanelOpen(false), []);

    const handleToggleSelectionMode = useCallback(() => {
        setSelectionMode((prev) => {
            if (prev) setSelectedMsgIds(new Set());
            return !prev;
        });
    }, []);

    const handleSelectMessage = useCallback((id) => {
        setSelectionMode(true);
        setSelectedMsgIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            if (next.size === 0) setSelectionMode(false);
            return next;
        });
    }, []);

    /* ── DELETE FUNCTIONS ────────────────────────────────────────────────── */
    const deleteMessage = useCallback(async (messageId, mode) => {
        try {
            const token = sessionStorage.getItem("token");
            await API.post(`/delete_message/${messageId}?mode=${mode}&token=${encodeURIComponent(token)}`);

            // Remove message from UI
            setMessages((prev) => prev.filter((m) => !areIdsEqual(m.id, messageId)));

            // Exit selection mode if active
            if (selectionMode) {
                setSelectedMsgIds((prev) => {
                    const next = new Set(prev);
                    next.delete(messageId);
                    next.delete(String(messageId));
                    next.delete(Number(messageId));
                    if (next.size === 0) setSelectionMode(false);
                    return next;
                });
            }
        } catch (error) {
            console.error("Failed to delete message:", error);
            setCallNotice("Failed to delete message. Please try again.");
        }
    }, [selectionMode]);

    const deleteSelectedMessages = useCallback(async () => {
        if (selectedMsgIds.size === 0) return;

        const messageIds = Array.from(selectedMsgIds);
        const confirmDelete = window.confirm(`Delete ${messageIds.length} selected message(s)?`);
        if (!confirmDelete) return;

        try {
            const token = sessionStorage.getItem("token");
            // Delete each selected message with "me" mode (hide from current user)
            await Promise.all(
                messageIds.map((id) =>
                    API.post(`/delete_message/${id}?mode=me&token=${encodeURIComponent(token)}`)
                )
            );

            // Remove messages from UI
            setMessages((prev) => prev.filter((m) => !messageIds.some((id) => areIdsEqual(id, m.id))));

            // Exit selection mode
            setSelectionMode(false);
            setSelectedMsgIds(new Set());
        } catch (error) {
            console.error("Failed to delete messages:", error);
            setCallNotice("Failed to delete messages. Please try again.");
        }
    }, [selectedMsgIds]);

    const clearConversation = useCallback(async () => {
        if (!selectedUser?.id) return;
        try {
            const token = sessionStorage.getItem("token");
            await API.delete(`/messages/conversation/${selectedUser.id}?token=${encodeURIComponent(token)}`);
            setMessages([]);
            setCallNotice("Conversation permanently deleted.");
        } catch (error) {
            console.error("Failed to clear conversation:", error);
            setCallNotice("Failed to delete conversation. Please try again.");
        }
    }, [selectedUser]);

    const showSidebar = !isMobile || mobileView === "list";



    const toggleHoloScanlines = useCallback(() => {
        soundEngine.play("cyber_chirp");
        setHoloScanlines((prev) => {
            const next = !prev;
            localStorage.setItem("tornado_holo_scanlines", String(next));
            return next;
        });
    }, []);

    // Security status color mapping
    const statusColors = {
        SECURE: "#22c55e",
        TOKEN_INVALID: "#ef4444",
        SESSION_EXPIRED: "#f59e0b",
        CONNECTION_ERROR: "#ef4444",
    };

    const handleSendVoicemail = useCallback(async (audioBlob, voiceFilter = "normal") => {
        try {
            const processedBlob = await applyVoiceFilter(audioBlob, voiceFilter);
            const filterObj = VOICE_FILTERS.find((f) => f.id === voiceFilter);
            const filterName = filterObj ? filterObj.name : "Normal";
            const ext = processedBlob.type && processedBlob.type.includes("wav") ? "wav" : "webm";
            const file = new File([processedBlob], `Voicemail_${Date.now()}.${ext}`, { type: processedBlob.type || "audio/webm" });
            const body = new FormData();
            body.append("file", file);

            const token = sessionStorage.getItem("token") || "";
            const res = await API.post(`/uploads?token=${encodeURIComponent(token)}`, body);
            const data = res.data;
            const baseUrl = (API.defaults.baseURL || "").replace(/\/+$/, "");
            const originalPath = (data.original_url || data.url || "").replace(/^\//, "");
            const originalUrl = `${baseUrl}/${originalPath}`;

            sendMessage(`🎤 Voicemail (${filterName !== "Normal" ? `${filterName} FX, ` : ""}15s Note)\n${originalUrl}`);
            closeCall();
        } catch (err) {
            console.error("Failed to upload voicemail:", err);
            closeCall();
        }
    }, [sendMessage, closeCall]);

    return (
        <ThemeContext.Provider value={currentTheme}>
            <PerformanceMonitor isLowPerformance={isLowPerformance} />
            <LayoutGroup>
                <div className={`w-full h-full min-h-0 flex flex-col lg:flex-row overflow-hidden relative select-none text-white bg-gradient-to-br ${currentTheme.bg || "from-neutral-900 to-black"}`}>

                    <WallpaperLayer wallpaper={wallpaper} isLowPerformance={isLowPerformance} />

                    {/* Sci-Fi Hologram Scanlines Overlay */}
                    {holoScanlines && (
                        <div className="pointer-events-none fixed inset-0 z-[55] cyber-scanlines opacity-30 mix-blend-screen" />
                    )}

                    {/* Conversation list */}
                    <AnimatePresence mode="wait">
                        {showSidebar && (
                            <motion.div
                                key="sidebar"
                                initial={isMobile ? { x: "-100%", opacity: 0 } : false}
                                animate={{ x: 0, opacity: 1 }}
                                exit={isMobile ? { x: "-100%", opacity: 0 } : { opacity: 0 }}
                                transition={{ type: "spring", stiffness: 380, damping: 35 }}
                                className={`${isMobile ? "absolute inset-0 z-20" : "relative"} w-full lg:w-[300px] xl:w-[320px] flex-shrink-0 flex flex-col min-h-0`}
                            >
                                <Sidebar
                                    users={enrichedUsers}
                                    activeUsers={enrichedActiveUsers}
                                    myUser={users.find(u => areIdsEqual(u.id, myUserId.current)) || { id: myUserId.current, username: sessionStorage.getItem("username") || "Member" }}
                                    connectionStatuses={connectionStatuses}
                                    onRequestConnection={handleRequestConnection}
                                    onAcceptConnection={handleAcceptConnection}
                                    selectedUser={enrichedSelected}
                                    unreadCounts={unreadCounts}
                                    pinnedChats={pinnedChats}
                                    typingUsers={typingUsers}
                                    onSelectUser={selectUser}
                                    onPinUser={togglePin}
                                    onOpenSearch={handleOpenSearch}
                                    onOpenSettings={handleOpenSettings}
                                    onOpenInfoPanel={() => setRightPanelOpen(true)}
                                    onRefresh={refreshSidebar}
                                    isRefreshing={isRefreshingSidebar}
                                    myUserId={myUserId.current}
                                    onOpenStreakModal={(user) => setStreakModalUser(user)}
                                onOpenStatusStory={(user) => setStatusStoryModal({ isOpen: true, mode: "view", targetUser: user || enrichedSelected })}
                                    onOpenCreateStory={() => setStatusStoryModal({ isOpen: true, mode: "create", targetUser: null })}
                                    onOpenViewStory={(user) => setStatusStoryModal({ isOpen: true, mode: "view", targetUser: user })}
                                    onSendDirectReply={(targetUser, replyMsg) => {
                                        selectUser(targetUser);
                                        setTimeout(() => {
                                            sendMessage(replyMsg);
                                        }, 150);
                                    }}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Chat area */}
                    <div className={`flex-1 flex flex-col overflow-hidden relative z-10 min-h-0 min-w-0 ${isMobile && mobileView === "list" ? "hidden lg:flex" : "flex"}`}>
                        {enrichedSelected ? (
                            <ErrorBoundary compact title="Conversation Render Error">
                            <ChatWindow
                                enrichedSelected={enrichedSelected}
                                rightPanelOpen={rightPanelOpen}
                                setRightPanelOpen={setRightPanelOpen}
                                groupedMessages={groupedMessages}
                                typingUsers={typingUsers}
                                myUserId={myUserId.current}
                                selectionMode={selectionMode}
                                selectedMsgIds={selectedMsgIds}
                                setSelectedMsgIds={setSelectedMsgIds}
                                setSelectionMode={setSelectionMode}
                                addReaction={addReaction}
                                setReplyingTo={setReplyingTo}
                                scrollContainerRef={scrollContainerRef}
                                messagesEndRef={messagesEndRef}
                                showScrollBtn={showScrollBtn}
                                currentTheme={currentTheme}
                                scrollToBottom={scrollToBottom}
                                sendMessage={sendMessage}
                                socketReady={socketReady}
                                replyingTo={replyingTo}
                                onBack={isMobile ? handleBackToList : undefined}
                                onOpenSearch={handleOpenSearch}
                                onJumpToMessage={handleJumpToMessage}
                                onToggleSelectionMode={handleToggleSelectionMode}
                                onSelectMessage={handleSelectMessage}
                                onStartCall={startCall}
                                onStartGhostChat={startGhostChat}
                                onDelete={deleteMessage}
                                onDeleteSelected={deleteSelectedMessages}
                                onReloadChat={reloadMessages}
                                isReloading={isReloading}
                                aiMode={aiMode}
                                setAiMode={setAiMode}
                                socket={socketRef.current}
                                isMobile={isMobile}
                                messages={messages}
                                onGameMove={handleGameMove}
                                onRetry={retryMessage}
                                activeBranch={activeBranch}
                                onOpenDNA={handleOpenDNA}
                                onOpenRealityForks={handleOpenRealityForks}
                                onOpenFutureMessages={handleOpenFutureMessages}
                                onFork={handleForkFromMessage}
                                onOpenStreakModal={(user) => setStreakModalUser(user)}
                                onOpenStatusStory={(user) => setStatusStoryModal({ isOpen: true, mode: "view", targetUser: user || enrichedSelected })}
                                    onOpenCreateStory={() => setStatusStoryModal({ isOpen: true, mode: "create", targetUser: null })}
                                    onOpenViewStory={(user) => setStatusStoryModal({ isOpen: true, mode: "view", targetUser: user })}
                                onToggleWatchParty={() => setWatchPartyOpen((prev) => !prev)}
                                onToggleVanishMode={() => setVanishModeActive((prev) => !prev)}
                                isVanishModeActive={vanishModeActive}
                                activeIncomingCall={activeIncomingCallForCurrentChat}
                                onLiftIncomingCall={liftIncomingCall}
                                onDeclineIncomingCall={declineIncomingCall}
                                isAlreadyInCall={Boolean(call && (call.status === "connected" || call.status === "calling"))}
                                isFriend={isCurrentSelectedFriend}
                                quantumHud={{
                                    securityStatus,
                                    quantumPing,
                                    holoScanlines,
                                    toggleHoloScanlines,
                                    color: statusColors[securityStatus] || "#22c55e",
                                    onOpenP2PTransfers: () => setP2pDrawerOpen(true),
                                    onOpenAndroidDownload: () => setAndroidModalOpen(true),
                                    onOpenSafetyNumber: () => setSafetyModalOpen(true),
                                    trustStatus: peerTrustState?.status || "unavailable",
                                    e2eeTextEnabled
                                }}
                            />
                            </ErrorBoundary>
                        ) : (
                            <EmptyState
                                onOpenSearch={handleOpenSearch}
                                onQuickPrompt={handleQuickAiPrompt}
                            />
                        )}

                        {/* Vanish Mode Active Cyber Guard Overlay */}
                        <VanishModeOverlay
                            isActive={vanishModeActive}
                            onToggle={() => setVanishModeActive(false)}
                            selectedUser={enrichedSelected}
                            onScreenshotDetected={(warning) => {
                                setCallNotice(warning);
                                sendMessage(`⚠️ Vanish Guard: Screen capture / screenshot activity detected at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`);
                            }}
                        />
                    </div>

                    <RightPanel
                        user={enrichedSelected}
                        messages={messages}
                        isOpen={rightPanelOpen}
                        onClose={handleCloseRightPanel}
                        onClearChat={clearConversation}
                        isFriend={isCurrentSelectedFriend}
                    />

                    {/* Integrated Next-Gen System Overlays */}
                    <ConversationDNAPanel
                        isOpen={dnaPanelOpen}
                        onClose={() => setDnaPanelOpen(false)}
                        user={enrichedSelected}
                        activeBranch={activeBranch}
                        onSelectCategory={(category) => {
                            setSearchOpen(true);
                        }}
                        onJumpToMessage={handleJumpToMessage}
                    />

                    <RealityForksModal
                        isOpen={realityForksModalOpen}
                        onClose={() => setRealityForksModalOpen(false)}
                        user={enrichedSelected}
                        activeBranch={activeBranch}
                        onSelectBranch={handleSelectBranch}
                        forkSourceMessage={forkSourceMessage}
                        onForkCreated={(newBranch) => {
                            setCallNotice(`Reality fork "${newBranch.name}" created!`);
                        }}
                    />

                    <FutureMessagesModal
                        isOpen={futureMessagesModalOpen}
                        onClose={() => setFutureMessagesModalOpen(false)}
                        user={enrichedSelected}
                        activeBranch={activeBranch}
                        initialMessage={futureMessagePrefill}
                        onMessageScheduled={() => {
                            setCallNotice("Future message queued with server-side scheduler!");
                        }}
                    />

                    <CommandPalette
                        open={searchOpen}
                        onClose={handleCloseSearch}
                        users={enrichedUsers}
                        onSelectUser={selectUser}
                        messages={messages}
                        onJumpToMessage={handleJumpToMessage}
                    />
                    <IncomingCallToasts
                        incomingCalls={incomingCalls}
                        onLiftCall={liftIncomingCall}
                        onDeclineCall={declineIncomingCall}
                        onDismissToast={dismissIncomingCallToast}
                        isAlreadyInCall={Boolean(call && (call.status === "connected" || call.status === "calling"))}
                    />
                    <CallOverlay
                        call={call}
                        onAccept={acceptCall}
                        onReject={() => closeCall()}
                        onHangup={() => closeCall()}
                        onToggleMute={handleToggleMute}
                        onToggleVideo={handleToggleVideo}
                        isMuted={isMuted}
                        isCameraOff={isCameraOff}
                        onSendVoicemail={handleSendVoicemail}
                    />
                    <MediaPermissionModal
                        isOpen={mediaConsentModal.open}
                        isVideo={mediaConsentModal.isVideo}
                        onClose={() => setMediaConsentModal({ open: false, isVideo: false, onGrant: null })}
                        onGrant={() => {
                            const grantFn = mediaConsentModal.onGrant;
                            setMediaConsentModal({ open: false, isVideo: false, onGrant: null });
                            grantFn?.();
                        }}
                    />
                    <GhostChatOverlay
                        ghostChat={ghostChat}
                        socket={socketRef.current}
                        onClose={() => {
                            if (ghostChat.user && socketRef.current?.readyState === WebSocket.OPEN) {
                                socketRef.current.send(JSON.stringify({
                                    type: "ghost_close",
                                    receiver_id: ghostChat.user.id,
                                }));
                            }
                            setGhostChat({
                                open: false,
                                connected: false,
                                invited: false,
                                user: null,
                                messages: [],
                                typing: false,
                            });
                        }}
                    />

                                        {/* Ephemeral P2P Status Stories Modal */}
                    <EphemeralStatusModal
                        isOpen={statusStoryModal.isOpen}
                        onClose={() => setStatusStoryModal((prev) => ({ ...prev, isOpen: false }))}
                        mode={statusStoryModal.mode}
                        targetUser={statusStoryModal.targetUser}
                        myUser={users.find(u => areIdsEqual(u.id, myUserId.current)) || { id: myUserId.current, username: sessionStorage.getItem("username") || "Member" }}
                        socket={socketRef.current}
                    />

                    {/* Streak Milestones Modal */}
                    <StreakModal
                        isOpen={Boolean(streakModalUser)}
                        onClose={() => setStreakModalUser(null)}
                        targetUser={streakModalUser}
                    />

                    {/* Synchronized Watch Together Player */}
                    <WatchTogetherOverlay
                        isOpen={watchPartyOpen}
                        onClose={() => setWatchPartyOpen(false)}
                        selectedUser={enrichedSelected}
                        socket={socketRef.current}
                    />

                    {/* Call Notice Toast */}
                    <AnimatePresence>
                        {callNotice && (
                            <motion.div
                                initial={{ opacity: 0, y: 20, scale: 0.95 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                className="fixed bottom-5 left-1/2 z-[101] w-[min(92vw,520px)] -translate-x-1/2 rounded-2xl border border-rose-300/20 bg-rose-950/90 px-5 py-3.5 text-sm text-rose-100 shadow-2xl backdrop-blur-xl"
                            >
                                <div className="flex items-center justify-between">
                                    <span>{callNotice}</span>
                                    <button type="button" onClick={() => setCallNotice("")} className="ml-3 rounded-lg p-1 font-bold text-white/60 transition hover:bg-white/10 hover:text-white">
                                        ×
                                    </button>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Settings Overlay — Bento Grid */}
                    <AnimatePresence>
                        {settingsOpen && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md p-0 sm:p-4"
                            >
                                <motion.div
                                    initial={{ y: 60, opacity: 0, scale: 0.95 }}
                                    animate={{ y: 0, opacity: 1, scale: 1 }}
                                    exit={{ y: 40, opacity: 0, scale: 0.95 }}
                                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                                    className="relative overflow-y-auto overflow-x-hidden custom-scrollbar rounded-t-3xl sm:rounded-3xl border border-white/[0.08] bg-[#0a0a12]/95 w-full max-w-lg shadow-2xl max-h-[88dvh]"
                                    style={{ boxShadow: "0 0 60px rgba(139,92,246,0.08), 0 25px 50px -12px rgba(0,0,0,0.8)" }}
                                >
                                    <div className="h-1 bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-500" />
                                    <div className="p-6 sm:p-8">
                                        <div className="w-10 h-1 bg-white/15 rounded-full mx-auto mb-6 sm:hidden" />
                                        <div className="mb-8">
                                            <h4 className="text-lg font-black tracking-tight">Appearance</h4>
                                            <p className="mt-1 text-xs text-white/40">Customize your secure messaging environment</p>
                                        </div>

                                        <div className="mb-8">
                                            <p className="mb-3 text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-white/30">Interface Theme</p>
                                            <div className="grid grid-cols-2 gap-2.5">
                                                {Object.entries(THEMES).map(([key, t]) => (
                                                    <motion.button
                                                        key={key}
                                                        type="button"
                                                        onClick={() => setTheme(key)}
                                                        whileHover={{ scale: 1.02 }}
                                                        whileTap={{ scale: 0.98 }}
                                                        className={`group relative overflow-hidden rounded-xl border p-4 text-left transition-all duration-300 ${theme === key ? "border-violet-500/50 bg-violet-500/10" : "border-white/[0.06] bg-white/[0.02] hover:border-white/[0.12] hover:bg-white/[0.04]"}`}
                                                    >
                                                        {theme === key && (
                                                            <motion.div
                                                                layoutId="activeThemeBg"
                                                                className="absolute inset-0 rounded-xl"
                                                                style={{ border: "1px solid rgba(139,92,246,0.3)", boxShadow: "0 0 20px rgba(139,92,246,0.1)" }}
                                                                transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
                                                            />
                                                        )}
                                                        <div className="relative z-10">
                                                            <div className="mb-2 h-8 w-8 rounded-lg" style={{ background: t.accent ? `linear-gradient(135deg, ${t.accent}, ${t.accent2 || t.accent})` : "#333", boxShadow: theme === key ? `0 0 12px ${t.accent}40` : "none" }} />
                                                            <p className={`text-xs font-bold ${theme === key ? "text-white" : "text-white/60"}`}>{t.name}</p>
                                                        </div>
                                                    </motion.button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="mb-8">
                                            <p className="mb-3 text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-white/30">Background</p>
                                            <div className="grid grid-cols-3 gap-2.5">
                                                {["none", "aurora", "cosmic"].map((opt) => (
                                                    <motion.button
                                                        key={opt}
                                                        type="button"
                                                        onClick={() => setWallpaper(opt)}
                                                        whileHover={{ scale: 1.03 }}
                                                        whileTap={{ scale: 0.97 }}
                                                        className={`relative overflow-hidden rounded-xl border py-3 text-xs font-bold capitalize transition-all ${wallpaper === opt ? "border-cyan-500/40 bg-cyan-500/10 text-white" : "border-white/[0.06] bg-white/[0.02] text-white/50 hover:border-white/[0.12]"}`}
                                                    >
                                                        {wallpaper === opt && (
                                                            <motion.div
                                                                layoutId="activeWallpaper"
                                                                className="absolute inset-0 rounded-xl border border-cyan-500/30"
                                                                transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
                                                            />
                                                        )}
                                                        <span className="relative z-10">{opt}</span>
                                                    </motion.button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="mb-6 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                                            <div className="flex items-center gap-3">
                                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10">
                                                    <svg className="h-4 w-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                                                    </svg>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-bold text-white/80">End-to-End Encrypted</p>
                                                    <p className="text-[10px] text-white/30">AES-256-GCM + WebSocket TLS</p>
                                                </div>
                                            </div>
                                        </div>

                                        <motion.button
                                            type="button"
                                            onClick={() => setSettingsOpen(false)}
                                            whileHover={{ scale: 1.01 }}
                                            whileTap={{ scale: 0.99 }}
                                            className="w-full py-3 bg-white/[0.06] hover:bg-white/[0.1] text-xs font-bold rounded-xl border border-white/[0.08] transition-colors"
                                        >
                                            Apply & Close
                                        </motion.button>
                                    </div>
                                </motion.div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Zero-Knowledge ECDH Peer Safety Number Verification Modal */}
                    <SafetyNumberModal
                        isOpen={safetyModalOpen}
                        onClose={() => setSafetyModalOpen(false)}
                        myUserId={myUserId.current}
                        myUsername={sessionStorage.getItem("username") || "You"}
                        localIdentity={localIdentity}
                        peerUser={selectedUser}
                        peerPubKey={getRuntimePeerPublicKey(selectedUser?.id) || selectedUser?.e2ee_public_key}
                        trustState={peerTrustState}
                        onTrustUpdated={(nextTrust) => setPeerTrustState(nextTrust)}
                        e2eeTextEnabled={e2eeTextEnabled}
                        onToggleE2eeText={(enabled) => {
                            if (selectedUser?.id) {
                                setE2EETextEnabledForChat(selectedUser.id, enabled);
                                setE2eeTextEnabled(enabled);
                            }
                        }}
                        onRefreshPeerKey={refreshSelectedPeerKey}
                    />

                    {/* Peer-to-Peer Transfers & Outbox Drawer */}
                    <P2PTransfersDrawer 
                        isOpen={p2pDrawerOpen} 
                        onClose={() => setP2pDrawerOpen(false)} 
                    />

                    {/* Native Android APK Download & QR Scan Modal */}
                    <AndroidAppDownloadModal 
                        isOpen={androidModalOpen} 
                        onClose={() => setAndroidModalOpen(false)} 
                    />

                    {/* Floating Incoming P2P Transfer Toast Notification */}
                    <AnimatePresence>
                        {incomingTransferToast && (
                            <motion.div
                                initial={{ opacity: 0, y: -20, scale: 0.95 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: -20, scale: 0.95 }}
                                className="fixed top-5 right-5 z-[200] max-w-sm rounded-2xl border border-cyan-500/40 bg-[#090d18]/95 p-4 shadow-[0_0_30px_rgba(6,182,212,0.35)] backdrop-blur-xl text-white select-none"
                            >
                                <div className="flex items-start gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 animate-pulse">
                                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                                        </svg>
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">Incoming Direct P2P Media</p>
                                        <p className="text-xs font-bold truncate text-white mt-0.5">{incomingTransferToast.filename || "Direct File"}</p>
                                        <p className="text-[10px] text-white/50">{incomingTransferToast.fileSize ? (incomingTransferToast.fileSize / (1024 * 1024)).toFixed(1) + " MB" : "Direct P2P Stream"}</p>
                                        <div className="mt-3 flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    p2pEngine.acceptTransfer(incomingTransferToast.transferId);
                                                    setIncomingTransferToast(null);
                                                }}
                                                className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-semibold cursor-pointer transition-colors shadow-[0_0_15px_rgba(16,185,129,0.2)]"
                                            >
                                                Accept
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    p2pEngine.declineTransfer(incomingTransferToast.transferId);
                                                    setIncomingTransferToast(null);
                                                }}
                                                className="py-1.5 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 text-xs font-medium cursor-pointer transition-colors"
                                            >
                                                Decline
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </LayoutGroup>
        </ThemeContext.Provider>
    );
};

export default Messages;
