export const DATABASE_MUTATION_EVENT = "app:database-mutation"

export type DatabaseMutation = {
    method: string
    url: string
}

const mutationChannel = typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("app:database-mutations")

export function notifyDatabaseMutation(response: Response, request: RequestInit | undefined, url: string) {
    const method = (request?.method ?? "GET").toUpperCase()
    if (!response.ok || ["GET", "HEAD", "OPTIONS"].includes(method)) return

    const detail = {method, url}
    window.dispatchEvent(new CustomEvent<DatabaseMutation>(DATABASE_MUTATION_EVENT, {detail}))
    mutationChannel?.postMessage(detail)
}
