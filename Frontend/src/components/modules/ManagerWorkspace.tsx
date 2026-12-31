import {type SubmitEvent, useEffect, useState} from "react"
import {identityApi} from "@/api/identity"
import type {PermissionModel, RoleModel, UserProfileDraft, UserProfileModel} from "@/types/identity"
import {dateLabel} from "@/scripts/identity"
import {formatDate, toDateInput} from "@/scripts/format"
import {compressImageToDataUrl} from "@/utils/compressImage"
import type {ManagerModule as Module, ManagerWorkspaceProps as Props} from "../../types/manager"
import {AccountsModule} from "./AccountsModule"
import {ContractsModule} from "./ContractsModule"
import {ContactsModule} from "./ContactsModule"
import {Dashboard} from "./Dashboard"
import {InvoicesModule} from "./InvoicesModule"
import {PremisesModule} from "./PremisesModule"
import {RegulationsModule} from "./RegulationsModule"
import {StatisticsModule} from "./StatisticsModule"
import {TicketsModule} from "./TicketsModule"
import {ViolationsModule} from "./ViolationsModule"
import {DateInput, Modal} from "./shared"
import {hasAnyPermissionForRole, hasPermission, hasRole, PERMISSIONS} from "@/utils/authorization"
import {
    isVietnamesePhoneNumberValid,
    VIETNAMESE_PHONE_NUMBER_ERROR,
    VIETNAMESE_PHONE_NUMBER_PATTERN
} from "@/utils/phoneValidation"

const NAV: {
    id: Module;
    label: string;
    icon: string;
    canView: (permissions: string[], roles: string[], management: boolean) => boolean
}[] = [
    {id: "dashboard", label: "Tổng quan", icon: "dashboard", canView: (_permissions, _roles, management) => management},
    {
        id: "statistics",
        label: "Thống kê",
        icon: "monitoring",
        canView: (_permissions, _roles, management) => management
    },
    {
        id: "accounts",
        label: "Tài khoản",
        icon: "group",
        canView: (permissions, roles) => hasPermission(permissions, PERMISSIONS.identityReadList, roles)
    },
    {
        id: "contracts",
        label: "Hợp đồng",
        icon: "description",
        canView: (permissions, roles) => hasAnyPermissionForRole(permissions, roles, PERMISSIONS.contractReadList, PERMISSIONS.contractReadOwn)
    },
    {
        id: "invoices",
        label: "Hóa đơn",
        icon: "receipt_long",
        canView: (permissions, roles) => hasAnyPermissionForRole(permissions, roles, PERMISSIONS.invoiceReadList, PERMISSIONS.invoiceReadOwn)
    },
    {
        id: "regulations",
        label: "Quy định",
        icon: "gavel",
        canView: (_permissions, roles) => roles.length > 0
    },
    {
        id: "violations",
        label: "Vi phạm",
        icon: "warning",
        canView: (permissions, roles) => hasAnyPermissionForRole(permissions, roles, PERMISSIONS.contractViolationRead, PERMISSIONS.contractViolationReadOwn)
    },
    {
        id: "tickets",
        label: "Yêu cầu",
        icon: "confirmation_number",
        canView: (permissions, roles) => roles.length > 0 || hasAnyPermissionForRole(permissions, roles, PERMISSIONS.ticketReadList, PERMISSIONS.ticketReadOwn, PERMISSIONS.ticketViolationCreate)
    },
    {
        id: "notifications",
        label: "Thông báo",
        icon: "notifications",
        canView: (permissions, roles, management) =>
            hasPermission(permissions, PERMISSIONS.notificationReadOwn, roles) || management
    },
    {
        id: "premises",
        label: "Mặt bằng",
        icon: "storefront",
        canView: (permissions, roles) => hasAnyPermissionForRole(permissions, roles, PERMISSIONS.premiseReadList, PERMISSIONS.premiseReadOwnRented, PERMISSIONS.premiseStatusUpdate, PERMISSIONS.premiseWhitelistRead, PERMISSIONS.premiseCreate, PERMISSIONS.premiseUpdate)
    },
    {
        id: "contacts",
        label: "Thông tin liên hệ",
        icon: "contact_phone",
        canView: (_permissions, _roles, management) => management
    },
]

const getInitialModule = (): Module =>
    new URLSearchParams(window.location.search).get("module") === "invoices"
        ? "invoices"
        : "dashboard"

