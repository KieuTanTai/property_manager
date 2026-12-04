import {useEffect, useRef, useState} from "react"
import {BaseTable, DateInput, FormField, inputCls, InvoiceStatusBadge, Modal, ModulePageHeader, selectCls,} from "./shared"
import type {InvoiceStatus} from "@/types/modules.ts"
import type {InvoiceDetail, InvoiceTab, MonthlyInvoice, Receipt, ReceiptPaymentMethod} from "@/types/invoices"
import {contractApi} from "@/api/contracts"
import {loadInvoicesModuleData, toUiReceipt} from "@/api/invoices"
import {premiseApi} from "@/api/premise"
import {identityApi} from "@/api/identity"
import type {ContractModel, MonthlyInvoiceModel} from "@/types/contracts"
import type {ContractPremiseOption, PremiseModel} from "@/types/premise"
import type {AccountProfileOption} from "@/types/identity"
import {createUuidV7} from "@/scripts/ids.ts"
import {formatDate, formatDateTime, fmt, isIntegerAmountInput, today, toDateInput, toLocalDateInput} from "@/scripts/format.ts"
import {hasAnyPermissionForRole, hasPermission, hasRole, PERMISSIONS} from "@/utils/authorization"
import {formatProfileFullName} from "@/scripts/identity"
import {allocateContractRent} from "@/scripts/invoices"
import type {InvoicesModuleProps} from "@/types/componentProps"

const paymentMethodLabels: Record<ReceiptPaymentMethod, string> = {
    cash: "Tiền mặt",
    vnpay: "VNPAY",
    bank: "Chuyển khoản",
}

