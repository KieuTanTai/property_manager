import {useEffect, useState} from "react"
import {type AppToast, subscribeToAppToasts} from "@/utils/appToast"

const DISPLAY_DURATION_MS = 7000
const notificationAppearance = {
    Violation: {
        icon: "gavel",
        border: "border-rose-200",
        iconSurface: "bg-rose-100 text-rose-700",
        title: "text-rose-900",
        content: "text-rose-800",
        meta: "text-rose-600",
    },
    Ticket: {
        icon: "description",
        border: "border-sky-200",
        iconSurface: "bg-sky-100 text-sky-700",
        title: "text-sky-900",
        content: "text-sky-800",
        meta: "text-sky-700",
    },
    ContractSigned: {
        icon: "contract",
        border: "border-emerald-200",
        iconSurface: "bg-emerald-100 text-emerald-700",
        title: "text-emerald-900",
        content: "text-emerald-800",
        meta: "text-emerald-700",
    },
    ContractCanceled: {
        icon: "contract_delete",
        border: "border-red-400",
        iconSurface: "bg-red-100 text-red-900",
        title: "text-red-950",
        content: "text-red-900",
        meta: "text-red-800",
    },
    Other: {
        icon: "notifications",
        border: "border-violet-200",
        iconSurface: "bg-violet-100 text-violet-700",
        title: "text-violet-900",
        content: "text-violet-800",
        meta: "text-violet-700",
    },
} as const

export function AppToastHost({paymentNotice}: { paymentNotice: string }) {
    const [toast, setToast] = useState<(AppToast & { id: string }) | null>(null)

    useEffect(() => subscribeToAppToasts((nextToast) => {
        setToast({...nextToast, id: nextToast.id ?? `${Date.now()}-${Math.random()}`})
    }), [])

    useEffect(() => {
        if (!paymentNotice) return
        setToast({kind: "payment", content: paymentNotice, id: `payment-${Date.now()}`})
    }, [paymentNotice])

    useEffect(() => {
        if (!toast) return
        const timer = window.setTimeout(() => setToast(null), DISPLAY_DURATION_MS)
        return () => window.clearTimeout(timer)
    }, [toast])

    if (!toast) return null
    const appearance = toast.kind === "notification"
        ? notificationAppearance[toast.notificationType ?? "Other"]
        : null

    return <aside
        key={toast.id}
        role="status"
        aria-live="polite"
        className={`fixed left-1/2 top-4 z-[200] w-[min(92vw,42rem)] -translate-x-1/2 overflow-hidden rounded-xl border ${appearance?.border ?? "border-blue-200"} bg-white shadow-xl toast-lifetime`}
    >
        <div className="flex items-start gap-3 px-4 py-3">
            {appearance && <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${appearance.iconSurface}`}>
                <span className="material-symbols-outlined text-xl" aria-hidden="true">{appearance.icon}</span>
            </div>}
            <div className="min-w-0 flex-1">
                {toast.title &&
                    <p className={`text-sm font-bold ${appearance?.title ?? "text-slate-900"}`}>{toast.title}</p>}
                <p className={`${toast.title ? "mt-1" : ""} text-sm ${appearance?.content ?? "text-slate-700"}`}>{toast.content}</p>
                {toast.meta && <p className={`mt-2 text-xs ${appearance?.meta ?? "text-slate-500"}`}>{toast.meta}</p>}
            </div>
            <button
                type="button"
                onClick={() => setToast(null)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded text-slate-500 transition hover:bg-slate-100"
                aria-label="Đóng thông báo"
            >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
        </div>
        <div className="h-1 w-full bg-slate-100">
            <div key={toast.id} className="toast-progress h-full w-full origin-left rounded-full"/>
        </div>
    </aside>
}
