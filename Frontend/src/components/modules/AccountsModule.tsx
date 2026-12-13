import type {SubmitEvent} from "react"
import {useCallback, useEffect, useMemo, useRef, useState} from "react"
import debounce from "lodash.debounce"
import {identityApi} from "@/api/identity.ts"
import {compressImageToDataUrl} from "@/utils/compressImage"
import type {AccountModel, AccountProfileDraft, PermissionModel, RoleModel, UserProfileModel} from "@/types/identity"
import {BaseTable, DateInput, FormField, inputCls, Modal, ModulePageHeader, ProcessingForm, selectCls} from "./shared"
import {accountName, dateLabel} from "@/scripts/identity.ts"
import {toDateInput} from "@/scripts/format.ts"
import {APP_SETTINGS} from "@/config/appSettings"
import {hasPermission, hasRole, PERMISSIONS} from "@/utils/authorization"
import {avatarDisplayUrl, fallbackAvatarUrl, isStoredImageReference} from "@/utils/avatar"
import {
    isVietnamesePhoneNumberValid,
    VIETNAMESE_PHONE_NUMBER_ERROR,
    VIETNAMESE_PHONE_NUMBER_PATTERN
} from "@/utils/phoneValidation"
import type {AccountsModuleProps, AvatarUploaderProps} from "@/types/componentProps"
import {useDatabaseMutationVersion} from "@/hooks/useDatabaseMutationVersion"

const buttonCls = "rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"

