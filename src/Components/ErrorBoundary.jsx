import React from "react";
import PropTypes from "prop-types";
import { AlertTriangle, RotateCw } from "lucide-react";

export default class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error("[ErrorBoundary] Caught UI error:", error, errorInfo);
    }

    handleReset = () => {
        this.setState({ hasError: false, error: null });
        this.props.onReset?.();
    };

    render() {
        if (!this.state.hasError) {
            return this.props.children;
        }

        const errMsg = this.state.error?.message || "An unexpected rendering error occurred.";
        const { compact = false, title = "Something went wrong" } = this.props;

        return (
            <div
                className={`flex flex-col items-center justify-center text-center p-6 ${
                    compact ? "flex-1 min-h-[240px]" : "min-h-screen bg-[#070a12]"
                } text-white select-none`}
            >
                <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0d1220]/90 backdrop-blur-xl p-6 shadow-2xl">
                    <div className="w-11 h-11 mx-auto mb-3 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                        <AlertTriangle className="w-5 h-5" />
                    </div>
                    <h2 className="text-base font-bold text-white mb-1">{title}</h2>
                    <p className="text-xs text-white/60 mb-4 break-words">{errMsg}</p>
                    <div className="flex items-center justify-center gap-2">
                        <button
                            type="button"
                            onClick={this.handleReset}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-semibold transition-all cursor-pointer"
                        >
                            <RotateCw className="w-3.5 h-3.5" />
                            <span>Try Again</span>
                        </button>
                        {!compact && (
                            <button
                                type="button"
                                onClick={() => window.location.reload()}
                                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white/80 text-xs font-semibold transition-all cursor-pointer"
                            >
                                Reload App
                            </button>
                        )}
                    </div>
                </div>
            </div>
        );
    }
}

ErrorBoundary.propTypes = {
    children: PropTypes.node.isRequired,
    compact: PropTypes.bool,
    title: PropTypes.string,
    onReset: PropTypes.func,
};
