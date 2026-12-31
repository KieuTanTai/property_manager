import type {SubmitEvent} from "react"
import {useEffect, useMemo, useRef, useState} from "react"
import debounce from "lodash.debounce"
import {contractApi} from "@/api/contracts.ts"
import {identityApi} from "@/api/identity.ts"
import {ticketApi} from "@/api/ticketAndNotification"
import {premiseApi} from "@/api/premise"
import {useDatabaseMutationVersion} from "@/hooks/useDatabaseMutationVersion"
import type {AccountProfileOption} from "@/types/identity.ts"
import type {
    ContractForm,
    ContractModel,
    ContractsModuleProps,
    ContractStatus,
    RegulationModel
} from "@/types/contracts.ts"
import {recordStatuses, statuses} from "@/types/contracts.ts";
import type {PremiseModel} from "@/types/premise"
import {
    BaseTable,
    ContractStatusBadge,
    contractStatusColors,
    DateInput,
    FormField,
    inputCls,
    Modal,
    ModulePageHeader,
    MoneyInput,
    ProcessingForm,
    selectCls
} from "./shared"
import {formatProfileFullName} from "@/scripts/identity"
import {allowedContractStatuses, canManuallyUpdateExpiredContract, toDateInput} from "@/scripts/contracts.ts"
import {fmt, formatDate, formatDateTime} from "@/scripts/format.ts"
import {APP_SETTINGS} from "@/config/appSettings.ts"
import {CustomerContractEndAction} from "./CustomerContractEndAction"

const emptyForm: ContractForm = {
    accountId: "",
    deposit: "",
    rentalPrice: "",
    premiseReturnDate: "",
    status: "PendingApproval",
    terminationDate: "",
    regulationIds: [],
    premiseIds: []
}
const button = "rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50"
const pendingContractActionLabels = {
    Approve: "chuyển sang chờ ký",
    Reject: "hủy",
    Sign: "ký",
    Cancel: "hủy",
} as const
type PendingContractAction = keyof typeof pendingContractActionLabels

const editableContractStatuses: ContractStatus[] = ["PendingApproval", "PendingSignature", "Signed"]
const canEditContract = (contract: ContractModel) => editableContractStatuses.includes(contract.contractStatus)

