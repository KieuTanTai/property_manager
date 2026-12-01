export interface PublicHomeProps {
    onManager: () => void
}

export interface LoginModalProps {
    onClose: () => void
    onLogin: (account: {
        accountId: string;
        email: string;
        accessToken: string;
        hasPassword: boolean;
        roleCodes: string[];
        permissionCodes: string[];
        sessionInstanceId: string;
        lastActivityAt: number
    }) => void
}
