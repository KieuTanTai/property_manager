import {useEffect, useState} from "react"
import {DATABASE_MUTATION_EVENT} from "@/api/mutationObserver"

/** Re-runs active module data loaders after a successful API write. */
export function useDatabaseMutationVersion() {
    const [version, setVersion] = useState(0)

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

    return version
}
