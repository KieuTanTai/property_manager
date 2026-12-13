import type {SubmitEvent} from "react"
import {useEffect, useMemo, useState} from "react"
import {compressImageToDataUrl} from "@/utils/compressImage"
import {identityApi} from "@/api/identity"
import {subscribeToAppToasts} from "@/utils/appToast"
import {accountName} from "@/scripts/identity"
import {formatDateTime} from "@/scripts/format"
import type {AccountProfileOption, UserProfileModel} from "@/types/identity"
import type {
    NotificationModel,
    NotificationRecipientRole,
    NotificationType,
    TicketImageViewerState,
    TicketModel,
    TicketType,
} from "@/types/tickets"
import {ticketApi} from "@/api/ticketAndNotification"
import {useDatabaseMutationVersion} from "@/hooks/useDatabaseMutationVersion"
import {APP_SETTINGS} from "@/config/appSettings"
import {FormField, inputCls, Modal, ModulePageHeader, ProcessingForm, selectCls,} from "./shared"
import {ImageAttachments} from "./ImageAttachments"
import {hasRole} from "@/utils/authorization"
import type {TicketsModuleProps} from "@/types/componentProps"

const button = "rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50"
const ticketTypes: TicketType[] = ["Review", "Complaint", "Violation", "Feedback"]
const ticketLabel: Record<TicketType, string> = {
    Review: "Đánh giá",
    Complaint: "Khiếu nại",
    Violation: "Tố cáo",
    Feedback: "Phản hồi"
}
const ticketTypeBadgeClass: Record<TicketType, string> = {
    Review: "bg-sky-50 text-sky-700 ring-sky-200",
    Complaint: "bg-amber-50 text-amber-800 ring-amber-200",
    Violation: "bg-rose-50 text-rose-700 ring-rose-200",
    Feedback: "bg-violet-50 text-violet-700 ring-violet-200",
}
const notificationLabel: Record<NotificationType, string> = {
    Violation: "Vi phạm",
    Ticket: "Yêu cầu",
    ContractSigned: "Hợp đồng đã ký",
    ContractCanceled: "Hợp đồng đã hủy",
    Other: "Khác",
}
const notificationBadgeClass: Record<NotificationType, string> = {
    Violation: "bg-rose-50 text-rose-700 ring-rose-200",
    Ticket: "bg-sky-50 text-sky-700 ring-sky-200",
    ContractSigned: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    ContractCanceled: "bg-red-100 text-red-900 ring-red-400",
    Other: "bg-violet-50 text-violet-700 ring-violet-200",
}
const notificationRoleLabel: Record<NotificationRecipientRole, string> = {
    Admin: "Admin",
    Manager: "Manager",
    Inspector: "Inspector",
    Employee: "Employee",
    Customer: "Customer",
}
const accountLookupRoles = ["Admin", "Manager", "Inspector", "Employee", "Customer"] as const

