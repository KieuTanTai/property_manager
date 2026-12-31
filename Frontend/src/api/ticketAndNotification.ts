import {createApiHeaders} from "@/api/authHeaders"
import {apiErrorMessage, networkErrorMessage} from "@/api/apiError"
import {notifyDatabaseMutation} from "@/api/mutationObserver"
import type {
    CreateNotificationRequest,
    CreateTicketRequest,
    NotificationModel,
    TicketMediaModel,
    TicketModel,
} from "@/types/tickets"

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
    notifyDatabaseMutation(response, init, `${base}${path}`)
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
    createTicket: (body: CreateTicketRequest) =>
        request<TicketModel>("/Ticket", {method: "POST", body: JSON.stringify(body)}),
    requestCustomerContractEnd: (contractId: string, action: "Cancel" | "Terminate", message: string) =>
        request<TicketModel>("/Ticket/customer-contract-end-request", {
            method: "POST",
            body: JSON.stringify({contractId, action, message})
        }),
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
    createNotification: (body: CreateNotificationRequest) =>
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
