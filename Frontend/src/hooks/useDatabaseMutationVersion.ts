import {useEffect, useState} from "react"
import {DATABASE_MUTATION_EVENT} from "@/api/mutationObserver"
import {APP_SETTINGS} from "@/config/appSettings"

export function useVisibleRefreshVersion(enabled: boolean) {
    const [version, setVersion] = useState(0)

    useEffect(() => {
        if (!enabled) return
        let lastRefresh = Date.now()
        const refresh = () => {
            const now = Date.now()
            if (document.visibilityState !== "visible" || now - lastRefresh < 1000) return
            lastRefresh = now
            setVersion((current) => current + 1)
        }
        const timer = window.setInterval(refresh, APP_SETTINGS.dataRefreshIntervalMs)
        window.addEventListener("focus", refresh)
        document.addEventListener("visibilitychange", refresh)
        return () => {
            window.clearInterval(timer)
            window.removeEventListener("focus", refresh)
            document.removeEventListener("visibilitychange", refresh)
        }
    }, [enabled])

    return version
}

/** Reloads module data after local writes and optionally checks for updates from other sessions. */
export function useDatabaseMutationVersion(poll = false) {
    const [version, setVersion] = useState(0)
    const visibleRefreshVersion = useVisibleRefreshVersion(poll)

    useEffect(() => {
        const refresh = () => setVersion((current) => current + 1)
        const channel = typeof BroadcastChannel === "undefined"
            ? null
            : new BroadcastChannel("app:database-mutations")
        if (channel) channel.onmessage = refresh
        window.addEventListener(DATABASE_MUTATION_EVENT, refresh)
        return () => {
            window.removeEventListener(DATABASE_MUTATION_EVENT, refresh)
            channel?.close()
        }
    }, [])

    return version + visibleRefreshVersion
}
