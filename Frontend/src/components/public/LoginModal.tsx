import React, {useEffect, useRef, useState} from "react"
import {identityApi} from "@/api/identity.ts"
import {ProcessingForm} from "../modules/shared"
import type {LoginModalProps as Props} from "./types"

export function LoginModal({onClose, onLogin}: Props) {
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [error, setError] = useState<string | null>(null)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [googleReady, setGoogleReady] = useState(false)
    const googleButtonRef = useRef<HTMLDivElement>(null)

    const completeLogin = async (result: Awaited<ReturnType<typeof identityApi.loginAccount>>) => {
        const {sessionInstanceId} = await identityApi.getSessionInstanceId()
        const roleCodes = result.account.roleCodes ?? []
        const permissionCodes = [...new Set([
            ...(result.account.rolePermissionCodes ?? []),
            ...(result.account.additionalPermissionCodes ?? []),
        ])]
        onLogin({accountId: result.account.accountId, email: result.account.email, accessToken: result.accessToken, hasPassword: result.hasPassword,
            roleCodes, permissionCodes, sessionInstanceId, lastActivityAt: Date.now()})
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
                callback: async (response: {credential?: string}) => {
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
            google.accounts.id.renderButton(googleButtonRef.current, {type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: Math.min(360, googleButtonRef.current.clientWidth)})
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
            await completeLogin(await identityApi.loginAccount(email.trim(), password))
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không thể đăng nhập. Vui lòng thử lại.")
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div
            className="fixed inset-0 z-100 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose()
            }}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="login-title"
                className="relative w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl sm:p-9"
            >
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Đóng đăng nhập"
                    className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full text-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                    ×
                </button>
                <div className="mb-7">
                    <div
                        className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-lg font-bold text-white">M
                    </div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">ManagerSpace</p>
                    <h2 id="login-title" className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">Đăng nhập
                        tài khoản</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-500">Đăng nhập bằng email và mật khẩu hoặc tài khoản Google đã xác minh.</p>
                </div>

                <ProcessingForm processing={isSubmitting} onSubmit={handleSubmit} autoComplete="on"
                                className="space-y-4">
                    <div className="space-y-4">
                        <label className="block">
                            <span className="mb-1.5 block text-sm font-medium text-slate-700">Email</span>
                            <input
                                autoFocus
                                required
                                name="username"
                                type="email"
                                autoComplete="username"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                placeholder="ten@congty.vn"
                                className="w-full rounded-xl border px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                            />
                        </label>
                        <label className="block">
                            <span className="mb-1.5 block text-sm font-medium text-slate-700">Mật khẩu</span>
                            <input
                                required
                                name="password"
                                type="password"
                                autoComplete="current-password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="Nhập mật khẩu"
                                className="w-full rounded-xl border px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                            />
                        </label>
                        {error && <p role="alert"
                                     className="rounded-xl bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">{error}</p>}
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
                        >
                            {isSubmitting ? "Đang xác thực..." : "Đăng nhập"}
                        </button>
                        <div className="relative py-1 text-center text-xs text-slate-400"><span className="bg-white px-2">hoặc</span><span className="absolute left-0 right-0 top-1/2 -z-10 border-t border-slate-200" /></div>
                        {import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ? <div ref={googleButtonRef} className={`flex min-h-10 justify-center ${isSubmitting || !googleReady ? "pointer-events-none opacity-60" : ""}`} /> : <p className="text-center text-xs text-slate-400">Đăng nhập Google chưa được cấu hình.</p>}
                    </div>
                </ProcessingForm>
                <p className="mt-5 text-center text-xs leading-5 text-slate-400">Lần đăng nhập Google đầu tiên sẽ tạo tài khoản với quyền cơ bản nếu email chưa có trong hệ thống.</p>
            </section>
        </div>
    )
}