export function InvoicesModule({roleCodes = [], permissionCodes = [], accountId, ownOnly = false}: InvoicesModuleProps) {
    const can = (permission: string) => hasPermission(permissionCodes, permission, roleCodes)
    const canAny = (...permissions: string[]) => hasAnyPermissionForRole(permissionCodes, roleCodes, ...permissions)
    const isCustomer = hasRole(roleCodes, "CUSTOMER")
    const canCreateInvoice = !isCustomer && can(PERMISSIONS.invoiceCreate)
    const canUpdateInvoice = !isCustomer && canAny(PERMISSIONS.invoiceUpdate, PERMISSIONS.invoiceStatusUpdate)
    const canCreateReceipt = !isCustomer && can(PERMISSIONS.receiptCreate)
    const canPayInvoice = can(PERMISSIONS.invoicePay)
    const canReadReceipts = canAny("RECEIPT_READ_LIST", "RECEIPT_READ_OWN", PERMISSIONS.receiptCreate)
    const [invoices, setInvoices] = useState<MonthlyInvoice[]>([])
    const [details, setDetails] = useState<InvoiceDetail[]>([])
    const [receipts, setReceipts] = useState<Receipt[]>([])
    const [contracts, setContracts] = useState<ContractModel[]>([])
    const [contractPremises, setContractPremises] = useState<ContractPremiseOption[]>([])
    const [premises, setPremises] = useState<PremiseModel[]>([])
    const [customerAccounts, setCustomerAccounts] = useState<AccountProfileOption[]>([])
    const [receiptCreatorNames, setReceiptCreatorNames] = useState<Record<string, string>>({})
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [isLoadingContractPremises, setIsLoadingContractPremises] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [activeTab, setActiveTab] = useState<InvoiceTab>(() =>
        canReadReceipts && new URLSearchParams(window.location.search).get("invoiceTab") === "receipts"
            ? "receipts"
            : "invoices",
    )
    const [filter, setFilter] = useState<InvoiceStatus | "all">("all")
    const [selected, setSelected] = useState<MonthlyInvoice | null>(null)
    const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null)
    const [invoiceModal, setInvoiceModal] = useState<"add" | "detail" | null>(
        null,
    )
    const [receiptModal, setReceiptModal] = useState(false)
    const [isEditing, setIsEditing] = useState(false)
    const [receiptIsEditing, setReceiptIsEditing] = useState(false)
    const [invoiceForm, setInvoiceForm] = useState({
        contractId: "",
        paymentDate: today(),
        dueDate: "",
        totalAmount: "",
        status: "unpaid" as InvoiceStatus,
    })
    const [receiptForm, setReceiptForm] = useState({
        invoiceId: "",
        createdByAccountId: accountId ?? "",
        paymentMethod: "cash" as ReceiptPaymentMethod,
        amount: "",
        paymentDate: today(),
        transactionReference: "",
        gatewayTransactionNumber: "",
        transactionInfo: "",
        bankName: "",
    })
    const [detailForm, setDetailForm] = useState({
        premiseId: "",
        electricityFee: "",
        waterFee: "",
        garbageFee: "",
    })
    const [createDetailFees, setCreateDetailFees] = useState<Record<string, {
        electricityFee: string
        waterFee: string
        garbageFee: string
    }>>({})
    const [createPremiseIds, setCreatePremiseIds] = useState<string[]>([])
    const [receiptEditForm, setReceiptEditForm] = useState({
        paymentDate: "",
        amount: "",
        transactionInfo: "",
    })
    const loadControllerRef = useRef<AbortController | null>(null)

    const ownContractIds = new Set(contracts.filter((contract) => contract.contractAccountId === accountId).map((contract) => contract.contractId))
    const visibleInvoices = ownOnly ? invoices.filter((invoice) => ownContractIds.has(invoice.invoiceContractId)) : invoices
    const visibleInvoiceIds = new Set(visibleInvoices.map((invoice) => invoice.invoiceId))
    const visibleReceipts = ownOnly ? receipts.filter((receipt) => visibleInvoiceIds.has(receipt.receiptInvoiceId)) : receipts
    const sortedVisibleReceipts = [...visibleReceipts].sort((left, right) =>
        Date.parse(right.receiptCreatedAt) - Date.parse(left.receiptCreatedAt),
    )
    const filtered =
        filter === "all"
            ? visibleInvoices
            : visibleInvoices.filter((invoice) => invoice.invoiceStatus === filter)
    const totalUnpaid = visibleInvoices
        .filter((invoice) => invoice.invoiceStatus !== "paid")
        .reduce((sum, invoice) => sum + (invoice.invoiceTotalAmount ?? 0), 0)

    const refreshData = async () => {
        loadControllerRef.current?.abort()
        const controller = new AbortController()
        loadControllerRef.current = controller
        const data = await loadInvoicesModuleData(canReadReceipts, controller.signal)
        setInvoices(data.invoices)
        setDetails(data.details)
        setReceipts(data.receipts)
        setContracts(data.contracts)
        setPremises(data.premises)
        return data
    }

    useEffect(() => {
        let isActive = true
        loadControllerRef.current?.abort()
        const controller = new AbortController()
        loadControllerRef.current = controller
        void loadInvoicesModuleData(canReadReceipts, controller.signal)
            .then((data) => {
                if (!isActive) return
                setInvoices(data.invoices)
                setDetails(data.details)
                setReceipts(data.receipts)
                setContracts(data.contracts)
                setPremises(data.premises)
            })
            .catch((loadError: unknown) => {
                if (isActive && !controller.signal.aborted) {
                    setError(loadError instanceof Error ? loadError.message : "Không tải được dữ liệu hóa đơn.")
                }
            })
            .finally(() => {
                if (isActive && !controller.signal.aborted) setIsLoading(false)
            })
        return () => {
            isActive = false
            controller.abort()
            if (loadControllerRef.current === controller) loadControllerRef.current = null
        }
    }, [canCreateInvoice, canReadReceipts])

    useEffect(() => {
        if (ownOnly) {
            setCustomerAccounts([])
            return
        }

        let isActive = true
        void identityApi.getAccountsByRoleCode("Customer")
            .then((accounts) => {
                if (isActive) setCustomerAccounts(accounts)
            })
            .catch((cause: unknown) => {
                if (isActive) {
                    setError(cause instanceof Error ? cause.message : "Không tải được danh sách khách thuê.")
                }
            })
        return () => {
            isActive = false
        }
    }, [ownOnly])

    useEffect(() => {
        let isActive = true
        const accountIds = [...new Set([
            ...receipts.map((receipt) => receipt.receiptCreatedByAccountId),
            ...(accountId ? [accountId] : []),
        ].filter(Boolean))]

        void Promise.all(accountIds.map(async (id) => {
            try {
                const profile = await identityApi.getProfileByAccountId(id)
                return [id.toLowerCase(), formatProfileFullName(profile)] as const
            } catch {
                return [id.toLowerCase(), ""] as const
            }
        })).then((entries) => {
            if (isActive) setReceiptCreatorNames(Object.fromEntries(entries.filter(([, name]) => name)))
        })

        return () => {
            isActive = false
        }
    }, [accountId, receipts])

    const runMutation = async (operation: () => Promise<void>) => {
        setError(null)
        setIsSaving(true)
        try {
            await operation()
        } catch (mutationError) {
            setError(mutationError instanceof Error ? mutationError.message : "Không thể lưu thay đổi.")
        } finally {
            setIsSaving(false)
        }
    }

    const openAddInvoice = () => {
        const dueDate = new Date()
        dueDate.setDate(dueDate.getDate() + 30)
        setInvoiceForm({
            contractId: "",
            paymentDate: today(),
        dueDate: toLocalDateInput(dueDate),
            totalAmount: "",
            status: "unpaid",
        })
        setCreatePremiseIds([])
        setCreateDetailFees({})
        setContractPremises([])
        setInvoiceModal("add")
    }

    const billableContracts = contracts.filter((contract) => contract.contractStatus === "Signed")

    const selectInvoiceContract = async (contractId: string) => {
        setInvoiceForm((current) => ({...current, contractId}))
        setCreatePremiseIds([])
        setCreateDetailFees({})
        setContractPremises([])
        if (!contractId) return
        setIsLoadingContractPremises(true)
        try {
            const items = await premiseApi.premisesByContract(contractId)
            setContractPremises(items)
            setCreatePremiseIds(items.map((item) => item.premiseId))
            setCreateDetailFees(Object.fromEntries(items.map((item) => [item.premiseId, {
                electricityFee: "", waterFee: "", garbageFee: "",
            }])))
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không tải được mặt bằng thuộc hợp đồng.")
        } finally {
            setIsLoadingContractPremises(false)
        }
    }

    const openInvoice = (invoice: MonthlyInvoice) => {
        setSelected(invoice)
        setIsEditing(false)
        setContractPremises([])
        setDetailForm({
            premiseId: "",
            electricityFee: "",
            waterFee: "",
            garbageFee: "",
        })
        void premiseApi.premisesByContract(invoice.invoiceContractId)
            .then((items) => {
                setContractPremises(items)
                const available = items.find((item) => !details.some((detail) =>
                    detail.invoiceDetailInvoiceId === invoice.invoiceId && detail.invoiceDetailPremiseId === item.premiseId))
                setDetailForm((current) => ({...current, premiseId: available?.premiseId ?? ""}))
            })
            .catch(() => setContractPremises([]))
        setInvoiceModal("detail")
    }

    const addInvoice = async () => {
        const contract = contracts.find((item) => item.contractId === invoiceForm.contractId)
        if (!contract) return
        const rentByPremise = allocateContractRent(contract.contractRentalPrice, contractPremises)
        const invoiceDetails = createPremiseIds.map((premiseId) => {
            const fees = createDetailFees[premiseId]
            return {
                premiseId,
                rentalPrice: rentByPremise[premiseId] ?? 0,
                electricityFee: Number(fees?.electricityFee),
                waterFee: Number(fees?.waterFee),
                garbageFee: Number(fees?.garbageFee),
            }
        })
        const totalAmount = invoiceDetails.reduce(
            (sum, detail) => sum + detail.rentalPrice + detail.electricityFee + detail.waterFee + detail.garbageFee,
            0,
        ) + createInvoiceViolations.reduce((sum, violation) => sum + (violation.violationPenaltyAmount ?? 0), 0)
        await runMutation(async () => {
            const created = await contractApi.createInvoice({
                invoiceId: createUuidV7(),
                contractId: invoiceForm.contractId,
                paymentDate: invoiceForm.paymentDate,
                dueDate: invoiceForm.dueDate,
                totalAmount,
                status: "Unpaid",
                details: invoiceDetails,
            })
            const data = await refreshData()
            const invoice = data.invoices.find((item) => item.invoiceId === created.invoiceId)
            if (invoice) {
                setSelected(invoice)
                setInvoiceModal("detail")
            } else {
                setInvoiceModal(null)
            }
        })
    }

    const startEditing = () => {
        if (!selected) return
        setInvoiceForm({
            contractId: selected.invoiceContractId,
            paymentDate: toDateInput(selected.invoicePaymentDate),
            dueDate: toDateInput(selected.invoiceDueDate),
            totalAmount:
                selected.invoiceTotalAmount === null
                    ? ""
                    : String(selected.invoiceTotalAmount),
            status: selected.invoiceStatus,
        })
        setIsEditing(true)
    }

    const updateInvoice = async () => {
        if (!selected) return
        await runMutation(async () => {
            await contractApi.updateInvoice(selected.invoiceId, {
                contractId: invoiceForm.contractId,
                paymentDate: invoiceForm.paymentDate,
                dueDate: invoiceForm.dueDate,
                totalAmount: selected.invoiceTotalAmount ?? 0,
                status: invoiceForm.status.replace(/^\w/, (letter) => letter.toUpperCase()) as MonthlyInvoiceModel["invoiceStatus"],
                details: details.filter((detail) => detail.invoiceDetailInvoiceId === selected.invoiceId).map((detail) => ({
                    detailId: detail.invoiceDetailId,
                    premiseId: detail.invoiceDetailPremiseId,
                    rentalPrice: detail.invoiceDetailRentalPrice,
                    electricityFee: detail.invoiceDetailElectricityFee,
                    waterFee: detail.invoiceDetailWaterFee,
                    garbageFee: detail.invoiceDetailGarbageFee,
                })),
            })
            await refreshData()
            setSelected({
                ...selected,
                invoiceContractId: invoiceForm.contractId,
                invoicePaymentDate: invoiceForm.paymentDate,
                invoiceDueDate: invoiceForm.dueDate,
                invoiceStatus: invoiceForm.status
            })
            setIsEditing(false)
        })
    }

    const receiptEligibleInvoices = invoices.filter((invoice) =>
        !receipts.some((receipt) => receipt.receiptInvoiceId === invoice.invoiceId),
    )

    const openAddReceipt = (invoice = selected) => {
        const eligibleInvoice = invoice && receiptEligibleInvoices.some((item) => item.invoiceId === invoice.invoiceId)
            ? invoice
            : receiptEligibleInvoices[0]
        if (!eligibleInvoice) return
        setReceiptForm({
            invoiceId: eligibleInvoice.invoiceId,
            createdByAccountId: accountId ?? "",
            paymentMethod: "cash",
            amount:
                eligibleInvoice.invoiceTotalAmount === null ||
                eligibleInvoice.invoiceTotalAmount === undefined
                    ? ""
                    : String(eligibleInvoice.invoiceTotalAmount),
            paymentDate: today(),
            transactionReference: "",
            gatewayTransactionNumber: "",
            transactionInfo: "",
            bankName: "",
        })
        setReceiptModal(true)
    }

    const addReceipt = async () => {
        await runMutation(async () => {
            await contractApi.createReceipt({
                invoiceId: receiptForm.invoiceId,
                createdByAccountId: receiptForm.createdByAccountId,
                paymentMethod: receiptForm.paymentMethod === "vnpay" ? "VnPay" : receiptForm.paymentMethod === "bank" ? "Bank" : "Cash",
                amount: Number(receiptForm.amount),
                paymentDate: receiptForm.paymentDate,
                transactionReference: receiptForm.transactionReference.trim() || null,
                gatewayTransactionNumber: receiptForm.gatewayTransactionNumber.trim() || null,
                transactionInfo: receiptForm.transactionInfo.trim() || null,
                bankName: receiptForm.bankName.trim() || null,
            })
            await refreshData()
            setReceiptModal(false)
        })
    }

    const addInvoiceDetail = async () => {
        if (!selected) return
        const contract = contracts.find((item) => item.contractId === selected.invoiceContractId)
        const contractedPremise = contractPremises.find((premise) => premise.premiseId === detailForm.premiseId)
        const rentAlreadyBilled = details
            .filter((item) => item.invoiceDetailInvoiceId === selected.invoiceId)
            .reduce((sum, item) => sum + item.invoiceDetailRentalPrice, 0)
        const remainingContractRent = Math.max(0, (contract?.contractRentalPrice ?? 0) - rentAlreadyBilled)
        const electricityFee = Number(detailForm.electricityFee)
        const waterFee = Number(detailForm.waterFee)
        const garbageFee = Number(detailForm.garbageFee)
        if (
            !contract || !contractedPremise ||
            !detailForm.premiseId ||
            [
                detailForm.electricityFee,
                detailForm.waterFee,
                detailForm.garbageFee,
            ].some((value) => value === "") ||
            [electricityFee, waterFee, garbageFee].some((value) => value < 0)
        )
            return

        const nextDetails = [
            ...details.filter((item) => item.invoiceDetailInvoiceId === selected.invoiceId),
            {
                invoiceDetailId: 0,
                invoiceDetailInvoiceId: selected.invoiceId,
                invoiceDetailPremiseId: detailForm.premiseId,
                invoiceDetailRentalPrice: remainingContractRent,
                invoiceDetailElectricityFee: electricityFee,
                invoiceDetailWaterFee: waterFee,
                invoiceDetailGarbageFee: garbageFee,
                invoiceDetailTotalAmount: remainingContractRent + electricityFee + waterFee + garbageFee,
            },
        ]
        const total = nextDetails.reduce((sum, detail) => sum + detail.invoiceDetailTotalAmount, 0)
        await runMutation(async () => {
            await contractApi.updateInvoice(selected.invoiceId, {
                contractId: selected.invoiceContractId,
                paymentDate: selected.invoicePaymentDate,
                dueDate: selected.invoiceDueDate,
                totalAmount: total,
                status: selected.invoiceStatus.replace(/^\w/, (letter) => letter.toUpperCase()) as MonthlyInvoiceModel["invoiceStatus"],
                details: nextDetails.map((detail) => ({
                    detailId: detail.invoiceDetailId,
                    premiseId: detail.invoiceDetailPremiseId,
                    rentalPrice: detail.invoiceDetailRentalPrice,
                    electricityFee: detail.invoiceDetailElectricityFee,
                    waterFee: detail.invoiceDetailWaterFee,
                    garbageFee: detail.invoiceDetailGarbageFee,
                })),
            })
            await refreshData()
            setDetailForm({premiseId: "", electricityFee: "", waterFee: "", garbageFee: ""})
        })
    }

    const openReceipt = (receipt: Receipt) => {
        setSelectedReceipt(receipt)
        setReceiptIsEditing(false)
        setReceiptEditForm({
            paymentDate: toDateInput(receipt.receiptPaymentDate),
            amount: String(receipt.receiptAmount),
            transactionInfo: receipt.receiptTransactionInfo ?? "",
        })
    }

    const startEditingReceipt = () => {
        if (!selectedReceipt) return
        setReceiptEditForm({
            paymentDate: toDateInput(selectedReceipt.receiptPaymentDate),
            amount: String(selectedReceipt.receiptAmount),
            transactionInfo: selectedReceipt.receiptTransactionInfo ?? "",
        })
        setReceiptIsEditing(true)
    }

    const updateReceipt = async () => {
        if (!selectedReceipt || Number(receiptEditForm.amount) <= 0) return
        await runMutation(async () => {
            const updated = await contractApi.updateReceipt(
                selectedReceipt.receiptId,
                selectedReceipt.receiptInvoiceId,
                {
                    paymentDate: receiptEditForm.paymentDate,
                    amount: Number(receiptEditForm.amount),
                    transactionInfo: receiptEditForm.transactionInfo.trim() || null,
                },
            )
            await refreshData()
            setSelectedReceipt(toUiReceipt(updated))
            setReceiptIsEditing(false)
        })
    }

    const startOnlinePayment = async (invoice: MonthlyInvoice) => {
        const invoiceContract = contracts.find((contract) => contract.contractId === invoice.invoiceContractId)
        if (!accountId || !canPayInvoice || invoice.invoiceStatus === "paid"
            || invoiceContract?.contractAccountId.toLowerCase() !== accountId.toLowerCase()) return
        await runMutation(async () => {
            const {paymentUrl} = await contractApi.createOnlinePayment(invoice.invoiceId)
            window.location.assign(paymentUrl)
        })
    }

    const invoiceDetails = selected
        ? details.filter(
            (detail) => detail.invoiceDetailInvoiceId === selected.invoiceId,
        )
        : []
    const availablePremiseIds =
        contractPremises.map((premise) => premise.premiseId).filter(
            (premiseId) =>
                !invoiceDetails.some(
                    (detail) => detail.invoiceDetailPremiseId === premiseId,
                ),
        ) ?? []
    const selectedContract = selected ? contracts.find((contract) => contract.contractId === selected.invoiceContractId) : undefined
    const selectedCreateContract = contracts.find((contract) => contract.contractId === invoiceForm.contractId)
    const getTenantName = (contract: ContractModel | undefined) => {
        if (!contract) return "Không rõ khách thuê"
        if (ownOnly && contract.contractAccountId.toLowerCase() === accountId?.toLowerCase()) return "Bạn"
        const account = customerAccounts.find((item) =>
            item.accountId.toLowerCase() === contract.contractAccountId.toLowerCase(),
        )
        return formatProfileFullName(account?.userProfile) || account?.accountEmail || "Không rõ khách thuê"
    }
    const getReceiptCreatorName = (creatorAccountId: string) => {
        const normalizedId = creatorAccountId.toLowerCase()
        const name = receiptCreatorNames[normalizedId]
        if (name) return name
        const account = customerAccounts.find((item) => item.accountId.toLowerCase() === normalizedId)
        return formatProfileFullName(account?.userProfile) || account?.accountEmail || "Chưa có tên hồ sơ"
    }
    const getProfileId = (contract: ContractModel | undefined) => {
        if (!contract) return "Chưa có thông tin hồ sơ"
        return customerAccounts.find((item) =>
            item.accountId.toLowerCase() === contract.contractAccountId.toLowerCase(),
        )?.userProfile?.userProfileId || "Chưa có mã hồ sơ"
    }
    const getInvoicePremiseNames = (invoiceId: string) => {
        const names = details
            .filter((detail) => detail.invoiceDetailInvoiceId === invoiceId)
            .map((detail) => premises.find((premise) =>
                premise.premiseId === detail.invoiceDetailPremiseId,
            )?.premiseName ?? "Mặt bằng không còn hoạt động")
        return [...new Set(names)].join(", ") || "—"
    }
    const getInvoiceLabel = (invoice: MonthlyInvoice) => {
        const contract = contracts.find((item) => item.contractId === invoice.invoiceContractId)
        return `${getTenantName(contract)} · ${getProfileId(contract)} · ${fmt(invoice.invoiceTotalAmount ?? 0)} · hạn ${formatDate(invoice.invoiceDueDate)}`
    }
    const existingContractRent = selected
        ? details.filter((item) => item.invoiceDetailInvoiceId === selected.invoiceId)
            .reduce((sum, item) => sum + item.invoiceDetailRentalPrice, 0)
        : 0
    const detailRent = Math.max(0, (selectedContract?.contractRentalPrice ?? 0) - existingContractRent)
    const createRentByPremise = selectedCreateContract
        ? allocateContractRent(selectedCreateContract.contractRentalPrice, contractPremises)
        : {}
    const detailTotal =
        detailRent +
        (Number(detailForm.electricityFee) || 0) +
        (Number(detailForm.waterFee) || 0) +
        (Number(detailForm.garbageFee) || 0)
    const createInvoiceDetailsValid =
        createPremiseIds.length > 0 &&
        createPremiseIds.every((premiseId) => {
            const fees = createDetailFees[premiseId]
            return fees && [fees.electricityFee, fees.waterFee, fees.garbageFee].every(
                (value) => value !== "" && Number(value) >= 0,
            )
        })
    const createInvoiceViolations = (contracts.find((item) => item.contractId === invoiceForm.contractId)?.contractViolations ?? [])
        .filter((violation) => !violation.violationIsResolved && !contracts
            .find((item) => item.contractId === invoiceForm.contractId)?.contractInvoices
            .some((invoice) => invoice.invoiceViolations?.some((linked) => linked.violationId === violation.violationId)))
    const createInvoiceTotal = createPremiseIds.reduce((sum, premiseId) => {
        const fees = createDetailFees[premiseId]
        return (
            sum +
            (createRentByPremise[premiseId] ?? 0) +
            (Number(fees?.electricityFee) || 0) +
            (Number(fees?.waterFee) || 0) +
            (Number(fees?.garbageFee) || 0)
        )
    }, 0) + createInvoiceViolations.reduce((sum, violation) => sum + (violation.violationPenaltyAmount ?? 0), 0)
    const receivedFor = (invoiceId: string) =>
        receipts
            .filter((receipt) => receipt.receiptInvoiceId === invoiceId)
            .reduce((sum, receipt) => sum + receipt.receiptAmount, 0)

    return (
        <div>
            <ModulePageHeader title="Hóa đơn hàng tháng" description={<>Tổng chưa thu: <span
                className="font-mono text-red-500">{fmt(totalUnpaid)}</span></>}>
                {(activeTab === "invoices" ? canCreateInvoice : canCreateReceipt && receiptEligibleInvoices.length > 0) && <button
                    onClick={
                        activeTab === "invoices"
                            ? openAddInvoice
                            : () => openAddReceipt(null)
                    }
                    className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors flex items-center gap-2"
                    disabled={isLoading || isSaving}
                >
                    <span>+</span>{" "}
                    {activeTab === "invoices" ? "Tạo hóa đơn" : "Tạo phiếu thu"}
                </button>}
            </ModulePageHeader>

            {error && (
                <div role="alert"
                     className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            <div className="border-b border-gray-200 mb-5">
                <div className="flex gap-6">
                    {([
                        {id: "invoices", label: ownOnly ? "Hóa đơn của tôi" : "Hóa đơn", count: visibleInvoices.length},
                        ...(canReadReceipts ? [{
                            id: "receipts" as const,
                            label: "Phiếu thu",
                            count: visibleReceipts.length
                        }] : []),
                    ] as const).map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
                                activeTab === tab.id
                                    ? "border-blue-600 text-blue-600"
                                    : "border-transparent text-gray-400 hover:text-gray-700"
                            }`}
                        >
                            {tab.label}{" "}
                            <span className="ml-1 text-xs font-medium">{tab.count}</span>
                        </button>
                    ))}
                </div>
            </div>

            {isLoading ? (
                <p className="py-12 text-center text-sm text-gray-500">Đang tải dữ liệu từ database...</p>
            ) : activeTab === "invoices" ? (
                <>
                    <div className="flex gap-1 bg-gray-100 rounded-lg p-1 mb-5 w-fit">
                        {(["all", "unpaid", "paid", "overdue"] as const).map((status) => {
                            const labels = {
                                all: "Tất cả",
                                unpaid: "Chưa thanh toán",
                                paid: "Đã thanh toán",
                                overdue: "Quá hạn",
                            }
                            const count =
                                status === "all"
                                    ? visibleInvoices.length
                                    : visibleInvoices.filter(
                                        (invoice) => invoice.invoiceStatus === status,
                                    ).length
                            return (
                                <button
                                    key={status}
                                    onClick={() => setFilter(status)}
                                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                                        filter === status
                                            ? "bg-white text-gray-900 shadow-sm"
                                            : "text-gray-500 hover:text-gray-700"
                                    }`}
                                >
                                    {labels[status]}{" "}
                                    <span className="ml-1 text-gray-400">{count}</span>
                                </button>
                            )
                        })}
                    </div>
                    <BaseTable
                        rows={filtered}
                        getRowKey={(invoice) => invoice.invoiceId}
                        tableClassName="w-full min-w-5xl text-sm"
                        paginationResetKey={filter}
                        rowClassName={() => "hover:bg-blue-50/50 focus:bg-blue-50/50 focus:outline-none transition-colors"}
                        rowTitle="Bấm để xem các chi tiết hóa đơn"
                        onRowClick={openInvoice}
                        columns={[
                            {
                                key: "contractId",
                                header: "Hợp đồng / khách thuê",
                                cellClassName: "min-w-52 px-4 py-3 text-xs text-gray-700",
                                render: (invoice) => {
                                    const contract = contracts.find((item) => item.contractId === invoice.invoiceContractId)
                                    return <div className="min-w-0">
                                        <p className="truncate font-semibold">{getTenantName(contract)}</p>
                                        <p className="truncate font-mono text-[11px] text-gray-500" title={invoice.invoiceContractId}>HĐ · {invoice.invoiceContractId.slice(-8)}</p>
                                    </div>
                                }
                            },
                            {
                                key: "profileId",
                                header: "Mã hồ sơ",
                                cellClassName: "min-w-48 px-4 py-3 font-mono text-xs text-gray-600",
                                render: (invoice) => {
                                    const contract = contracts.find((item) => item.contractId === invoice.invoiceContractId)
                                    return getProfileId(contract)
                                }
                            },
                            {
                                key: "premises",
                                header: "Mặt bằng",
                                cellClassName: "max-w-56 truncate px-4 py-3 text-xs text-gray-700",
                                render: (invoice) => getInvoicePremiseNames(invoice.invoiceId),
                            },
                            {
                                key: "paymentDate",
                                header: "Ngày hóa đơn",
                                cellClassName: "whitespace-nowrap px-4 py-3 text-xs text-gray-500",
                                render: (invoice) => formatDate(invoice.invoicePaymentDate)
                            },
                            {
                                key: "dueDate",
                                header: "Ngày đến hạn",
                                cellClassName: "whitespace-nowrap px-4 py-3 text-xs text-gray-500",
                                render: (invoice) => formatDate(invoice.invoiceDueDate)
                            },
                            {
                                key: "amount",
                                header: "Tổng tiền",
                                headerClassName: "px-4 py-3 text-right font-medium",
                                cellClassName: "whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-semibold text-gray-800",
                                render: (invoice) => invoice.invoiceTotalAmount === null ? "—" : fmt(invoice.invoiceTotalAmount)
                            },
                            {
                                key: "details",
                                header: "Chi tiết",
                                headerClassName: "px-4 py-3 text-center font-medium",
                                cellClassName: "px-4 py-3 text-center",
                                render: (invoice) => <span
                                    className="rounded bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-600">{details.filter((detail) => detail.invoiceDetailInvoiceId === invoice.invoiceId).length}</span>
                            },
                            {
                                key: "status",
                                header: "Trạng thái",
                                render: (invoice) => <InvoiceStatusBadge status={invoice.invoiceStatus}/>
                            },
                        ]}
                    />
                </>
            ) : (
                <BaseTable
                    rows={sortedVisibleReceipts}
                    getRowKey={(receipt) => receipt.receiptId}
                    tableClassName="w-full min-w-[90rem] text-sm"
                    rowClassName={() => "hover:bg-blue-50/50 transition-colors"}
                    onRowClick={openReceipt}
                    columns={[
                        {
                            key: "receiptId",
                            header: "Receipt ID",
                            cellClassName: "max-w-48 truncate px-4 py-3 font-mono text-xs text-gray-500",
                            render: (receipt) => receipt.receiptId
                        },
                        {
                            key: "invoiceId",
                            header: "Hóa đơn · khách thuê",
                            cellClassName: "min-w-56 px-4 py-3 text-xs text-gray-700",
                            render: (receipt) => {
                                const invoice = invoices.find((item) => item.invoiceId === receipt.receiptInvoiceId)
                                const contract = contracts.find((item) => item.contractId === invoice?.invoiceContractId)
                                return <div className="min-w-0">
                                    <p className="truncate font-semibold">{getTenantName(contract)}</p>
                                    <p className="truncate text-gray-500">Mã hồ sơ · {getProfileId(contract)}</p>
                                    <p className="truncate font-mono text-[10px] text-gray-400" title={receipt.receiptInvoiceId}>Invoice · {receipt.receiptInvoiceId}</p>
                                </div>
                            }
                        },
                        {
                            key: "createdBy",
                            header: "Người tạo",
                            cellClassName: "min-w-48 px-4 py-3 text-xs text-gray-700",
                            render: (receipt) => <div className="min-w-0">
                                <p className="truncate font-semibold">{getReceiptCreatorName(receipt.receiptCreatedByAccountId)}</p>
                                <p className="truncate font-mono text-[10px] text-gray-400" title={receipt.receiptCreatedByAccountId}>Account · {receipt.receiptCreatedByAccountId}</p>
                            </div>
                        },
                        {
                            key: "method",
                            header: "Phương thức",
                            cellClassName: "px-4 py-3 text-xs text-gray-600",
                            render: (receipt) => paymentMethodLabels[receipt.receiptPaymentMethod]
                        },
                        {
                            key: "amount",
                            header: "Số tiền",
                            headerClassName: "px-4 py-3 text-right font-medium",
                            cellClassName: "px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-600",
                            render: (receipt) => fmt(receipt.receiptAmount)
                        },
                        {
                            key: "paymentDate",
                            header: "Ngày thanh toán",
                            cellClassName: "px-4 py-3 text-xs text-gray-500",
                            render: (receipt) => formatDate(receipt.receiptPaymentDate)
                        },
                        {
                            key: "bank",
                            header: "Ngân hàng",
                            cellClassName: "px-4 py-3 text-xs text-gray-500",
                            render: (receipt) => receipt.receiptBankName || "—"
                        },
                    ]}
                />
            )}

            {invoiceModal === "add" && (
                <Modal
                    title="Tạo hóa đơn hàng tháng"
                    onClose={() => setInvoiceModal(null)}
                    wide
                    panelClassName="!max-w-[90rem]"
                >
                    <div className="grid grid-cols-3 gap-x-4">
                        <FormField label="Hợp đồng">
                            <select
                                className={selectCls}
                                value={invoiceForm.contractId}
                                onChange={(event) => selectInvoiceContract(event.target.value)}
                            >
                                <option value="">Chọn hợp đồng đã ký</option>
                                {billableContracts
                                    .map((contract) => (
                                        <option key={contract.contractId} value={contract.contractId}>
                                            {getTenantName(contract)} · Hồ sơ {getProfileId(contract)} · HĐ …{contract.contractId.slice(-8)}
                                        </option>
                                    ))}
                            </select>
                        </FormField>
                        <FormField label="Ngày lập">
                            <DateInput className={inputCls} required value={invoiceForm.paymentDate}
                                       onChange={(value) => setInvoiceForm({...invoiceForm, paymentDate: value})}/>
                        </FormField>
                        <FormField label="Ngày đến hạn">
                            <DateInput className={inputCls} required value={invoiceForm.dueDate}
                                       onChange={(value) => setInvoiceForm({...invoiceForm, dueDate: value})}/>
                        </FormField>
                    </div>

                    {invoiceForm.contractId && selectedCreateContract && (
                        <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm">
                            <p className="font-semibold text-blue-950">Hóa đơn cho {getTenantName(selectedCreateContract)}</p>
                            <p className="mt-1 text-xs text-blue-800">Mã hồ sơ: {getProfileId(selectedCreateContract)}</p>
                            <p className="mt-1 break-all font-mono text-[11px] text-blue-700">Mã hợp đồng: {selectedCreateContract.contractId}</p>
                            <p className="mt-2 text-xs text-blue-800">Tiền thuê được lấy theo từng mặt bằng trong hợp đồng; chỉ các khoản điện, nước và rác được nhập tại đây.</p>
                        </div>
                    )}

                    {isLoadingContractPremises && <p className="mb-3 text-sm text-gray-500">Đang tải các mặt bằng thuộc hợp đồng…</p>}
                    <div className="mb-5 overflow-hidden rounded-xl border border-gray-100">
                        <div className="max-h-72 overflow-auto">
                            <div className="min-w-225">
                                <div
                                    className="sticky top-0 z-10 grid grid-cols-5 gap-3 bg-gray-50 px-4 py-2.5 text-xs font-semibold text-gray-400">
                                    <span>Mặt bằng</span>
                                    <span className="text-right">Tiền thuê</span>
                                    <span className="text-right">Tiền điện</span>
                                    <span className="text-right">Tiền nước</span>
                                    <span className="text-right">Phí rác</span>
                                </div>
                                {contractPremises.map((premise) => {
                                    const premiseId = premise.premiseId
                                    const fees = createDetailFees[premiseId] ?? {
                                        electricityFee: "",
                                        waterFee: "",
                                        garbageFee: "",
                                    }
                                    return (
                                        <div
                                            key={premiseId}
                                            className="grid grid-cols-5 items-center gap-3 border-t border-gray-50 px-4 py-3"
                                        >
                                            <div className="min-w-0 text-xs text-gray-700">
                                                <p className="truncate font-medium" title={premise.premiseName}>{premise.premiseName}</p>
                                                <p className="text-[10px] text-gray-400">{premise.premiseArea} · tầng {premise.premiseFloor}</p>
                                            </div>
                                            <div className="relative">
                                                <input
                                                    className={`${inputCls} pr-12 bg-gray-100 text-gray-500 cursor-not-allowed text-right disabled:opacity-50`}
                                                    value={
                                                        createRentByPremise[premiseId] ?? 0
                                                    }
                                                    disabled
                                                    readOnly
                                                />
                                                <span
                                                    className="absolute inset-y-0 right-2 flex items-center text-xs text-gray-400 pointer-events-none">
                        VND
                      </span>
                                            </div>
                                            <input
                                                className={`${inputCls} text-right`}
                                                type="number"
                                                min="0"
                                                step="1"
                                                required
                                                value={fees.electricityFee}
                                                onChange={(event) => {
                                                    if (!isIntegerAmountInput(event.target.value)) return
                                                    setCreateDetailFees({
                                                        ...createDetailFees,
                                                        [premiseId]: {
                                                            ...fees,
                                                            electricityFee: event.target.value,
                                                        },
                                                    })
                                                }}
                                                placeholder="Bắt buộc"
                                            />
                                            <input
                                                className={`${inputCls} text-right`}
                                                type="number"
                                                min="0"
                                                step="1"
                                                required
                                                value={fees.waterFee}
                                                onChange={(event) => {
                                                    if (!isIntegerAmountInput(event.target.value)) return
                                                    setCreateDetailFees({
                                                        ...createDetailFees,
                                                        [premiseId]: {
                                                            ...fees,
                                                            waterFee: event.target.value,
                                                        },
                                                    })
                                                }}
                                                placeholder="Bắt buộc"
                                            />
                                            <input
                                                className={`${inputCls} text-right`}
                                                type="number"
                                                min="0"
                                                step="1"
                                                required
                                                value={fees.garbageFee}
                                                onChange={(event) => {
                                                    if (!isIntegerAmountInput(event.target.value)) return
                                                    setCreateDetailFees({
                                                        ...createDetailFees,
                                                        [premiseId]: {
                                                            ...fees,
                                                            garbageFee: event.target.value,
                                                        },
                                                    })
                                                }}
                                                placeholder="Bắt buộc"
                                            />
                                        </div>
                                    )
                                })}
                                {!isLoadingContractPremises && !invoiceForm.contractId && (
                                    <p className="px-4 py-8 text-center text-sm text-gray-500">Chọn hợp đồng để xem mặt bằng và lập hóa đơn.</p>
                                )}
                                {!isLoadingContractPremises && invoiceForm.contractId && contractPremises.length === 0 && (
                                    <p className="px-4 py-8 text-center text-sm text-amber-700">Hợp đồng này chưa có mặt bằng được gắn.</p>
                                )}
                            </div>
                        </div>
                        <section className="mb-4 rounded-lg border border-red-100 bg-red-50/50 p-4">
                            <div className="mb-2 flex items-center justify-between">
                                <div><p className="text-sm font-semibold text-gray-900">Vi phạm chưa xử lý</p>
                                    <p className="text-xs text-gray-500">Tự động cộng các vi phạm chưa được lập hóa đơn của hợp đồng đã chọn.</p></div>
                                <span className="text-xs font-medium text-red-700">{createInvoiceViolations.length} khoản · {fmt(createInvoiceViolations.reduce((sum, item) => sum + (item.violationPenaltyAmount ?? 0), 0))}</span>
                            </div>
                            {createInvoiceViolations.length > 0 ? <ul className="divide-y divide-red-100">
                                {createInvoiceViolations.map((violation) => <li key={violation.violationId} className="flex justify-between gap-4 py-2 text-sm">
                                    <span className="min-w-0 truncate text-gray-700">{formatDate(violation.violationDate)} · {violation.violationContent}</span>
                                    <span className="shrink-0 font-mono text-red-700">{fmt(violation.violationPenaltyAmount ?? 0)}</span>
                                </li>)}
                            </ul> : <p className="text-xs text-gray-500">Không có khoản phạt chưa xử lý cho hợp đồng này.</p>}
                        </section>
                    </div>

                    <div
                        className="flex items-center justify-between rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 mb-4">
            <span className="text-xs text-blue-600">
              Hóa đơn và toàn bộ chi tiết sẽ được tạo cùng lúc.
            </span>
                        <span className="text-sm font-mono font-bold text-blue-700">
              Tổng: {fmt(createInvoiceTotal)}
            </span>
                    </div>
                    <div className="flex justify-end gap-2">
                        <button
                            onClick={() => setInvoiceModal(null)}
                            className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            Hủy
                        </button>
                        <button
                            onClick={addInvoice}
                            disabled={
                                isSaving ||
                                !invoiceForm.contractId ||
                                !invoiceForm.paymentDate ||
                                !invoiceForm.dueDate ||
                                !createInvoiceDetailsValid
                            }
                            className="px-4 py-2 text-sm text-white rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400"
                        >
                            Tạo hóa đơn và chi tiết
                        </button>
                    </div>
                </Modal>
            )}

            {invoiceModal === "detail" && selected && (
                <Modal
                    title="Chi tiết hóa đơn hàng tháng"
                    onClose={() => setInvoiceModal(null)}
                    wide
                    panelClassName="!max-w-[90rem]"
                >
                    <>
                    {isEditing ? (
                        <div className="mb-6 border-b border-gray-100 pb-5">
                            <div className="grid grid-cols-4 gap-x-4">
                                <FormField label="Contract ID">
                                    <input
                                        className={inputCls}
                                        value={invoiceForm.contractId}
                                        onChange={(event) =>
                                            setInvoiceForm({
                                                ...invoiceForm,
                                                contractId: event.target.value,
                                            })
                                        }
                                    />
                                </FormField>
                                <FormField label="Ngày lập">
                                    <DateInput className={inputCls} required value={invoiceForm.paymentDate}
                                               onChange={(value) => setInvoiceForm({...invoiceForm, paymentDate: value})}/>
                                </FormField>
                                <FormField label="Ngày đến hạn">
                                    <DateInput className={inputCls} required value={invoiceForm.dueDate}
                                               onChange={(value) => setInvoiceForm({...invoiceForm, dueDate: value})}/>
                                </FormField>
                                <FormField label="Trạng thái">
                                    <select
                                        className={selectCls}
                                        value={invoiceForm.status}
                                        onChange={(event) =>
                                            setInvoiceForm({
                                                ...invoiceForm,
                                                status: event.target.value as InvoiceStatus,
                                            })
                                        }
                                    >
                                        <option value="unpaid">Chưa thanh toán</option>
                                        <option value="paid">Đã thanh toán</option>
                                        <option value="overdue">Quá hạn</option>
                                    </select>
                                </FormField>
                            </div>
                            <div className="flex justify-end gap-2">
                                <button
                                    onClick={() => setIsEditing(false)}
                                    className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                                >
                                    Hủy
                                </button>
                                <button
                                    onClick={updateInvoice}
                                    disabled={isSaving}
                                    className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                                >
                                    Lưu thay đổi
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="mb-6 border-b border-gray-100 pb-5">
                            <div className="flex items-start justify-between mb-4">
                                <div>
                                    <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">
                                        Mã hóa đơn
                                    </p>
                                    <p className="font-mono text-sm font-semibold text-gray-800">
                                        {selected.invoiceId}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <InvoiceStatusBadge status={selected.invoiceStatus}/>
                                    {canUpdateInvoice && <button
                                        onClick={startEditing}
                                        className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                                    >
                                        Chỉnh sửa
                                    </button>}
                                </div>
                            </div>
                            <div className="grid grid-cols-4 gap-3">
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Khách thuê</p>
                                    <p className="text-sm truncate">
                                        {getTenantName(selectedContract)}
                                    </p>
                                </div>
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Contract ID</p>
                                    <p className="text-xs font-mono truncate">
                                        {selected.invoiceContractId}
                                    </p>
                                </div>
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Mã hồ sơ khách thuê</p>
                                    <p className="text-xs font-mono break-all">{getProfileId(selectedContract)}</p>
                                </div>
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Ngày lập</p>
                                    <p className="text-sm">{formatDate(selected.invoicePaymentDate)}</p>
                                </div>
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Ngày đến hạn</p>
                                    <p className="text-sm">{formatDate(selected.invoiceDueDate)}</p>
                                </div>
                                <div className="bg-blue-50 rounded-lg p-3">
                                    <p className="text-xs text-blue-400 mb-1">Tổng hóa đơn</p>
                                    <p className="text-sm font-mono font-bold text-blue-700">
                                        {selected.invoiceTotalAmount === null
                                            ? "—"
                                            : fmt(selected.invoiceTotalAmount)}
                                    </p>
                                </div>
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Đã thu</p>
                                    <p className="text-sm font-mono font-semibold text-emerald-600">
                                        {fmt(receivedFor(selected.invoiceId))}
                                    </p>
                                </div>
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Ngày tạo</p>
                                    <p className="text-xs">
                                        {formatDateTime(selected.invoiceCreatedAt)}
                                    </p>
                                </div>
                                <div className="bg-gray-50 rounded-lg p-3">
                                    <p className="text-xs text-gray-400 mb-1">Cập nhật</p>
                                    <p className="text-xs">
                                        {formatDateTime(selected.invoiceUpdatedAt)}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                        <div className="min-w-0 rounded-xl border border-gray-100 p-4">
                        <div className="flex items-center justify-between mb-3">
                            <div>
                                <p className="text-sm font-bold text-gray-900">
                                    Chi tiết hóa đơn
                                </p>
                                <p className="text-xs text-gray-400 mt-0.5">
                                    Một hóa đơn hàng tháng có thể bao gồm nhiều mặt bằng
                                </p>
                            </div>
                            <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-1 rounded">
                {invoiceDetails.length} chi tiết
              </span>
                        </div>
                        <div
                            className="max-h-64 overflow-auto rounded-xl [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10">
                            <BaseTable
                                rows={invoiceDetails}
                                getRowKey={(detail) => String(detail.invoiceDetailId)}
                                emptyMessage="Hóa đơn chưa có chi tiết."
                                tableClassName="w-full min-w-5xl text-sm"
                                rowClassName={() => "hover:bg-blue-50/40 transition-colors"}
                                columns={[
                                    {
                                        key: "id",
                                        header: "ID",
                                        cellClassName: "px-3 py-3 font-mono text-xs text-gray-500",
                                        render: (detail) => `#${detail.invoiceDetailId}`
                                    },
                                    {
                                        key: "premise",
                                        header: "Mặt bằng",
                                        cellClassName: "max-w-48 truncate px-3 py-3 text-xs text-gray-700",
                                        render: (detail) => {
                                            const premiseName = premises.find(
                                                (premise) => premise.premiseId === detail.invoiceDetailPremiseId,
                                            )?.premiseName ?? "Không rõ mặt bằng"
                                            return <span title={premiseName}>{premiseName}</span>
                                        }
                                    },
                                    {
                                        key: "rental",
                                        header: "Tiền thuê",
                                        headerClassName: "px-3 py-2.5 text-right text-xs font-semibold text-gray-400",
                                        cellClassName: "whitespace-nowrap px-3 py-3 text-right font-mono text-xs text-gray-600",
                                        render: (detail) => fmt(detail.invoiceDetailRentalPrice)
                                    },
                                    {
                                        key: "electricity",
                                        header: "Tiền điện",
                                        headerClassName: "px-3 py-2.5 text-right text-xs font-semibold text-gray-400",
                                        cellClassName: "whitespace-nowrap px-3 py-3 text-right font-mono text-xs text-gray-600",
                                        render: (detail) => fmt(detail.invoiceDetailElectricityFee)
                                    },
                                    {
                                        key: "water",
                                        header: "Tiền nước",
                                        headerClassName: "px-3 py-2.5 text-right text-xs font-semibold text-gray-400",
                                        cellClassName: "whitespace-nowrap px-3 py-3 text-right font-mono text-xs text-gray-600",
                                        render: (detail) => fmt(detail.invoiceDetailWaterFee)
                                    },
                                    {
                                        key: "garbage",
                                        header: "Phí rác",
                                        headerClassName: "px-3 py-2.5 text-right text-xs font-semibold text-gray-400",
                                        cellClassName: "whitespace-nowrap px-3 py-3 text-right font-mono text-xs text-gray-600",
                                        render: (detail) => fmt(detail.invoiceDetailGarbageFee)
                                    },
                                    {
                                        key: "total",
                                        header: "Tổng cộng",
                                        headerClassName: "px-3 py-2.5 text-right text-xs font-semibold text-gray-400",
                                        cellClassName: "whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-bold text-blue-700",
                                        render: (detail) => fmt(detail.invoiceDetailTotalAmount)
                                    },
                                ]}
                            />
                        </div>
                        </div>
                        <section className="min-w-0 rounded-xl border border-red-100 p-4">
                            <div className="mb-3 flex items-center justify-between">
                                <div><p className="text-sm font-bold text-gray-900">Vi phạm chưa xử lý</p>
                                    <p className="mt-0.5 text-xs text-gray-400">Các khoản phạt được tự động gắn theo hợp đồng khi lập hóa đơn</p></div>
                                <span className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{selected.invoiceViolations.length} khoản</span>
                            </div>
                            <div className="max-h-64 overflow-auto rounded-xl [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10">
                            <BaseTable rows={selected.invoiceViolations} getRowKey={(item) => item.violationId}
                                emptyMessage="Không có vi phạm được cộng vào hóa đơn."
                                tableClassName="w-full text-sm" rowClassName={() => "bg-red-50/40"}
                                columns={[
                                    {key: "date", header: "Ngày vi phạm", cellClassName: "px-3 py-3", render: (item) => item.violation ? formatDate(item.violation.violationDate) : "—"},
                                    {key: "content", header: "Nội dung", cellClassName: "px-3 py-3 text-gray-700", render: (item) => item.violation?.violationContent ?? item.violationId},
                                    {key: "amount", header: "Tiền phạt", headerClassName: "px-3 py-3 text-right", cellClassName: "px-3 py-3 text-right font-mono font-semibold text-red-700", render: (item) => fmt(item.amount)},
                                ]}/>
                            </div>
                            <p className="mt-2 text-right text-sm font-semibold text-red-700">Tổng tiền phạt: {fmt(selected.invoiceViolationTotalAmount ?? selected.invoiceViolations.reduce((sum, item) => sum + item.amount, 0))}</p>
                        </section>
                    </div>
                        {!isCustomer && <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 p-4">
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <p className="text-sm font-bold text-gray-900">
                                        Thêm chi tiết hóa đơn
                                    </p>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Tiền thuê được lấy từ hợp đồng và không thể chỉnh sửa
                                    </p>
                                </div>
                                <span
                                    className="text-xs font-mono font-semibold text-blue-700 bg-blue-100 px-2 py-1 rounded">
                  Tổng: {fmt(detailTotal)}
                </span>
                            </div>
                            {availablePremiseIds.length ? (
                                <>
                                    <div className="grid grid-cols-5 gap-x-3">
                                        <FormField label="Mặt bằng">
                                            <select
                                                className={selectCls}
                                                value={detailForm.premiseId}
                                                onChange={(event) =>
                                                    setDetailForm({
                                                        ...detailForm,
                                                        premiseId: event.target.value,
                                                    })
                                                }
                                            >
                                {availablePremiseIds.map((premiseId) => (
                                                    <option key={premiseId} value={premiseId}>
                                        {contractPremises.find((premise) => premise.premiseId === premiseId)?.premiseName ?? "Không rõ mặt bằng"}
                                                    </option>
                                                ))}
                                            </select>
                                        </FormField>
                                        <FormField label="Tiền thuê">
                                            <div className="relative">
                                                <input
                                                    className={`${inputCls} pr-12 bg-gray-100 text-gray-500 cursor-not-allowed`}
                                                    value={detailRent}
                                                    readOnly
                                                />
                                                <span
                                                    className="absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-gray-400 pointer-events-none">
                          VND
                        </span>
                                            </div>
                                        </FormField>
                                        <FormField label="Tiền điện">
                                            <input
                                                className={inputCls}
                                                type="number"
                                                min="0"
                                                step="1"
                                                required
                                                value={detailForm.electricityFee}
                                                onChange={(event) => {
                                                    if (!isIntegerAmountInput(event.target.value)) return
                                                    setDetailForm({
                                                        ...detailForm,
                                                        electricityFee: event.target.value,
                                                    })
                                                }}
                                            />
                                        </FormField>
                                        <FormField label="Tiền nước">
                                            <input
                                                className={inputCls}
                                                type="number"
                                                min="0"
                                                step="1"
                                                required
                                                value={detailForm.waterFee}
                                                onChange={(event) => {
                                                    if (!isIntegerAmountInput(event.target.value)) return
                                                    setDetailForm({
                                                        ...detailForm,
                                                        waterFee: event.target.value,
                                                    })
                                                }}
                                            />
                                        </FormField>
                                        <FormField label="Phí rác">
                                            <input
                                                className={inputCls}
                                                type="number"
                                                min="0"
                                                step="1"
                                                required
                                                value={detailForm.garbageFee}
                                                onChange={(event) => {
                                                    if (!isIntegerAmountInput(event.target.value)) return
                                                    setDetailForm({
                                                        ...detailForm,
                                                        garbageFee: event.target.value,
                                                    })
                                                }}
                                            />
                                        </FormField>
                                    </div>
                                    <div className="flex justify-end">
                                        <button
                                            onClick={addInvoiceDetail}
                                            disabled={
                                                isSaving ||
                                                !detailForm.premiseId ||
                                                [
                                                    detailForm.electricityFee,
                                                    detailForm.waterFee,
                                                    detailForm.garbageFee,
                                                ].some((value) => value === "" || Number(value) < 0)
                                            }
                                            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400"
                                        >
                                            Thêm chi tiết
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <p className="text-sm text-gray-400">
                                    Không còn mặt bằng đang thuê khả dụng cho chi tiết hóa đơn.
                                </p>
                            )}
                        </div>}
                    <div className="flex justify-between mt-6 pt-4 border-t border-gray-100">
                        <button
                            onClick={() => setInvoiceModal(null)}
                            className="px-4 py-2 text-sm bg-gray-900 text-white rounded-lg hover:bg-gray-800"
                        >
                            Đóng
                        </button>
                        <div className="flex">
                            {canCreateReceipt && !receipts.some((receipt) => receipt.receiptInvoiceId === selected.invoiceId) && <button
                                onClick={() => openAddReceipt(selected)}
                                className="px-4 py-2 text-sm text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-50"
                            >
                                Tạo phiếu thu
                            </button>}
                            {canPayInvoice && selected.invoiceStatus !== "paid"
                                && selectedContract?.contractAccountId.toLowerCase() === accountId?.toLowerCase() && <button
                                onClick={() => void startOnlinePayment(selected)}
                                disabled={isSaving || selected.invoiceTotalAmount === null || selected.invoiceTotalAmount <= 0}
                                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300"
                            >
                                {isSaving ? "Đang chuyển tới VNPay…" : `Thanh toán: ${fmt(selected.invoiceTotalAmount ?? 0)}`}
                            </button>}
                        </div>
                    </div>
                    </>
                </Modal>
            )}

            {receiptModal && (
                <Modal
                    title="Tạo phiếu thu"
                    onClose={() => setReceiptModal(false)}
                    wide
                >
                    <div className="grid grid-cols-3 gap-x-4">
                        <FormField label="Invoice ID">
                            <select
                                className={selectCls}
                                value={receiptForm.invoiceId}
                                onChange={(event) =>
                                    setReceiptForm({
                                        ...receiptForm,
                                        invoiceId: event.target.value,
                                        amount: String(invoices.find((item) => item.invoiceId === event.target.value)?.invoiceTotalAmount ?? ""),
                                    })
                                }
                            >
                                {receiptEligibleInvoices.map((invoice) => (
                                        <option key={invoice.invoiceId} value={invoice.invoiceId}>
                                        {getInvoiceLabel(invoice)}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Người tạo">
                            <div className={`${inputCls} flex h-auto min-h-10 flex-col justify-center`}>
                                <span className="truncate font-medium">{getReceiptCreatorName(receiptForm.createdByAccountId)}</span>
                                <span className="truncate font-mono text-[10px] text-gray-500">Account · {receiptForm.createdByAccountId || "—"}</span>
                            </div>
                        </FormField>
                        <FormField label="Phương thức">
                            <select
                                className={selectCls}
                                value={receiptForm.paymentMethod}
                                onChange={(event) =>
                                    setReceiptForm({
                                        ...receiptForm,
                                        paymentMethod: event.target.value as ReceiptPaymentMethod,
                                    })
                                }
                            >
                                {Object.entries(paymentMethodLabels).map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Số tiền">
                            <input
                                className={inputCls}
                                type="number"
                                min="0"
                                step="1"
                                disabled
                                value={receiptForm.amount}
                            />
                        </FormField>
                        <FormField label="Ngày thanh toán">
                            <DateInput className={inputCls} required value={receiptForm.paymentDate}
                                       onChange={(value) => setReceiptForm({...receiptForm, paymentDate: value})}/>
                        </FormField>
                        <FormField label="Ngân hàng">
                            <input
                                className={inputCls}
                                maxLength={100}
                                value={receiptForm.bankName}
                                onChange={(event) =>
                                    setReceiptForm({
                                        ...receiptForm,
                                        bankName: event.target.value,
                                    })
                                }
                            />
                        </FormField>
                        <FormField label="Mã tham chiếu">
                            <input
                                className={inputCls}
                                maxLength={100}
                                value={receiptForm.transactionReference}
                                onChange={(event) =>
                                    setReceiptForm({
                                        ...receiptForm,
                                        transactionReference: event.target.value,
                                    })
                                }
                            />
                        </FormField>
                        <FormField label="Mã giao dịch cổng">
                            <input
                                className={inputCls}
                                maxLength={100}
                                value={receiptForm.gatewayTransactionNumber}
                                onChange={(event) =>
                                    setReceiptForm({
                                        ...receiptForm,
                                        gatewayTransactionNumber: event.target.value,
                                    })
                                }
                            />
                        </FormField>
                        <FormField label="Thông tin giao dịch">
                            <input
                                className={inputCls}
                                maxLength={250}
                                value={receiptForm.transactionInfo}
                                onChange={(event) =>
                                    setReceiptForm({
                                        ...receiptForm,
                                        transactionInfo: event.target.value,
                                    })
                                }
                            />
                        </FormField>
                    </div>
                    <div className="flex justify-end gap-2">
                        <button
                            onClick={() => setReceiptModal(false)}
                            className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            Hủy
                        </button>
                        <button
                            onClick={addReceipt}
                            disabled={
                                isSaving ||
                                !receiptForm.createdByAccountId ||
                                !receiptForm.invoiceId ||
                                !receiptForm.paymentDate ||
                                Number(receiptForm.amount) <= 0
                            }
                            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400"
                        >
                            Tạo phiếu thu
                        </button>
                    </div>
                </Modal>
            )}

            {selectedReceipt && (
                <Modal
                    title="Chi tiết phiếu thu"
                    onClose={() => setSelectedReceipt(null)}
                    wide
                >
                    <div className="grid grid-cols-3 gap-x-4">
                        <FormField label="Receipt ID">
                            <input className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                   value={selectedReceipt.receiptId} disabled/>
                        </FormField>
                        <FormField label="Invoice ID">
                            <input className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                   value={selectedReceipt.receiptInvoiceId} disabled/>
                        </FormField>
                        <FormField label="Account ID người tạo">
                            <input className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                   value={selectedReceipt.receiptCreatedByAccountId} disabled/>
                        </FormField>
                        <FormField label="Phương thức">
                            <select className={`${selectCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                    value={selectedReceipt.receiptPaymentMethod} disabled>
                                {Object.entries(paymentMethodLabels).map(([value, label]) => (
                                    <option key={value} value={value}>{label}</option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Số tiền">
                            <div className="relative">
                                <input
                                    className={`${inputCls} pr-14 disabled:bg-gray-50 disabled:text-gray-500`}
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={receiptEditForm.amount}
                                    disabled={!receiptIsEditing}
                                    onChange={(event) => {
                                        if (isIntegerAmountInput(event.target.value))
                                            setReceiptEditForm({...receiptEditForm, amount: event.target.value})
                                    }}
                                />
                                <span
                                    className="absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-gray-400 pointer-events-none">VND</span>
                            </div>
                        </FormField>
                        <FormField label="Ngày thanh toán">
                            <DateInput className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                       value={receiptEditForm.paymentDate} disabled={!receiptIsEditing}
                                       onChange={(value) => setReceiptEditForm({...receiptEditForm, paymentDate: value})}/>
                        </FormField>
                        <FormField label="Mã tham chiếu">
                            <input className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                   value={selectedReceipt.receiptTransactionReference ?? "—"} disabled/>
                        </FormField>
                        <FormField label="Mã giao dịch cổng">
                            <input className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                   value={selectedReceipt.receiptGatewayTransactionNumber ?? "—"} disabled/>
                        </FormField>
                        <FormField label="Ngân hàng">
                            <input className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                   value={selectedReceipt.receiptBankName ?? "—"} disabled/>
                        </FormField>
                        <FormField label="Thông tin giao dịch">
                            <input
                                className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-500`}
                                maxLength={250}
                                value={receiptEditForm.transactionInfo}
                                disabled={!receiptIsEditing}
                                onChange={(event) => setReceiptEditForm({
                                    ...receiptEditForm,
                                    transactionInfo: event.target.value
                                })}
                            />
                        </FormField>
                        <FormField label="Ngày tạo">
                            <input className={inputCls}
                                   value={formatDateTime(selectedReceipt.receiptCreatedAt)} disabled/>
                        </FormField>
                        <FormField label="Ngày cập nhật">
                            <input className={inputCls}
                                   value={formatDateTime(selectedReceipt.receiptUpdatedAt)} disabled/>
                        </FormField>
                    </div>
                    <div className="flex justify-end gap-2 mt-5">
                        {receiptIsEditing ? (
                            <>
                                <button
                                    onClick={() => {
                                        setReceiptEditForm({
                                            paymentDate: toDateInput(selectedReceipt.receiptPaymentDate),
                                            amount: String(selectedReceipt.receiptAmount),
                                            transactionInfo: selectedReceipt.receiptTransactionInfo ?? "",
                                        })
                                        setReceiptIsEditing(false)
                                    }}
                                    className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                                >Hủy
                                </button>
                                <button
                                    onClick={updateReceipt}
                                    disabled={isSaving || !receiptEditForm.paymentDate || Number(receiptEditForm.amount) <= 0}
                                    className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400"
                                >Lưu thay đổi
                                </button>
                            </>
                        ) : (
                            <>
                                <button
                                    onClick={() => setSelectedReceipt(null)}
                                    className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                                >Đóng
                                </button>
                                {canCreateReceipt && <button
                                    onClick={startEditingReceipt}
                                    className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                                >Chỉnh sửa
                                </button>}
                            </>
                        )}
                    </div>
                </Modal>
            )}
        </div>
    )
}