type WorkspaceTheme = "light" | "dim" | "dark"
const WORKSPACE_THEME_KEY = "managerspace.workspace-theme"
const workspaceThemes: { id: WorkspaceTheme; label: string; icon: string }[] = [
    {id: "light", label: "Sáng", icon: "light_mode"},
    {id: "dim", label: "Dịu", icon: "contrast"},
    {id: "dark", label: "Tối", icon: "dark_mode"},
]

export function ManagerWorkspace({
                                     accountId,
                                     email,
                                     roleCodes,
                                     permissionCodes,
                                     hasPassword,
                                     onPasswordChanged,
                                     onLogout,
                                     onHome
                                 }: Props) {
    const [active, setActive] = useState<Module>(getInitialModule)
    const [workspaceTheme, setWorkspaceTheme] = useState<WorkspaceTheme>(() => {
        const saved = localStorage.getItem(WORKSPACE_THEME_KEY)
        return saved === "dim" || saved === "dark" ? saved : "light"
    })
    const [isAccountDetailsOpen, setIsAccountDetailsOpen] = useState(false)
    const [profile, setProfile] = useState<UserProfileModel | null>(null)
    const [roles, setRoles] = useState<RoleModel[]>([])
    const [permissions, setPermissions] = useState<PermissionModel[]>([])
    const [profileLoading, setProfileLoading] = useState(false)
    const [profileError, setProfileError] = useState<string | null>(null)
    const [isEditingOwnProfile, setIsEditingOwnProfile] = useState(false)
    const [ownProfileDraft, setOwnProfileDraft] = useState<UserProfileDraft>({
        firstName: "",
        lastName: "",
        dateOfBirth: "",
        gender: "Unspecified",
        phoneNumber: "",
        address: "",
        avatarUrl: ""
    })
    const [ownProfileImage, setOwnProfileImage] = useState<File | null>(null)
    const [ownProfileSaving, setOwnProfileSaving] = useState(false)
    const [ownProfileNotice, setOwnProfileNotice] = useState<string | null>(null)
    const [identityCodeDraft, setIdentityCodeDraft] = useState("")
    const [passwordDraft, setPasswordDraft] = useState({oldPassword: "", newPassword: "", confirmPassword: ""})
    const [passwordSaving, setPasswordSaving] = useState(false)
    const [passwordNotice, setPasswordNotice] = useState<string | null>(null)
    const [passwordError, setPasswordError] = useState<string | null>(null)
    const [isChangingOwnPassword, setIsChangingOwnPassword] = useState(false)
    const isManagementRole = hasRole(roleCodes, "ADMIN", "MANAGER")
    const can = (permission: string) => hasPermission(permissionCodes, permission, roleCodes)
    const canAny = (...permissions: string[]) => hasAnyPermissionForRole(permissionCodes, roleCodes, ...permissions)
    const hasRegulationPermissions = hasAnyPermissionForRole(
        permissionCodes,
        [],
        PERMISSIONS.contractRegulationCreate,
        PERMISSIONS.contractRegulationUpdate
    )
    // Placeholder until regulation permissions are provisioned in the database: manager/admin
    // can manage regulations; every other role remains read-only.
    const canManageRegulations = hasRole(roleCodes, "MANAGER", "ADMIN")
    const canCreateRegulations = hasRegulationPermissions
        ? hasPermission(permissionCodes, PERMISSIONS.contractRegulationCreate)
        : canManageRegulations
    const canUpdateRegulations = hasRegulationPermissions
        ? hasPermission(permissionCodes, PERMISSIONS.contractRegulationUpdate)
        : canManageRegulations
    const canRevokeRegulations = hasRegulationPermissions
        ? hasPermission(permissionCodes, PERMISSIONS.contractRegulationRevoke)
        : canManageRegulations
    const nav = NAV.filter((item) => item.canView(permissionCodes, roleCodes, isManagementRole))
    const currentActive = nav.some((item) => item.id === active) ? active : nav[0]?.id
    const canReadAllTickets = can(PERMISSIONS.ticketReadList)
    const canReadOwnTickets = can(PERMISSIONS.ticketReadOwn)
    const hasExplicitNotificationReadOwn = hasPermission(permissionCodes, PERMISSIONS.notificationReadOwn)
    const canViewOwnContracts = can(PERMISSIONS.contractReadOwn)
    const canViewOwnViolations = can(PERMISSIONS.contractViolationReadOwn)
    const accountInitial = email.charAt(0).toUpperCase()

    useEffect(() => {
        localStorage.setItem(WORKSPACE_THEME_KEY, workspaceTheme)
    }, [workspaceTheme])

    useEffect(() => {
        const url = new URL(window.location.href)
        if (!url.searchParams.has("module") && !url.searchParams.has("invoiceTab")) return
        url.searchParams.delete("module")
        url.searchParams.delete("invoiceTab")
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`)
    }, [])

    useEffect(() => {
        let active = true
        void identityApi.getProfileByAccountId(accountId).then((value) => {
            if (active) setProfile(value)
        }).catch(() => {
        })
        return () => {
            active = false
        }
    }, [accountId])

    useEffect(() => {
        if (!isAccountDetailsOpen) return

        let isCurrent = true
        setProfileLoading(true)
        setRoles([])
        setPermissions([])
        setProfileError(null)
        setOwnProfileNotice(null)
        void Promise.allSettled([
            identityApi.getProfileByAccountId(accountId),
            identityApi.getAllRolesWithPermissions(),
            identityApi.getAllPermissions(),
        ]).then(([profileResult, roleResult, permissionResult]) => {
            if (!isCurrent) return
            if (profileResult.status === "fulfilled") {
                setProfile(profileResult.value)
            } else if (!/profile was not found/i.test(profileResult.reason instanceof Error
                ? profileResult.reason.message
                : "")) {
                setProfileError(profileResult.reason instanceof Error
                    ? profileResult.reason.message
                    : "Không thể tải hồ sơ người dùng.")
            }
            if (roleResult.status === "fulfilled") {
                setRoles(roleResult.value)
            } else {
                setProfileError((current) => current ?? (roleResult.reason instanceof Error
                    ? roleResult.reason.message
                    : "Không thể tải vai trò tài khoản."))
            }
            if (permissionResult.status === "fulfilled") {
                setPermissions(permissionResult.value)
            } else {
                setProfileError((current) => current ?? (permissionResult.reason instanceof Error
                    ? permissionResult.reason.message
                    : "Không thể tải quyền tài khoản."))
            }
        }).finally(() => {
            if (isCurrent) setProfileLoading(false)
        })
        return () => {
            isCurrent = false
        }
    }, [accountId, isAccountDetailsOpen])

    const beginOwnProfileEdit = () => {
        if (!profile) return
        setOwnProfileDraft({
            firstName: profile.userProfileFirstName ?? "",
            lastName: profile.userProfileLastName ?? "",
            dateOfBirth: profile.userProfileDateOfBirth ? toDateInput(profile.userProfileDateOfBirth) : "",
            gender: profile.userProfileGender ?? "Unspecified",
            phoneNumber: profile.userProfilePhoneNumber ?? "",
            address: profile.userProfileAddress ?? "",
            avatarUrl: profile.userProfileAvatarUrl ?? "",
        })
        setOwnProfileImage(null)
        setOwnProfileNotice(null)
        setIsEditingOwnProfile(true)
    }

    const saveOwnProfile = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!profile) return
        if (ownProfileDraft.phoneNumber.trim() && !isVietnamesePhoneNumberValid(ownProfileDraft.phoneNumber)) {
            setProfileError(VIETNAMESE_PHONE_NUMBER_ERROR)
            return
        }
        setOwnProfileSaving(true)
        setOwnProfileNotice(null)
        setProfileError(null)
        try {
            const avatarUrl = ownProfileImage
                ? await compressImageToDataUrl(ownProfileImage, "avatar")
                : ownProfileDraft.avatarUrl.trim() || null
            const updated = await identityApi.updateProfile({
                ...profile,
                userProfileFirstName: ownProfileDraft.firstName.trim() || null,
                userProfileLastName: ownProfileDraft.lastName.trim() || null,
                userProfileDateOfBirth: ownProfileDraft.dateOfBirth
                    ? new Date(`${ownProfileDraft.dateOfBirth}T00:00:00`).toISOString()
                    : null,
                userProfileGender: ownProfileDraft.gender,
                userProfilePhoneNumber: ownProfileDraft.phoneNumber.trim() || null,
                userProfileAddress: ownProfileDraft.address.trim() || null,
                userProfileAvatarUrl: avatarUrl,
            })
            setProfile(updated)
            setIsEditingOwnProfile(false)
            setOwnProfileNotice("Đã cập nhật hồ sơ.")
        } catch (cause) {
            setProfileError(cause instanceof Error ? cause.message : "Không cập nhật được hồ sơ.")
        } finally {
            setOwnProfileSaving(false)
        }
    }

    const createOwnProfile = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!/^\d{12}$/.test(identityCodeDraft)) return
        setOwnProfileSaving(true)
        setProfileError(null)
        setOwnProfileNotice(null)
        try {
            const created = await identityApi.createProfile(accountId, identityCodeDraft)
            setProfile(created)
            setIdentityCodeDraft("")
            setOwnProfileNotice("Đã tạo hồ sơ. Bạn có thể bổ sung thông tin hồ sơ ngay bây giờ.")
        } catch (cause) {
            setProfileError(cause instanceof Error ? cause.message : "Không tạo được hồ sơ.")
        } finally {
            setOwnProfileSaving(false)
        }
    }

    const changeOwnPassword = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        setPasswordError(null)
        setPasswordNotice(null)
        if (passwordDraft.newPassword !== passwordDraft.confirmPassword) {
            setPasswordError("Mật khẩu mới và xác nhận không khớp.")
            return
        }
        if (hasPassword && !passwordDraft.oldPassword.trim()) {
            setPasswordError("Vui lòng nhập mật khẩu hiện tại.")
            return
        }
        setPasswordSaving(true)
        try {
            await identityApi.changePassword(email, passwordDraft.oldPassword || null, passwordDraft.newPassword)
            setPasswordDraft({oldPassword: "", newPassword: "", confirmPassword: ""})
            onPasswordChanged()
            setPasswordNotice("Đã cập nhật mật khẩu.")
            setIsChangingOwnPassword(false)
        } catch (cause) {
            setPasswordError(cause instanceof Error ? cause.message : "Không cập nhật được mật khẩu.")
        } finally {
            setPasswordSaving(false)
        }
    }

    const effectiveRoles = roles.filter((role) =>
        roleCodes.some((code) => code.toUpperCase() === role.roleCode.toUpperCase()))
    const effectivePermissions = permissions.filter((permission) =>
        permissionCodes.some((code) => code.toUpperCase() === permission.permissionCode.toUpperCase()))

    return (
        <div className="manager-workspace flex h-dvh overflow-hidden" data-theme={workspaceTheme}
             style={{fontFamily: "Open Sans, sans-serif"}}>
            <aside className="manager-sidebar sticky top-0 flex h-dvh w-64 shrink-0 flex-col">
                <div className="border-b px-5 py-5" style={{borderColor: "rgba(255,255,255,0.06)"}}>
                    <div className="flex items-center gap-2.5">
                        <div
                            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 to-sky-400 text-white shadow-lg shadow-teal-900/20"
                            style={{fontFamily: "Open Sans, sans-serif"}}><span className="material-symbols-outlined"
                                                                                aria-hidden="true">apartment</span>
                        </div>
                        <div>
                            <div className="text-sm font-semibold leading-tight text-white"
                                 style={{fontFamily: "Open Sans, sans-serif"}}>ManagerSpace
                            </div>
                            <div className="text-xs" style={{color: "rgba(255,255,255,0.35)"}}>Quản lý mặt bằng</div>
                        </div>
                    </div>
                </div>

                <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
                    <div className="space-y-0.5">
                        {nav.map((item) => (
                            <button
                                key={item.id}
                                onClick={() => setActive(item.id)}
                                className={`manager-nav-item flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all ${currentActive === item.id ? "is-active" : ""}`}
                                style={{color: currentActive === item.id ? "#fff" : "rgba(255,255,255,0.55)"}}
                            >
                                <span className="material-symbols-outlined w-4 text-center text-[18px] leading-none"
                                      aria-hidden="true">{item.icon}</span>
                                <span style={{fontFamily: "Open Sans, sans-serif"}}>{item.label}</span>
                            </button>
                        ))}
                    </div>
                </nav>

                <div className="border-t px-3 py-4" style={{borderColor: "rgba(255,255,255,0.06)"}}>
                    <div className="flex items-center gap-3 px-2">
                        <button type="button" onClick={() => {
                            setIsChangingOwnPassword(false)
                            setPasswordDraft({oldPassword: "", newPassword: "", confirmPassword: ""})
                            setPasswordError(null)
                            setIsAccountDetailsOpen(true)
                        }}
                                aria-label="Xem tài khoản của tôi"
                                title="Tài khoản của tôi"
                                className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-linear-to-br from-blue-400 to-violet-500 text-xs font-bold text-white ring-offset-2 transition hover:ring-2 hover:ring-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400">{profile?.userProfileAvatarUrl ?
                            <img src={profile.userProfileAvatarUrl} alt="" onError={(event) => {
                                event.currentTarget.onerror = null;
                                event.currentTarget.src = "/assets/avatar-placeholder.svg"
                            }} className="h-full w-full rounded-full object-cover"/> : accountInitial}</button>
                        <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-white">{email}</div>
                            <div className="truncate text-xs"
                                 style={{color: "rgba(255,255,255,0.35)"}}>{roleCodes.join(", ") || "Tài khoản"}</div>
                        </div>
                        <button onClick={onLogout}
                                className="rounded-lg px-2 py-1.5 text-xs text-slate-400 transition hover:bg-white/10 hover:text-white"
                                title="Đăng xuất">Thoát
                        </button>
                    </div>
                </div>
            </aside>

            <main className="manager-main flex h-dvh min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <header className="manager-topbar flex shrink-0 items-center justify-between px-6 py-3 lg:px-9">
                    <div className="flex items-center gap-3 text-sm font-semibold">
                        <span className="material-symbols-outlined text-teal-600"
                              aria-hidden="true">{nav.find((item) => item.id === currentActive)?.icon}</span>
                        {nav.find((item) => item.id === currentActive)?.label}
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="manager-theme-switch flex items-center rounded-xl p-1" role="group"
                             aria-label="Chế độ hiển thị">
                            {workspaceThemes.map((theme) => <button key={theme.id} type="button"
                                                                    aria-label={`Chế độ ${theme.label.toLowerCase()}`}
                                                                    aria-pressed={workspaceTheme === theme.id}
                                                                    title={theme.label}
                                                                    onClick={() => setWorkspaceTheme(theme.id)}
                                                                    className={`manager-theme-option flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition ${workspaceTheme === theme.id ? "is-active" : ""}`}>
                                <span className="material-symbols-outlined text-[17px]"
                                      aria-hidden="true">{theme.icon}</span><span
                                className="hidden sm:inline">{theme.label}</span>
                            </button>)}
                        </div>
                        <button type="button" onClick={onHome}
                                className="manager-home-button rounded-xl px-3.5 py-2 text-xs font-semibold">Về
                            trang chủ
                        </button>
                        <div className="text-xs text-gray-400"
                             style={{fontFamily: "Open Sans, sans-serif"}}>{formatDate(new Date())}</div>
                        <div className="h-2 w-2 rounded-full bg-emerald-400" title="Hệ thống hoạt động bình thường"/>
                    </div>
                </header>
                <div className="manager-content min-h-0 flex-1 overflow-y-auto p-5 lg:p-8">
                    {currentActive === "dashboard" && <Dashboard/>}
                    {currentActive === "statistics" && <StatisticsModule/>}
                    {currentActive === "premises" &&
                        <PremisesModule roleCodes={roleCodes} permissionCodes={permissionCodes} accountId={accountId}/>}
                    {currentActive === "contracts" &&
                        <ContractsModule accountId={accountId} readOnly={!can(PERMISSIONS.contractUpdate)}
                                         canCreate={can(PERMISSIONS.contractCreate)}
                                         canUpdate={can(PERMISSIONS.contractUpdate)}
                                         ownOnly={canViewOwnContracts && !can(PERMISSIONS.contractReadList)}
                                         canRequestCustomerEnd={roleCodes.some((role) => role.toLowerCase() === "customer")}
                                         canSignPendingContract={can(PERMISSIONS.contractSign)}
                                         canCancelPendingContract={can(PERMISSIONS.contractCancel)}/>}
                    {currentActive === "invoices" &&
                        <InvoicesModule roleCodes={roleCodes} permissionCodes={permissionCodes} accountId={accountId}
                                        ownOnly={can(PERMISSIONS.invoiceReadOwn) && !can(PERMISSIONS.invoiceReadList)}/>}
                    {currentActive === "regulations" && <RegulationsModule
                        canCreate={canCreateRegulations}
                        canUpdate={canUpdateRegulations}
                        canRevoke={canRevokeRegulations}/>}
                    {currentActive === "violations" &&
                        <ViolationsModule accountId={accountId} readOnly={!can("CONTRACT_VIOLATION_UPDATE")}
                                          ownOnly={canViewOwnViolations && !can(PERMISSIONS.contractViolationRead)}/>}
                    {currentActive === "tickets" && <TicketsModule accountId={accountId} roleCodes={roleCodes}
                                                                   ownOnly={!canReadAllTickets}
                                                                   canCreateViolation={can(PERMISSIONS.ticketViolationCreate)}
                                                                   canHandleContractRequests={can(PERMISSIONS.ticketContractRequestHandle)}
                                                                   canReadOwn={canReadOwnTickets}/>}
                    {currentActive === "notifications" &&
                        <TicketsModule key={`notifications-${accountId}`} accountId={accountId} customerMode
                                       ownOnly={!isManagementRole}
                                       notificationsAll={isManagementRole && !hasExplicitNotificationReadOwn}
                                       roleCodes={roleCodes}
                                       canReadOwn={canReadOwnTickets}/>}
                    {currentActive === "accounts" &&
                        <AccountsModule currentAccountId={accountId} roleCodes={roleCodes}
                                        permissionCodes={permissionCodes}/>}
                    {currentActive === "contacts" && <ContactsModule/>}
                </div>
            </main>
            {isAccountDetailsOpen &&
                <Modal title="Tài khoản của tôi" onClose={() => {
                    setIsAccountDetailsOpen(false)
                    setIsChangingOwnPassword(false)
                }} wide>
                    <div className="grid gap-4 xl:grid-cols-2">
                        <section className="rounded-lg border border-slate-100 p-4">
                            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Thông tin
                                tài khoản</h2>
                            <dl className="space-y-3 text-sm">
                                <div>
                                    <dt className="text-xs text-slate-500">Account ID</dt>
                                    <dd className="mt-1 break-all font-mono text-xs text-slate-800">{accountId}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-slate-500">Email</dt>
                                    <dd className="mt-1 font-medium text-slate-900">{email}</dd>
                                </div>
                            </dl>
                        </section>
                        <section className="rounded-lg border border-slate-100 p-4">
                            <div className="mb-3 flex items-center justify-between gap-3">
                                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hồ sơ người
                                    dùng</h2>
                                {profile && !isEditingOwnProfile && <button type="button" onClick={beginOwnProfileEdit}
                                                                            className="rounded-lg border border-teal-200 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50">Chỉnh
                                    sửa</button>}
                            </div>
                            {profileError && <p role="alert"
                                                className="mb-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{profileError}</p>}
                            {ownProfileNotice && <p role="status"
                                                    className="mb-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{ownProfileNotice}</p>}
                            {profileLoading ? <p role="status" className="text-sm text-slate-500">Đang tải hồ sơ...</p>
                                : profile ? isEditingOwnProfile ? <form onSubmit={saveOwnProfile} className="space-y-3">
                                    <p className="text-xs text-slate-500">Mã hồ sơ không thể thay đổi. Các thông tin
                                        khác là của tài khoản hiện tại.</p>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <label className="text-xs text-slate-600">Mã hồ sơ<input
                                            value={profile.userProfileId} readOnly
                                            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"/></label>
                                        <label className="text-xs text-slate-600">Giới tính<select
                                            value={ownProfileDraft.gender}
                                            onChange={(event) => setOwnProfileDraft((draft) => ({
                                                ...draft,
                                                gender: event.target.value as UserProfileDraft["gender"]
                                            }))}
                                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                                            <option value="Unspecified">Chưa xác định</option>
                                            <option value="Male">Nam</option>
                                            <option value="Female">Nữ</option>
                                        </select></label>
                                        <label className="text-xs text-slate-600">Họ<input maxLength={30}
                                                                                           value={ownProfileDraft.lastName}
                                                                                           onChange={(event) => setOwnProfileDraft((draft) => ({
                                                                                               ...draft,
                                                                                               lastName: event.target.value
                                                                                           }))}
                                                                                           className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>
                                        <label className="text-xs text-slate-600">Tên<input maxLength={30}
                                                                                            value={ownProfileDraft.firstName}
                                                                                            onChange={(event) => setOwnProfileDraft((draft) => ({
                                                                                                ...draft,
                                                                                                firstName: event.target.value
                                                                                            }))}
                                                                                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>
                                        <label className="text-xs text-slate-600">Ngày sinh<DateInput
                                            value={ownProfileDraft.dateOfBirth}
                                            onChange={(value) => setOwnProfileDraft((draft) => ({
                                                ...draft,
                                                dateOfBirth: value
                                            }))}
                                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>
                                        <label className="text-xs text-slate-600">Điện thoại<input type="tel"
                                                                                                   inputMode="numeric"
                                                                                                   maxLength={10}
                                                                                                   pattern={VIETNAMESE_PHONE_NUMBER_PATTERN}
                                                                                                   value={ownProfileDraft.phoneNumber}
                                                                                                   onChange={(event) => setOwnProfileDraft((draft) => ({
                                                                                                       ...draft,
                                                                                                       phoneNumber: event.target.value
                                                                                                   }))}
                                                                                                   className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/>
                                            {ownProfileDraft.phoneNumber && !isVietnamesePhoneNumberValid(ownProfileDraft.phoneNumber) &&
                                                <span
                                                    className="mt-1 block text-xs text-rose-600">{VIETNAMESE_PHONE_NUMBER_ERROR}</span>}
                                        </label>
                                        <label className="text-xs text-slate-600 sm:col-span-2">Địa chỉ<input
                                            maxLength={255} value={ownProfileDraft.address}
                                            onChange={(event) => setOwnProfileDraft((draft) => ({
                                                ...draft,
                                                address: event.target.value
                                            }))}
                                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>
                                        <label className="text-xs text-slate-600 sm:col-span-2">Ảnh đại diện<input
                                            type="file" accept="image/*"
                                            onChange={(event) => setOwnProfileImage(event.target.files?.[0] ?? null)}
                                            className="mt-1 block w-full text-sm"/></label>
                                    </div>
                                    <div className="flex justify-end gap-2">
                                        <button type="button" disabled={ownProfileSaving}
                                                onClick={() => setIsEditingOwnProfile(false)}
                                                className="rounded-lg border border-slate-200 px-3 py-2 text-sm">Hủy
                                        </button>
                                        <button disabled={ownProfileSaving}
                                                className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{ownProfileSaving ? "Đang lưu..." : "Lưu hồ sơ"}</button>
                                    </div>
                                </form> : <div className="grid gap-4 sm:grid-cols-[7rem_minmax(0,1fr)]">
                                    <img src={profile.userProfileAvatarUrl || "/assets/avatar-placeholder.svg"}
                                         onError={(event) => {
                                             event.currentTarget.onerror = null
                                             event.currentTarget.src = "/assets/avatar-placeholder.svg"
                                         }}
                                         alt="Ảnh đại diện"
                                         className="h-24 w-24 rounded-full border border-slate-200 object-cover"/>
                                    <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-2 text-sm">
                                        <dt className="text-slate-500">Mã hồ sơ</dt>
                                        <dd className="break-all">{profile.userProfileId}</dd>
                                        <dt className="text-slate-500">Họ tên</dt>
                                        <dd>{[profile.userProfileLastName, profile.userProfileFirstName].map((part) => part?.trim()).filter(Boolean).join(" ") || "—"}</dd>
                                        <dt className="text-slate-500">Ngày sinh</dt>
                                        <dd>{profile.userProfileDateOfBirth ? dateLabel(profile.userProfileDateOfBirth) : "—"}</dd>
                                        <dt className="text-slate-500">Giới tính</dt>
                                        <dd>{profile.userProfileGender === "Male" ? "Nam" : profile.userProfileGender === "Female" ? "Nữ" : "Chưa xác định"}</dd>
                                        <dt className="text-slate-500">Điện thoại</dt>
                                        <dd>{profile.userProfilePhoneNumber || "—"}</dd>
                                        <dt className="text-slate-500">Địa chỉ</dt>
                                        <dd className="wrap-break-word">{profile.userProfileAddress || "—"}</dd>
                                    </dl>
                                </div> : <form onSubmit={createOwnProfile} className="space-y-3">
                                    <p className="text-sm text-slate-500">Tài khoản chưa có hồ sơ. Nhập mã định danh để
                                        tạo hồ sơ cá nhân.</p>
                                    <label className="block text-xs text-slate-600">Mã định danh 12 chữ số<input
                                        required inputMode="numeric" pattern="[0-9]{12}" maxLength={12} minLength={12}
                                        value={identityCodeDraft}
                                        onChange={(event) => setIdentityCodeDraft(event.target.value.replace(/\D/g, "").slice(0, 12))}
                                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>
                                    <button disabled={ownProfileSaving || !/^\d{12}$/.test(identityCodeDraft)}
                                            className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{ownProfileSaving ? "Đang tạo..." : "Tạo hồ sơ"}</button>
                                </form>}
                        </section>
                        <section className="rounded-lg border border-slate-100 p-4">
                            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Vai
                                trò</h2>
                            <div className="space-y-2">
                                {effectiveRoles.map((role) => <div key={role.roleId}
                                                                   className="flex items-center justify-between gap-3 rounded-md bg-slate-50 p-2 text-sm">
                                    <span className="font-medium text-slate-800">{role.roleName}</span>
                                    <span className="text-xs text-slate-500">{role.roleCode}</span>
                                </div>)}
                                {effectiveRoles.length === 0 && roleCodes.map((code) => <div key={code}
                                                                                             className="rounded-md bg-slate-50 p-2 text-sm text-slate-800">{code}</div>)}
                                {roleCodes.length === 0 &&
                                    <p className="text-sm text-slate-500">Chưa được gán vai trò.</p>}
                            </div>
                        </section>
                        <section className="rounded-lg border border-slate-100 p-4">
                            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Quyền hiệu
                                lực</h2>
                            <div className="max-h-56 space-y-2 overflow-y-auto">
                                {effectivePermissions.map((permission) => <div key={permission.permissionId}
                                                                               className="rounded-md bg-slate-50 p-2">
                                    <p className="text-sm font-medium text-slate-800">{permission.permissionName}</p>
                                    <p className="mt-0.5 text-xs text-slate-500">{permission.permissionCode}</p>
                                </div>)}
                                {effectivePermissions.length === 0 && permissionCodes.map((code) => <div key={code}
                                                                                                         className="rounded-md bg-slate-50 p-2 text-xs text-slate-800">{code}</div>)}
                                {permissionCodes.length === 0 &&
                                    <p className="text-sm text-slate-500">Tài khoản chưa có quyền nào.</p>}
                            </div>
                        </section>
                    </div>
                    <section className="mt-4 rounded-lg border border-slate-100 p-4">
                        <div className="mb-2 flex items-center justify-between gap-3">
                            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mật khẩu</h2>
                            {!isChangingOwnPassword && <button type="button" onClick={() => {
                                setPasswordError(null)
                                setPasswordNotice(null)
                                setIsChangingOwnPassword(true)
                            }}
                                                               className="rounded-lg border border-teal-200 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50">Cập
                                nhật mật khẩu</button>}
                        </div>
                        {passwordNotice && <p role="status"
                                              className="mb-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{passwordNotice}</p>}
                        {isChangingOwnPassword && <>
                            <p className="mb-3 text-xs text-slate-500">{hasPassword ? "Nhập mật khẩu hiện tại để xác nhận thay đổi." : "Tài khoản chưa có mật khẩu. Hãy tạo mật khẩu để có thể đăng nhập bằng email."}</p>
                            {passwordError && <p role="alert"
                                                 className="mb-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{passwordError}</p>}
                            <form onSubmit={changeOwnPassword} className="grid gap-3 sm:grid-cols-3">
                                {hasPassword &&
                                    <label className="text-xs text-slate-600">Mật khẩu hiện tại<input required
                                                                                                      type="password"
                                                                                                      autoComplete="current-password"
                                                                                                      value={passwordDraft.oldPassword}
                                                                                                      onChange={(event) => setPasswordDraft((draft) => ({
                                                                                                          ...draft,
                                                                                                          oldPassword: event.target.value
                                                                                                      }))}
                                                                                                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>}
                                <label className="text-xs text-slate-600">Mật khẩu mới<input required minLength={8}
                                                                                             type="password"
                                                                                             autoComplete="new-password"
                                                                                             value={passwordDraft.newPassword}
                                                                                             onChange={(event) => setPasswordDraft((draft) => ({
                                                                                                 ...draft,
                                                                                                 newPassword: event.target.value
                                                                                             }))}
                                                                                             className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>
                                <label className="text-xs text-slate-600">Xác nhận mật khẩu mới<input required
                                                                                                      minLength={8}
                                                                                                      type="password"
                                                                                                      autoComplete="new-password"
                                                                                                      value={passwordDraft.confirmPassword}
                                                                                                      onChange={(event) => setPasswordDraft((draft) => ({
                                                                                                          ...draft,
                                                                                                          confirmPassword: event.target.value
                                                                                                      }))}
                                                                                                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/></label>
                                <div className="sm:col-span-3">
                                    <button type="button" disabled={passwordSaving} onClick={() => {
                                        setPasswordDraft({oldPassword: "", newPassword: "", confirmPassword: ""})
                                        setPasswordError(null)
                                        setIsChangingOwnPassword(false)
                                    }}
                                            className="mr-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700">Hủy
                                    </button>
                                    <button disabled={passwordSaving}
                                            className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{passwordSaving ? "Đang lưu..." : "Cập nhật mật khẩu"}</button>
                                </div>
                            </form>
                        </>}
                    </section>
                    <div className="mt-4 flex justify-end">
                        <button type="button" onClick={() => setIsAccountDetailsOpen(false)}
                                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Đóng
                        </button>
                    </div>
                </Modal>}
        </div>
    )
}
