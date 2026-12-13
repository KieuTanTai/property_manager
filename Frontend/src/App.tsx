import {lazy, Suspense, useCallback, useEffect, useRef, useState} from "react"
import {contractApi} from "@/api/contracts"
import {identityApi} from "@/api/identity"
import {LoginModal} from "./components/public/LoginModal"
import {PublicHome} from "./components/public/PublicHome"
import {ConsultationChatWidget} from "./components/public/ConsultationChatWidget"
import {AppToastHost} from "./components/shared/AppToastHost"
import {subscribeToNotifications} from "@/api/notificationHub"
import {publishAppToast} from "@/utils/appToast"
import type {RealtimeNotificationPayload} from "@/types/tickets"
import type {PublicPremise} from "@/types/premise"
import type {UserSession} from "@/types/session"

const ManagerWorkspace = lazy(() => import("./components/modules/ManagerWorkspace").then(({ManagerWorkspace}) => ({default: ManagerWorkspace})))

const MANAGER_PATH = "/manager"
const SESSION_KEY = "managerspace.session"
const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000
const SESSION_CHECK_INTERVAL_MS = 15 * 1000
const notificationTypeLabel: Record<NonNullable<RealtimeNotificationPayload["notificationType"]>, string> = {
    Violation: "Vi phạm",
    Ticket: "Yêu cầu",
    ContractSigned: "Hợp đồng đã ký",
    ContractCanceled: "Hợp đồng đã hủy",
    Other: "Khác",
}

function normalizeNotificationType(value: unknown): keyof typeof notificationTypeLabel {
    if (value === "Violation" || value === 0 || value === "0") return "Violation"
    if (value === "Ticket" || value === 1 || value === "1") return "Ticket"
    if (value === "ContractSigned" || value === 3 || value === "3") return "ContractSigned"
    if (value === "ContractCanceled" || value === 4 || value === "4") return "ContractCanceled"
    return "Other"
}

type ManagerSession = UserSession
const canAccessWorkspace = (roleCodes: string[]) => roleCodes.some((role) => role.trim() !== "")
const hasManagementRole = (roleCodes: string[]) => roleCodes.some((role) => {
    const normalizedRole = role.trim().toUpperCase()
    return normalizedRole !== "" && normalizedRole !== "CUSTOMER"
})

function ManagerLoginLanding({onHome}: { onHome: () => void }) {
    return <main className="grid min-h-screen place-items-center bg-[#111b2e] px-5 text-white">
        <div className="text-center">
            <span
                className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500 text-xl font-bold">M</span>
            <h1 className="mt-5 text-3xl font-semibold">Khu vực quản lý</h1>
            <p className="mt-2 text-sm text-slate-300">Đăng nhập bằng tài khoản được cấp quyền quản lý.</p>
            <button type="button" onClick={onHome}
                    className="mt-6 text-sm font-medium text-blue-200 underline underline-offset-4">Quay về trang mặt
                bằng
            </button>
        </div>
    </main>
}

function loadSession(): ManagerSession | null {
    try {
        const stored = sessionStorage.getItem(SESSION_KEY)
        if (!stored) return null
        const session = JSON.parse(stored) as ManagerSession
        // Sessions created before hasPassword was added should remain usable.
        if (typeof session.hasPassword !== "boolean") session.hasPassword = true
        if (!session.email || !session.accountId || !session.accessToken || !session.sessionInstanceId || !session.lastActivityAt || !Array.isArray(session.roleCodes) || !Array.isArray(session.permissionCodes)) {
            sessionStorage.removeItem(SESSION_KEY)
            return null
        }
        if (Date.now() - session.lastActivityAt >= SESSION_IDLE_TIMEOUT_MS) {
            sessionStorage.removeItem(SESSION_KEY)
            return null
        }
        return session
    } catch {
        return null
    }
}

