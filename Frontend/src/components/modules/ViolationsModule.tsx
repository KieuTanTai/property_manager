import type {SubmitEvent} from "react"
import {useEffect, useMemo, useState} from "react"
import {contractApi} from "@/api/contracts"
import {useDatabaseMutationVersion} from "@/hooks/useDatabaseMutationVersion"
import {identityApi} from "@/api/identity"
import type {ContractModel, ContractViolationModel} from "@/types/contracts"
import type {AccountProfileOption} from "@/types/identity"
import {BaseTable, DateInput, FormField, inputCls, Modal, ModulePageHeader, MoneyInput, ProcessingForm} from "./shared"
import {formatProfileFullName} from "@/scripts/identity"
import {fmt, formatDate, today, toLocalDateInput} from "@/scripts/format.ts"
import type {Violation} from "@/types/modules.ts"
import {filterViolationsForAccount, mapContractViolationToView} from "@/scripts/violations.ts"
import type {ViolationFilter, ViolationForm, ViolationsModuleProps} from "@/types/violations.ts"
import {loadCursorPages} from "@/utils/pagination"

const emptyForm: ViolationForm = {
    contractId: "",
    tenant: "",
    content: "",
    penaltyAmount: 0,
    date: "",
    dueDate: ""
}

function getDefaultViolationDueDate(violationDate: string) {
    const [year, month, day] = violationDate.split("-").map(Number)
    if (!year || !month || !day) return ""
    const dueDate = new Date(year, month - 1, 1)
    dueDate.setMonth(dueDate.getMonth() + 1)
    const lastDayOfDueMonth = new Date(dueDate.getFullYear(), dueDate.getMonth() + 1, 0).getDate()
    dueDate.setDate(Math.min(day, lastDayOfDueMonth))
    return toLocalDateInput(dueDate)
}

