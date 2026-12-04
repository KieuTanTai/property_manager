import {HubConnectionBuilder, LogLevel} from "@microsoft/signalr"
import {getSessionAccessToken} from "@/api/authHeaders"
import {apiErrorMessage} from "@/api/apiError"
import type {RealtimeNotificationPayload} from "@/types/tickets"

export function subscribeToNotifications(
    onNotification: (payload: RealtimeNotificationPayload) => void,
    onError: (message: string) => void,
): () => void {
    if (!getSessionAccessToken()) return () => undefined

    let disposed = false
    const connection = new HubConnectionBuilder()
        .withUrl("/hubs/notifications", {accessTokenFactory: () => getSessionAccessToken() ?? ""})
        .withAutomaticReconnect()
        .configureLogging(LogLevel.Warning)
        .build()
    const receiveNotification = (payload: RealtimeNotificationPayload) => {
        if (!disposed) onNotification(payload)
    }
    connection.on("ReceiveNotification", receiveNotification)
    void connection.start().catch((cause: unknown) => {
        if (disposed) return
        onError(apiErrorMessage(503, cause instanceof Error ? cause.message : "",
            "Không thể kết nối thông báo thời gian thực."))
    })

    return () => {
        disposed = true
        connection.off("ReceiveNotification", receiveNotification)
        void connection.stop()
    }
}
