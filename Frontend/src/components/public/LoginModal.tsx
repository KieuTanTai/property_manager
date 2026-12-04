import React, {useEffect, useRef, useState} from "react"
import {identityApi} from "@/api/identity.ts"
import {ProcessingForm, usePopupTransition} from "../modules/shared"
import type {LoginModalProps as Props} from "./types"

export function LoginModal({onClose, onLogin, audience, initialMode}: Props) {
    const [mode, setMode] = useState<"login" | "register">(audience === "customer" ? initialMode : "login")
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [error, setError] = useState<string | null>(null)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [googleReady, setGoogleReady] = useState(false)
    const googleButtonRef = useRef<HTMLDivElement>(null)
    const {isClosing, close} = usePopupTransition(onClose)

    const validateAudience = (roleCodes: string[]) => {
        // Customer accounts may not have an explicit role assignment yet.
        const normalizedRoles = roleCodes.map((role) => role.trim().toUpperCase())
        const isCustomerAccount = normalizedRoles.every((role) => role === "CUSTOMER")
        const isManagerAccount = normalizedRoles.some((role) => role !== "")
        if (audience === "customer" && !isCustomerAccount) {
            throw new Error("Tài khoản không phải là tài khoản khách hàng.")
        }
        if (audience === "manager" && !isManagerAccount) {
            throw new Error("Tài khoản không phải là tài khoản quản lý hay khách hàng có quyền truy cập.")
        }
    }

    const completeLogin = async (result: Awaited<ReturnType<typeof identityApi.loginAccount>>) => {
        const roleCodes = result.account.roleCodes ?? []
        validateAudience(roleCodes)
        const {sessionInstanceId} = await identityApi.getSessionInstanceId()
        const permissionCodes = [...new Set([
            ...(result.account.rolePermissionCodes ?? []),
            ...(result.account.additionalPermissionCodes ?? []),
        ])]
        onLogin({
            accountId: result.account.accountId,
            email: result.account.email,
            accessToken: result.accessToken,
            hasPassword: result.hasPassword,
            roleCodes,
            permissionCodes,
            sessionInstanceId,
            lastActivityAt: Date.now()
        })
    }

    useEffect(() => {
        const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
        if (!clientId || !googleButtonRef.current) return
        let active = true
        let pendingScript: HTMLScriptElement | null = null
        const renderButton = () => {
            const google = (window as any).google
            if (!active || !google?.accounts?.id || !googleButtonRef.current) return
            google.accounts.id.initialize({
                client_id: clientId,
                callback: async (response: { credential?: string }) => {
                    if (!response.credential) return setError("Google không trả về thông tin đăng nhập.")
                    setError(null)
                    setIsSubmitting(true)
                    try {
                        await completeLogin(await identityApi.loginWithGoogle(response.credential))
                    } catch (cause) {
                        setError(cause instanceof Error ? cause.message : "Không thể đăng nhập bằng Google.")
                    } finally {
                        setIsSubmitting(false)
                    }
                },
            })
            google.accounts.id.renderButton(googleButtonRef.current, {
                type: "standard",
                theme: "outline",
                size: "large",
                text: audience === "customer" ? "continue_with" : "signin_with",
                shape: "rectangular",
                width: Math.min(360, googleButtonRef.current.clientWidth)
            })
            setGoogleReady(true)
        }
        const existing = (window as any).google
        if (existing?.accounts?.id) renderButton()
        else {
            let script = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]')
            if (!script) {
                script = document.createElement("script")
                script.src = "https://accounts.google.com/gsi/client"
                script.async = true
                script.defer = true
                document.head.appendChild(script)
            }
            pendingScript = script
            script.addEventListener("load", renderButton)
        }
        return () => {
            active = false
            pendingScript?.removeEventListener("load", renderButton)
        }
    }, [])

    const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        setError(null)
        setIsSubmitting(true)

        try {
            if (mode === "register") {
                if (password !== confirmPassword) throw new Error("Mật khẩu xác nhận không khớp.")
                await identityApi.registerAccount(email.trim(), password)
            }
            await completeLogin(await identityApi.loginAccount(email.trim(), password))
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không thể đăng nhập. Vui lòng thử lại.")
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div
            className={`fixed inset-0 z-100 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-6 ${isClosing ? "popup-backdrop-exit" : "popup-backdrop-enter"}`}
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) close()
            }}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="login-title"
                className={`relative grid max-h-[min(92vh,52rem)] w-full max-w-5xl overflow-hidden rounded-[2rem] bg-white shadow-2xl md:grid-cols-[0.78fr_1.22fr] ${isClosing ? "popup-panel-exit" : "popup-panel-enter"}`}
            >
                <aside
                    className="relative hidden min-h-[38rem] flex-col justify-between overflow-hidden bg-[#111b2e] p-9 text-white md:flex lg:p-12">
                    <div className="absolute -right-24 -top-16 size-80 rounded-full bg-blue-500/20 blur-3xl"/>
                    <div className="absolute -bottom-28 -left-24 size-80 rounded-full bg-indigo-500/20 blur-3xl"/>
                    <div className="relative">
                        <div
                            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500 text-lg font-bold shadow-lg shadow-blue-950/30">M
                        </div>
                        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">{audience === "manager" ? "Khu vực quản lý" : "ManagerSpace"}</p>
                        <h2 className="mt-4 text-3xl font-semibold leading-tight tracking-tight">{mode === "register" ? "Bắt đầu hành trình tìm mặt bằng." : audience === "manager" ? "Không gian làm việc của ban quản lý." : "Tìm không gian phù hợp, dễ dàng hơn."}</h2>
                        <p className="mt-4 text-sm leading-7 text-slate-300">{audience === "manager" ? "Đăng nhập bằng tài khoản đã được cấp quyền để tiếp tục quản lý." : "Đăng nhập để lưu phiên tư vấn, theo dõi trao đổi và kết nối với ban quản lý."}</p>
                    </div>
                    <p className="relative text-xs text-slate-400">Mặt bằng kinh doanh · Hỗ trợ khách thuê</p>
                </aside>

                <div className="relative overflow-y-auto p-6 sm:p-9 lg:p-12">
                    <button
                        type="button"
                        onClick={close}
                        aria-label="Đóng đăng nhập"
                        className="absolute right-5 top-5 z-10 flex h-10 w-10 items-center justify-center rounded-full text-xl text-slate-400 transition duration-300 hover:bg-slate-100 hover:text-slate-700"
                    ><span className="material-symbols-outlined" aria-hidden="true">close</span>
                    </button>
                    <div className="mx-auto w-full max-w-lg">
                        <div className="mb-6 pr-10 md:pr-8">
                            <div
                                className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-lg font-bold text-white md:hidden">M
                            </div>
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">{audience === "manager" ? "Khu vực quản lý" : "Tài khoản khách hàng"}</p>
                            <h2 id="login-title"
                                className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{mode === "register" ? "Tạo tài khoản khách hàng" : audience === "manager" ? "Đăng nhập quản lý" : "Đăng nhập khách hàng"}</h2>
                            <p className="mt-2 text-sm leading-6 text-slate-500">{mode === "register" ? "Tạo tài khoản để lưu phiên tư vấn và theo dõi trao đổi." : audience === "manager" ? "Đăng nhập bằng tài khoản được cấp quyền quản lý." : "Đăng nhập bằng tài khoản khách hàng để lưu phiên tư vấn."}</p>
                        </div>

                        {audience === "customer" &&
                            <div className="mb-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1.5 text-sm" role="tablist"
                                 aria-label="Chọn đăng nhập hoặc đăng ký">
                                <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => {
                                    setMode("login");
                                    setError(null)
                                }}
                                        className={`rounded-xl px-3 py-2.5 font-semibold transition duration-300 ${mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>Đăng
                                    nhập
                                </button>
                                <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => {
                                    setMode("register");
                                    setError(null)
                                }}
                                        className={`rounded-xl px-3 py-2.5 font-semibold transition duration-300 ${mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>Đăng
                                    ký
                                </button>
                            </div>}

                        <section className="mb-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
                                 aria-label="Đăng nhập hoặc đăng ký với Google">
                            <div className="mb-3 flex items-start gap-3">
                                <span
                                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-lg font-bold text-blue-600 shadow-sm ring-1 ring-slate-200">G</span>
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-900">{audience === "customer" ? "Tiếp tục với Google" : "Đăng nhập quản lý với Google"}</h3>
                                    <p className="mt-1 text-xs leading-5 text-slate-500">{audience === "customer" ? "Đăng nhập tài khoản hiện có hoặc tạo tài khoản khách hàng mới." : "Dùng tài khoản Google đã được cấp quyền quản lý."}</p>
                                </div>
                            </div>
                            {import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
                                ? <div ref={googleButtonRef}
                                       className={`flex min-h-10 justify-center ${isSubmitting || !googleReady ? "pointer-events-none opacity-60" : ""}`}/>
                                :
                                <p className="rounded-xl bg-white px-3 py-2.5 text-center text-xs text-slate-500 ring-1 ring-slate-200">Đăng
                                    nhập Google chưa được cấu hình.</p>}
                        </section>
                        <div className="mb-4 flex items-center gap-3 text-xs text-slate-400"><span
                            className="h-px flex-1 bg-slate-200"/><span>hoặc dùng email</span><span
                            className="h-px flex-1 bg-slate-200"/></div>

                        <ProcessingForm key={mode} processing={isSubmitting} onSubmit={handleSubmit} autoComplete="on"
                                        className="ui-switch-enter space-y-4">
                            <label className="block">
                                <span className="mb-1.5 block text-sm font-medium text-slate-700">Email</span>
                                <input autoFocus required name="username" type="email" autoComplete="username"
                                       value={email} onChange={(event) => setEmail(event.target.value)}
                                       placeholder="ten@congty.vn"
                                       className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition duration-300 placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"/>
                            </label>
                            <label className="block">
                                <span className="mb-1.5 block text-sm font-medium text-slate-700">Mật khẩu</span>
                                <input required minLength={mode === "register" ? 8 : undefined} name="password"
                                       type="password" autoComplete="current-password" value={password}
                                       onChange={(event) => setPassword(event.target.value)} placeholder="Nhập mật khẩu"
                                       className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition duration-300 placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"/>
                            </label>
                            {mode === "register" && <label className="block">
                                <span
                                    className="mb-1.5 block text-sm font-medium text-slate-700">Xác nhận mật khẩu</span>
                                <input required minLength={8} name="confirmPassword" type="password"
                                       autoComplete="new-password" value={confirmPassword}
                                       onChange={(event) => setConfirmPassword(event.target.value)}
                                       placeholder="Nhập lại mật khẩu"
                                       className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition duration-300 placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"/>
                            </label>}
                            {error && <p role="alert"
                                         className="rounded-xl bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">{error}</p>}
                            <button type="submit" disabled={isSubmitting}
                                    className="w-full rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition duration-300 hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60">
                                {isSubmitting ? (mode === "register" ? "Đang tạo tài khoản..." : "Đang xác thực...") : mode === "register" ? "Tạo tài khoản" : "Đăng nhập"}
                            </button>
                        </ProcessingForm>
                        {audience === "manager" &&
                            <p className="mt-5 text-center text-xs leading-5 text-slate-400">Không có tài khoản quản lý?
                                Liên hệ quản trị viên để được cấp quyền.</p>}
                    </div>
                </div>
            </section>
        </div>
    )
}
