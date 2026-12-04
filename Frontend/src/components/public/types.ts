export interface PublicHomeProps {
    onManager: () => void
    onCustomerLogin: () => void
    onCustomerRegister: () => void
    onPremisesLoaded: (premises: import("@/types/premise").PublicPremise[] | null) => void
    session: import("@/types/session").UserSession | null
    onLogout: () => void
    onPasswordChanged: () => void
}

export interface LoginModalProps {
    onClose: () => void
    audience: "customer" | "manager"
    initialMode: "login" | "register"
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
