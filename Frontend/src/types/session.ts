export type UserSession = {
    accountId: string
    email: string
    accessToken: string
    hasPassword: boolean
    roleCodes: string[]
    permissionCodes: string[]
    sessionInstanceId: string
    lastActivityAt: number
}
