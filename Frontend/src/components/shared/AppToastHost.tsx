import {useEffect, useState} from "react"
import {subscribeToAppToasts, type AppToast} from "@/utils/appToast"

const DISPLAY_DURATION_MS = 7000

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

    return <aside
        key={toast.id}
        role="status"
        aria-live="polite"
        className="fixed left-1/2 top-4 z-[200] w-[min(92vw,42rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-blue-200 bg-white text-slate-700 shadow-xl toast-lifetime"
    >
        <div className="flex items-start gap-3 px-4 py-3">
            {toast.kind === "notification" && <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                <span className="material-symbols-outlined text-xl" aria-hidden="true">notifications_active</span>
            </div>}
            <div className="min-w-0 flex-1">
                {toast.title && <p className="text-sm font-bold text-slate-900">{toast.title}</p>}
                <p className={`${toast.title ? "mt-1" : ""} text-sm text-slate-700`}>{toast.content}</p>
                {toast.meta && <p className="mt-2 text-xs text-slate-500">{toast.meta}</p>}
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
            <div key={toast.id} className="toast-progress h-full w-full origin-right rounded-full" />
        </div>
    </aside>
}
