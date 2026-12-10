export type AppToast = {
    id?: string
    kind: "notification" | "payment"
    notificationType?: "Violation" | "Ticket" | "Other" | "ContractSigned" | "ContractCanceled"
    title?: string
    content: string
    meta?: string
}

const APP_TOAST_EVENT = "app:toast"

export function publishAppToast(toast: AppToast) {
    window.dispatchEvent(new CustomEvent<AppToast>(APP_TOAST_EVENT, {detail: toast}))
}

export function subscribeToAppToasts(listener: (toast: AppToast) => void) {
    const handleToast = (event: Event) => listener((event as CustomEvent<AppToast>).detail)
    window.addEventListener(APP_TOAST_EVENT, handleToast)
    return () => window.removeEventListener(APP_TOAST_EVENT, handleToast)
}