export function ContractsModule({
                                    accountId,
                                    readOnly = false,
                                    canCreate = !readOnly,
                                    canUpdate = !readOnly,
                                    ownOnly = readOnly,
                                    canRequestCustomerEnd = ownOnly,
                                    canSignPendingContract = false,
                                    canCancelPendingContract = false
                                }: ContractsModuleProps) {
    const mutationVersion = useDatabaseMutationVersion(true)
    const hasLoadedContracts = useRef(false)
    const [contracts, setContracts] = useState<ContractModel[]>([])
    const [regulations, setRegulations] = useState<RegulationModel[]>([])
    const [premises, setPremises] = useState<PremiseModel[]>([])
    const [contractPremises, setContractPremises] = useState<Array<Pick<PremiseModel, "premiseId" | "premiseName" | "premiseBasePrice" | "premiseArea" | "premiseFloor" | "premisePosition" | "premiseStatus">>>([])
    const [customerAccounts, setCustomerAccounts] = useState<AccountProfileOption[]>([])
    const [contractPremiseCounts, setContractPremiseCounts] = useState<Record<string, number | null>>({})
    const [filter, setFilter] = useState<ContractStatus | "all">("all")
    const [selected, setSelected] = useState<ContractModel | null>(null)
    const [modal, setModal] = useState<"add" | "detail" | null>(null)
    const [editing, setEditing] = useState(false)
    const [isDepositManual, setIsDepositManual] = useState(false)
    const [form, setForm] = useState<ContractForm>(emptyForm)
    const [customerIdentityInput, setCustomerIdentityInput] = useState("")
    const [debouncedCustomerIdentityInput, setDebouncedCustomerIdentityInput] = useState("")
    const updateDebouncedCustomerIdentityInput = useMemo(
        () => debounce(setDebouncedCustomerIdentityInput, APP_SETTINGS.debounceDelayMs),
        [],
    )
    useEffect(() => () => updateDebouncedCustomerIdentityInput.cancel(), [updateDebouncedCustomerIdentityInput])
    const [customerPickerOpen, setCustomerPickerOpen] = useState(false)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [pendingContractAction, setPendingContractAction] = useState<PendingContractAction | null>(null)
    const [pendingContractStep, setPendingContractStep] = useState<0 | 1 | 2>(0)
    const [pendingContractBusy, setPendingContractBusy] = useState(false)
    const [pendingContractError, setPendingContractError] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)

    useEffect(() => {
        let active = true
        const load = async () => {
            if (!hasLoadedContracts.current) setLoading(true)
            setError(null)
            try {
                const [allContracts, allRegulations] = await Promise.all([
                    (async () => {
                        const items: ContractModel[] = []
                        let cursor: string | null = null
                        do {
                            const page = await contractApi.contracts(cursor, undefined, true)
                            items.push(...page.items)
                            cursor = page.isHasMore ? page.nextCursor : null
                        } while (cursor)
                        return items
                    })(),
                    (async () => {
                        const items: RegulationModel[] = []
                        let cursor: string | null = null
                        do {
                            const page = await contractApi.regulations(cursor)
                            items.push(...page.items)
                            cursor = page.isHasMore ? page.nextCursor : null
                        } while (cursor)
                        return items
                    })(),
                ])
                if (active) {
                    const normalizedAccountId = accountId?.trim().toLowerCase()
                    setContracts(ownOnly && normalizedAccountId
                        ? allContracts.filter((item) => item.contractAccountId.trim().toLowerCase() === normalizedAccountId)
                        : allContracts)
                    setRegulations(allRegulations)
                    const visibleContracts = ownOnly && normalizedAccountId
                        ? allContracts.filter((item) => item.contractAccountId.trim().toLowerCase() === normalizedAccountId)
                        : allContracts
                    setSelected((current) => current
                        ? visibleContracts.find((item) => item.contractId === current.contractId) ?? null
                        : current)
                }
            } catch (cause) {
                if (active) setError(cause instanceof Error ? cause.message : "Không tải được hợp đồng.")
            } finally {
                if (active) {
                    hasLoadedContracts.current = true
                    setLoading(false)
                }
            }
        }
        void load()
        return () => {
            active = false
        }
    }, [accountId, ownOnly, mutationVersion])

    useEffect(() => {
        let active = true
        void premiseApi.getPremise().then((items) => {
            if (active) setPremises(items)
        }).catch((cause) => {
            if (active) setError(cause instanceof Error ? cause.message : "Không tải được mặt bằng.")
        })
        return () => {
            active = false
        }
    }, [mutationVersion])

    useEffect(() => {
        if (modal !== "detail" || !selected) return
        let active = true
        void premiseApi.premisesByContract(selected.contractId)
            .then((items) => {
                if (active) setContractPremises(items)
            })
            .catch(() => {
                if (active) setContractPremises([])
            })
        return () => {
            active = false
        }
    }, [modal, mutationVersion, selected?.contractId])

    useEffect(() => {
        let active = true
        const loadCustomerAccounts = async () => {
            try {
                const accounts = await identityApi.getAccountsByRoleCode("Customer")
                if (active) setCustomerAccounts(accounts)
            } catch (cause) {
                if (active) setError(cause instanceof Error ? cause.message : "Không tải được danh sách khách hàng.")
            }
        }
        void loadCustomerAccounts()
        return () => {
            active = false
        }
    }, [])

    useEffect(() => {
        let active = true
        void Promise.all(contracts.map(async (contract) => {
            try {
                const items = await premiseApi.premisesByContract(contract.contractId)
                return [contract.contractId, items.length] as const
            } catch {
                return [contract.contractId, null] as const
            }
        })).then((entries) => {
            if (active) setContractPremiseCounts(Object.fromEntries(entries))
        })
        return () => {
            active = false
        }
    }, [contracts])

    const visibleContracts = contracts
    const filtered = visibleContracts.filter((item) => filter === "all" || item.contractStatus === filter)
    const selectedAccount = customerAccounts.find((item) => item.accountId.toLowerCase() === form.accountId.toLowerCase())
    const selectedAccountName = selectedAccount
        ? formatProfileFullName(selectedAccount.userProfile) || selectedAccount.accountEmail
        : ""
    const selectedContractAccount = selected
        ? customerAccounts.find((item) => item.accountId.toLowerCase() === selected.contractAccountId.toLowerCase())
        : undefined
    const getTenantName = (contract: ContractModel) => {
        if (ownOnly && contract.contractAccountId.toLowerCase() === accountId?.toLowerCase()) return "Bạn"
        const account = customerAccounts.find((item) =>
            item.accountId.toLowerCase() === contract.contractAccountId.toLowerCase(),
        )
        return formatProfileFullName(account?.userProfile) || account?.accountEmail || "Không rõ khách thuê"
    }
    const activeRegulations = regulations.filter((item) => item.regulationIsActive)
    const allActiveRegulationsSelected = activeRegulations.length > 0 && activeRegulations.every((item) => form.regulationIds.includes(item.regulationId))
    const customerSuggestions = customerAccounts.filter((account) => {
        if (!account.userProfile?.userProfileId.trim()) return false
        const query = debouncedCustomerIdentityInput.trim().toLocaleLowerCase()
        if (!query) return true
        return [account.userProfile?.userProfileId, formatProfileFullName(account.userProfile), account.accountEmail]
            .some((value) => value?.toLocaleLowerCase().includes(query))
    })
    const calculateDefaultDeposit = (rent: number) =>
        String(Math.round(rent * APP_SETTINGS.contract.defaultDepositPercentage / 100))
    const openCreate = () => {
        setIsDepositManual(false)
        setForm({
            ...emptyForm,
            regulationIds: regulations.filter((item) => item.regulationIsActive).map((item) => item.regulationId),
            premiseIds: []
        });
        setCustomerIdentityInput("")
        setCustomerPickerOpen(false)
        setEditing(false);
        setModal("add")
    }
    const openDetail = (item: ContractModel) => {
        setSelected(item);
        setContractPremises([])
        void premiseApi.premisesByContract(item.contractId).then((items) => setContractPremises(items)).catch(() => setContractPremises([]))
        setEditing(false);
        setModal("detail")
    }
    const startEdit = () => {
        if (!selected || !canEditContract(selected)) return
        const customerAccount = customerAccounts.find((item) => item.accountId.toLowerCase() === selected.contractAccountId.toLowerCase())
        setCustomerIdentityInput(customerAccount?.userProfile?.userProfileId ?? "")
        setForm({
            accountId: selected.contractAccountId,
            deposit: String(selected.contractDeposit),
            rentalPrice: String(selected.contractRentalPrice),
            premiseReturnDate: toDateInput(selected.contractPremiseReturnDate),
            status: selected.contractStatus,
            terminationDate: toDateInput(selected.contractTerminationDate ?? ""),
            regulationIds: selected.contractRegulations.map((regulation) => regulation.regulationId),
            premiseIds: []
        })
        setEditing(true)
    }
    const startPendingContractAction = (action: PendingContractAction) => {
        setPendingContractAction(action)
        setPendingContractStep(1)
        setPendingContractError(null)
    }
    const dismissPendingContractAction = () => {
        if (pendingContractBusy) return
        setPendingContractStep(0)
        setPendingContractAction(null)
        setPendingContractError(null)
    }
    const createPendingContractNotification = async (action: "Sign" | "Cancel") => {
        const [managers, admins] = await Promise.all([
            identityApi.getAccountsByRoleCode("Manager"),
            identityApi.getAccountsByRoleCode("Admin"),
        ])
        const recipientIds = [...new Set([...managers, ...admins]
            .map((account) => account.accountId)
            .filter((id) => id && id.toLowerCase() !== (accountId ?? selected?.contractAccountId ?? "").toLowerCase()))]
        if (recipientIds.length === 0) throw new Error("Không tìm thấy tài khoản Admin hoặc Manager để nhận thông báo.")

        const profileId = selectedContractAccount?.userProfile?.userProfileId || "chưa có mã hồ sơ"
        const customerName = formatProfileFullName(selectedContractAccount?.userProfile)
            || selectedContractAccount?.accountEmail
            || "khách thuê"
        const actionText = action === "Sign" ? "đã ký" : "đã hủy"
        const prefix = `Hồ sơ ${profileId} - khách thuê `
        const suffix = ` ${actionText} hợp đồng ${selected?.contractId ?? ""}`
        const content = `${prefix}${customerName.slice(0, Math.max(1, 255 - prefix.length - suffix.length))}${suffix}`
        const notification = await ticketApi.createNotification({
            senderAccountId: accountId ?? selected?.contractAccountId ?? "",
            content,
            type: action === "Sign" ? "ContractSigned" : "ContractCanceled",
        })
        await ticketApi.addRecipients(notification.notificationId, recipientIds)
    }
    const executePendingContractAction = async () => {
        if (!selected || !pendingContractAction || pendingContractBusy) return
        if (pendingContractStep === 1) {
            setPendingContractStep(2)
            return
        }
        setPendingContractBusy(true)
        setPendingContractError(null)
        try {
            const isStaffAction = pendingContractAction === "Approve" || pendingContractAction === "Reject"
            if (isStaffAction
                ? ownOnly || !canUpdate || selected.contractStatus !== "PendingApproval"
                : !ownOnly || selected.contractStatus !== "PendingSignature" ||
                (pendingContractAction === "Sign" ? !canSignPendingContract : !canCancelPendingContract)) return

            const updated = isStaffAction
                ? await contractApi.updateContract(selected.contractId, {
                    accountId: selected.contractAccountId,
                    deposit: selected.contractDeposit,
                    rentalPrice: selected.contractRentalPrice,
                    premiseReturnDate: selected.contractPremiseReturnDate,
                    terminationDate: null,
                    status: pendingContractAction === "Approve" ? "PendingSignature" : "Canceled",
                })
                : await contractApi.handleCustomerPendingContractAction(selected.contractId, pendingContractAction)
            const next = isStaffAction ? {
                ...updated,
                contractViolations: selected.contractViolations,
                contractInvoices: selected.contractInvoices,
            } : updated
            setContracts((current) => current.map((item) => item.contractId === next.contractId ? next : item))
            setSelected(next)
            setPendingContractStep(0)
            setPendingContractAction(null)
            if (isStaffAction) {
                setNotice(pendingContractAction === "Approve" ? "Đã chuyển hợp đồng sang chờ ký." : "Đã hủy hợp đồng.")
                return
            }
            const successMessage = pendingContractAction === "Sign" ? "Đã xác nhận ký hợp đồng." : "Đã hủy hợp đồng."
            try {
                await createPendingContractNotification(pendingContractAction)
                setNotice(successMessage)
            } catch (cause) {
                const detail = cause instanceof Error ? cause.message : "không gửi được thông báo"
                setNotice(`${successMessage} Tuy nhiên, ${detail}`)
            }
        } catch (cause) {
            setPendingContractError(cause instanceof Error ? cause.message : "Không thể cập nhật hợp đồng.")
        } finally {
            setPendingContractBusy(false)
        }
    }
    const toggleRegulation = (id: string) => setForm((current) => ({
        ...current,
        regulationIds: current.regulationIds.includes(id) ? current.regulationIds.filter((item) => item !== id) : [...current.regulationIds, id]
    }))
    const selectCustomerByIdentityCode = (identityCode: string) => {
        setCustomerIdentityInput(identityCode)
        const matchedAccount = customerAccounts.find(
            (item) => item.userProfile?.userProfileId.trim().toLocaleLowerCase() === identityCode.trim().toLocaleLowerCase(),
        )
        setForm((current) => ({...current, accountId: matchedAccount?.accountId ?? ""}))
    }
    const chooseCustomer = (customer: AccountProfileOption) => {
        setCustomerIdentityInput(customer.userProfile?.userProfileId || customer.accountEmail)
        setForm((current) => ({...current, accountId: customer.accountId}))
        setCustomerPickerOpen(false)
    }
    const save = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (modal === "detail" && form.status === "Expired" && selected?.contractStatus === "Signed"
            && !canManuallyUpdateExpiredContract(selected.contractPremiseReturnDate)) {
            setError("Chỉ có thể chuyển hợp đồng sang Hết hạn khi đã đến ngày hoàn trả mặt bằng.")
            return
        }
        if (modal === "detail" && form.status === "Terminated") {
            if (!form.terminationDate) {
                setError("Vui lòng nhập ngày chấm dứt hợp đồng.")
                return
            }
            const terminationDate = new Date(`${form.terminationDate}T00:00:00`)
            if (terminationDate.getTime() > Date.now()) {
                setError("Ngày chấm dứt không được sau thời điểm hiện tại.")
                return
            }
        }
        setSaving(true);
        setError(null);
        setNotice(null)
        try {
            const base = {
                deposit: Number(form.deposit),
                rentalPrice: Number(form.rentalPrice),
                premiseReturnDate: new Date(`${form.premiseReturnDate}T00:00:00`).toISOString(),
                regulationIds: form.regulationIds
            }
            const isTerminalStatus = form.status === "Canceled" || form.status === "Expired" || form.status === "Terminated"
            const saved = modal === "add"
                ? await contractApi.createContract({
                    ...base,
                    accountId: form.accountId.trim(),
                    premiseIds: form.premiseIds,
                })
                : selected ? await contractApi.updateContract(selected.contractId, isTerminalStatus
                    ? {
                        ...base,
                        accountId: selected.contractAccountId,
                        deposit: selected.contractDeposit,
                        rentalPrice: selected.contractRentalPrice,
                        premiseReturnDate: selected.contractPremiseReturnDate,
                        regulationIds: selected.contractRegulations.map((regulation) => regulation.regulationId),
                        status: form.status,
                        terminationDate: form.status === "Terminated" && form.terminationDate
                            ? new Date(`${form.terminationDate}T00:00:00`).toISOString()
                            : null,
                    }
                    : {
                        ...base,
                        accountId: selected.contractAccountId,
                        status: form.status,
                        terminationDate: form.terminationDate ? new Date(`${form.terminationDate}T00:00:00`).toISOString() : null,
                    }) : null
            if (!saved) return
            setContracts((current) => modal === "add" ? [saved, ...current] : current.map((item) => item.contractId === saved.contractId ? saved : item))
            setNotice(modal === "add" ? "Đã tạo hợp đồng." : "Đã cập nhật hợp đồng.")
            setModal(null);
            setSelected(null);
            setEditing(false)
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không lưu được hợp đồng.")
        } finally {
            setSaving(false)
        }
    }

    const isTerminalStatus = form.status === "Canceled" || form.status === "Expired" || form.status === "Terminated"
    const canMarkExpired = form.status !== "Expired" || selected?.contractStatus !== "Signed"
        || Boolean(selected && canManuallyUpdateExpiredContract(selected.contractPremiseReturnDate))
    const valid = (isTerminalStatus || (form.accountId.trim().length > 0 && Number(form.deposit) > 0 && Number(form.rentalPrice) > 0 && Boolean(form.premiseReturnDate))) && (modal !== "add" || form.premiseIds.length > 0) && (modal !== "detail" || canMarkExpired && (form.status !== "Terminated" || Boolean(form.terminationDate && new Date(`${form.terminationDate}T00:00:00`).getTime() <= Date.now())))
    const renderForm = (edit: boolean) => <div
        className={!edit ? "grid gap-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" : ""}>
        {!edit && <aside className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Thông tin khách hàng</h3>
            {selectedAccount ? <div className="space-y-3 text-sm">
                <div><p className="text-xs text-slate-500">Họ và tên</p><p
                    className="font-medium text-slate-900">{selectedAccountName}</p></div>
                <div><p className="text-xs text-slate-500">Số CCCD</p><p
                    className="break-all font-mono text-slate-800">{selectedAccount.userProfile?.userProfileId || "Chưa cập nhật"}</p>
                </div>
                <div><p className="text-xs text-slate-500">Mã Account ID</p><p
                    className="break-all font-mono text-xs text-slate-800">{selectedAccount.accountId}</p></div>
                <div><p className="text-xs text-slate-500">Email</p><p
                    className="break-all text-slate-800">{selectedAccount.accountEmail}</p></div>
                <div><p className="text-xs text-slate-500">Số điện thoại</p><p
                    className="text-slate-800">{selectedAccount.userProfile?.userProfilePhoneNumber || "Chưa cập nhật"}</p>
                </div>
                <div><p className="text-xs text-slate-500">Ngày sinh</p><p
                    className="text-slate-800">{selectedAccount.userProfile?.userProfileDateOfBirth ? formatDate(selectedAccount.userProfile.userProfileDateOfBirth) : "Chưa cập nhật"}</p>
                </div>
                <div><p className="text-xs text-slate-500">Giới tính</p><p
                    className="text-slate-800">{selectedAccount.userProfile?.userProfileGender || "Chưa cập nhật"}</p>
                </div>
                <div><p className="text-xs text-slate-500">Địa chỉ</p><p
                    className="text-slate-800">{selectedAccount.userProfile?.userProfileAddress || "Chưa cập nhật"}</p>
                </div>
            </div> : <p className="text-sm text-slate-500">Nhập hoặc chọn CCCD để xem hồ sơ khách hàng.</p>}
        </aside>}
        <div>
            <div className="grid gap-x-4 sm:grid-cols-2">
                <FormField label={edit ? "Account ID" : "Số CCCD khách hàng"}>{edit ?
                    <input className={inputCls} required disabled={edit} value={form.accountId}
                           onChange={(event) => setForm({...form, accountId: event.target.value})}
                           placeholder="GUID tài khoản"/> : <>
                        <div className="relative">
                            <div
                                className="flex overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100">
                                <input
                                    className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-sm outline-none focus:ring-0"
                                    required value={customerIdentityInput}
                                    onFocus={() => setCustomerPickerOpen(true)}
                                    onChange={(event) => {
                                        const value = event.target.value
                                        selectCustomerByIdentityCode(value)
                                        updateDebouncedCustomerIdentityInput(value)
                                        setCustomerPickerOpen(true)
                                    }}
                                    placeholder="Nhập CCCD hoặc mở danh sách để chọn" autoComplete="off"
                                    aria-expanded={customerPickerOpen}
                                    aria-controls="contract-customer-options" aria-autocomplete="list"/>
                                <button type="button"
                                        className="border-l border-slate-200 px-3 text-slate-500 hover:bg-slate-50"
                                        aria-label="Mở danh sách khách hàng" aria-expanded={customerPickerOpen}
                                        onClick={() => setCustomerPickerOpen((open) => !open)}>
                                    <span className="material-symbols-outlined"
                                          aria-hidden="true">keyboard_arrow_down</span>
                                </button>
                            </div>
                            {customerPickerOpen && <div id="contract-customer-options" role="listbox"
                                                        className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                                {customerSuggestions.length > 0 ? customerSuggestions.map((customer) => {
                                    const name = formatProfileFullName(customer.userProfile) || customer.accountEmail
                                    return <button key={customer.accountId} type="button" role="option"
                                                   aria-selected={customer.accountId === form.accountId}
                                                   className="block w-full px-3 py-2 text-left hover:bg-blue-50"
                                                   onClick={() => chooseCustomer(customer)}>
                                        <span
                                            className="block text-sm font-medium text-slate-800">{customer.userProfile!.userProfileId} · {name}</span>
                                        <span className="block text-xs text-slate-500">{customer.accountEmail} · Account ID: {customer.accountId}</span>
                                    </button>
                                }) : <p className="px-3 py-2 text-sm text-slate-500">Không tìm thấy khách hàng phù
                                    hợp.</p>}
                            </div>}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                            {selectedAccount ? `Hợp đồng sẽ lưu Account ID: ${selectedAccount.accountId}` : "Bấm vào ô hoặc mũi tên để chọn từ danh sách khách hàng; cũng có thể nhập CCCD."}
                        </p>
                    </>}</FormField>
                {!edit && <FormField label="Mặt bằng còn trống">
                    <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">
                        {premises.filter((premise) => premise.premiseStatus.toLowerCase() === "available").map((premise) => {
                            const checked = form.premiseIds.includes(premise.premiseId)
                            return <label key={premise.premiseId}
                                          className="flex cursor-pointer items-center gap-3 rounded-lg p-2 hover:bg-slate-50">
                                <input type="checkbox" checked={checked} onChange={() => setForm((current) => {
                                    const premiseIds = checked ? current.premiseIds.filter((id) => id !== premise.premiseId) : [...current.premiseIds, premise.premiseId]
                                    const total = premises.filter((item) => premiseIds.includes(item.premiseId)).reduce((sum, item) => sum + item.premiseBasePrice, 0)
                                    return {
                                        ...current,
                                        premiseIds,
                                        rentalPrice: String(total),
                                        deposit: isDepositManual ? current.deposit : calculateDefaultDeposit(total),
                                    }
                                })}/>
                                <span className="min-w-0 flex-1"><span
                                    className="block text-sm font-medium">{premise.premiseName} · Tầng {premise.premiseFloor} · {premise.premiseArea} m²</span><span
                                    className="text-xs text-slate-500">{Number(premise.premiseBasePrice).toLocaleString("vi-VN")} ₫/tháng</span></span>
                            </label>
                        })}
                        {!premises.some((premise) => premise.premiseStatus.toLowerCase() === "available") &&
                            <p className="p-2 text-sm text-slate-500">Không còn mặt bằng trống.</p>}
                    </div>
                </FormField>}
                <FormField label="Ngày hoàn trả mặt bằng"><DateInput className={inputCls} required
                                                                     value={form.premiseReturnDate}
                                                                     disabled={edit && isTerminalStatus}
                                                                     onChange={(value) => setForm({
                                                                         ...form,
                                                                         premiseReturnDate: value
                                                                     })}/></FormField>
                <FormField label="Tiền đặt cọc (VND)">
                    <div className="relative">
                        <MoneyInput className={`${inputCls} pr-24`} required min="1"
                                    disabled={(modal === "add" && !isDepositManual) || (edit && isTerminalStatus)}
                                    value={form.deposit}
                                    onValueChange={(deposit) => setForm((current) => ({...current, deposit}))}/>
                        {modal === "add" && <button
                            type="button"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                            title={isDepositManual ? "Chuyển về tự tính tiền cọc" : "Cho phép nhập tiền cọc thủ công"}
                            aria-label={isDepositManual ? "Tự tính tiền đặt cọc" : "Nhập tiền đặt cọc thủ công"}
                            onClick={() => {
                                if (isDepositManual) {
                                    setIsDepositManual(false)
                                    setForm((current) => ({
                                        ...current,
                                        deposit: calculateDefaultDeposit(Number(current.rentalPrice)),
                                    }))
                                } else {
                                    setIsDepositManual(true)
                                }
                            }}
                        >{isDepositManual ? "Tự tính" : "Nhập tay"}</button>}
                    </div>
                </FormField>
                <FormField label="Giá thuê tổng (VND/tháng)"><MoneyInput className={inputCls} required min="1"
                                                                         disabled={!edit || isTerminalStatus}
                                                                         readOnly={!edit || isTerminalStatus}
                                                                         value={form.rentalPrice}
                                                                         onValueChange={(rentalPrice) => setForm({
                                                                             ...form,
                                                                             rentalPrice
                                                                         })}/></FormField>
            </div>
            {edit &&
                <div className="grid gap-x-4 sm:grid-cols-2"><FormField label="Trạng thái"><select className={selectCls}
                                                                                                   value={form.status}
                                                                                                   onChange={(event) => setForm({
                                                                                                       ...form,
                                                                                                       status: event.target.value as ContractStatus
                                                                                                   })}>{allowedContractStatuses(selected?.contractStatus ?? form.status)
                    .filter((status) => selected?.contractStatus !== "PendingApproval" || status === "PendingApproval").map((status) =>
                        <option key={status}
                                value={status}>{recordStatuses[status]}</option>)}</select>{form.status === "Expired" && !canMarkExpired &&
                    <p className="mt-1 text-xs text-red-600">Chỉ có thể chuyển sang Hết hạn từ ngày hoàn trả mặt bằng đã
                        xác nhận.</p>}</FormField><FormField
                    label="Ngày chấm dứt"><DateInput className={inputCls} required={form.status === "Terminated"}
                                                     disabled={(isTerminalStatus && form.status !== "Terminated") || form.status === "PendingSignature" || form.status === "Signed"}
                                                     value={form.terminationDate}
                                                     onChange={(value) => setForm({
                                                         ...form,
                                                         terminationDate: value
                                                     })}/>{form.status === "Terminated" && !form.terminationDate &&
                    <p className="mt-1 text-xs text-red-600">Cần nhập ngày chấm dứt hợp
                        đồng.</p>}{form.status === "Terminated" && form.terminationDate && new Date(`${form.terminationDate}T00:00:00`).getTime() > Date.now() &&
                    <p className="mt-1 text-xs text-red-600">Ngày chấm dứt không được sau thời điểm hiện tại.</p>}
                </FormField></div>}
            <FormField label="Quy định hợp đồng">
                {edit && isTerminalStatus &&
                    <p className="mb-2 text-xs text-slate-500">Hợp đồng đã kết thúc; chỉ có thể cập nhật trạng thái và
                        ngày chấm dứt khi áp dụng.</p>}
                <div className="mb-2 flex justify-end">
                    <button type="button" className="text-xs font-medium text-blue-700 hover:text-blue-800"
                            disabled={activeRegulations.length === 0 || (edit && isTerminalStatus)}
                            onClick={() => setForm((current) => ({
                                ...current,
                                regulationIds: allActiveRegulationsSelected ? [] : activeRegulations.map((item) => item.regulationId),
                            }))}>
                        {allActiveRegulationsSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                    </button>
                </div>
                <div
                    className={`max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 ${edit && isTerminalStatus ? "opacity-70" : ""}`}>{activeRegulations.map((item) =>
                    <label key={item.regulationId}
                           className="flex cursor-pointer items-start gap-2 rounded-md p-2 hover:bg-slate-50">
                        <input
                            type="checkbox" className="mt-1 accent-blue-600"
                            disabled={edit && isTerminalStatus}
                            checked={form.regulationIds.includes(item.regulationId)}
                            onChange={() => toggleRegulation(item.regulationId)}/><span><span
                        className="block text-sm text-slate-800">{item.regulationName}</span><span
                        className="text-xs text-slate-500">{item.regulationDescription || item.regulationId}</span></span></label>)}{regulations.length === 0 &&
                    <p className="p-2 text-xs text-slate-500">Không có regulation active để chọn.</p>}</div>
            </FormField>
        </div>
    </div>

    return <div>
        <ModulePageHeader
            title={ownOnly ? "Hợp đồng của tôi" : "Quản lý hợp đồng"}
            description={`${visibleContracts.length} hợp đồng`}
        >
            {canCreate &&
                <button className={`${button} bg-blue-600 text-white hover:bg-blue-700`} onClick={openCreate}>+ Tạo hợp
                    đồng</button>}
        </ModulePageHeader>
        {error && <div role="alert"
                       className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}{notice &&
        <div role="status"
             className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}
        <div
            className="mb-4 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 w-fit">{(["all", ...statuses] as const).map((status) =>
            <button key={status}
                    className={`rounded-md px-3 py-1.5 text-xs ${filter === status ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
                    onClick={() => setFilter(status)}>{status === "all" ? "Tất cả" : recordStatuses[status]}</button>)}</div>
        <BaseTable
            rows={filtered}
            getRowKey={(item) => item.contractId}
            loading={loading}
            emptyMessage="Không có hợp đồng."
            tableClassName="w-full min-w-225 text-sm"
            paginationResetKey={filter}
            onRowClick={openDetail}
            rowClassName={() => "hover:bg-blue-50/50"}
            columns={[
                {
                    key: "contractId",
                    header: "Contract ID",
                    cellClassName: "max-w-48 truncate px-4 py-3 font-mono text-xs text-slate-500",
                    render: (item) => item.contractId
                },
                {
                    key: "accountId",
                    header: "Khách thuê",
                    cellClassName: "max-w-48 truncate px-4 py-3 text-xs text-slate-700",
                    render: (item) => getTenantName(item)
                },
                {
                    key: "premises",
                    header: "Số mặt bằng",
                    cellClassName: "max-w-56 truncate px-4 py-3 text-xs text-slate-700",
                    render: (item) => contractPremiseCounts[item.contractId] === undefined ? "Đang tải…" : contractPremiseCounts[item.contractId] === null ? "—" : `${contractPremiseCounts[item.contractId]} mặt bằng`
                },
                {
                    key: "deposit",
                    header: "Đặt cọc",
                    headerClassName: "px-4 py-3 text-right font-medium",
                    cellClassName: "px-4 py-3 text-right",
                    render: (item) => fmt(item.contractDeposit)
                },
                {
                    key: "rentalPrice",
                    header: "Giá thuê",
                    headerClassName: "px-4 py-3 text-right font-medium",
                    cellClassName: "px-4 py-3 text-right font-semibold",
                    render: (item) => fmt(item.contractRentalPrice)
                },
                {
                    key: "regulations",
                    header: "Quy định",
                    headerClassName: "px-4 py-3 text-center font-medium",
                    cellClassName: "px-4 py-3 text-center",
                    render: (item) => item.contractRegulations.length
                },
                {
                    key: "returnDate",
                    header: "Ngày hoàn trả",
                    render: (item) => formatDate(item.contractPremiseReturnDate)
                },
                {
                    key: "status",
                    header: "Trạng thái",
                    render: (item) => <ContractStatusBadge status={item.contractStatus}/>
                },
                ...(filter === "PendingApproval" && !ownOnly && canUpdate ? [{
                    key: "quickActions",
                    header: "Thao tác",
                    headerClassName: "px-3 py-3 text-center font-medium",
                    cellClassName: "px-3 py-2 text-center",
                    render: (item: ContractModel) => <div className="flex items-center justify-center gap-1.5">
                        <button
                            type="button"
                            className="rounded-md border border-blue-200 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                            disabled={pendingContractBusy}
                            onClick={(event) => {
                                event.stopPropagation()
                                openDetail(item)
                                startPendingContractAction("Approve")
                            }}
                        >Chờ ký
                        </button>
                        <button
                            type="button"
                            className="rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            disabled={pendingContractBusy}
                            onClick={(event) => {
                                event.stopPropagation()
                                openDetail(item)
                                startPendingContractAction("Reject")
                            }}
                        >Hủy hợp đồng
                        </button>
                    </div>,
                }] : []),
            ]}
        />
        {modal === "add" && <Modal title="Tạo hợp đồng mới" onClose={() => setModal(null)} wide>
            <ProcessingForm processing={saving} onSubmit={save}>{error && <div role="alert"
                                                                               className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}{renderForm(false)}
                <div className="flex justify-end gap-2">
                    <button type="button" className={`${button} border border-slate-200`}
                            onClick={() => setModal(null)}>Hủy
                    </button>
                    <button className={`${button} bg-blue-600 text-white`}
                            disabled={!valid || saving}>{saving ? "Đang lưu..." : "Tạo hợp đồng"}</button>
                </div>
            </ProcessingForm>
        </Modal>}
        {modal === "detail" && selected &&
            <Modal title={editing ? "Chỉnh sửa hợp đồng" : "Chi tiết hợp đồng"}
                   headerAction={!editing && canUpdate && canEditContract(selected) && (
                       <button type="button" className={`${button} shrink-0 whitespace-nowrap bg-blue-600 text-white`}
                               onClick={startEdit}>Chỉnh sửa</button>
                   )}
                   onClose={() => {
                       if (pendingContractStep === 0) setModal(null)
                   }} isClosing={pendingContractStep > 0 ? false : undefined}
                   wide>{editing ? <ProcessingForm processing={saving} onSubmit={save}>{renderForm(true)}
                {error && <div role="alert"
                               className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
                <div className="flex justify-end gap-2">
                    <button type="button" className={`${button} border border-slate-200`}
                            onClick={() => setEditing(false)}>Hủy
                    </button>
                    <button className={`${button} bg-blue-600 text-white`} disabled={!valid || saving}>Lưu thay đổi
                    </button>
                </div>
            </ProcessingForm> : <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div><p className="text-xs text-slate-500">Contract ID</p><p
                        className="break-all font-mono text-sm">{selected.contractId}</p></div>
                    <ContractStatusBadge status={selected.contractStatus}/></div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Khách thuê</p><p
                        className="mt-1 text-sm font-medium">{formatProfileFullName(selectedContractAccount?.userProfile) || selectedContractAccount?.accountEmail || "Không rõ khách thuê"}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">ID hồ sơ</p><p
                        className="mt-1 break-all font-mono text-xs">{selectedContractAccount?.userProfile?.userProfileId || "Chưa có hồ sơ"}</p>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-lg bg-slate-50 p-3">
                        <div className="pr-3"><p className="text-xs text-slate-500">Tiền đặt cọc</p><p
                            className="mt-1 text-sm font-semibold">{Number(selected.contractDeposit).toLocaleString("vi-VN")} ₫</p>
                        </div>
                        <div className="pl-3"><p className="text-xs text-slate-500">Giá thuê hợp đồng / tháng</p><p
                            className="mt-1 text-sm font-semibold">{Number(selected.contractRentalPrice).toLocaleString("vi-VN")} ₫</p>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-lg bg-slate-50 p-3">
                        <div className="pr-3"><p className="text-xs text-slate-500">Ngày hoàn trả</p>
                            <p className="mt-1 text-sm">{formatDate(selected.contractPremiseReturnDate)}</p>
                        </div>
                        <div className="pl-3"><p className="text-xs text-slate-500">Ngày chấm dứt</p>
                            <p className="mt-1 text-sm">{selected.contractTerminationDate ? formatDate(selected.contractTerminationDate) : "—"}</p>
                        </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Ngày tạo</p><p
                        className="mt-1 text-sm">{formatDateTime(selected.contractCreatedAt)}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Ngày cập nhật</p>
                        <p className="mt-1 text-sm">{formatDateTime(selected.contractUpdatedAt)}</p>
                    </div>
                </div>
                <section className="mt-5 rounded-xl border border-slate-200 p-4"><h3
                    className="mb-2 text-sm font-semibold">Mặt bằng trong hợp đồng</h3>
                    {contractPremises.length ?
                        <ul className="space-y-2">{contractPremises.map((premise) => <li key={premise.premiseId}
                                                                                         className="flex justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm">
                            <span>{premise.premiseName} · Tầng {premise.premiseFloor} · Vị trí {premise.premisePosition} · {premise.premiseArea} m² <small
                                className="ml-2 text-slate-500">({premise.premiseStatus})</small></span><strong>{Number(premise.premiseBasePrice).toLocaleString("vi-VN")} ₫/tháng</strong>
                        </li>)}</ul> :
                        <p className="text-xs text-slate-500">Chưa gắn mặt bằng hoặc đang tải dữ liệu.</p>}
                </section>
                <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <section><h3 className="mb-2 text-sm font-semibold">Regulations</h3>
                        <ul className="max-h-52 space-y-2 overflow-y-auto pr-1 text-sm text-slate-600">{selected.contractRegulations.map((item) =>
                            <li
                                key={item.regulationId} className="rounded-lg bg-slate-50 p-3"><span
                                className="font-medium text-slate-800">{item.regulationName}</span>{item.regulationDescription &&
                                <span className="mt-1 block text-xs text-slate-500">{item.regulationDescription}</span>}
                            </li>)}{selected.contractRegulations.length === 0 &&
                            <li className="text-xs text-slate-400">Chưa gắn quy định.</li>}</ul>
                    </section>
                    <section><h3
                        className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-700">Violations <span
                        className="rounded-full bg-red-100 px-2 py-0.5 text-xs">{selected.contractViolations.length}</span>
                    </h3>
                        <ul className="max-h-64 space-y-2 overflow-y-auto">{selected.contractViolations.map((item) =>
                            <li key={item.violationId}
                                className={`rounded-lg border p-3 text-sm ${item.violationIsResolved ? "border-emerald-100 bg-emerald-50" : "border-red-100 bg-red-50"}`}>
                                <p className={`font-medium ${item.violationIsResolved ? "text-emerald-800" : "text-red-800"}`}>{item.violationContent}</p>
                                <div
                                    className={`mt-1 flex flex-wrap justify-between gap-2 text-xs ${item.violationIsResolved ? "text-emerald-700" : "text-red-700"}`}>
                                    <span>{formatDate(item.violationDate)} · Phạt {fmt(item.violationPenaltyAmount ?? 0)}</span><span>{item.violationIsResolved ? "Đã xử lý" : "Chưa xử lý"}</span>
                                </div>
                            </li>)}{selected.contractViolations.length === 0 &&
                            <li className="text-xs text-slate-400">Chưa có vi phạm.</li>}</ul>
                    </section>
                </div>
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                    <button type="button" className={`${button} border border-slate-200`}
                            onClick={() => setModal(null)}>Đóng
                    </button>
                    {!ownOnly && canUpdate && selected.contractStatus === "PendingApproval" && <>
                        <button type="button" className={`${button} ${contractStatusColors.Canceled}`}
                                onClick={() => startPendingContractAction("Reject")}>Hủy
                        </button>
                        <button type="button" className={`${button} ${contractStatusColors.PendingSignature}`}
                                onClick={() => startPendingContractAction("Approve")}>Chờ ký
                        </button>
                    </>}
                    {ownOnly && selected.contractStatus === "PendingSignature" && canCancelPendingContract &&
                        <button type="button" className={`${button} ${contractStatusColors.Canceled}`}
                                onClick={() => startPendingContractAction("Cancel")}>Hủy hợp đồng</button>}
                    {ownOnly && selected.contractStatus === "PendingSignature" && canSignPendingContract &&
                        <button type="button" className={`${button} ${contractStatusColors.Signed}`}
                                onClick={() => startPendingContractAction("Sign")}>Xác nhận ký</button>}
                    {ownOnly && canRequestCustomerEnd && selected.contractStatus === "Signed" &&
                        <CustomerContractEndAction contract={selected} onComplete={() => {
                            setModal(null);
                            setNotice("Đã gửi yêu cầu xử lý hợp đồng.")
                        }}/>}
                </div>
            </div>}</Modal>}
        {modal === "detail" && selected && pendingContractStep > 0 && pendingContractAction &&
            <Modal title={`Xác nhận ${pendingContractActionLabels[pendingContractAction]}`}
                   onClose={dismissPendingContractAction}>
                <p className="text-sm text-slate-700">{pendingContractStep === 1
                    ? `Hợp đồng ${selected.contractId}. Chọn “Xác nhận tiếp” để sang bước cuối.`
                    : `Bạn có chắc muốn ${pendingContractActionLabels[pendingContractAction]} hợp đồng này?`}</p>
                {pendingContractError && <p role="alert"
                                            className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{pendingContractError}</p>}
                <div className="mt-5 flex justify-end gap-2">
                    <button type="button" className={`${button} border border-slate-200`} disabled={pendingContractBusy}
                            onClick={dismissPendingContractAction}>Quay lại
                    </button>
                    <button type="button"
                            className={`${button} ${contractStatusColors[pendingContractAction === "Approve" ? "PendingSignature" : pendingContractAction === "Sign" ? "Signed" : "Canceled"]}`}
                            disabled={pendingContractBusy}
                            onClick={() => void executePendingContractAction()}>{pendingContractBusy ? "Đang xử lý..." : pendingContractStep === 1 ? "Xác nhận tiếp" : "Xác nhận"}</button>
                </div>
            </Modal>}
    </div>
}