export default function App() {
    const [path, setPath] = useState(() => window.location.pathname.replace(/\/$/, "") || "/")
    const [session, setSession] = useState<ManagerSession | null>(loadSession)
    const [consultationPremises, setConsultationPremises] = useState<PublicPremise[] | null>(null)
    const [isLoginOpen, setIsLoginOpen] = useState(false)
    const [authMode, setAuthMode] = useState<"login" | "register">("login")
    const [invoicePaymentNotice, setInvoicePaymentNotice] = useState(() => {
        const result = new URLSearchParams(window.location.search).get("invoicePayment")
        if (result === "success") return "Thanh toán thành công. Phiếu thu đã được cập nhật."
        if (result === "pending") return "VNPay đang xác nhận giao dịch. Phiếu thu sẽ xuất hiện sau khi xác nhận hoàn tất."
        if (result === "failed") return "Thanh toán chưa thành công. Hóa đơn vẫn chưa được thanh toán."
        return ""
    })

    const handlePremisesLoaded = useCallback((premises: PublicPremise[] | null) => {
        if (!premises) {
            setConsultationPremises(null)
            return
        }
        setConsultationPremises(premises.filter((premise) => premise.status === "available"))
    }, [])
    const lastActivityAt = useRef(session?.lastActivityAt ?? 0)

    const navigate = (nextPath: string) => {
        if (window.location.pathname !== nextPath) window.history.pushState({}, "", nextPath)
        setPath(nextPath)
    }

    useEffect(() => {
        const onPopState = () => setPath(window.location.pathname.replace(/\/$/, "") || "/")
        window.addEventListener("popstate", onPopState)
        return () => window.removeEventListener("popstate", onPopState)
    }, [])

    useEffect(() => {
        const url = new URL(window.location.href)
        if (!url.searchParams.has("invoicePayment")) return
        const isPendingPayment = url.searchParams.get("invoicePayment") === "pending"
        const transactionReference = url.searchParams.get("txnRef")
        if (isPendingPayment && transactionReference) {
            const controller = new AbortController()
            let stopped = false
            const poll = async () => {
                for (let attempt = 0; attempt < 60 && !stopped; attempt++) {
                    try {
                        const status = await contractApi.onlinePaymentStatus(transactionReference, controller.signal)
                        if (status.completed) {
                            const successUrl = new URL(window.location.href)
                            successUrl.searchParams.set("invoicePayment", "success")
                            successUrl.searchParams.delete("txnRef")
                            window.location.replace(successUrl.toString())
                            return
                        }
                        if (status.failed) break
                    } catch {
                        if (controller.signal.aborted) return
                    }
                    await new Promise((resolve) => window.setTimeout(resolve, 2000))
                }
                stopped = true
            }
            void poll()
            return () => {
                stopped = true
                controller.abort()
            }
        }
        url.searchParams.delete("invoicePayment")
        url.searchParams.delete("txnRef")
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`)
    }, [])

    useEffect(() => {
        if (session) {
            setIsLoginOpen(false)
            if (!canAccessWorkspace(session.roleCodes) && path === MANAGER_PATH) {
                sessionStorage.removeItem(SESSION_KEY)
                setSession(null)
            }
            return
        }

        setIsLoginOpen(path === MANAGER_PATH || path === "/login")
        if (path === MANAGER_PATH || path === "/login") setAuthMode("login")
    }, [path, session])

    useEffect(() => {
        if (!session) return

        let active = true
        let checkingServer = false
        lastActivityAt.current = session.lastActivityAt

        const endSession = () => {
            if (!active) return
            sessionStorage.removeItem(SESSION_KEY)
            setSession(null)
            navigate("/")
        }

        const checkSession = async () => {
            if (Date.now() - lastActivityAt.current >= SESSION_IDLE_TIMEOUT_MS) {
                endSession()
                return
            }
            if (checkingServer) return
            checkingServer = true
            try {
                const instance = await identityApi.getSessionInstanceId()
                if (active && instance.sessionInstanceId !== session.sessionInstanceId) endSession()
            } catch {
                // A stopped or unreachable Identity service invalidates the local session.
                endSession()
            } finally {
                checkingServer = false
            }
        }

        const onActivity = () => {
            const now = Date.now()
            if (now - lastActivityAt.current < 1000) return
            lastActivityAt.current = now
            setSession((current) => current ? {...current, lastActivityAt: now} : current)
        }

        const activityEvents: (keyof WindowEventMap)[] = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]
        activityEvents.forEach((eventName) => window.addEventListener(eventName, onActivity, {passive: true}))
        document.addEventListener("visibilitychange", checkSession)
        const timer = window.setInterval(() => void checkSession(), SESSION_CHECK_INTERVAL_MS)
        void checkSession()

        return () => {
            active = false
            window.clearInterval(timer)
            activityEvents.forEach((eventName) => window.removeEventListener(eventName, onActivity))
            document.removeEventListener("visibilitychange", checkSession)
        }
    }, [session?.sessionInstanceId])

    useEffect(() => {
        if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
    }, [session])

    useEffect(() => {
        if (!session) return
        return subscribeToNotifications((payload) => {
            const createdAt = payload.notificationCreatedAt ?? new Date().toISOString()
            const type = normalizeNotificationType(payload.notificationType)
            publishAppToast({
                kind: "notification",
                notificationType: type,
                title: "Bạn có thông báo mới",
                content: payload.notificationContent ?? "Bạn vừa nhận một thông báo mới.",
                meta: `${notificationTypeLabel[type]} · ${new Date(createdAt).toLocaleString("vi-VN")}`,
            })
        }, (message) => console.warn(message))
    }, [session?.sessionInstanceId])

    const openManager = () => {
        navigate(MANAGER_PATH)
        if (session?.roleCodes.length === 0)
            return
        if (!session) setIsLoginOpen(true)
    }

    const openCustomerAuth = (mode: "login" | "register") => {
        setAuthMode(mode)
        setIsLoginOpen(true)
    }

    const closeLogin = () => {
        setIsLoginOpen(false)
        if (path === MANAGER_PATH || path === "/login") {
            sessionStorage.removeItem(SESSION_KEY)
            setSession(null)
            navigate("/")
        }
    }

    const handleLogin = (account: ManagerSession) => {
        lastActivityAt.current = account.lastActivityAt
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(account))
        setSession(account)
        setIsLoginOpen(false)
        navigate(hasManagementRole(account.roleCodes) ? MANAGER_PATH : "/")
    }

    const handleLogout = () => {
        sessionStorage.removeItem(SESSION_KEY)
        setSession(null)
        navigate("/")
    }

    const isManagerRoute = path === MANAGER_PATH
    const isKnownPublicRoute = path === "/" || path === "/login"

    return (
        <>
            <AppToastHost paymentNotice={invoicePaymentNotice}/>
            {isManagerRoute && session && canAccessWorkspace(session.roleCodes) ? (
                <Suspense
                    fallback={<div className="grid min-h-screen place-items-center text-sm text-slate-500">Đang tải
                        không gian làm việc…</div>}>
                    <ManagerWorkspace accountId={session.accountId} email={session.email} roleCodes={session.roleCodes}
                                      permissionCodes={session.permissionCodes}
                                      hasPassword={session.hasPassword}
                                      onPasswordChanged={() => setSession((current) => current ? {
                                          ...current,
                                          hasPassword: true
                                      } : current)}
                                      onLogout={handleLogout} onHome={() => navigate("/")}/>
                </Suspense>
            ) : isManagerRoute ? (
                <ManagerLoginLanding onHome={() => navigate("/")}/>
            ) : (
                <PublicHome onManager={openManager} onCustomerLogin={() => openCustomerAuth("login")}
                            onCustomerRegister={() => openCustomerAuth("register")}
                            onPremisesLoaded={handlePremisesLoaded} session={session}
                            onLogout={handleLogout}
                            onPasswordChanged={() => setSession((current) => current ? {
                                ...current,
                                hasPassword: true
                            } : current)}/>
            )}

            {isLoginOpen && (
                <LoginModal audience={path === MANAGER_PATH ? "manager" : "customer"} initialMode={authMode}
                            onClose={closeLogin} onLogin={handleLogin}/>
            )}

            {!isKnownPublicRoute && !isManagerRoute && (
                <div
                    className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">
                    Đường dẫn không tồn tại. <button onClick={() => navigate("/")}
                                                     className="ml-1 font-semibold underline">Về trang chủ</button>
                </div>
            )}
            {path !== MANAGER_PATH && <ConsultationChatWidget premises={consultationPremises} session={session}
                                                              onLoginRequired={() => openCustomerAuth("login")}/>}
        </>
    )
}