export function ViolationsModule({
                                     accountId,
                                     readOnly = false,
                                     canCreate = !readOnly,
                                     canUpdate = !readOnly,
                                     ownOnly = readOnly
                                 }: ViolationsModuleProps) {
    const mutationVersion = useDatabaseMutationVersion(true)
    const [contracts, setContracts] = useState<ContractModel[]>([])
    const [customerAccounts, setCustomerAccounts] = useState<AccountProfileOption[]>([])
    const [violations, setViolations] = useState<Violation[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [modal, setModal] = useState<"add" | "view" | null>(null)
    const [selected, setSelected] = useState<Violation | null>(null)
    const [isEditing, setIsEditing] = useState(false)
    const [form, setForm] = useState<ViolationForm>(emptyForm)
    const [selectedRegulationIds, setSelectedRegulationIds] = useState<string[]>([])
    const [contractSearch, setContractSearch] = useState("")
    const [contractPickerOpen, setContractPickerOpen] = useState(false)
    const [regulationSearch, setRegulationSearch] = useState("")
    const [incidentTime, setIncidentTime] = useState("")
    const [incidentLocation, setIncidentLocation] = useState("")
    const [incidentDescription, setIncidentDescription] = useState("")
    const [filter, setFilter] = useState<ViolationFilter>("all")
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        const controller = new AbortController()
        void Promise.all([
            loadCursorPages((cursor, signal) => contractApi.contracts(cursor, signal, true), controller.signal),
            loadCursorPages((cursor, signal) => contractApi.violations(cursor, undefined, signal), controller.signal),
        ]).then(([contractItems, violationItems]) => {
            if (controller.signal.aborted) return
            setContracts(contractItems)
            const contractById = new Map(contractItems.map((contract) => [contract.contractId, contract]))
            const mapped = violationItems.map((item: ContractViolationModel) =>
                mapContractViolationToView(item, contractById.get(item.contractId)?.contractAccountId ?? "—"),
            )
            const visibleViolations = filterViolationsForAccount(mapped, contractItems, accountId, ownOnly)
            setViolations(visibleViolations)
            setSelected((current) => current
                ? visibleViolations.find((item) => item.id === current.id) ?? null
                : current)
        }).catch((cause: unknown) => {
            if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Không tải được danh sách vi phạm.")
        }).finally(() => {
            if (!controller.signal.aborted) setIsLoading(false)
        })
        return () => controller.abort()
    }, [accountId, ownOnly, mutationVersion])

    useEffect(() => {
        if (ownOnly) {
            setCustomerAccounts([])
            return
        }

        let isActive = true
        void identityApi.getAccountsByRoleCode("Customer")
            .then((items) => {
                if (isActive) setCustomerAccounts(items)
            })
            .catch((cause: unknown) => {
                if (isActive) setError(cause instanceof Error ? cause.message : "Không tải được danh sách khách thuê.")
            })
        return () => {
            isActive = false
        }
    }, [ownOnly])

    useEffect(() => {
        if (modal === "add" && form.contractId && !contractPickerOpen) {
            const contract = contracts.find((item) => item.contractId === form.contractId)
            if (contract) {
                const account = customerAccounts.find((item) => item.accountId.toLowerCase() === contract.contractAccountId.toLowerCase())
                const label = [account?.userProfile?.userProfileId?.trim(), formatProfileFullName(account?.userProfile) || account?.accountEmail,
                    `HĐ ${contract.contractId.slice(0, 8).toUpperCase()}`].filter(Boolean).join(" · ")
                setContractSearch(label)
            }
        }
    }, [customerAccounts, modal, form.contractId, contractPickerOpen, contracts])

    const getTenant = (contractId: string) => {
        const accountIdForContract = contracts.find((contract) => contract.contractId === contractId)?.contractAccountId
        if (!accountIdForContract) return "—"
        if (ownOnly && accountIdForContract.toLowerCase() === accountId?.toLowerCase()) return "Bạn"
        const account = customerAccounts.find((item) =>
            item.accountId.toLowerCase() === accountIdForContract.toLowerCase(),
        )
        return formatProfileFullName(account?.userProfile) || account?.accountEmail || "Không rõ khách thuê"
    }

    const getContractLabel = (contract: ContractModel) => {
        const account = customerAccounts.find((item) => item.accountId.toLowerCase() === contract.contractAccountId.toLowerCase())
        const profile = account?.userProfile
        const identityCode = profile?.userProfileId?.trim()
        const contractCode = contract.contractId.slice(0, 8).toUpperCase()
        return [identityCode, getTenant(contract.contractId), `HĐ ${contractCode}`].filter(Boolean).join(" · ")
    }

    const selectedContract = contracts.find((contract) => contract.contractId === form.contractId)
    const contractRegulations = selectedContract?.contractRegulations ?? []
    const selectedRegulations = contractRegulations.filter((item) => selectedRegulationIds.includes(item.regulationId))
    const selectedRegulationNames = selectedRegulations.map((item) => item.regulationName)
    const selectedRegulationMessage = selectedRegulationNames.join(", ")
    const selectedPenaltyTotal = selectedRegulations.reduce((total, item) => total + (item.regulationFineAmount ?? 0), 0)
    const matchingRegulations = contractRegulations.filter((item) =>
        [item.regulationName, item.regulationDescription ?? ""].join(" ").toLocaleLowerCase()
            .includes(regulationSearch.trim().toLocaleLowerCase()))
    const violationMessage = [
        selectedRegulationMessage,
        incidentTime ? `Thời gian: ${incidentTime}` : "",
        incidentLocation.trim() ? `Địa điểm: ${incidentLocation.trim()}` : "",
        incidentDescription.trim() ? `Mô tả: ${incidentDescription.trim()}` : "",
    ].filter(Boolean).join(" | ")
    const matchingContracts = contracts.filter((contract) =>
        contract.contractStatus === "Signed"
        && getContractLabel(contract).toLocaleLowerCase().includes(contractSearch.trim().toLocaleLowerCase()))

    const visible = useMemo(() => violations.filter((item) =>
        filter === "all" || (filter === "deleted" ? item.deleted : !item.deleted && item.resolved === (filter === "resolved")),
    ), [filter, violations])

    const openView = (item: Violation) => {
        setSelected(item)
        setForm({...item, tenant: getTenant(item.contractId)})
        setIsEditing(false)
        setModal("view")
    }

    const closeModal = () => {
        setModal(null)
        setSelected(null)
        setIsEditing(false)
        setForm(emptyForm)
        setSelectedRegulationIds([])
        setRegulationSearch("")
        setIncidentTime("")
        setIncidentLocation("")
        setIncidentDescription("")
        setContractSearch("")
        setContractPickerOpen(false)
    }

    const save = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (modal === "view" && (!canUpdate || !selected || selected.resolved || selected.deleted)) return
        const violationContent = modal === "add" ? violationMessage : form.content.trim()
        const violationPenalty = modal === "add" ? selectedPenaltyTotal : Number(form.penaltyAmount)
        if (!form.contractId || !violationContent.trim() || !form.date || !form.dueDate || violationPenalty < 0
            || (modal === "add" && (selectedRegulationIds.length === 0 || violationContent.length > 1000))) return
        setSaving(true)
        setError(null)
        try {
            if (modal === "view" && selected) {
                const result = await contractApi.updateViolation(selected.id, {
                    contractId: form.contractId,
                    violationContent: form.content.trim(),
                    violationPenaltyAmount: Number(form.penaltyAmount),
                    violationDate: `${form.date}T00:00:00`,
                })
                const updated = mapContractViolationToView(result, getTenant(result.contractId))
                setViolations((current) => current.map((item) => item.id === updated.id ? updated : item))
                closeModal()
            } else if (modal === "add") {
                const time = incidentTime || "00:00"
                const result = await contractApi.createViolation({
                    contractId: form.contractId,
                    violationContent,
                    violationPenaltyAmount: violationPenalty,
                    violationDate: `${form.date}T${time}`,
                })
                const created = mapContractViolationToView(result, getTenant(result.contractId))
                setViolations((current) => [created, ...current])
                closeModal()
            }
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không lưu được vi phạm.")
        } finally {
            setSaving(false)
        }
    }

    const hardDelete = async (item: Violation) => {
        if (!canUpdate || item.resolved || item.deleted) return
        if (!window.confirm("Xóa mềm vi phạm chưa xử lý này? Vi phạm vẫn được lưu và xem trong tab Đã xóa.")) return
        setSaving(true)
        setError(null)
        try {
            await contractApi.deleteViolation(item.id)
            setViolations((current) => current.map((violation) => violation.id === item.id
                ? {...violation, deleted: true}
                : violation))
            closeModal()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không thể xóa vi phạm.")
        } finally {
            setSaving(false)
        }
    }

    const openAdd = () => {
        setSelected(null)
        const violationDate = today()
        setForm({
            ...emptyForm,
            contractId: "",
            tenant: "",
            content: "",
            penaltyAmount: 0,
            date: violationDate,
            dueDate: getDefaultViolationDueDate(violationDate),
        })
        setSelectedRegulationIds([])
        setRegulationSearch("")
        setIncidentTime("")
        setIncidentLocation("")
        setIncidentDescription("")
        setContractSearch("")
        setContractPickerOpen(false)
        setIsEditing(true)
        setModal("add")
    }

    const canEditSelected = canUpdate && selected && !selected.resolved && !selected.deleted
    const disabled = readOnly || (modal === "view" && (!isEditing || !canEditSelected))
    const displayedViolation = modal === "view" && disabled && selected ? selected : form

    return <div>
        <ModulePageHeader
            title={ownOnly ? "Vi phạm của tôi" : "Vi phạm hợp đồng"}
            description={`${violations.filter((item) => !item.deleted && !item.resolved).length} vi phạm chưa xử lý`}
        >
            {canCreate && <button onClick={openAdd}
                                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700">+
                Ghi nhận vi phạm</button>}
        </ModulePageHeader>

        {error && <p role="alert"
                     className="mb-4 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <div className="mb-4 flex w-fit gap-1 rounded-lg bg-slate-100 p-1">
            {(["all", "unresolved", "resolved", "deleted"] as const).map((item) => <button key={item} onClick={() => {
                setFilter(item);
            }}
                                                                                           className={`rounded-md px-3 py-1.5 text-xs font-medium ${filter === item ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{item === "all" ? "Tất cả" : item === "unresolved" ? "Chưa xử lý" : item === "resolved" ? "Đã xử lý" : "Đã xóa"}</button>)}
        </div>
        <BaseTable
            rows={visible}
            getRowKey={(item) => item.id}
            emptyMessage={isLoading ? "Đang tải danh sách vi phạm..." : "Không có vi phạm nào."}
            tableClassName="w-full min-w-[1000px] text-sm"
            paginationResetKey={filter}
            rowClassName={() => "hover:bg-blue-50/50 focus:bg-blue-50/50 focus:outline-none"}
            rowTitle="Bấm để xem chi tiết"
            onRowClick={openView}
            columns={[
                {
                    key: "id",
                    header: "Mã vi phạm",
                    cellClassName: "max-w-40 truncate px-4 py-3 font-mono text-xs text-gray-500",
                    render: (item) => item.id
                },
                {
                    key: "contract",
                    header: "Mã hợp đồng",
                    cellClassName: "max-w-44 truncate px-4 py-3 font-mono text-xs text-gray-600",
                    render: (item) => item.contractId
                },
                {
                    key: "tenant",
                    header: "Khách thuê",
                    cellClassName: "px-4 py-3 font-medium text-gray-800",
                    render: (item) => getTenant(item.contractId)
                },
                {
                    key: "content",
                    header: "Nội dung",
                    cellClassName: "max-w-64 truncate px-4 py-3 text-gray-600",
                    render: (item) => <span title={item.content}>{item.content}</span>
                },
                {
                    key: "date",
                    header: "Ngày vi phạm",
                    cellClassName: "whitespace-nowrap px-4 py-3",
                    render: (item) => formatDate(item.date)
                },
                {
                    key: "dueDate",
                    header: "Hạn xử lý",
                    cellClassName: "whitespace-nowrap px-4 py-3",
                    render: (item) => formatDate(item.dueDate)
                },
                {
                    key: "amount",
                    header: "Tiền phạt",
                    headerClassName: "px-4 py-3 text-right font-medium",
                    cellClassName: "whitespace-nowrap px-4 py-3 text-right font-mono",
                    render: (item) => fmt(item.penaltyAmount)
                },
                {
                    key: "status",
                    header: "Trạng thái",
                    render: (item) => <span
                        className={`inline-flex w-full min-w-[120px] max-w-[140px] justify-center rounded-full px-2.5 py-1 text-center text-xs font-medium ${item.deleted ? "bg-slate-100 text-slate-600" : item.resolved ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{item.deleted ? "Đã xóa" : item.resolved ? "Đã xử lý" : "Chưa xử lý"}</span>
                },
            ]}
        />

        {modal && <Modal title={modal === "add" ? "Ghi nhận vi phạm" : "Chi tiết vi phạm"} onClose={closeModal}
                         wide={modal === "add"} compact={modal === "add"}>
            <ProcessingForm processing={saving} onSubmit={save}>
                {modal === "view" && selected &&
                    <FormField label="Mã vi phạm"><input className={inputCls} value={selected.id}
                                                         disabled/></FormField>}
                {modal === "view" ? <FormField label="Người vi phạm"><input className={inputCls}
                                                                            value={selected ? getTenant(selected.contractId) : displayedViolation.tenant}
                                                                            disabled/></FormField> :
                    <FormField label="Hợp đồng · khách thuê">
                        <div className="relative">
                            <input required className={inputCls} value={contractSearch} disabled={readOnly}
                                   placeholder="Chọn hợp đồng / khách thuê (tìm theo CCCD, tên hoặc mã hợp đồng)"
                                   onFocus={() => setContractPickerOpen(true)}
                                   onChange={(event) => {
                                       setContractSearch(event.target.value)
                                       setForm((current) => ({...current, contractId: ""}))
                                       setSelectedRegulationIds([])
                                       setContractPickerOpen(true)
                                   }}
                                   autoComplete="off" aria-expanded={contractPickerOpen}
                                   aria-controls="violation-contract-options"/>
                            {contractPickerOpen && <div id="violation-contract-options" role="listbox"
                                                        className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                                {matchingContracts.length ? matchingContracts.map((contract) => <button
                                    key={contract.contractId} type="button" role="option"
                                    aria-selected={contract.contractId === form.contractId}
                                    className="block w-full px-3 py-2 text-left hover:bg-blue-50"
                                    onClick={() => {
                                        setForm((current) => ({
                                            ...current,
                                            contractId: contract.contractId,
                                            tenant: contract.contractAccountId,
                                            content: "",
                                            penaltyAmount: 0
                                        }))
                                        setSelectedRegulationIds([])
                                        setContractSearch(getContractLabel(contract))
                                        setContractPickerOpen(false)
                                    }}>
                                    <span
                                        className="block text-sm font-medium text-slate-800">{getContractLabel(contract)}</span>
                                    <span
                                        className="block text-xs text-slate-500">{contract.contractStatus} · {contract.contractRegulations.length} quy định</span>
                                </button>) : <p className="px-3 py-2 text-sm text-slate-500">Không tìm thấy hợp đồng phù
                                    hợp.</p>}
                            </div>}
                        </div>
                    </FormField>}
                {modal === "add" && <FormField label="Tìm quy định áp dụng">
                    <div className="mb-2 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[20px] text-slate-400"
                              aria-hidden="true">search</span>
                        <input className={`${inputCls} py-2 text-sm`} type="search" value={regulationSearch}
                               onChange={(event) => setRegulationSearch(event.target.value)}
                               placeholder="Tìm theo tên hoặc mô tả quy định" aria-label="Tìm quy định áp dụng"/>
                    </div>
                    <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                        {matchingRegulations.map((regulation) => {
                            const checked = selectedRegulationIds.includes(regulation.regulationId)
                            return <label key={regulation.regulationId}
                                          className="flex cursor-pointer items-start gap-2 rounded-md p-2 hover:bg-slate-50">
                                <input type="checkbox" className="mt-1 accent-blue-600" checked={checked}
                                       onChange={() => setSelectedRegulationIds((current) => checked
                                           ? current.filter((id) => id !== regulation.regulationId)
                                           : [...current, regulation.regulationId])}/>
                                <span className="min-w-0 flex-1"><span
                                    className="block text-sm text-slate-800">{regulation.regulationName}</span>
                                    <span
                                        className="text-xs text-slate-500">Mức phạt: {fmt(regulation.regulationFineAmount ?? 0)}</span></span>
                            </label>
                        })}
                        {contractRegulations.length === 0 &&
                            <p className="p-2 text-xs text-amber-700">Hợp đồng này chưa có quy định để ghi nhận vi
                                phạm.</p>}
                        {contractRegulations.length > 0 && matchingRegulations.length === 0 &&
                            <p className="p-2 text-xs text-slate-500">Không tìm thấy quy định phù hợp.</p>}
                    </div>
                    {selectedRegulations.length > 0 &&
                        <p className="mt-1 text-xs text-slate-500">Đã chọn {selectedRegulations.length} quy định · Tổng
                            phạt {fmt(selectedPenaltyTotal)}.</p>}
                    {violationMessage.length > 1000 &&
                        <p className="mt-1 text-xs text-red-600">Nội dung đã vượt giới hạn 1.000 ký tự.</p>}
                </FormField>}
                <div className={modal === "add" ? "grid items-end gap-x-4 sm:grid-cols-3" : undefined}>
                    {modal === "add" && <FormField label="Thời gian xảy ra">
                        <input type="time" className={`${inputCls} h-10`} value={incidentTime}
                               onChange={(event) => setIncidentTime(event.target.value)}/>
                    </FormField>}
                    <FormField label="Ngày vi phạm">
                        <DateInput required className={inputCls} value={displayedViolation.date}
                                   disabled={disabled} onChange={(value) => setForm((current) => ({
                            ...current,
                            date: value,
                            dueDate: getDefaultViolationDueDate(value),
                        }))}/>
                    </FormField>
                    <FormField label="Hạn xử lý (tự động sau 1 tháng)">
                        <DateInput required className={inputCls} value={displayedViolation.dueDate} disabled
                                   onChange={() => {
                                   }}/>
                    </FormField>
                </div>
                {modal === "add" && <>
                    <FormField label="Địa điểm"><input className={inputCls} maxLength={250} value={incidentLocation}
                                                       onChange={(event) => setIncidentLocation(event.target.value)}
                                                       placeholder="Nhập địa điểm xảy ra vi phạm"/></FormField>
                    <FormField label="Mô tả"><textarea className={inputCls} maxLength={700} rows={3}
                                                       value={incidentDescription}
                                                       onChange={(event) => setIncidentDescription(event.target.value)}
                                                       placeholder="Mô tả chi tiết vi phạm"/></FormField>
                </>}
                <FormField label="Nội dung vi phạm"><textarea required maxLength={1000} rows={3} className={inputCls}
                                                              value={modal === "add" ? violationMessage : displayedViolation.content}
                                                              disabled={disabled || modal === "add"}
                                                              onChange={(event) => setForm({
                                                                  ...form,
                                                                  content: event.target.value
                                                              })}/></FormField>
                <FormField label="Tiền phạt (₫)"><MoneyInput min="0" className={inputCls}
                                                             value={modal === "add" ? selectedPenaltyTotal : displayedViolation.penaltyAmount}
                                                             disabled={disabled || modal === "add"}
                                                             onValueChange={(value) => setForm({
                                                                 ...form,
                                                                 penaltyAmount: value === "" ? 0 : Number(value)
                                                             })}/>{modal === "add" && selectedRegulations.length > 0 &&
                    <p className="mt-1 text-xs text-slate-500">Mức phạt lấy từ các quy định đã chọn.</p>}</FormField>
                {modal === "view" && <FormField label="Trạng thái"><input className={inputCls}
                                                                          value={selected?.resolved ? "Đã xử lý" : "Chưa xử lý"}
                                                                          disabled/></FormField>}
                <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
                    {modal === "add" ? <>
                        <button type="button" onClick={closeModal}
                                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Hủy
                        </button>
                        <button type="submit"
                                disabled={saving || !form.contractId || selectedRegulationIds.length === 0 || violationMessage.length > 1000 || !violationMessage.trim()}
                                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Đang lưu..." : "Ghi nhận"}</button>
                    </> : !canEditSelected ? <>
                        <button type="button" onClick={closeModal}
                                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Đóng
                        </button>
                    </> : isEditing ? <>
                        <button type="button" disabled={!canUpdate} onClick={() => {
                            if (selected) setForm({...selected});
                            setIsEditing(false)
                        }} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Hủy
                        </button>
                        <button type="submit" disabled={saving}
                                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Đang lưu..." : "Lưu thay đổi"}</button>
                    </> : <>
                        <button type="button" onClick={closeModal}
                                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Đóng
                        </button>
                        {selected && canUpdate && !selected.resolved && !selected.deleted &&
                            <button type="button" disabled={saving} onClick={() => hardDelete(selected)}
                                    className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 disabled:opacity-50">Xóa</button>}
                        {selected && <button type="button" onClick={() => {
                            setForm(selected)
                            setIsEditing(true)
                        }}
                                             className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white">Chỉnh
                            sửa
                        </button>}
                    </>}
                </div>
            </ProcessingForm>
        </Modal>}
    </div>
}
