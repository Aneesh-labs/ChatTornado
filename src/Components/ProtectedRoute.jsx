import { useEffect, useState } from "react"
import { Navigate } from "react-router-dom"
import API from "../Services/API"

import { clearAdminSession } from "../utils/adminSession"

export default function ProtectedRoute({ children }) {

    const [loading, setLoading] = useState(true)
    const [authorized, setAuthorized] = useState(false);
    const [emailVerified, setEmailVerified] = useState(true);

    useEffect(() => {
        const token = sessionStorage.getItem("token")

        if (!token) {
            clearAdminSession();
            setLoading(false)
            return
        }

        API.get(`/verify?token=${token}`)
            .then((res) => {
                sessionStorage.setItem("emailVerified", String(res.data.email_verified));
                if (res.data.email) {
                    sessionStorage.setItem("email", res.data.email);
                }
                if (res.data.username) {
                    sessionStorage.setItem("username", res.data.username);
                }
                if (res.data.role) {
                    sessionStorage.setItem("role", res.data.role);
                }
                sessionStorage.setItem("onboardingCompleted", String(Boolean(res.data.onboarding_completed)));
                if (res.data.portfolio_data) {
                    sessionStorage.setItem("portfolioData", JSON.stringify(res.data.portfolio_data));
                }
                setEmailVerified(res.data.email_verified);
                setAuthorized(true)
            })
            .catch(() => {
                clearAdminSession();
                sessionStorage.clear();
                setAuthorized(false)
            })
            .finally(() => {
                setLoading(false)
            })

    }, [])

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#070a12] text-white/70 text-xs font-medium">
                <div className="flex items-center gap-2.5">
                    <span className="w-4 h-4 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 animate-spin" />
                    <span>Authenticating session...</span>
                </div>
            </div>
        );
    }

    if (!authorized) {
        return <Navigate to="/" replace />
    }

    // If authorized but email not verified, only allow them on the verify-email page or show a prompt
    if (!emailVerified && window.location.pathname !== "/verify-email") {
        return <Navigate to="/verify-email" replace />
    }

    return children
}