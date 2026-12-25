import React from "react";
import { motion } from "framer-motion";
import PropTypes from "prop-types";
import { MessageSquare, Search } from "lucide-react";
import LiveAiCommandBar from "../../../Components/LiveAiCommandBar";

const EmptyState = ({ onOpenSearch, onQuickPrompt }) => {
    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: { staggerChildren: 0.07, delayChildren: 0.04 },
        },
    };

    const itemVariants = {
        hidden: { scale: 0.96, y: 10, opacity: 0 },
        visible: {
            scale: 1,
            y: 0,
            opacity: 1,
            transition: { type: "spring", stiffness: 360, damping: 28 },
        },
    };

    const isMac = typeof window !== "undefined" && window.navigator?.platform?.toLowerCase().includes("mac");

    return (
        <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="flex-1 flex flex-col items-center justify-center h-full p-5 sm:p-8 overflow-y-auto relative select-none text-center min-h-0"
        >
            <motion.div
                variants={itemVariants}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border border-white/[0.1] bg-[#131317] flex items-center justify-center mb-5 flex-shrink-0"
            >
                <MessageSquare className="w-6 h-6 sm:w-7 sm:h-7 text-sky-400" aria-hidden="true" />
            </motion.div>

            <motion.div variants={itemVariants} className="max-w-sm space-y-1.5 mb-5">
                <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-100">
                    Start a conversation
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed px-2">
                    Select a chat from the sidebar, search people, or talk directly with Gemini Live 1 below.
                </p>
            </motion.div>

            <motion.div variants={itemVariants} className="w-full max-w-md mb-5 text-left">
                <LiveAiCommandBar compact onPromptSubmit={onQuickPrompt} />
            </motion.div>

            <motion.div variants={itemVariants} className="flex flex-wrap items-center justify-center gap-2.5">
                {onOpenSearch && (
                    <button
                        type="button"
                        onClick={onOpenSearch}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-xs font-semibold text-zinc-950 transition active:scale-95 touch-manipulation cursor-pointer"
                    >
                        <Search className="w-3.5 h-3.5" />
                        <span>Search people</span>
                    </button>
                )}

                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.07] text-[11px] text-zinc-500 font-medium">
                    <span className="hidden sm:inline">Press</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-zinc-300 font-mono text-[10px]">
                        {isMac ? "⌘" : "Ctrl"}
                    </kbd>
                    <span>+</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-zinc-300 font-mono text-[10px]">
                        K
                    </kbd>
                </div>
            </motion.div>
        </motion.div>
    );
};

EmptyState.propTypes = {
    onOpenSearch: PropTypes.func,
    onQuickPrompt: PropTypes.func,
};

EmptyState.displayName = "EmptyState";

export default EmptyState;
