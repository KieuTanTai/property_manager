export type TicketType = "Review" | "Complaint" | "Violation" | "Feedback"
export type NotificationType = "Violation" | "Ticket" | "Other" | "ContractSigned" | "ContractCanceled"
export type NotificationRecipientRole = "Admin" | "Manager" | "Inspector" | "Employee" | "Customer"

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

export type CreateTicketRequest = { accountId: string; content: string; type: TicketType }
export type CreateNotificationRequest = { senderAccountId: string; content: string; type: NotificationType }
export type TicketDraft = { accountId: string; content: string; type: TicketType }

export type RealtimeNotificationPayload = {
    notificationId?: string
    notificationContent?: string
    notificationType?: NotificationType
    notificationCreatedAt?: string
}

export type RealtimeNotification = {
    id: string
    content: string
    type: NotificationType
    createdAt: string
}

export type TicketImageViewerState = { urls: string[]; index: number }