function AvatarUploader({file, currentUrl, disabled, onChange}: AvatarUploaderProps) {
    const [previewUrl, setPreviewUrl] = useState("")
    useEffect(() => {
        if (!file) {
            setPreviewUrl("");
            return
        }
        const url = URL.createObjectURL(file)
        setPreviewUrl(url)
        return () => URL.revokeObjectURL(url)
    }, [file])
    return <div className="flex flex-col items-start gap-3">
        <img src={previewUrl || avatarDisplayUrl(currentUrl)} onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = avatarDisplayUrl(fallbackAvatarUrl)
        }} alt="Ảnh đại diện"
             className="h-28 w-28 rounded-full border border-slate-200 object-cover shadow-sm"/>
        <label
            className={`${buttonCls} cursor-pointer w-full text-center border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}>
            Chọn ảnh
            <input type="file" accept="image/*" className="sr-only" disabled={disabled}
                   onChange={(event) => onChange(event.target.files?.[0] ?? null)}/>
        </label>
        {file &&
            <button type="button" disabled={disabled} className="text-xs text-slate-500 underline disabled:opacity-50"
                    onClick={() => onChange(null)}>Bỏ ảnh mới chọn</button>}
    </div>
}

const emptyProfileDraft: AccountProfileDraft = {
    identityCode: "",
    firstName: "",
    lastName: "",
    dateOfBirth: "",
    gender: "Unspecified",
    phoneNumber: "",
    address: "",
    avatarUrl: "",
}

function toProfileDraft(profile: UserProfileModel | null): AccountProfileDraft {
    return profile ? {
        identityCode: profile.userProfileId,
        firstName: profile.userProfileFirstName ?? "",
        lastName: profile.userProfileLastName ?? "",
        dateOfBirth: profile.userProfileDateOfBirth ? toDateInput(profile.userProfileDateOfBirth) : "",
        gender: profile.userProfileGender ?? "Unspecified",
        phoneNumber: profile.userProfilePhoneNumber ?? "",
        address: profile.userProfileAddress ?? "",
        avatarUrl: profile.userProfileAvatarUrl ?? "",
    } : emptyProfileDraft
}

export function AccountsModule({currentAccountId, roleCodes = [], permissionCodes = []}: AccountsModuleProps) {
    const mutationVersion = useDatabaseMutationVersion(true)
    const [subTab, setSubTab] = useState<"accounts" | "roles" | "permissions">("accounts")
    const isAdmin = hasRole(roleCodes, "ADMIN")
    const isManager = hasRole(roleCodes, "MANAGER")
    const can = (permission: string) => hasPermission(permissionCodes, permission, roleCodes)
    const canCreateEmployee = can(PERMISSIONS.identityCreateEmployee)
    const canCreateInspector = can(PERMISSIONS.identityCreateInspector)
    const canAssignRoles = can(PERMISSIONS.identityRoleAssign)
    const canAssignPermissions = can(PERMISSIONS.identityPermissionAssign)
    const canEditRoleDefinitions = can(PERMISSIONS.identityRoleUpdate)
    const canUpdateAccountStatus = can(PERMISSIONS.identityStatusUpdate)
    const [accounts, setAccounts] = useState<AccountModel[]>([])
    const [roles, setRoles] = useState<RoleModel[]>([])
    const [permissions, setPermissions] = useState<PermissionModel[]>([])
    const [status, setStatus] = useState<"all" | "active" | "inactive">("all")
    const [search, setSearch] = useState("")
    const [debouncedSearch, setDebouncedSearch] = useState("")
    const updateDebouncedSearch = useMemo(() => debounce(setDebouncedSearch, APP_SETTINGS.debounceDelayMs), [])
    useEffect(() => () => updateDebouncedSearch.cancel(), [updateDebouncedSearch])
    const [roleFilter, setRoleFilter] = useState("all")
    const [selectedAccount, setSelectedAccount] = useState<AccountModel | null>(null)
    const accountPageStatus = selectedAccount ? "all" : status
    const selectedAccountIsCurrent = !!selectedAccount && selectedAccount.accountId.toLowerCase() === currentAccountId.toLowerCase()
    const assignableRoles = isManager && !isAdmin
        ? roles.filter((role) => ["employee", "inspector"].includes(role.roleCode.toLowerCase()))
        : roles
    const creatableRoles = roles.filter((role) =>
        (role.roleCode.toLowerCase() === "employee" && canCreateEmployee)
        || (role.roleCode.toLowerCase() === "inspector" && canCreateInspector))
    const selectedAccountIsAssignable = !!selectedAccount && selectedAccount.roles.every((role) =>
        !isManager || isAdmin || ["employee", "inspector"].includes(role.roleCode.toLowerCase()))
    const [profileDraft, setProfileDraft] = useState<AccountProfileDraft>(emptyProfileDraft)
    const [isEditingProfile, setIsEditingProfile] = useState(false)
    const [profileSaving, setProfileSaving] = useState(false)
    const [profileError, setProfileError] = useState<string | null>(null)
    const [assignedRoleIds, setAssignedRoleIds] = useState<string[]>([])
    const [assignedPermissionIds, setAssignedPermissionIds] = useState<string[]>([])
    const [isEditingAccountRoles, setIsEditingAccountRoles] = useState(false)
    const [isEditingAccountPermissions, setIsEditingAccountPermissions] = useState(false)
    const [avatarFile, setAvatarFile] = useState<File | null>(null)
    const [selectedRoleId, setSelectedRoleId] = useState("")
    const [permissionIds, setPermissionIds] = useState<string[]>([])
    const [roleEditForm, setRoleEditForm] = useState({name: "", description: "", isActive: true})
    const [isEditingRolePermissions, setIsEditingRolePermissions] = useState(false)
    const [isRoleReadOnly, setIsRoleReadOnly] = useState(false)
    const [showCreate, setShowCreate] = useState(false)
    const [createForm, setCreateForm] = useState({email: "", password: "", roleId: ""})
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const hasLoadedPage = useRef(false)
    const latestPageLoad = useRef(0)

    const loadPage = useCallback(async (showLoading = true) => {
        const load = ++latestPageLoad.current
        if (showLoading) setLoading(true)
        setError(null)
        try {
            const [roleList, permissionList] = await Promise.all([
                identityApi.getAllRolesWithPermissions(),
                identityApi.getAllPermissions(),
            ])
            const accountItems: AccountModel[] = []
            let cursor: string | null = null
            do {
                const page = await identityApi.getAccountsPageByStatus(
                    cursor,
                    APP_SETTINGS.pagination.maxPageLoaded * APP_SETTINGS.pagination.defaultPageSize,
                    accountPageStatus,
                )
                if (load !== latestPageLoad.current) return
                accountItems.push(...page.items)
                cursor = page.isHasMore ? page.nextCursor : null
            } while (cursor)

            const mappedAccounts = accountItems.map((account) => ({
                ...account,
                roles: roleList.filter((role) => account.roleCodes.includes(role.roleCode)),
                additionalPermissions: permissionList.filter((permission) => account.permissionCodes.includes(permission.permissionCode)),
            }))
            setRoles(roleList)
            setPermissions(permissionList)
            setAccounts(mappedAccounts)
            setSelectedAccount((current) => current
                ? mappedAccounts.find((account) => account.accountId === current.accountId) ?? null
                : current)
            setSelectedRoleId((current) => current || roleList[0]?.roleId || "")
            setCreateForm((current) => ({...current, roleId: current.roleId || roleList[0]?.roleId || ""}))
        } catch (cause) {
            if (load !== latestPageLoad.current) return
            const message = cause instanceof Error ? cause.message : "Không tải được dữ liệu Identity."
            if (message === "Không tìm thấy dữ liệu.") {
                setAccounts([])
                try {
                    const [roleList, permissionList] = await Promise.all([identityApi.getAllRolesWithPermissions(), identityApi.getAllPermissions()])
                    if (load !== latestPageLoad.current) return
                    setRoles(roleList)
                    setPermissions(permissionList)
                } catch (roleCause) {
                    if (load === latestPageLoad.current) setError(roleCause instanceof Error ? roleCause.message : message)
                }
            } else {
                setError(message)
            }
        } finally {
            if (load === latestPageLoad.current) setLoading(false)
        }
    }, [accountPageStatus])

    useEffect(() => {
        void loadPage(!hasLoadedPage.current)
        hasLoadedPage.current = true
    }, [loadPage, mutationVersion])

    const selectedRole = roles.find((role) => role.roleId === selectedRoleId) ?? null
    const existingRolePermissionIds = new Set(selectedRole?.permissions.map((permission) => permission.permissionId) ?? [])
    const newRolePermissionIds = permissionIds.filter((permissionId) => !existingRolePermissionIds.has(permissionId))
    const removedRolePermissionIds = [...existingRolePermissionIds].filter((permissionId) => !permissionIds.includes(permissionId))
    const hasRoleChanges = !!selectedRole && (
        roleEditForm.name.trim() !== selectedRole.roleName
        || (roleEditForm.description.trim() || null) !== selectedRole.roleDescription
        || roleEditForm.isActive !== selectedRole.roleIsActive
        || newRolePermissionIds.length > 0
        || removedRolePermissionIds.length > 0
    )
    const rolePermissions = selectedAccount?.roles.flatMap((role) => role.permissions) ?? []
    const rolePermissionIds = new Set(rolePermissions.map((permission) => permission.permissionId))
    const rolePermissionCodes = new Set(rolePermissions.map((permission) => permission.permissionCode.toUpperCase()))
    const directPermissionCodes = new Set(selectedAccount?.additionalPermissions.map((permission) => permission.permissionCode.toUpperCase()) ?? [])
    const editablePermissions = permissions.filter((permission) =>
        !rolePermissionIds.has(permission.permissionId) &&
        !rolePermissionCodes.has(permission.permissionCode.toUpperCase()))
    const effectivePermissions = [...new Map(
        [...rolePermissions, ...(selectedAccount?.additionalPermissions ?? [])]
            .map((permission) => [permission.permissionCode.toUpperCase(), permission] as const),
    ).values()].sort((left, right) => left.permissionName.localeCompare(right.permissionName))
    const visibleAccounts = accounts.filter((account) => {
        const matchesStatus = status === "all" || account.accountIsActive === (status === "active")
        const matchesSearch = !debouncedSearch || `${accountName(account)} ${account.accountEmail}`.toLocaleLowerCase("vi").includes(debouncedSearch.toLocaleLowerCase("vi"))
        const matchesRole = roleFilter === "all" || account.roles.some((role) => role.roleId === roleFilter)
        return matchesStatus && matchesSearch && matchesRole
    })

    const runAction = async (action: () => Promise<unknown>, successMessage: string) => {
        setSaving(true)
        setError(null)
        setNotice(null)
        try {
            await action()
            setNotice(successMessage)
            await loadPage()
            return true
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Thao tác Identity thất bại.")
            return false
        } finally {
            setSaving(false)
        }
    }

    const saveAccountRoles = async () => {
        if (!selectedAccount || selectedAccountIsCurrent) return
        const additions = assignedRoleIds.filter((id) => !selectedAccount.roles.some((role) => role.roleId === id))
        if (!additions.length) {
            setIsEditingAccountRoles(false);
            return
        }
        const succeeded = await runAction(() => identityApi.addRolesToAccount(selectedAccount.accountId, additions), "Đã thêm vai trò cho tài khoản.")
        if (succeeded) {
            const nextRoles = roles.filter((role) => assignedRoleIds.includes(role.roleId))
            setSelectedAccount((current) => current ? {...current, roles: nextRoles} : current)
            setAccounts((current) => current.map((account) => account.accountId === selectedAccount.accountId ? {
                ...account,
                roles: nextRoles
            } : account))
            setIsEditingAccountRoles(false)
        }
    }

    const saveAccountPermissions = async () => {
        if (!selectedAccount || selectedAccountIsCurrent) return
        const nextPermissionIds = [...new Set(assignedPermissionIds)]
        const currentPermissionIds = selectedAccount.additionalPermissions.map((permission) => permission.permissionId)
        if (nextPermissionIds.length === currentPermissionIds.length &&
            nextPermissionIds.every((id) => currentPermissionIds.includes(id))) {
            setIsEditingAccountPermissions(false);
            return
        }
        const succeeded = await runAction(
            () => identityApi.updateAccountAdditionalPermissions(selectedAccount.accountId, nextPermissionIds),
            "Đã cập nhật quyền bổ sung cho tài khoản.",
        )
        if (succeeded) {
            const nextPermissions = permissions.filter((permission) => nextPermissionIds.includes(permission.permissionId))
            setSelectedAccount((current) => current ? {...current, additionalPermissions: nextPermissions} : current)
            setAccounts((current) => current.map((account) => account.accountId === selectedAccount.accountId ? {
                ...account,
                additionalPermissions: nextPermissions
            } : account))
            setIsEditingAccountPermissions(false)
        }
    }

    const saveRolePermissions = async () => {
        if (!selectedRole) return
        const succeeded = await runAction(
            () => identityApi.updateRolePermissions(selectedRole.roleId, {
                name: roleEditForm.name.trim(),
                description: roleEditForm.description.trim() || null,
                isActive: roleEditForm.isActive,
                permissionIds,
            }),
            `Đã cập nhật vai trò ${selectedRole.roleName} và danh sách quyền.`,
        )
        if (succeeded) setIsEditingRolePermissions(false)
    }

    const openRoleDetails = (role: RoleModel, readOnly: boolean) => {
        setSelectedRoleId(role.roleId)
        setPermissionIds(role.permissions.map((permission) => permission.permissionId))
        setIsRoleReadOnly(readOnly)
        setRoleEditForm({
            name: role.roleName,
            description: role.roleDescription ?? "",
            isActive: role.roleIsActive,
        })
        setIsEditingRolePermissions(true)
    }

    const createAccount = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        const role = roles.find((item) => item.roleId === createForm.roleId)
        if (!role) return
        setSaving(true)
        setError(null)
        setNotice(null)
        try {
            const account = await identityApi.registerAccount(createForm.email, createForm.password)
            try {
                await identityApi.assignRolesToAccount(account.accountId, [role.roleId])
            } catch (cause) {
                throw new Error(`Tài khoản đã tạo với role mặc định nhưng chưa gán được ${role.roleName}: ${cause instanceof Error ? cause.message : "lỗi không xác định"}`)
            }
            setShowCreate(false)
            setCreateForm({email: "", password: "", roleId: role.roleId})
            setNotice("Đã tạo tài khoản và gán vai trò.")
            setStatus("all")
            setSearch("")
            setRoleFilter("all")
            if (status === "all") await loadPage()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không tạo được tài khoản.")
        } finally {
            setSaving(false)
        }
    }

    const openAccount = (account: AccountModel) => {
        setSelectedAccount(account)
        setAssignedRoleIds(account.roles.map((role) => role.roleId))
        setAssignedPermissionIds(account.additionalPermissions.map((permission) => permission.permissionId))
        setIsEditingAccountRoles(false)
        setIsEditingAccountPermissions(false)
        setAvatarFile(null)
        setProfileDraft(toProfileDraft(account.userProfile))
        setIsEditingProfile(false)
        setProfileError(null)
        setError(null)
        setNotice(null)
        void identityApi.getProfileByAccountId(account.accountId).then((profile) => {
            setSelectedAccount((current) => current?.accountId === account.accountId
                ? {...current, userProfile: profile}
                : current)
            setAccounts((current) => current.map((item) => item.accountId === account.accountId
                ? {...item, userProfile: profile}
                : item))
            setProfileDraft(toProfileDraft(profile))
        }).catch(() => {
            // Tài khoản có thể chưa có hồ sơ.
        })
    }

    const saveAccountProfile = (profile: UserProfileModel) => {
        setSelectedAccount((current) => current?.accountId === profile.userProfileAccountId
            ? {...current, userProfile: profile}
            : current)
        setAccounts((current) => current.map((item) => item.accountId === profile.userProfileAccountId
            ? {...item, userProfile: profile}
            : item))
        setProfileDraft(toProfileDraft(profile))
        setAvatarFile(null)
        setIsEditingProfile(false)
    }

    const createAccountProfile = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!selectedAccount || !/^\d{12}$/.test(profileDraft.identityCode)) return
        setProfileSaving(true)
        setProfileError(null)
        try {
            const profile = await identityApi.createProfile(selectedAccount.accountId, profileDraft.identityCode)
            saveAccountProfile(profile)
            setNotice("Đã tạo hồ sơ người dùng.")
        } catch (cause) {
            setProfileError(cause instanceof Error ? cause.message : "Không tạo được hồ sơ người dùng.")
        } finally {
            setProfileSaving(false)
        }
    }

    const updateAccountProfile = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!selectedAccount?.userProfile) return
        if (profileDraft.phoneNumber.trim() && !isVietnamesePhoneNumberValid(profileDraft.phoneNumber)) {
            setProfileError(VIETNAMESE_PHONE_NUMBER_ERROR)
            return
        }
        setProfileSaving(true)
        setProfileError(null)
        try {
            const avatarUrl = avatarFile
                ? await compressImageToDataUrl(avatarFile, "avatar")
                : isStoredImageReference(profileDraft.avatarUrl) ? profileDraft.avatarUrl : null
            const profile = await identityApi.updateProfile({
                ...selectedAccount.userProfile,
                userProfileFirstName: profileDraft.firstName.trim() || null,
                userProfileLastName: profileDraft.lastName.trim() || null,
                userProfileDateOfBirth: profileDraft.dateOfBirth
                    ? new Date(`${profileDraft.dateOfBirth}T00:00:00`).toISOString()
                    : null,
                userProfileGender: profileDraft.gender,
                userProfilePhoneNumber: profileDraft.phoneNumber.trim() || null,
                userProfileAddress: profileDraft.address.trim() || null,
                userProfileAvatarUrl: avatarUrl,
            })
            saveAccountProfile(profile)
            setAvatarFile(null)
            setNotice("Đã cập nhật hồ sơ người dùng.")
        } catch (cause) {
            setProfileError(cause instanceof Error ? cause.message : "Không cập nhật được hồ sơ người dùng.")
        } finally {
            setProfileSaving(false)
        }
    }

    return (
        <div className="-m-8 flex min-h-[calc(100vh-49px)] flex-col bg-[#f8fafc]">
            <ModulePageHeader
                title="Quản lý định danh"
                description="Quản lý tài khoản, vai trò và quyền"
                flush={false}
            />

            <main className="flex flex-1 flex-col gap-5 p-8">
                {error && <div role="alert"
                               className="flex items-start justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <span>{error}</span>
                    <button className="font-semibold" onClick={() => setError(null)}>Đóng</button>
                </div>}
                {notice && <div role="status"
                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}

                <nav className="flex w-fit flex-wrap gap-1 rounded-lg bg-slate-100 p-1" aria-label="Danh mục định danh">
                    {([["accounts", "Tài khoản"], ["roles", "Vai trò"], ["permissions", "Quyền"]] as const).map(([tab, label]) =>
                        <button key={tab} type="button" onClick={() => setSubTab(tab)}
                                aria-current={subTab === tab ? "page" : undefined}
                                className={`rounded-md px-4 py-2 text-sm font-medium ${subTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{label}</button>)
                    }
                </nav>

                {subTab === "accounts" && <section aria-label="Công cụ tài khoản"
                                                   className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                    <div className="flex flex-wrap items-center gap-3">
                        <label className="relative min-w-52 flex-1 sm:max-w-md">
                            <span
                                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">search</span>
                            </span>
                            <input id="account-search" className={`${inputCls} pl-11`} type="search"
                                   placeholder="Tìm theo tên hoặc email" value={search}
                                   onChange={(event) => {
                                       const value = event.target.value
                                       setSearch(value)
                                       updateDebouncedSearch(value)
                                   }}/>
                        </label>

                        <div className="flex items-center gap-2 sm:ml-auto">
                            <button type="button" aria-label="Làm mới danh sách tài khoản"
                                    className={`${buttonCls} inline-flex items-center gap-2 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}
                                    onClick={() => void loadPage()} disabled={loading}>
                                <span className="material-symbols-outlined text-[18px]"
                                      aria-hidden="true">refresh</span>
                                <span>Làm mới</span>
                            </button>
                            {(canCreateEmployee || canCreateInspector) &&
                                <button type="button"
                                        className={`${buttonCls} inline-flex items-center gap-2 bg-[#0f52ff] text-white hover:bg-[#0a42dd]`}
                                        onClick={() => setShowCreate(true)}>
                                    <span className="material-symbols-outlined text-[18px]"
                                          aria-hidden="true">person_add</span>
                                    <span>Tạo tài khoản</span>
                                </button>}
                        </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                        <span
                            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                            <span className="material-symbols-outlined text-[17px]"
                                  aria-hidden="true">filter_list</span>
                            Bộ lọc
                        </span>
                        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="group"
                             aria-label="Lọc theo trạng thái tài khoản">
                            {([
                                ["all", "Tất cả"],
                                ["active", "Đang hoạt động"],
                                ["inactive", "Đã vô hiệu hóa"],
                            ] as const).map(([value, label]) =>
                                <button key={value} type="button" aria-pressed={status === value}
                                        onClick={() => setStatus(value)}
                                        className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${status === value ? "bg-[#111b2e] text-white shadow-sm" : "text-slate-500 hover:bg-white hover:text-slate-900"}`}>
                                    {label}
                                </button>)}
                        </div>
                        <label className="flex items-center gap-2 text-sm text-slate-600" htmlFor="account-role">
                            <span>Vai trò</span>
                            <select id="account-role" className={`${selectCls} min-w-40`} value={roleFilter}
                                    onChange={(event) => setRoleFilter(event.target.value)}>
                                <option value="all">Tất cả vai trò</option>
                                {roles.map((role) => <option key={role.roleId}
                                                             value={role.roleId}>{role.roleName}</option>)}
                            </select>
                        </label>
                    </div>
                </section>}

                {subTab === "accounts" && <div>
                    <section className="overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-sm">
                        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                            <div className="flex"><h2 className="font-semibold text-slate-900">Danh sách tài khoản</h2>
                                <div
                                    className="ml-2 mt-1 text-xs text-slate-500">{visibleAccounts.length} tài khoản phù
                                    hợp
                                </div>
                            </div>
                        </div>
                        <BaseTable
                            rows={visibleAccounts}
                            getRowKey={(account) => account.accountId}
                            loading={loading}
                            searchable={false}
                            emptyMessage="Không có tài khoản phù hợp."
                            tableClassName="w-full min-w-190 text-left text-sm"
                            paginationResetKey={`${status}:${search}:${roleFilter}`}
                            onRowClick={openAccount}
                            rowClassName={() => "hover:bg-blue-50/50"}
                            columns={[
                                {
                                    key: "account",
                                    header: "Tài khoản",
                                    headerClassName: "px-5 py-3 text-left font-semibold",
                                    cellClassName: "px-5 py-3.5",
                                    render: (account) => <><span
                                        className="block font-medium text-slate-900">{accountName(account)}</span><span
                                        className="mt-0.5 block text-xs text-slate-500">{account.accountEmail}</span></>
                                },
                                {
                                    key: "roles",
                                    header: "Vai trò",
                                    headerClassName: "px-5 py-3 text-left font-semibold",
                                    cellClassName: "px-5 py-3.5",
                                    render: (account) => <div
                                        className="flex flex-wrap gap-1.5">{account.roles.length ? account.roles.map((role) =>
                                            <span key={role.roleId}
                                                  className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">{role.roleName}</span>) :
                                        <span className="text-xs text-slate-400">Chưa gán role</span>}</div>
                                },
                                {
                                    key: "created",
                                    header: "Ngày tạo",
                                    headerClassName: "px-5 py-3 text-left font-semibold",
                                    cellClassName: "px-5 py-3.5 text-slate-600",
                                    render: (account) => dateLabel(account.accountCreatedAt)
                                },
                                {
                                    key: "status",
                                    header: "Trạng thái",
                                    headerClassName: "px-5 py-3 text-left font-semibold",
                                    cellClassName: "px-5 py-3.5",
                                    render: (account) => <span
                                        className={`inline-flex w-full min-w-[120px] max-w-[140px] justify-center rounded-md px-2 py-1 text-center text-xs font-semibold ${account.accountIsActive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{account.accountIsActive ? "Hoạt động" : "Vô hiệu hóa"}</span>
                                },
                            ]}
                        />
                    </section>

                </div>
                }

                {subTab === "roles" && <BaseTable
                    rows={[...roles].sort((left, right) => left.roleCode.localeCompare(right.roleCode, "en", {sensitivity: "base"}))}
                    getRowKey={(role) => role.roleId}
                    loading={loading}
                    emptyMessage="Chưa có vai trò."
                    tableClassName="w-full min-w-180 text-sm"
                    columns={[
                        {
                            key: "name",
                            header: "Vai trò",
                            render: (role) => <><span className="block font-medium">{role.roleName}</span><span
                                className="text-xs text-slate-500">{role.roleCode}</span></>
                        },
                        {key: "description", header: "Mô tả", render: (role) => role.roleDescription || "—"},
                        {key: "permissions", header: "Số quyền", render: (role) => role.permissions.length},
                        {
                            key: "status",
                            header: "Trạng thái",
                            render: (role) => role.roleIsActive ? "Hoạt động" : "Ngừng hoạt động"
                        },
                        {
                            key: "actions", header: "Thao tác", render: (role) => {
                                const canEditRole = canEditRoleDefinitions && role.roleCode.toLowerCase() !== "admin"
                                return <button type="button"
                                               className={`manager-role-action ${buttonCls} inline-flex min-w-32 items-center justify-center gap-2 rounded-xl border font-semibold shadow-sm transition ${canEditRole ? "is-edit" : "is-view"}`}
                                               onClick={() => openRoleDetails(role, !canEditRole)}><span
                                    className="material-symbols-outlined text-base"
                                    aria-hidden="true">{canEditRole ? "edit" : "visibility"}</span>{canEditRole ? "Chỉnh sửa" : "Xem chi tiết"}
                                </button>
                            }
                        },
                    ]}
                />}

                {subTab === "permissions" && <BaseTable
                    rows={[...permissions].sort((left, right) => left.permissionCode.localeCompare(right.permissionCode, "en", {sensitivity: "base"}))}
                    getRowKey={(permission) => permission.permissionId}
                    loading={loading}
                    emptyMessage="Chưa có quyền."
                    tableClassName="w-full min-w-180 text-sm"
                    columns={[
                        {key: "name", header: "Quyền", render: (permission) => permission.permissionName},
                        {
                            key: "code",
                            header: "Mã quyền",
                            render: (permission) => <span
                                className="font-mono text-xs">{permission.permissionCode}</span>
                        },
                        {
                            key: "description",
                            header: "Mô tả",
                            render: (permission) => permission.permissionDescription || "—"
                        },
                        {
                            key: "status",
                            header: "Trạng thái",
                            render: (permission) => permission.permissionIsActive ? "Hoạt động" : "Ngừng hoạt động"
                        },
                    ]}
                />}
            </main>

            {isEditingRolePermissions && selectedRole &&
                <Modal title={`${isRoleReadOnly ? "Chi tiết" : "Chỉnh sửa"} vai trò · ${selectedRole.roleName}`}
                       onClose={() => setIsEditingRolePermissions(false)} wide panelClassName="manager-role-modal">
                    <div className="mb-5 grid gap-x-4 sm:grid-cols-2">
                        <FormField label="Tên vai trò">
                            <input className={inputCls} maxLength={150} required disabled={isRoleReadOnly}
                                   value={roleEditForm.name}
                                   onChange={(event) => setRoleEditForm((current) => ({
                                       ...current,
                                       name: event.target.value
                                   }))}/>
                        </FormField>
                        <FormField label="Trạng thái">
                            <select className={selectCls} disabled={isRoleReadOnly}
                                    value={roleEditForm.isActive ? "active" : "inactive"}
                                    onChange={(event) => setRoleEditForm((current) => ({
                                        ...current,
                                        isActive: event.target.value === "active"
                                    }))}>
                                <option value="active">Hoạt động</option>
                                <option value="inactive">Ngừng hoạt động</option>
                            </select>
                        </FormField>
                        <div className="sm:col-span-2">
                            <FormField label="Mô tả">
                            <textarea className={inputCls} rows={3} maxLength={300} disabled={isRoleReadOnly}
                                      value={roleEditForm.description}
                                      onChange={(event) => setRoleEditForm((current) => ({
                                          ...current,
                                          description: event.target.value
                                      }))}/>
                            </FormField>
                        </div>
                    </div>
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                            <p className="text-sm text-slate-700">{permissionIds.length} quyền được chọn
                                · {newRolePermissionIds.length} thêm · {removedRolePermissionIds.length} xóa</p>
                            <p className="mt-1 text-xs text-slate-500">Xanh lá: quyền đang có · xanh dương: quyền mới ·
                                đỏ: quyền sẽ xóa.</p>
                        </div>
                        {!isRoleReadOnly && <button type="button" className="text-sm font-medium text-blue-700"
                                                    disabled={saving || permissions.length === 0}
                                                    onClick={() => setPermissionIds(permissionIds.length === permissions.length ? [] : permissions.map((permission) => permission.permissionId))}>
                            {permissionIds.length === permissions.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                        </button>}
                    </div>
                    <div className="max-h-[60vh] space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-2">
                        {[...permissions].sort((left, right) => left.permissionCode.localeCompare(right.permissionCode, "en", {sensitivity: "base"})).map((permission) => {
                            const isAlreadyAssigned = existingRolePermissionIds.has(permission.permissionId)
                            const isChecked = permissionIds.includes(permission.permissionId)
                            const rowClass = isAlreadyAssigned && isChecked
                                ? "border-emerald-200 bg-emerald-50"
                                : isAlreadyAssigned
                                    ? "border-red-200 bg-red-50"
                                    : isChecked
                                        ? "border-blue-200 bg-blue-50"
                                        : "border-transparent hover:bg-slate-50"
                            return <label key={permission.permissionId}
                                          className={`flex ${isRoleReadOnly ? "cursor-default" : "cursor-pointer"} items-start gap-2 rounded-md border p-2 ${rowClass}`}>
                                <input type="checkbox"
                                       className={`mt-0.5 ${isAlreadyAssigned && isChecked ? "accent-emerald-600" : isAlreadyAssigned ? "accent-red-600" : "accent-blue-600"}`}
                                       disabled={saving || isRoleReadOnly}
                                       checked={isChecked}
                                       onChange={(event) => setPermissionIds((ids) => event.target.checked ? [...ids, permission.permissionId] : ids.filter((id) => id !== permission.permissionId))}/>
                                <span className="min-w-0"><span
                                    className="block text-sm font-medium text-slate-800">{permission.permissionName}</span><span
                                    className="text-xs text-slate-500">{permission.permissionCode}</span></span>
                                {isAlreadyAssigned && isChecked && <span
                                    className="ml-auto shrink-0 text-xs font-medium text-emerald-700">Đang gán</span>}
                                {isAlreadyAssigned && !isChecked &&
                                    <span className="ml-auto shrink-0 text-xs font-medium text-red-700">Sẽ xóa</span>}
                                {!isAlreadyAssigned && isChecked &&
                                    <span className="ml-auto shrink-0 text-xs font-medium text-blue-700">Sẽ thêm</span>}
                            </label>
                        })}
                    </div>
                    <div className="mt-4 flex justify-end gap-2">
                        <button type="button" className={`${buttonCls} border border-slate-200`} disabled={saving}
                                onClick={() => setIsEditingRolePermissions(false)}>Hủy
                        </button>
                        {!isRoleReadOnly && <button type="button" className={`${buttonCls} bg-blue-600 text-white`}
                                                    disabled={saving || !roleEditForm.name.trim() || !hasRoleChanges}
                                                    onClick={() => void saveRolePermissions()}>{saving ? "Đang lưu…" : "Lưu vai trò"}</button>}
                    </div>
                </Modal>}

            {selectedAccount &&
                <Modal title="Chi tiết tài khoản" onClose={() => setSelectedAccount(null)} wide>
                    <div className="grid gap-4 xl:auto-rows-fr xl:grid-cols-2">
                        <div className="contents">
                            <div
                                className="order-3 h-full min-h-0 rounded-lg border border-slate-100 p-3 xl:col-start-1 xl:row-start-2">
                                <div className="mb-2 flex items-center justify-between"><p
                                    className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vai trò tài
                                    khoản</p>
                                    {!isEditingAccountRoles && !selectedAccountIsCurrent && canAssignRoles && selectedAccountIsAssignable &&
                                        <button type="button"
                                                className={`${buttonCls} border border-blue-200 text-blue-700 hover:bg-blue-50`}
                                                onClick={() => {
                                                    setAssignedRoleIds(selectedAccount.roles.map((role) => role.roleId));
                                                    setIsEditingAccountRoles(true)
                                                }}>Chỉnh sửa</button>}
                                </div>
                                {selectedAccountIsCurrent &&
                                    <p className="mt-2 text-xs text-amber-700">Không thể sửa vai trò của tài khoản đang
                                        đăng nhập.</p>}
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <p className="text-xs text-slate-500">Chọn thêm vai trò cho tài khoản.</p>
                                    {isEditingAccountRoles && <button type="button"
                                                                      className="shrink-0 text-xs font-medium text-blue-700 hover:text-blue-800"
                                                                      disabled={saving || assignableRoles.length === 0}
                                                                      onClick={() => setAssignedRoleIds(assignableRoles.every((role) => assignedRoleIds.includes(role.roleId))
                                                                          ? selectedAccount.roles.map((role) => role.roleId)
                                                                          : assignableRoles.map((role) => role.roleId))}>
                                        {assignableRoles.length > 0 && assignableRoles.every((role) => assignedRoleIds.includes(role.roleId)) ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                                    </button>}
                                </div>
                                <div
                                    className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-2">
                                    {assignableRoles.map((role) => <label key={role.roleId}
                                                                          className={`flex items-center gap-2 rounded-md p-2 ${isEditingAccountRoles && !selectedAccount.roles.some((item) => item.roleId === role.roleId) ? "cursor-pointer hover:bg-slate-50" : "cursor-default opacity-70"}`}><input
                                        type="checkbox" className="accent-blue-600"
                                        disabled={saving || selectedAccountIsCurrent || !isEditingAccountRoles || selectedAccount.roles.some((item) => item.roleId === role.roleId)}
                                        checked={assignedRoleIds.includes(role.roleId)}
                                        onChange={(event) => setAssignedRoleIds((ids) => event.target.checked ? [...ids, role.roleId] : ids.filter((id) => id !== role.roleId))}/><span
                                        className="text-sm text-slate-800">{role.roleName}</span><span
                                        className="ml-auto text-xs text-slate-400">{role.roleCode}</span></label>)}
                                </div>
                                {isEditingAccountRoles && <div className="mt-3 flex gap-2">
                                    <button className={`${buttonCls} flex-1 bg-blue-600 text-white hover:bg-blue-700`}
                                            disabled={saving} onClick={() => void saveAccountRoles()}>Lưu vai trò
                                    </button>
                                    <button className={`${buttonCls} border border-slate-200 text-slate-700`}
                                            disabled={saving} onClick={() => {
                                        setAssignedRoleIds(selectedAccount.roles.map((role) => role.roleId));
                                        setIsEditingAccountRoles(false)
                                    }}>Hủy
                                    </button>
                                </div>}
                            </div>
                        </div>
                        <div className="contents">
                            <section
                                className="order-1 h-full min-h-0 rounded-lg border border-slate-100 p-3 xl:col-start-1 xl:row-start-1">
                                <h2 className="mb-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Hồ
                                    sơ người dùng</h2>
                                {profileError && <p role="alert"
                                                    className="mb-3 rounded-md bg-red-50 p-2 text-xs text-red-700">{profileError}</p>}
                                {!selectedAccount.userProfile ?
                                    <ProcessingForm processing={profileSaving} onSubmit={createAccountProfile}>
                                        <p className="mb-3 text-sm text-slate-600">Tài khoản chưa có hồ sơ. Nhập mã định
                                            danh 12 chữ số để tạo hồ sơ.</p>
                                        <FormField label="Mã định danh"><input className={inputCls} required
                                                                               inputMode="numeric"
                                                                               pattern="[0-9]{12}" maxLength={12}
                                                                               minLength={12}
                                                                               value={profileDraft.identityCode}
                                                                               onChange={(event) => setProfileDraft((current) => ({
                                                                                   ...current,
                                                                                   identityCode: event.target.value.replace(/\D/g, "").slice(0, 12)
                                                                               }))}/></FormField>
                                        <button type="submit"
                                                className={`${buttonCls} bg-blue-600 text-white hover:bg-blue-700`}
                                                disabled={profileSaving || !/^\d{12}$/.test(profileDraft.identityCode)}>
                                            {profileSaving ? "Đang tạo..." : "Tạo hồ sơ"}
                                        </button>
                                    </ProcessingForm> : isEditingProfile ?
                                        <ProcessingForm processing={profileSaving} onSubmit={updateAccountProfile}>
                                            <div
                                                className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-[8rem_minmax(0,1fr)]">
                                                <div className="sm:row-span-2 flex justify-center align-middle">
                                                    <AvatarUploader file={avatarFile}
                                                                    currentUrl={profileDraft.avatarUrl}
                                                                    disabled={profileSaving} onChange={setAvatarFile}/>
                                                </div>
                                                <div className="grid min-w-0 gap-x-3 sm:grid-cols-2">
                                                    <FormField label="Mã định danh"><input className={inputCls}
                                                                                           value={profileDraft.identityCode}
                                                                                           readOnly/></FormField>
                                                    <FormField label="Giới tính"><select className={selectCls}
                                                                                         value={profileDraft.gender}
                                                                                         onChange={(event) => setProfileDraft((current) => ({
                                                                                             ...current,
                                                                                             gender: event.target.value as AccountProfileDraft["gender"]
                                                                                         }))}>
                                                        <option value="Unspecified">Chưa xác định</option>
                                                        <option value="Male">Nam</option>
                                                        <option value="Female">Nữ</option>
                                                    </select></FormField>
                                                    <FormField label="Họ"><input className={inputCls} maxLength={30}
                                                                                 value={profileDraft.lastName}
                                                                                 onChange={(event) => setProfileDraft((current) => ({
                                                                                     ...current,
                                                                                     lastName: event.target.value
                                                                                 }))}/></FormField>
                                                    <FormField label="Tên"><input className={inputCls} maxLength={30}
                                                                                  value={profileDraft.firstName}
                                                                                  onChange={(event) => setProfileDraft((current) => ({
                                                                                      ...current,
                                                                                      firstName: event.target.value
                                                                                  }))}/></FormField>
                                                    <FormField label="Ngày sinh"><DateInput className={inputCls}
                                                                                            value={profileDraft.dateOfBirth}
                                                                                            onChange={(value) => setProfileDraft((current) => ({
                                                                                                ...current,
                                                                                                dateOfBirth: value
                                                                                            }))}/></FormField>
                                                    <FormField label="Điện thoại"><input className={inputCls} type="tel"
                                                                                         inputMode="numeric"
                                                                                         maxLength={10}
                                                                                         pattern={VIETNAMESE_PHONE_NUMBER_PATTERN}
                                                                                         value={profileDraft.phoneNumber}
                                                                                         onChange={(event) => setProfileDraft((current) => ({
                                                                                             ...current,
                                                                                             phoneNumber: event.target.value
                                                                                         }))}/>
                                                        {profileDraft.phoneNumber && !isVietnamesePhoneNumberValid(profileDraft.phoneNumber) &&
                                                            <span
                                                                className="mt-1 block text-xs text-rose-600">{VIETNAMESE_PHONE_NUMBER_ERROR}</span>}
                                                    </FormField>
                                                </div>
                                                <div className="min-w-0 sm:col-span-2">
                                                    <FormField label="Địa chỉ"><input className={inputCls}
                                                                                      maxLength={255}
                                                                                      value={profileDraft.address}
                                                                                      onChange={(event) => setProfileDraft((current) => ({
                                                                                          ...current,
                                                                                          address: event.target.value
                                                                                      }))}/></FormField>
                                                </div>
                                            </div>
                                            <div className="flex justify-end gap-2 sm:col-span-2">
                                                <button type="button"
                                                        className={`${buttonCls} border border-slate-200 text-slate-700`}
                                                        disabled={profileSaving} onClick={() => {
                                                    setProfileDraft(toProfileDraft(selectedAccount.userProfile));
                                                    setIsEditingProfile(false)
                                                }}>Hủy
                                                </button>
                                                <button type="submit"
                                                        className={`${buttonCls} bg-blue-600 text-white hover:bg-blue-700`}
                                                        disabled={profileSaving}>{profileSaving ? "Đang lưu..." : "Lưu hồ sơ"}</button>
                                            </div>
                                        </ProcessingForm> : <>
                                            <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
                                                <div className="flex justify-start"><img
                                                    key={avatarDisplayUrl(selectedAccount.userProfile.userProfileAvatarUrl)}
                                                    src={avatarDisplayUrl(selectedAccount.userProfile.userProfileAvatarUrl)}
                                                    onError={(event) => {
                                                        event.currentTarget.onerror = null;
                                                        event.currentTarget.src = avatarDisplayUrl(fallbackAvatarUrl)
                                                    }} alt="Ảnh đại diện"
                                                    className="h-28 w-28 rounded-full border border-slate-200 object-cover shadow-sm"/>
                                                </div>
                                                <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-3 text-sm">
                                                    <dt className="text-slate-500">Mã định danh</dt>
                                                    <dd className="break-all">{selectedAccount.userProfile.userProfileId}</dd>
                                                    <dt className="text-slate-500">Họ và tên</dt>
                                                    <dd>{accountName(selectedAccount) || "—"}</dd>
                                                    <dt className="text-slate-500">Ngày sinh</dt>
                                                    <dd>{selectedAccount.userProfile.userProfileDateOfBirth ? dateLabel(selectedAccount.userProfile.userProfileDateOfBirth) : "—"}</dd>
                                                    <dt className="text-slate-500">Giới tính</dt>
                                                    <dd>{selectedAccount.userProfile.userProfileGender === "Male" ? "Nam" : selectedAccount.userProfile.userProfileGender === "Female" ? "Nữ" : "Chưa xác định"}</dd>
                                                    <dt className="text-slate-500">Điện thoại</dt>
                                                    <dd>{selectedAccount.userProfile.userProfilePhoneNumber || "—"}</dd>
                                                </dl>
                                            </div>
                                            <div className="mt-4 border-t border-slate-100 pt-3 text-sm sm:col-span-2">
                                                <p className="mb-1 text-slate-500">Địa chỉ</p>
                                                <p className="wrap-break-word">{selectedAccount.userProfile.userProfileAddress || "—"}</p>
                                            </div>
                                        </>}
                                {selectedAccount.userProfile && !isEditingProfile && <button type="button"
                                                                                             className={`${buttonCls} mt-5 w-full bg-blue-600 text-white hover:bg-blue-700`}
                                                                                             onClick={() => {
                                                                                                 setProfileDraft(toProfileDraft(selectedAccount.userProfile));
                                                                                                 setAvatarFile(null);
                                                                                                 setIsEditingProfile(true)
                                                                                             }}>
                                    Chỉnh sửa hồ sơ
                                </button>}
                            </section>
                            <section
                                className="order-4 h-full min-h-0 rounded-lg border border-slate-100 p-3 xl:col-start-2 xl:row-start-2">
                                <div className="mb-3 flex items-center justify-between gap-3">
                                    <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tổng
                                        quyền tài khoản</h2>
                                    {!isEditingAccountPermissions && !selectedAccountIsCurrent && canAssignPermissions && selectedAccountIsAssignable &&
                                        <button type="button"
                                                className={`${buttonCls} border border-blue-200 text-blue-700 hover:bg-blue-50`}
                                                onClick={() => {
                                                    setAssignedPermissionIds(selectedAccount.additionalPermissions.map((permission) => permission.permissionId))
                                                    setIsEditingAccountPermissions(true)
                                                }}>Chỉnh sửa</button>}
                                    {selectedAccountIsCurrent &&
                                        <span className="text-[11px] text-amber-700">Quyền của tài khoản hiện tại bị khóa</span>}
                                </div>
                                <p className="mb-2 text-xs text-slate-500">Quyền từ roles được giữ nguyên. Bỏ tích quyền
                                    bổ sung để xóa; tích quyền khác để thêm.</p>
                                {isEditingAccountPermissions ? <>
                                    <div
                                        className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-2">
                                        {editablePermissions.map((permission) => <label key={permission.permissionId}
                                                                                        className={`flex cursor-pointer items-start gap-2 rounded-md p-2 hover:bg-slate-50 ${saving ? "opacity-60" : ""}`}>
                                            <input type="checkbox" className="mt-0.5 accent-blue-600"
                                                   disabled={saving || selectedAccountIsCurrent}
                                                   checked={assignedPermissionIds.includes(permission.permissionId)}
                                                   onChange={(event) => setAssignedPermissionIds((ids) => event.target.checked
                                                       ? [...ids, permission.permissionId]
                                                       : ids.filter((id) => id !== permission.permissionId))}/>
                                            <span><span
                                                className="block text-xs font-medium text-slate-800">{permission.permissionName}</span>
                                                <span
                                                    className="text-[11px] text-slate-500">{permission.permissionCode}</span></span>
                                        </label>)}
                                        {editablePermissions.length === 0 &&
                                            <p className="p-2 text-xs text-slate-500">Các quyền đều đã được cấp qua
                                                roles.</p>}
                                    </div>
                                    <div className="mt-3 flex gap-2">
                                        <button
                                            className={`${buttonCls} flex-1 bg-blue-600 text-white hover:bg-blue-700`}
                                            disabled={saving || selectedAccountIsCurrent}
                                            onClick={() => void saveAccountPermissions()}>
                                            Lưu quyền
                                        </button>
                                        <button className={`${buttonCls} border border-slate-200 text-slate-700`}
                                                disabled={saving} onClick={() => {
                                            setAssignedPermissionIds(selectedAccount.additionalPermissions.map((permission) => permission.permissionId))
                                            setIsEditingAccountPermissions(false)
                                        }}>Hủy
                                        </button>
                                    </div>
                                </> : <div
                                    className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-2">
                                    {effectivePermissions.map((permission) => <div key={permission.permissionCode}
                                                                                   className="flex items-start justify-between gap-3 rounded-md p-2 hover:bg-slate-50">
                                        <span><span
                                            className="block text-xs font-medium text-slate-800">{permission.permissionName}</span><span
                                            className="text-[11px] text-slate-500">{permission.permissionCode}</span></span>
                                        <span
                                            className="shrink-0 text-[10px] text-slate-500">{rolePermissionCodes.has(permission.permissionCode.toUpperCase()) && directPermissionCodes.has(permission.permissionCode.toUpperCase()) ? "Role + bổ sung" : rolePermissionCodes.has(permission.permissionCode.toUpperCase()) ? "Role" : "Bổ sung"}</span>
                                    </div>)}
                                    {effectivePermissions.length === 0 &&
                                        <p className="p-2 text-xs text-slate-500">Tài khoản chưa có quyền nào.</p>}
                                </div>}
                            </section>
                            <section
                                className="order-2 h-full min-h-0 space-y-3 rounded-lg border border-slate-100 p-3 xl:col-start-2 xl:row-start-1">
                                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Thông tin
                                    tài khoản</h2>
                                <div className="rounded-lg bg-slate-50 p-3"><p
                                    className="text-xs text-slate-500">AccountId</p><p
                                    className="mt-1 break-all font-mono text-xs text-slate-800">{selectedAccount.accountId}</p>
                                </div>
                                <div className="rounded-lg bg-slate-50 p-3"><p
                                    className="text-xs text-slate-500">Email</p>
                                    <p className="mt-1 text-sm font-medium text-slate-900">{selectedAccount.accountEmail}</p>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="rounded-lg bg-slate-50 p-3"><p
                                        className="text-xs text-slate-500">Trạng
                                        thái</p><p
                                        className="mt-1 text-sm font-medium">{selectedAccount.accountIsActive ? "Hoạt động" : "Vô hiệu hóa"}</p>
                                    </div>
                                    <div className="rounded-lg bg-slate-50 p-3"><p
                                        className="text-xs text-slate-500">Ngày
                                        tạo</p><p
                                        className="mt-1 text-sm font-medium">{dateLabel(selectedAccount.accountCreatedAt)}</p>
                                    </div>
                                </div>
                                <div className="mt-5 flex gap-2 border-t border-slate-100 pt-4">
                                    {canUpdateAccountStatus && (selectedAccount.accountIsActive ? <button
                                        className={`${buttonCls} border border-red-200 text-red-700 hover:bg-red-50`}
                                        disabled={saving}
                                        onClick={() => void runAction(() => identityApi.deactivateAccountById(selectedAccount.accountId), "Đã vô hiệu hóa tài khoản.").then((succeeded) => {
                                            if (succeeded) setSelectedAccount(null)
                                        })}>Vô hiệu hóa</button> : <button
                                        className={`${buttonCls} border border-emerald-200 text-emerald-700 hover:bg-emerald-50`}
                                        disabled={saving}
                                        onClick={() => void runAction(() => identityApi.activateAccountByEmail(selectedAccount.accountEmail), "Đã kích hoạt tài khoản.").then((succeeded) => {
                                            if (succeeded) setSelectedAccount(null)
                                        })}>Kích hoạt</button>)}
                                    <button
                                        className={`${buttonCls} ml-auto border border-slate-200 text-slate-700 hover:bg-slate-50`}
                                        onClick={() => setSelectedAccount(null)}>Đóng
                                    </button>
                                </div>
                            </section>
                        </div>
                    </div>
                </Modal>}

            {showCreate && <Modal title="Tạo tài khoản" onClose={() => setShowCreate(false)}>
                <ProcessingForm processing={saving} onSubmit={createAccount}>
                    <FormField label="Email"><input className={inputCls} type="email" required maxLength={255}
                                                    value={createForm.email} onChange={(event) => setCreateForm({
                        ...createForm,
                        email: event.target.value
                    })}/></FormField>
                    <FormField label="Mật khẩu"><input className={inputCls} type="password" required
                                                       value={createForm.password} onChange={(event) => setCreateForm({
                        ...createForm,
                        password: event.target.value
                    })}/><span className="mt-1 block text-xs text-slate-500">Theo AccountRules cấu hình tại Identity Backend.</span></FormField>
                    <FormField label="Vai trò"><select className={selectCls} required value={createForm.roleId}
                                                       onChange={(event) => setCreateForm({
                                                           ...createForm,
                                                           roleId: event.target.value
                                                       })}>{creatableRoles.map((role) => <option key={role.roleId}
                                                                                                 value={role.roleId}>{role.roleName}</option>)}</select></FormField>
                    <p className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Backend tạo tài khoản bằng
                        endpoint register và khởi tạo hồ sơ riêng. Họ tên/mã định danh sẽ bổ sung qua API hồ sơ khi
                        luồng đó được bật.</p>
                    <div className="flex justify-end gap-2">
                        <button type="button" className={`${buttonCls} border border-slate-200 text-slate-700`}
                                onClick={() => setShowCreate(false)}>Hủy
                        </button>
                        <button type="submit" className={`${buttonCls} bg-blue-600 text-white`}
                                disabled={saving || !roles.length}>{saving ? "Đang tạo..." : "Tạo và gán vai trò"}</button>
                    </div>
                </ProcessingForm>
            </Modal>}
        </div>
    )
}
