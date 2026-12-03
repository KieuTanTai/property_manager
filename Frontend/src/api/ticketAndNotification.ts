import {createApiHeaders} from "@/api/authHeaders"
import {apiErrorMessage, networkErrorMessage} from "@/api/apiError"

export type TicketType = "Review" | "Complaint" | "Violation" | "Feedback"
export type NotificationType = "Violation" | "Ticket" | "Other"

export type TicketMediaModel = {
    ticketMediaId: number
    ticketMediaTicketId: string
    ticketMediaImageUrl: string
}

export type TicketModel = {
    ticketId: string
    ticketAccountId: string
    ticketContent: string
    ticketType: TicketType
    ticketIsResolved: boolean
    ticketCreatedAt: string
    ticketUpdatedAt: string
    ticketMedias: TicketMediaModel[]
}

export type NotificationRecipientModel = {
    notificationId: string
    accountId: string
}

export type NotificationModel = {
    notificationId: string
    notificationSenderAccountId: string
    notificationType: NotificationType
    notificationContent: string
    notificationIsRead: boolean
    notificationCreatedAt: string
    notificationUpdatedAt: string
    notificationRecipients: NotificationRecipientModel[]
}

const base = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "")

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let response: Response
    try {
        response = await fetch(`${base}${path}`, {
            ...init,
            headers: createApiHeaders({...(init?.body ? {"Content-Type": "application/json"} : {}), ...init?.headers}),
        })
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") throw error
        throw new Error(networkErrorMessage("Ticket and notification API"))
    }
    if (!response.ok) throw new Error(apiErrorMessage(response.status, await response.text(), "Ticket request failed."))
    if (response.status === 204) return undefined as T
    return await response.json() as Promise<T>
}

export const ticketApi = {
    tickets: (signal?: AbortSignal) => request<TicketModel[]>("/Ticket", {signal}),
    addTicketMedias: (ticketId: string, imageUrls: string[]) =>
        request<number>("/TicketMedia/batch", {
            method: "POST",
            body: JSON.stringify(imageUrls.map((imageUrl) => ({ticketId, imageUrl}))),
        }),
    ticketMedias: (ticketId: string) => request<TicketMediaModel[]>(`/TicketMedia/by-ticket/${ticketId}`),
    notifications: () => request<NotificationModel[]>("/notifications"),
    notificationsByRecipient: (accountId: string) =>
        request<NotificationModel[]>(`/notifications/by-recipient/${encodeURIComponent(accountId)}`),
    createTicket: (body: { accountId: string; content: string; type: TicketType }) =>
        request<TicketModel>("/Ticket", {method: "POST", body: JSON.stringify(body)}),
    updateTicket: (ticket: TicketModel, isResolved: boolean) =>
        request<TicketModel>("/Ticket", {
            method: "PUT",
            body: JSON.stringify({
                ticketId: ticket.ticketId,
                accountId: ticket.ticketAccountId,
                content: ticket.ticketContent,
                type: ticket.ticketType,
                isResolved,
            }),
        }),
    createNotification: (body: { senderAccountId: string; content: string; type: NotificationType }) =>
        request<NotificationModel>("/notifications", {method: "POST", body: JSON.stringify(body)}),
    addRecipient: (notificationId: string, accountId: string) =>
        request<number>("/notification-recipients", {
            method: "POST",
            body: JSON.stringify({notificationId, accountId}),
        }),
    addRecipients: (notificationId: string, accountIds: string[]) =>
        request<number>("/notification-recipients/batch", {
            method: "POST",
            body: JSON.stringify(accountIds.map((accountId) => ({notificationId, accountId}))),
        }),
    updateNotification: (notification: NotificationModel, isRead: boolean) =>
        request<NotificationModel>("/notifications", {
            method: "PUT",
            body: JSON.stringify({
                notificationId: notification.notificationId,
                senderAccountId: notification.notificationSenderAccountId,
                type: notification.notificationType,
                content: notification.notificationContent,
                isRead,
            }),
        }),
}
