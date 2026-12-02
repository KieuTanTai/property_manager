export type ManagerModule =
    | "dashboard"
    | "statistics"
    | "premises"
    | "contracts"
    | "invoices"
    | "regulations"
    | "violations"
    | "tickets"
    | "notifications"
    | "accounts"
    | "contacts"

export interface ManagerWorkspaceProps {
    accountId: string
    email: string
    roleCodes: string[]
    permissionCodes: string[]
    hasPassword: boolean
    onPasswordChanged: () => void
    onLogout: () => void
    onHome: () => void
}