export function TicketsModule({
                                  accountId,
                                  customerMode = false,
                                  ownOnly = false,
                                  canReadOwn = false,
                                  canCreateViolation = false,
                                  canHandleContractRequests = false,
                                  notificationsAll = false,
                                  roleCodes = []
                              }: TicketsModuleProps) {
    const mutationVersion = useDatabaseMutationVersion()
    const canCreateTicket = !customerMode && roleCodes.length > 0
    const canViewTickets = !customerMode && (canReadOwn || canCreateTicket || canCreateViolation)
    const isContractEndRequest = (ticket: TicketModel) => /(?:hủy|chấm dứt) hợp đồng/i.test(ticket.ticketContent)
    const [tickets, setTickets] = useState<TicketModel[]>([])
    const [notifications, setNotifications] = useState<NotificationModel[]>([])
    const [accountDisplayNames, setAccountDisplayNames] = useState<Record<string, string>>({})
    const [accountNamesLoaded, setAccountNamesLoaded] = useState(false)
    const [accountNameReload, setAccountNameReload] = useState(0)
    const [accountNameLookupError, setAccountNameLookupError] = useState<string | null>(null)
    const [filter, setFilter] = useState<"all" | "open" | "resolved">("all")
    const [ticketTypeFilter, setTicketTypeFilter] = useState<TicketType | "all">("all")
    const [notificationFilter, setNotificationFilter] = useState<"all" | "unread" | "read">("all")
    const [notificationTypeFilter, setNotificationTypeFilter] = useState<NotificationType | "all">("all")
    const [ticketPage, setTicketPage] = useState(1)
    const [isEditingTicketPage, setIsEditingTicketPage] = useState(false)
    const [ticketPageInput, setTicketPageInput] = useState("1")
    const [notificationPage, setNotificationPage] = useState(1)
    const [isEditingNotificationPage, setIsEditingNotificationPage] = useState(false)
    const [notificationPageInput, setNotificationPageInput] = useState("1")
    const [ticketReload, setTicketReload] = useState(0)
    const [notificationReload, setNotificationReload] = useState(0)
    const [modal, setModal] = useState<"tickets" | "notification" | null>(null)
    const [ticketForm, setTicketForm] = useState({accountId: "", content: "", type: "Feedback" as TicketType})
    const [profileIdInput, setProfileIdInput] = useState("")
    const [ticketProfile, setTicketProfile] = useState<UserProfileModel | null>(null)
    const [profileLookup, setProfileLookup] = useState<"idle" | "loading" | "found" | "notFound" | "error">("idle")
    const [profileLookupError, setProfileLookupError] = useState<string | null>(null)
    const [ticketImages, setTicketImages] = useState<File[]>([])
    const [imageToView, setImageToView] = useState<TicketImageViewerState | null>(null)
    const [loadingTickets, setLoadingTickets] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [ticketLoadError, setTicketLoadError] = useState<string | null>(null)
    const [notificationLoadError, setNotificationLoadError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [loadingNotifications, setLoadingNotifications] = useState(customerMode)
    const [notificationContent, setNotificationContent] = useState("")
    const [notificationType, setNotificationType] = useState<NotificationType>("Other")
    const [selectedRecipientRoles, setSelectedRecipientRoles] = useState<NotificationRecipientRole[]>([])
    const [selectedRecipientAccountIds, setSelectedRecipientAccountIds] = useState<string[]>([])
    const [excludedRecipientAccountIds, setExcludedRecipientAccountIds] = useState<string[]>([])
    const [recipientSearch, setRecipientSearch] = useState("")
    const [recipientRoleFilter, setRecipientRoleFilter] = useState<NotificationRecipientRole | "all">("all")
    const [accountsByRecipientRole, setAccountsByRecipientRole] = useState<Partial<Record<NotificationRecipientRole, AccountProfileOption[]>>>({})
    const [loadingRecipientAccounts, setLoadingRecipientAccounts] = useState(false)
    const [recipientAccountsError, setRecipientAccountsError] = useState<string | null>(null)
    const allowedRecipientRoles = useMemo<NotificationRecipientRole[]>(() => {
        if (hasRole(roleCodes, "Admin")) return ["Admin", "Manager", "Inspector", "Employee", "Customer"]
        if (hasRole(roleCodes, "Manager")) return ["Manager", "Inspector", "Employee", "Customer"]
        if (hasRole(roleCodes, "Inspector")) return ["Employee", "Customer"]
        if (hasRole(roleCodes, "Employee")) return ["Customer"]
        return []
    }, [roleCodes])
    const canCreateNotification = customerMode && Boolean(accountId) && allowedRecipientRoles.length > 0

    useEffect(() => {
        let isCurrent = true
        setAccountNamesLoaded(false)
        setAccountNameLookupError(null)

        void Promise.all(accountLookupRoles.map(async (role) => {
            try {
                return {accounts: await identityApi.getAccountsByRoleCode(role), failed: false}
            } catch {
                return {accounts: [], failed: true}
            }
        })).then((results) => {
            if (!isCurrent) return

            const accounts = results.flatMap((result) => result.accounts)
            setAccountDisplayNames(Object.fromEntries(
                accounts.map((account) => [account.accountId, accountName(account)]),
            ))
            setAccountNameLookupError(
                results.some((result) => result.failed)
                    ? "Không tải được đầy đủ danh sách tài khoản; một số tên có thể chưa hiển thị."
                    : null,
            )
            setAccountNamesLoaded(true)
        })

        return () => {
            isCurrent = false
        }
    }, [accountNameReload])

    useEffect(() => {
        if (!accountId) return
        return subscribeToAppToasts((toast) => {
            if (toast.kind === "notification") setNotificationReload((current) => current + 1)
        })
    }, [accountId])

    useEffect(() => {
        if (modal !== "tickets") {
            setTicketProfile(null)
            setProfileLookup("idle")
            setProfileLookupError(null)
            return
        }

        if (!accountId) {
            setTicketProfile(null)
            setProfileIdInput("")
            setTicketForm((current) => ({...current, accountId: ""}))
            setProfileLookup("notFound")
            setProfileLookupError("Không xác định được tài khoản đang đăng nhập.")
            return
        }

        let isCurrent = true
        setProfileLookup("loading")
        setTicketProfile(null)
        setProfileLookupError(null)
        setTicketForm((current) => ({...current, accountId}))
        void identityApi.getProfileByAccountId(accountId).then((profile) => {
            if (!isCurrent) return
            setTicketProfile(profile)
            setProfileIdInput(profile.userProfileId)
            setTicketForm((current) => ({...current, accountId: profile.userProfileAccountId || accountId}))
            setProfileLookup(profile.userProfileAccountId ? "found" : "notFound")
        }).catch((cause: unknown) => {
            if (!isCurrent) return
            const message = cause instanceof Error ? cause.message : "Không thể tra cứu hồ sơ."
            if (/profile was not found/i.test(message)) {
                setProfileLookup("notFound")
                setProfileLookupError(null)
            } else {
                setProfileLookup("error")
                setProfileLookupError(message)
            }
        })
        return () => {
            isCurrent = false
        }
    }, [accountId, modal])

    useEffect(() => {
        if (customerMode || !canViewTickets) {
            setLoadingTickets(false)
            return
        }

        let isCurrent = true
        if (mutationVersion === 0) setLoadingTickets(true)
        setTicketLoadError(null)
        void ticketApi.tickets().then((items) => {
            if (isCurrent) setTickets([...items].sort((left, right) =>
                Date.parse(right.ticketCreatedAt) - Date.parse(left.ticketCreatedAt)))
        }).catch((cause: unknown) => {
            if (!isCurrent) return
            setTickets([])
            setTicketLoadError(cause instanceof Error ? cause.message : "Không thể tải danh sách yêu cầu.")
        }).finally(() => {
            if (isCurrent) setLoadingTickets(false)
        })
        return () => {
            isCurrent = false
        }
    }, [canViewTickets, customerMode, ticketReload, mutationVersion])

    useEffect(() => {
        if (!customerMode) {
            setLoadingNotifications(false)
            return
        }

        if (!accountId) {
            setNotifications([])
            setNotificationLoadError("Không tìm thấy tài khoản để tải thông báo.")
            setLoadingNotifications(false)
            return
        }

        let isCurrent = true
        if (mutationVersion === 0) setLoadingNotifications(true)
        setNotificationLoadError(null)
        const loadNotifications = notificationsAll
            ? ticketApi.notifications()
            : ticketApi.notificationsByRecipient(accountId)
        void loadNotifications.then((items) => {
            if (isCurrent) {
                setNotifications([...items].sort((left, right) =>
                    Date.parse(right.notificationCreatedAt) - Date.parse(left.notificationCreatedAt)))
            }
        }).catch((cause: unknown) => {
            if (!isCurrent) return
            setNotifications([])
            setNotificationLoadError(cause instanceof Error ? cause.message : "Không thể tải thông báo.")
        }).finally(() => {
            if (isCurrent) setLoadingNotifications(false)
        })
        return () => {
            isCurrent = false
        }
    }, [accountId, customerMode, notificationReload, notificationsAll, mutationVersion])

    useEffect(() => {
        if (modal !== "notification") return
        let isCurrent = true
        setLoadingRecipientAccounts(true)
        setRecipientAccountsError(null)
        void Promise.all(allowedRecipientRoles.map(async (role) =>
            [role, await identityApi.getAccountsByRoleCode(role)] as const,
        )).then((entries) => {
            if (isCurrent) setAccountsByRecipientRole(Object.fromEntries(entries))
        }).catch((cause: unknown) => {
            if (!isCurrent) return
            setAccountsByRecipientRole({})
            setRecipientAccountsError(cause instanceof Error ? cause.message : "Không tải được danh sách tài khoản nhận.")
        }).finally(() => {
            if (isCurrent) setLoadingRecipientAccounts(false)
        })
        return () => {
            isCurrent = false
        }
    }, [allowedRecipientRoles, modal])

    useEffect(() => {
        if (!imageToView) return
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setImageToView(null)
            if (event.key === "ArrowLeft") setImageToView((current) => current ? {
                ...current,
                index: (current.index - 1 + current.urls.length) % current.urls.length
            } : null)
            if (event.key === "ArrowRight") setImageToView((current) => current ? {
                ...current,
                index: (current.index + 1) % current.urls.length
            } : null)
        }
        window.addEventListener("keydown", closeOnEscape)
        return () => window.removeEventListener("keydown", closeOnEscape)
    }, [imageToView])

    const run = async (operation: () => Promise<unknown>, message: string) => {
        setSaving(true)
        setError(null)
        setNotice(null)
        try {
            await operation()
            setNotice(message)
            return true
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Thao tác thất bại.")
            return false
        } finally {
            setSaving(false)
        }
    }

    const createTicket = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        const selectedImages = ticketImages
        const submittedType = new FormData(event.currentTarget).get("type")
        if (typeof submittedType !== "string" || !ticketTypes.includes(submittedType as TicketType)) {
            setError("Vui lòng chọn loại yêu cầu hợp lệ.")
            return
        }
        const selectedContent = ticketForm.content
        const selectedAccountId = ticketForm.accountId
        const done = await run(async () => {
            const imageDataUrls: string[] = await Promise.all(selectedImages.map((file) => compressImageToDataUrl(file, "standard")))
            const created = await ticketApi.createTicket({
                accountId: selectedAccountId,
                content: selectedContent,
                type: submittedType as TicketType
            })
            let ticketMedias = created.ticketMedias ?? []
            if (selectedImages.length > 0) {
                await ticketApi.addTicketMedias(created.ticketId, imageDataUrls)
                ticketMedias = await ticketApi.ticketMedias(created.ticketId)
            }
            setTickets((current) => [{...created, ticketMedias}, ...current])
            setTicketPage(1)
        }, "Đã tạo yêu cầu.")
        if (done) {
            setTicketImages([]);
            setModal(null)
        }
    }
    const markRead = (notification: NotificationModel) => {
        if (!window.confirm("Bạn có chắc chắn muốn đánh dấu thông báo này là đã đọc?")) return

        void run(async () => {
            const updated = await ticketApi.updateNotification(notification, true)
            setNotifications((current) => current.map((item) =>
                item.notificationId === updated.notificationId ? updated : item))
        }, "Đã đánh dấu thông báo đã đọc.")
    }
    const recipientAccounts = useMemo(() => {
        const byAccountId = new Map<string, { account: AccountProfileOption; roles: NotificationRecipientRole[] }>()
        for (const role of allowedRecipientRoles) {
            for (const account of accountsByRecipientRole[role] ?? []) {
                const existing = byAccountId.get(account.accountId)
                if (existing) existing.roles.push(role)
                else byAccountId.set(account.accountId, {account, roles: [role]})
            }
        }
        return [...byAccountId.values()]
    }, [accountsByRecipientRole, allowedRecipientRoles])
    const normalizedRecipientSearch = recipientSearch.trim().toLocaleLowerCase()
    const filteredRecipientAccounts = recipientAccounts.filter(({account, roles}) => {
        if (recipientRoleFilter !== "all" && !roles.includes(recipientRoleFilter)) return false
        if (!normalizedRecipientSearch) return true
        const profile = account.userProfile
        const searchable = [
            account.accountEmail,
            account.accountId,
            profile?.userProfileId,
            profile?.userProfileFirstName,
            profile?.userProfileLastName,
        ].filter(Boolean).join(" ").toLocaleLowerCase()
        return searchable.includes(normalizedRecipientSearch)
    })
    const recipientAccountIds = [...new Set([
        ...selectedRecipientRoles.flatMap((role) => accountsByRecipientRole[role]?.map((account) => account.accountId) ?? [])
            .filter((id) => !excludedRecipientAccountIds.includes(id)),
        ...selectedRecipientAccountIds,
    ])]
    const createNotification = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!accountId || recipientAccountIds.length === 0) return
        const done = await run(async () => {
            const created = await ticketApi.createNotification({
                senderAccountId: accountId,
                content: notificationContent.trim(),
                type: notificationType,
            })
            try {
                await ticketApi.addRecipients(created.notificationId, recipientAccountIds)
            } catch (cause) {
                const detail = cause instanceof Error ? cause.message : "Lỗi không xác định."
                setModal(null)
                throw new Error(`Thông báo đã được tạo nhưng chưa gửi được người nhận. Mã thông báo: ${created.notificationId}. ${detail}`)
            }
            setNotificationReload((current) => current + 1)
        }, `Đã gửi thông báo đến ${recipientAccountIds.length} tài khoản.`)
        if (done) {
            setNotificationContent("")
            setNotificationType("Other")
            setSelectedRecipientRoles([])
            setSelectedRecipientAccountIds([])
            setExcludedRecipientAccountIds([])
            setRecipientSearch("")
            setRecipientRoleFilter("all")
            setModal(null)
        }
    }
    const accountTickets = ownOnly && accountId ? tickets.filter((ticket) => ticket.ticketAccountId === accountId) : tickets
    const filteredTickets = accountTickets.filter((ticket) =>
        (filter === "all" || ticket.ticketIsResolved === (filter === "resolved"))
        && (ticketTypeFilter === "all" || ticket.ticketType === ticketTypeFilter))
    const ticketPageSize = APP_SETTINGS.pagination.defaultPageSize
    const ticketPageCount = Math.max(1, Math.ceil(filteredTickets.length / ticketPageSize))
    const activeTicketPage = Math.min(ticketPage, ticketPageCount)
    const visibleTickets = filteredTickets.slice((activeTicketPage - 1) * ticketPageSize, activeTicketPage * ticketPageSize)
    const filteredNotifications = notifications.filter((notification) =>
        (notificationFilter === "all"
            || notification.notificationIsRead === (notificationFilter === "read"))
        && (notificationTypeFilter === "all" || notification.notificationType === notificationTypeFilter))
    const notificationPageSize = APP_SETTINGS.pagination.defaultPageSize
    const notificationPageCount = Math.max(1, Math.ceil(filteredNotifications.length / notificationPageSize))
    const activeNotificationPage = Math.min(notificationPage, notificationPageCount)
    const visibleNotifications = filteredNotifications.slice(
        (activeNotificationPage - 1) * notificationPageSize,
        activeNotificationPage * notificationPageSize)
    const unreadNotificationCount = notifications.filter((notification) =>
        !notification.notificationIsRead
        && (notificationTypeFilter === "all" || notification.notificationType === notificationTypeFilter)).length

    const accountDisplayName = (id: string) => {
        if (accountDisplayNames[id]) return accountDisplayNames[id]
        if (!accountNamesLoaded) return "Đang tải tên..."
        return accountNameLookupError ? "Không tải được tên" : "Không tìm thấy tài khoản"
    }

    useEffect(() => {
        if (ticketPage !== activeTicketPage) setTicketPage(activeTicketPage)
    }, [activeTicketPage, ticketPage])
    useEffect(() => setTicketPageInput(String(activeTicketPage)), [activeTicketPage])
    useEffect(() => {
        if (notificationPage !== activeNotificationPage) setNotificationPage(activeNotificationPage)
    }, [activeNotificationPage, notificationPage])
    useEffect(() => setNotificationPageInput(String(activeNotificationPage)), [activeNotificationPage])

    const commitTicketPageInput = () => {
        const inputPage = Number(ticketPageInput)
        const nextPage = Number.isFinite(inputPage)
            ? Math.max(1, Math.min(ticketPageCount, Math.trunc(inputPage)))
            : activeTicketPage
        setTicketPage(nextPage)
        setTicketPageInput(String(nextPage))
        setIsEditingTicketPage(false)
    }

    const commitNotificationPageInput = () => {
        const inputPage = Number(notificationPageInput)
        const nextPage = Number.isFinite(inputPage)
            ? Math.max(1, Math.min(notificationPageCount, Math.trunc(inputPage)))
            : activeNotificationPage
        setNotificationPage(nextPage)
        setNotificationPageInput(String(nextPage))
        setIsEditingNotificationPage(false)
    }

    return <div>
        <ModulePageHeader
            title={customerMode ? "Thông báo của tôi" : "Yêu cầu"}
            description={customerMode
                ? `${unreadNotificationCount} thông báo chưa đọc`
                : `${accountTickets.filter((ticket) => !ticket.ticketIsResolved).length} ticket chưa xử lý`}
        >
            {canCreateTicket && <div className="flex gap-2">
                <button className={`${button} bg-blue-600 text-white hover:bg-blue-700`} onClick={() => {
                    setTicketForm({accountId: accountId ?? "", content: "", type: "Feedback"});
                    setProfileIdInput("")
                    setTicketProfile(null)
                    setProfileLookup("idle")
                    setProfileLookupError(null)
                    setTicketImages([]);
                    setModal("tickets")
                }}>Tạo ticket
                </button>
            </div>}
            {canCreateNotification && <button className={`${button} bg-blue-600 text-white hover:bg-blue-700`}
                                              onClick={() => {
                                                  setNotificationContent("")
                                                  setNotificationType("Other")
                                                  setSelectedRecipientRoles([])
                                                  setSelectedRecipientAccountIds([])
                                                  setExcludedRecipientAccountIds([])
                                                  setRecipientSearch("")
                                                  setRecipientRoleFilter("all")
                                                  setModal("notification")
                                              }}>
                Tạo thông báo
            </button>}
        </ModulePageHeader>

        {error && <div role="alert"
                       className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && <div role="status"
                        className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}
        {accountNameLookupError && <div role="alert"
                                        className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span>{accountNameLookupError}</span>
            <button type="button" className={`${button} border border-amber-200 bg-white`}
                    onClick={() => setAccountNameReload((current) => current + 1)}>Thử tải lại tên
            </button>
        </div>}

        {!customerMode && canViewTickets ? <>
            {ticketLoadError && <div role="alert"
                                     className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <span>{ticketLoadError}</span>
                <button type="button" className={`${button} border border-red-200 bg-white`}
                        onClick={() => setTicketReload((current) => current + 1)}>Thử tải lại
                </button>
            </div>}
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200">
                <div role="tablist" aria-label="Lọc trạng thái yêu cầu"
                     className="flex min-w-0 gap-1 overflow-x-auto">
                    {(["all", "open", "resolved"] as const).map((item) =>
                        <button key={item} onClick={() => {
                            setFilter(item)
                            setTicketPage(1)
                        }}
                                role="tab" aria-selected={filter === item}
                                className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${filter === item ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"}`}>{item === "all" ? "Tất cả" : item === "open" ? "Chưa xử lý" : "Đã xử lý"}</button>)}</div>
                <label className="mb-2 flex items-center gap-2 text-sm text-slate-600">
                    <span>Loại yêu cầu</span>
                    <select className={selectCls} aria-label="Lọc theo loại yêu cầu"
                            value={ticketTypeFilter}
                            onChange={(event) => {
                                setTicketTypeFilter(event.target.value as TicketType | "all")
                                setTicketPage(1)
                            }}>
                        <option value="all">Tất cả loại</option>
                        {ticketTypes.map((type) =>
                            <option key={type} value={type}>{ticketLabel[type]}</option>)}
                    </select>
                </label>
            </div>
            <div className="space-y-3">{loadingTickets ? <p className="py-10 text-center text-sm text-slate-500">Đang
                tải...</p> : visibleTickets.map((ticket) => <article key={ticket.ticketId}
                                                                     className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <div className="mb-2 flex flex-wrap items-center gap-2"><span
                            className={`rounded-md px-2 py-1 text-xs font-semibold ring-1 ring-inset ${ticketTypeBadgeClass[ticket.ticketType]}`}>{ticketLabel[ticket.ticketType]}</span><span
                            className="font-mono text-xs text-slate-400">{ticket.ticketId}</span><span
                            className="text-xs text-slate-500">Người yêu cầu: {accountDisplayName(ticket.ticketAccountId)}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm text-slate-800">{ticket.ticketContent}</p><p
                        className="mt-2 text-xs text-slate-400">Tạo
                        lúc {formatDateTime(ticket.ticketCreatedAt)}</p>
                    </div>
                    {ticket.ticketIsResolved ?
                        <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">Đã xử lý</span> :
                        <div className="flex flex-col items-end gap-2">
                            <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">Chưa xử lý</span>
                            {!ownOnly && <button className={`${button} bg-blue-600 text-white`}
                                                 disabled={saving || (isContractEndRequest(ticket) && !canHandleContractRequests)}
                                                 onClick={() => void run(async () => {
                                                     const updated = await ticketApi.updateTicket(ticket, true)
                                                     setTickets((current) => current.map((item) => item.ticketId === updated.ticketId
                                                         ? {...updated, ticketMedias: item.ticketMedias}
                                                         : item))
                                                 }, "Đã xử lý ticket.")}>{isContractEndRequest(ticket) && !canHandleContractRequests ? "Thiếu quyền xử lý" : "Đánh dấu xử lý"}</button>}
                        </div>}</div>
                {ticket.ticketMedias.length > 0 &&
                    <div className="mt-3 flex flex-wrap gap-2">{ticket.ticketMedias.map((media, index) => <button
                        key={media.ticketMediaId} type="button" onClick={() => setImageToView({
                        urls: ticket.ticketMedias.map((item) => item.ticketMediaImageUrl),
                        index
                    })} aria-label={`Xem ảnh ${index + 1} đính kèm`}
                        className="h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"><img
                        src={media.ticketMediaImageUrl} alt={`Ảnh ${index + 1} đính kèm ticket`}
                        className="h-full w-full object-cover"/></button>)}</div>}
            </article>)}{!loadingTickets && !ticketLoadError && filteredTickets.length === 0 &&
                <p className="rounded-xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-500">Không
                    có ticket.</p>}</div>
            {!loadingTickets && filteredTickets.length > ticketPageSize && <nav aria-label="Phân trang yêu cầu"
                                                                                className="mt-4 flex justify-center border-t border-slate-100 px-3 py-3">
                <div className="flex items-center justify-center gap-4 text-sm">
                    <button type="button" aria-label="Trang trước" disabled={activeTicketPage <= 1}
                            onClick={() => setTicketPage((current) => Math.max(1, current - 1))}
                            className="rounded-md border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                             className="h-4 w-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6"/>
                        </svg>
                    </button>
                    <span aria-live="polite" className="min-w-20 text-center text-slate-600">
                        {isEditingTicketPage ? <input
                            aria-label="Chuyển đến trang"
                            type="number"
                            min={1}
                            max={ticketPageCount}
                            step={1}
                            autoFocus
                            value={ticketPageInput}
                            onChange={(event) => setTicketPageInput(event.target.value)}
                            onBlur={commitTicketPageInput}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") commitTicketPageInput()
                                if (event.key === "Escape") {
                                    setTicketPageInput(String(activeTicketPage))
                                    setIsEditingTicketPage(false)
                                }
                            }}
                            className="w-12 rounded border border-blue-300 px-1 py-0.5 text-center font-semibold text-blue-600 outline-none focus:ring-2 focus:ring-blue-200"
                        /> : <button
                            type="button"
                            aria-label={`Trang hiện tại ${activeTicketPage}, bấm để nhập số trang`}
                            onClick={() => {
                                setTicketPageInput(String(activeTicketPage))
                                setIsEditingTicketPage(true)
                            }}
                            className="rounded px-1 font-semibold text-blue-600 hover:bg-blue-50"
                        >{activeTicketPage}</button>}
                        <span className="mx-1">/</span>
                        {ticketPageCount}
                    </span>
                    <button type="button" aria-label="Trang sau" disabled={activeTicketPage >= ticketPageCount}
                            onClick={() => setTicketPage((current) => Math.min(ticketPageCount, current + 1))}
                            className="rounded-md border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                             className="h-4 w-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6"/>
                        </svg>
                    </button>
                </div>
            </nav>}
        </> : <>
            {notificationLoadError && <div role="alert"
                                           className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <span>{notificationLoadError}</span>
                {accountId && <button type="button" className={`${button} border border-red-200 bg-white`}
                                      onClick={() => setNotificationReload((current) => current + 1)}>Thử tải
                    lại</button>}
            </div>}
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200">
                <div role="tablist" aria-label="Lọc trạng thái thông báo"
                     className="flex min-w-0 gap-1 overflow-x-auto">
                    {(["all", "unread", "read"] as const).map((item) =>
                        <button key={item} type="button" onClick={() => {
                            setNotificationFilter(item)
                            setNotificationPage(1)
                        }}
                                role="tab" aria-selected={notificationFilter === item}
                                className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${notificationFilter === item ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"}`}>
                            {item === "all" ? "Tất cả" : item === "unread" ? "Chưa đọc" : "Đã đọc"}
                        </button>)}
                </div>
                <label className="mb-2 flex items-center gap-2 text-sm text-slate-600">
                    <span>Loại thông báo</span>
                    <select className={selectCls} aria-label="Lọc theo loại thông báo"
                            value={notificationTypeFilter}
                            onChange={(event) => {
                                setNotificationTypeFilter(event.target.value as NotificationType | "all")
                                setNotificationPage(1)
                            }}>
                        <option value="all">Tất cả loại</option>
                        {Object.entries(notificationLabel).map(([type, label]) =>
                            <option key={type} value={type}>{label}</option>)}
                    </select>
                </label>
            </div>
            <div className="space-y-3">{loadingNotifications ?
                <p className="py-10 text-center text-sm text-slate-500">Đang
                    tải...</p> : visibleNotifications.map((item) =>
                    <article key={item.notificationId}
                             className={`rounded-xl border bg-white p-5 ${item.notificationIsRead ? "border-slate-100" : "border-blue-200"}`}>
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <div className="mb-2 flex flex-wrap items-center gap-2"><span
                                    className={`rounded-md px-2 py-1 text-xs font-semibold ring-1 ring-inset ${notificationBadgeClass[item.notificationType]}`}>{notificationLabel[item.notificationType]}</span><span
                                    className="font-mono text-xs text-slate-400">{item.notificationId}</span><span
                                    className="text-xs text-slate-500">Người gửi: {accountDisplayName(item.notificationSenderAccountId)}</span>
                                </div>
                                <p className="text-sm text-slate-800">{item.notificationContent}</p><p
                                className="mt-2 text-xs text-slate-500">{formatDateTime(item.notificationCreatedAt)}</p>
                            </div>
                            {item.notificationIsRead ? <span className="text-xs text-slate-400">Đã đọc</span> :
                                <button className={`${button} bg-slate-900 text-white`} disabled={saving}
                                        onClick={() => markRead(item)}>Đánh dấu đã đọc</button>}</div>
                    </article>)}{!loadingNotifications && !notificationLoadError && visibleNotifications.length === 0 &&
                <p className="rounded-xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-500">Không
                    có thông báo.</p>}</div>
            {!loadingNotifications && filteredNotifications.length > notificationPageSize && <nav
                aria-label="Phân trang thông báo"
                className="mt-4 flex justify-center border-t border-slate-100 px-3 py-3">
                <div className="flex items-center justify-center gap-4 text-sm">
                    <button type="button" aria-label="Trang thông báo trước" disabled={activeNotificationPage <= 1}
                            onClick={() => setNotificationPage((current) => Math.max(1, current - 1))}
                            className="rounded-md border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                             className="h-4 w-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6"/>
                        </svg>
                    </button>
                    <span aria-live="polite" className="min-w-20 text-center text-slate-600">
                        {isEditingNotificationPage ? <input
                            aria-label="Chuyển đến trang thông báo"
                            type="number"
                            min={1}
                            max={notificationPageCount}
                            step={1}
                            autoFocus
                            value={notificationPageInput}
                            onChange={(event) => setNotificationPageInput(event.target.value)}
                            onBlur={commitNotificationPageInput}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") commitNotificationPageInput()
                                if (event.key === "Escape") {
                                    setNotificationPageInput(String(activeNotificationPage))
                                    setIsEditingNotificationPage(false)
                                }
                            }}
                            className="w-12 rounded border border-blue-300 px-1 py-0.5 text-center font-semibold text-blue-600 outline-none focus:ring-2 focus:ring-blue-200"
                        /> : <button
                            type="button"
                            aria-label={`Trang thông báo hiện tại ${activeNotificationPage}, bấm để nhập số trang`}
                            onClick={() => {
                                setNotificationPageInput(String(activeNotificationPage))
                                setIsEditingNotificationPage(true)
                            }}
                            className="rounded px-1 font-semibold text-blue-600 hover:bg-blue-50"
                        >{activeNotificationPage}</button>}
                        <span className="mx-1">/</span>
                        {notificationPageCount}
                    </span>
                    <button type="button" aria-label="Trang thông báo sau"
                            disabled={activeNotificationPage >= notificationPageCount}
                            onClick={() => setNotificationPage((current) =>
                                Math.min(notificationPageCount, current + 1))}
                            className="rounded-md border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                             className="h-4 w-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6"/>
                        </svg>
                    </button>
                </div>
            </nav>}
        </>}

        {modal === "notification" && canCreateNotification &&
            <Modal title="Tạo thông báo" onClose={() => setModal(null)} wide>
                <ProcessingForm processing={saving || loadingRecipientAccounts} onSubmit={createNotification}>
                    <FormField label="Loại thông báo">
                        <select className={selectCls} value={notificationType}
                                onChange={(event) => setNotificationType(event.target.value as NotificationType)}>
                            {Object.entries(notificationLabel).map(([type, label]) =>
                                <option key={type} value={type}>{label}</option>)}
                        </select>
                    </FormField>
                    <FormField label="Nội dung thông báo">
                    <textarea className={inputCls} required maxLength={255} rows={4}
                              value={notificationContent}
                              onChange={(event) => setNotificationContent(event.target.value)}
                              placeholder="Nhập nội dung (tối đa 255 ký tự)"/>
                    </FormField>
                    <fieldset className="mb-5">
                        <legend className="mb-2 text-sm font-medium text-slate-700">Vai trò người nhận</legend>
                        <p className="mb-3 text-xs text-slate-500">
                            Chỉ tài khoản thuộc các vai trò được phép dưới đây mới có thể được chọn.
                        </p>
                        {loadingRecipientAccounts ?
                            <p role="status" className="text-sm text-slate-500">Đang tải tài khoản...</p>
                            : recipientAccountsError ?
                                <p role="alert" className="text-sm text-red-700">{recipientAccountsError}</p>
                                : <div className="grid gap-2 sm:grid-cols-2">
                                    {allowedRecipientRoles.map((role) => {
                                        const count = accountsByRecipientRole[role]?.length ?? 0
                                        const checked = selectedRecipientRoles.includes(role)
                                        return <label key={role}
                                                      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${count ? "border-slate-200" : "border-slate-100 text-slate-400"}`}>
                                        <span className="flex items-center gap-2">
                                            <input type="checkbox" checked={checked} disabled={count === 0}
                                                   onChange={(event) => setSelectedRecipientRoles((current) =>
                                                       event.target.checked
                                                           ? [...current, role]
                                                           : current.filter((item) => item !== role))}/>
                                            {notificationRoleLabel[role]}
                                        </span>
                                            <span className="text-xs text-slate-500">{count} tài khoản</span>
                                        </label>
                                    })}
                                </div>}
                        <p className="mt-2 text-xs text-slate-500">
                            Tổng người nhận: {recipientAccountIds.length} tài khoản
                        </p>
                        <div className="mt-4 rounded-xl border border-slate-200 p-3">
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                    className={`${inputCls} min-w-0 flex-1`}
                                    value={recipientSearch}
                                    onChange={(event) => setRecipientSearch(event.target.value)}
                                    placeholder="Tìm theo Gmail, mã hồ sơ hoặc tên"
                                    aria-label="Tìm người nhận theo Gmail, mã hồ sơ hoặc tên"
                                />
                                <select
                                    className={`${selectCls} sm:w-48`}
                                    value={recipientRoleFilter}
                                    onChange={(event) => setRecipientRoleFilter(event.target.value as NotificationRecipientRole | "all")}
                                    aria-label="Lọc người nhận theo vai trò"
                                >
                                    <option value="all">Tất cả vai trò</option>
                                    {allowedRecipientRoles.map((role) => <option key={role}
                                                                                 value={role}>{notificationRoleLabel[role]}</option>)}
                                </select>
                            </div>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs text-slate-500">Hoặc chọn người nhận riêng lẻ theo kết quả
                                    lọc.</p>
                                <div className="flex gap-2">
                                    <button type="button"
                                            className="text-xs font-semibold text-blue-700 hover:underline"
                                            onClick={() => setSelectedRecipientAccountIds((current) => [...new Set([...current, ...filteredRecipientAccounts.map(({account}) => account.accountId)])])}
                                            disabled={!filteredRecipientAccounts.length}>Chọn tất cả kết quả
                                    </button>
                                    <button type="button"
                                            className="text-xs font-semibold text-slate-600 hover:underline"
                                            onClick={() => setSelectedRecipientAccountIds([])}>Bỏ chọn cá nhân
                                    </button>
                                </div>
                            </div>
                            {loadingRecipientAccounts ? (
                                <p className="py-4 text-center text-sm text-slate-500">Đang tải người nhận...</p>
                            ) : recipientAccountsError ? null : filteredRecipientAccounts.length === 0 ? (
                                    <p className="py-4 text-center text-sm text-slate-500">Không tìm thấy tài khoản phù
                                        hợp.</p>
                                ) :
                                <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-100">
                                    {filteredRecipientAccounts.map(({account, roles}) => {
                                        const profile = account.userProfile
                                        const name = [profile?.userProfileFirstName, profile?.userProfileLastName].filter(Boolean).join(" ")
                                        const isRoleSelected = roles.some((role) => selectedRecipientRoles.includes(role))
                                        const checked = (isRoleSelected && !excludedRecipientAccountIds.includes(account.accountId))
                                            || selectedRecipientAccountIds.includes(account.accountId)
                                        return <li key={account.accountId}>
                                            <label
                                                className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                                                <input type="checkbox" checked={checked}
                                                       onChange={(event) => {
                                                           const isChecked = event.target.checked
                                                           setSelectedRecipientAccountIds((current) => isChecked
                                                               ? [...new Set([...current, account.accountId])]
                                                               : current.filter((id) => id !== account.accountId))
                                                           setExcludedRecipientAccountIds((current) => isChecked
                                                               ? current.filter((id) => id !== account.accountId)
                                                               : isRoleSelected ? [...new Set([...current, account.accountId])] : current)
                                                       }}/>
                                                <span className="min-w-0 flex-1">
                                                <span
                                                    className="block truncate text-sm font-medium text-slate-800">{account.accountEmail}</span>
                                                <span
                                                    className="block truncate text-xs text-slate-500">{name || "Chưa có hồ sơ"} · Hồ sơ: {profile?.userProfileId ?? "Chưa liên kết"}</span>
                                            </span>
                                                <span
                                                    className="shrink-0 text-xs text-slate-500">{roles.map((role) => notificationRoleLabel[role]).join(", ")}</span>
                                            </label>
                                        </li>
                                    })}
                                </ul>}
                            <p className="mt-2 text-xs text-slate-500">Đã chọn
                                riêng: {selectedRecipientAccountIds.length} tài khoản</p>
                        </div>
                    </fieldset>
                    <div className="flex justify-end gap-2">
                        <button type="button" className={`${button} border border-slate-200`}
                                onClick={() => setModal(null)}>Hủy
                        </button>
                        <button className={`${button} bg-blue-600 text-white`}
                                disabled={saving || loadingRecipientAccounts || !!recipientAccountsError
                                    || !notificationContent.trim() || recipientAccountIds.length === 0}>
                            {saving ? "Đang gửi..." : "Gửi thông báo"}
                        </button>
                    </div>
                </ProcessingForm>
            </Modal>}

        {modal === "tickets" && <Modal title="Tạo ticket" onClose={() => setModal(null)}>
            <ProcessingForm processing={saving} onSubmit={createTicket}>
                <FormField label="Mã hồ sơ người dùng">
                    <input className={inputCls} readOnly disabled value={profileIdInput}
                           placeholder="Đang lấy mã hồ sơ của bạn..."/>
                    {profileLookup === "loading" &&
                        <p role="status" className="mt-1 text-xs text-slate-500">Đang kiểm tra hồ sơ...</p>}
                    {profileLookup === "notFound" &&
                        <p role="alert" className="mt-1 text-xs text-red-600">Không tìm thấy hồ sơ với mã này.</p>}
                    {profileLookupError &&
                        <p role="alert" className="mt-1 text-xs text-red-600">{profileLookupError}</p>}
                </FormField>
                <FormField label="Tài khoản">
                    <input className={inputCls} disabled readOnly value={ticketForm.accountId}
                           placeholder="Đang lấy tài khoản của bạn..."/>
                </FormField>
                <FormField label="Loại ticket"><select className={selectCls} name="type" required
                                                       value={ticketForm.type}
                                                       onChange={(event) => setTicketForm((current) => ({
                                                           ...current,
                                                           type: event.target.value as TicketType
                                                       }))}>{ticketTypes.filter((type) => type !== "Violation" || canCreateViolation).map((type) =>
                    <option key={type}
                            value={type}>{ticketLabel[type]}</option>)}</select></FormField>
                <FormField label="Nội dung"><textarea className={inputCls} required maxLength={255} rows={4}
                                                      value={ticketForm.content} onChange={(event) => setTicketForm({
                    ...ticketForm,
                    content: event.target.value
                })}/></FormField>
                <FormField label="Ảnh đính kèm"><ImageAttachments files={ticketImages}
                                                                  onChange={setTicketImages}/></FormField>
                <div className="flex justify-end gap-2">
                    <button type="button" className={`${button} border border-slate-200`}
                            onClick={() => setModal(null)}>Hủy
                    </button>
                    <button className={`${button} bg-blue-600 text-white`}
                            disabled={saving || !ticketForm.accountId || profileLookup !== "found"}>
                        {saving ? "Đang tải ảnh..." : "Tạo ticket"}</button>
                </div>
            </ProcessingForm>
        </Modal>}

        {imageToView && <div role="dialog" aria-modal="true"
                             aria-label={`Ảnh ${imageToView.index + 1} trong ${imageToView.urls.length} ảnh đính kèm`}
                             onClick={() => setImageToView(null)}
                             className="fixed inset-0 z-[80] flex items-center justify-center bg-black/95 p-4">
            <button type="button" aria-label="Đóng ảnh" onClick={() => setImageToView(null)}
                    className="absolute right-5 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-3xl text-white">&times;</button>
            <img src={imageToView.urls[imageToView.index]} alt={`Ảnh ${imageToView.index + 1} đính kèm ticket`}
                 onClick={(event) => event.stopPropagation()}
                 className="max-h-[calc(100vh-3rem)] max-w-[calc(100vw-3rem)] object-contain"/>
            {imageToView.urls.length > 1 && <>
                <button type="button" aria-label="Ảnh trước" onClick={(event) => {
                    event.stopPropagation();
                    setImageToView((current) => current ? {
                        ...current,
                        index: (current.index - 1 + current.urls.length) % current.urls.length
                    } : null)
                }}
                        className="absolute left-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-3xl text-white">‹
                </button>
                <button type="button" aria-label="Ảnh tiếp theo" onClick={(event) => {
                    event.stopPropagation();
                    setImageToView((current) => current ? {
                        ...current,
                        index: (current.index + 1) % current.urls.length
                    } : null)
                }}
                        className="absolute right-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-3xl text-white">›
                </button>
                <span
                    className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-sm text-white">{imageToView.index + 1} / {imageToView.urls.length}</span>
            </>}
        </div>}
    </div>
}
