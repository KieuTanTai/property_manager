import type {InputHTMLAttributes, SubmitEvent} from "react"
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react"
import debounce from "lodash.debounce"
import {APP_SETTINGS} from "@/config/appSettings"
import type {PremiseStatus} from "@/types/premise"
import type {ContractStatus, InvoiceStatus, TicketType} from "@/types/modules.ts"
import type {
    BaseTableProps,
    ContractStatusBadgeProps,
    DateInputProps,
    FormFieldProps,
    InvoiceStatusBadgeProps,
    ModalProps,
    ModulePageHeaderProps,
    PremiseStatusBadgeProps,
    ProcessingFormProps,
    TicketTypeBadgeProps,
} from "@/types/componentProps"
import {formatIntegerAmountInput} from "@/scripts/format"

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
    value: string | number | null | undefined
    onValueChange?: (value: string) => void
}

export function MoneyInput({value, onValueChange, className = inputCls, min, max, ...props}: MoneyInputProps) {
    const inputRef = useRef<HTMLInputElement>(null)
    const pendingCaretDigit = useRef<number | null>(null)
    const formattedValue = formatIntegerAmountInput(value)

    useLayoutEffect(() => {
        const input = inputRef.current
        const caretDigit = pendingCaretDigit.current
        if (!input || caretDigit === null) return
        let position = 0
        let digits = 0
        while (position < formattedValue.length && digits < caretDigit) {
            if (/\d/.test(formattedValue[position])) digits++
            position++
        }
        input.setSelectionRange(position, position)
        pendingCaretDigit.current = null
    }, [formattedValue])

    useEffect(() => {
        const input = inputRef.current
        if (!input) return
        const amount = formattedValue.replace(/\D/g, "")
        const numericAmount = amount === "" ? null : Number(amount)
        const minimum = min === undefined ? null : Number(min)
        const maximum = max === undefined ? null : Number(max)
        input.setCustomValidity(
            numericAmount !== null && minimum !== null && numericAmount < minimum
                ? `Số tiền phải từ ${formatIntegerAmountInput(minimum)} trở lên.`
                : numericAmount !== null && maximum !== null && numericAmount > maximum
                    ? `Số tiền không được vượt quá ${formatIntegerAmountInput(maximum)}.`
                    : "",
        )
    }, [formattedValue, min, max])

    return <input
        {...props}
        ref={inputRef}
        type="text"
        inputMode="numeric"
        className={className}
        value={formattedValue}
        onChange={(event) => {
            const cursor = event.currentTarget.selectionStart ?? event.currentTarget.value.length
            const rawValue = event.currentTarget.value.replace(/\D/g, "")
            pendingCaretDigit.current = event.currentTarget.value.slice(0, cursor).replace(/\D/g, "").length
            onValueChange?.(rawValue)
        }}
    />
}


export function usePopupTransition(onClose: () => void, duration = 220) {
    const [isClosing, setIsClosing] = useState(false)
    const timer = useRef<number | null>(null)
    const close = useCallback(() => {
        if (timer.current !== null) return
        setIsClosing(true)
        timer.current = window.setTimeout(() => {
            timer.current = null
            onClose()
        }, duration)
    }, [duration, onClose])
    const reopen = useCallback(() => {
        if (timer.current !== null) window.clearTimeout(timer.current)
        timer.current = null
        setIsClosing(false)
    }, [])
    useEffect(() => () => {
        if (timer.current !== null) window.clearTimeout(timer.current)
    }, [])
    return {isClosing, close, reopen}
}

export function ProcessingForm({processing = false, onSubmit, children, ...formProps}: ProcessingFormProps) {
    const [submitting, setSubmitting] = useState(false)
    const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (submitting || processing) return
        setSubmitting(true)
        try {
            await onSubmit(event)
        } finally {
            setSubmitting(false)
        }
    }

    return <form {...formProps} onSubmit={(event) => void handleSubmit(event)}>
        <fieldset disabled={processing || submitting} className="m-0 min-w-0 space-y-4 border-0 p-0">
            {children}
        </fieldset>
    </form>
}

export function ModulePageHeader({title, description, children, flush = true}: ModulePageHeaderProps) {
    return (
        <header
            className={`${flush ? "-mx-8 -mt-8 mb-5" : ""} flex min-h-18 items-center justify-between gap-4 border-b border-[#e2e8f0] bg-white px-8 py-3`}>
            <div className="min-w-0">
                <h1 className="text-lg font-bold text-[#0f172a]">{title}</h1>
                {description && <p className="mt-1 text-xs text-[#64748b]">{description}</p>}
            </div>
            {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
        </header>
    )
}

// ─── Badge helpers ─────────────────────────────────────────────────────────

// Nền nhạt cùng tông với PremiseStatusBadge, dùng cho card / modal mặt bằng
export const premiseStatusSurface: Record<PremiseStatus, string> = {
    available: "bg-emerald-50",
    rented: "bg-blue-50",
    reserved: "bg-amber-50",
    pending: "bg-violet-50",
    maintenance: "bg-red-50",
    deleted: "bg-gray-100",
}

export function PremiseStatusBadge({status}: PremiseStatusBadgeProps) {
    const map: Record<PremiseStatus, { label: string; cls: string }> = {
        available: {
            label: "Còn trống",
            cls: "bg-emerald-100 text-emerald-700 border border-emerald-200",
        },
        rented: {
            label: "Đang thuê",
            cls: "bg-blue-100 text-blue-700 border border-blue-200",
        },
        pending: {label: "Chờ ký hợp đồng", cls: "bg-violet-100 text-violet-700 border border-violet-200"},
        reserved: {
            label: "Đã đặt cọc",
            cls: "bg-amber-100 text-amber-700 border border-amber-200",
        },
        maintenance: {
            label: "Bảo trì",
            cls: "bg-red-100 text-red-700 border border-red-200",
        },
        deleted: {
            label: "Đã xóa",
            cls: "bg-gray-200 text-gray-600 border border-gray-300",
        },
    }
    const {label, cls} = map[status]
    return (
        <span
            className={`inline-flex w-full min-w-30 max-w-35 items-center justify-center rounded px-2 py-0.5 text-center text-xs font-medium ${cls}`}
        >
      {label}
    </span>
    )
}

export function ContractStatusBadge({status}: ContractStatusBadgeProps) {
    const map: Record<ContractStatus, { label: string; cls: string }> = {
        PendingApproval: {
            label: "Chờ duyệt",
            cls: "bg-amber-100 text-amber-700 border border-amber-200",
        },
        PendingSignature: {
            label: "Chờ ký",
            cls: "bg-sky-100 text-sky-700 border border-sky-200",
        },
        Signed: {
            label: "Đã ký",
            cls: "bg-emerald-100 text-emerald-700 border border-emerald-200",
        },
        Canceled: {
            label: "Đã hủy",
            cls: "contract-status-canceled bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200",
        },
        Expired: {
            label: "Hết hạn",
            cls: "bg-orange-100 text-orange-700 border border-orange-200",
        },
        Terminated: {
            label: "Đã chấm dứt",
            cls: "bg-red-100 text-red-700 border border-red-200",
        },
    }
    const {label, cls} = map[status]
    return (
        <span
            className={`inline-flex w-full min-w-30 max-w-35 items-center justify-center rounded px-2 py-0.5 text-center text-xs font-medium ${cls}`}
        >
      {label}
    </span>
    )
}

export function InvoiceStatusBadge({status}: InvoiceStatusBadgeProps) {
    const map: Record<InvoiceStatus, { label: string; cls: string }> = {
        paid: {
            label: "Đã thanh toán",
            cls: "bg-emerald-100 text-emerald-700 border border-emerald-200",
        },
        unpaid: {
            label: "Chưa thanh toán",
            cls: "bg-amber-100 text-amber-700 border border-amber-200",
        },
        overdue: {
            label: "Quá hạn",
            cls: "bg-red-100 text-red-700 border border-red-200",
        },
    }
    const {label, cls} = map[status]
    return (
        <span
            className={`inline-flex w-full min-w-30 max-w-35 items-center justify-center rounded px-2 py-0.5 text-center text-xs font-medium ${cls}`}
        >
      {label}
    </span>
    )
}

export function TicketTypeBadge({type}: TicketTypeBadgeProps) {
    const map: Record<TicketType, { label: string; cls: string }> = {
        review: {
            label: "Đánh giá",
            cls: "bg-violet-100 text-violet-700 border border-violet-200",
        },
        complaint: {
            label: "Khiếu nại",
            cls: "bg-red-100 text-red-700 border border-red-200",
        },
        violation: {
            label: "Tố cáo vi phạm",
            cls: "bg-orange-100 text-orange-700 border border-orange-200",
        },
        feedback: {
            label: "Phản hồi",
            cls: "bg-sky-100 text-sky-700 border border-sky-200",
        },
    }
    const {label, cls} = map[type]
    return (
        <span
            className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${cls}`}
        >
      {label}
    </span>
    )
}

/** Reusable data table with optional display-only sequence number and page controls. */
export function BaseTable<T>({
                                 rows,
                                 columns,
                                 getRowKey,
                                 isHaveStt = true,
                                 sttStart = 1,
                                 pageSize = APP_SETTINGS.pagination.defaultPageSize,
                                 paginationResetKey,
                                 loading = false,
                                 emptyMessage = "Không có dữ liệu.",
                                 tableClassName = "w-full text-sm",
                                 rowClassName,
                                 onRowClick,
                                 rowTitle,
                                 searchable = true,
                                 searchPlaceholder = "Tìm trong danh sách...",
                             }: BaseTableProps<T>) {
    const [requestedPage, setRequestedPage] = useState(1)
    const [isEditingPage, setIsEditingPage] = useState(false)
    const [pageInput, setPageInput] = useState("1")
    const [search, setSearch] = useState("")
    const [debouncedSearch, setDebouncedSearch] = useState("")
    const updateDebouncedSearch = useMemo(() => debounce(setDebouncedSearch, APP_SETTINGS.debounceDelayMs), [])
    useEffect(() => () => updateDebouncedSearch.cancel(), [updateDebouncedSearch])
    const filteredRows = useMemo(() => {
        const query = debouncedSearch.trim().toLocaleLowerCase("vi")
        const filtered = query ? rows.filter((row) => JSON.stringify(row).toLocaleLowerCase("vi").includes(query)) : rows
        const createdAtKey = filtered.length ? Object.keys(filtered[0] as object).find((key) => /createdat$/i.test(key)) : undefined
        if (!createdAtKey) return filtered
        return [...filtered].sort((left, right) => {
            const leftTime = Date.parse(String((left as Record<string, unknown>)[createdAtKey] ?? ""))
            const rightTime = Date.parse(String((right as Record<string, unknown>)[createdAtKey] ?? ""))
            return (Number.isFinite(rightTime) ? rightTime : -Infinity) - (Number.isFinite(leftTime) ? leftTime : -Infinity)
        })
    }, [debouncedSearch, rows])
    const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize))
    const page = Math.min(requestedPage, pageCount)
    const pageRows = filteredRows.slice((page - 1) * pageSize, page * pageSize)
    const canPaginate = filteredRows.length > pageSize
    const emptyRowCount = Math.max(0, pageSize - pageRows.length - (loading || filteredRows.length === 0 ? 1 : 0))

    useEffect(() => {
        setRequestedPage(1)
        setIsEditingPage(false)
    }, [paginationResetKey, debouncedSearch])
    useEffect(() => {
        if (requestedPage !== page) setRequestedPage(page)
    }, [page, requestedPage])
    useEffect(() => setPageInput(String(page)), [page])

    const commitPageInput = () => {
        const inputPage = Number(pageInput)
        const nextPage = Number.isFinite(inputPage)
            ? Math.max(1, Math.min(pageCount, Math.trunc(inputPage)))
            : page
        setRequestedPage(nextPage)
        setPageInput(String(nextPage))
        setIsEditingPage(false)
    }

    return <div className="space-y-3">
        {searchable && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
            <label className="relative block w-full max-w-sm">
                <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-400" aria-hidden="true">search</span>
                <input type="search" value={search} placeholder={searchPlaceholder} aria-label={searchPlaceholder}
                       onChange={(event) => { setSearch(event.target.value); updateDebouncedSearch(event.target.value) }}
                       className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-800 outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/15"/>
            </label>
            <span className="text-xs text-slate-500">{filteredRows.length} kết quả</span>
        </div>}
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className={tableClassName}>
            <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
                {isHaveStt && <th className="w-14 px-4 py-3 text-center font-medium">STT</th>}
                {columns.map((column) => {
                    const align = (/text-(right|center|left)/.exec(`${column.cellClassName ?? ""} ${column.headerClassName ?? ""}`)?.[1] ?? "left") as "left" | "center" | "right"
                    return <th key={column.key}
                               style={{textAlign: align}}
                               className={column.headerClassName ?? "px-4 py-3 font-medium"}>{column.header}</th>
                })}
            </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
            {loading ? <tr className="h-18">
                <td colSpan={columns.length + (isHaveStt ? 1 : 0)}
                    className="h-18 px-4 py-3 text-center text-slate-500">Đang tải...
                </td>
            </tr> : filteredRows.length ? pageRows.map((row, index) =>
                <tr key={getRowKey(row)} onClick={() => onRowClick?.(row)}
                    onKeyDown={onRowClick ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault()
                            onRowClick(row)
                        }
                    } : undefined}
                    tabIndex={onRowClick ? 0 : undefined} title={rowTitle}
                    className={`h-18 ${rowClassName?.(row, index) ?? ""} ${onRowClick ? "cursor-pointer" : ""}`}>
                    {isHaveStt &&
                        <td className="h-18 px-4 py-3 text-center tabular-nums text-slate-400">
                            <div className="max-h-12 overflow-hidden">{sttStart + (page - 1) * pageSize + index}</div>
                        </td>}
                    {columns.map((column) => {
                        const isLongField = /id|email|code/i.test(String(column.key))
                        const align = (/text-(right|center|left)/.exec(`${column.cellClassName ?? ""} ${column.headerClassName ?? ""}`)?.[1] ?? "left") as "left" | "center" | "right"
                        return <td key={column.key}
                                   style={{textAlign: align, ...(isLongField ? {width: 180, maxWidth: 180} : {})}}
                                   className={`h-18 ${column.cellClassName ?? "px-4 py-3"}`}>
                        <div className={`max-h-12 overflow-hidden ${isLongField ? "max-w-45 truncate" : ""}`}>{column.render(row, index)}</div>
                    </td>})}
                </tr>) : <tr className="h-18">
                <td colSpan={columns.length + (isHaveStt ? 1 : 0)}
                    className="h-18 px-4 py-3 text-center text-slate-500">{emptyMessage}</td>
            </tr>}
            {!loading && filteredRows.length === 0 && Array.from({length: Math.max(0, pageSize - 1)}, (_, index) =>
                <tr key={`empty-${index}`} aria-hidden="true" className="h-18">
                    <td colSpan={columns.length + (isHaveStt ? 1 : 0)} className="h-18"/>
                </tr>)}
            {(loading || filteredRows.length > 0) && Array.from({length: emptyRowCount}, (_, index) =>
                <tr key={`placeholder-${index}`} aria-hidden="true" className="h-18">
                    <td colSpan={columns.length + (isHaveStt ? 1 : 0)} className="h-18"/>
                </tr>)}
            </tbody>
        </table>
        <footer className="flex h-14 justify-center border-t border-slate-100 px-3 py-3">
            {canPaginate && <>
                <nav aria-label="Phân trang" className="flex items-center justify-center gap-4 text-sm">
                    <button type="button" aria-label="Trang trước" disabled={page <= 1}
                            onClick={() => setRequestedPage((current) => Math.max(1, current - 1))}
                            className="rounded-md border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                             className="h-4 w-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6"/>
                        </svg>
                    </button>
                    <span aria-live="polite" className="min-w-20 text-center text-slate-600">
                    {isEditingPage ? <input
                        aria-label="Chuyển đến trang"
                        type="number"
                        min={1}
                        max={pageCount}
                        step={1}
                        autoFocus
                        value={pageInput}
                        onChange={(event) => setPageInput(event.target.value)}
                        onBlur={commitPageInput}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") commitPageInput()
                            if (event.key === "Escape") {
                                setPageInput(String(page))
                                setIsEditingPage(false)
                            }
                        }}
                        className="w-12 rounded border border-blue-300 px-1 py-0.5 text-center font-semibold text-blue-600 outline-none focus:ring-2 focus:ring-blue-200"
                    /> : <button
                        type="button"
                        aria-label={`Trang hiện tại ${page}, bấm để nhập số trang`}
                        onClick={() => {
                            setPageInput(String(page))
                            setIsEditingPage(true)
                        }}
                        className="rounded px-1 font-semibold text-blue-600 hover:bg-blue-50"
                    >{page}</button>}
                        <span className="mx-1">/</span>
                        {pageCount}
                </span>
                    <button type="button" aria-label="Trang sau" disabled={page >= pageCount}
                            onClick={() => setRequestedPage((current) => Math.min(pageCount, current + 1))}
                            className="rounded-md border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                             className="h-4 w-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6"/>
                        </svg>
                    </button>
                </nav>
            </>}
        </footer>
        </div>
    </div>
}


// ─── Modal ─────────────────────────────────────────────────────────────────

export function Modal({
                          title,
                          onClose,
                          children,
                          wide = false,
                          compact = false,
                          panelClassName = "",
                          isClosing: controlledClosing,
                          closePlacement = "right",
                      }: ModalProps) {
    const ownTransition = usePopupTransition(onClose)
    const isClosing = controlledClosing ?? ownTransition.isClosing
    const requestClose = controlledClosing === undefined ? ownTransition.close : onClose
    useEffect(() => {
        if (controlledClosing !== undefined) return
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") ownTransition.close()
        }
        window.addEventListener("keydown", closeOnEscape)
        return () => window.removeEventListener("keydown", closeOnEscape)
    }, [controlledClosing, ownTransition.close])
    return (
        <div
            className={`fixed inset-0 z-50 flex items-center justify-center ${isClosing ? "popup-backdrop-exit" : "popup-backdrop-enter"}`}
            style={{background: "rgba(10,14,26,0.6)"}}
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) requestClose()
            }}
        >
            <div
                className={`popup-panel-${isClosing ? "exit" : "enter"} rounded-xl shadow-2xl w-full ${
                    wide ? (compact ? "max-w-5xl" : "max-w-6xl") : "max-w-lg"
                } mx-4 max-h-[calc(100vh-3rem)] overflow-y-auto bg-white ${panelClassName}`}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <div className={`flex items-center gap-3 px-6 py-4 border-b border-gray-100 ${closePlacement === "left" ? "justify-start" : "justify-between"}`}>
                    {closePlacement === "left" && <button
                        type="button"
                        onClick={requestClose}
                        aria-label="Đóng cửa sổ"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                    ><span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span></button>}
                    <h3
                        className="text-base font-semibold text-gray-900"
                        style={{fontFamily: "Open Sans, sans-serif"}}
                    >
                        {title}
                    </h3>
                    {closePlacement !== "left" && <button
                        type="button"
                        onClick={requestClose}
                        aria-label="Đóng cửa sổ"
                        className="text-gray-400 hover:text-gray-600 transition-colors text-2xl leading-none"
                    >
                        &times;
                    </button>}
                </div>
                <div className="px-6 py-5">{children}</div>
            </div>
        </div>
    )
}

export function FormField({
                              label,
                              children,
                          }: FormFieldProps) {
    return (
        <div className="mb-4 min-w-0">
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">
                {label}
            </label>
            {children}
        </div>
    )
}

export const inputCls =
    "w-full min-w-0 border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white transition disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"
export const selectCls =
    "w-full min-w-0 border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white transition bg-white disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"

function toDisplayDate(value: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
    return match ? `${match[3]}/${match[2]}/${match[1]}` : ""
}

function parseDisplayDate(value: string) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim())
    if (!match) return null
    const [, dayText, monthText, yearText] = match
    const day = Number(dayText)
    const month = Number(monthText)
    const year = Number(yearText)
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
        return null
    return `${yearText}-${monthText}-${dayText}`
}

export function DateInput({value, onChange, className = inputCls, required = false, disabled = false}: DateInputProps) {
    const [draft, setDraft] = useState(() => toDisplayDate(value))
    const pickerRef = useRef<HTMLInputElement>(null)
    const textInputRef = useRef<HTMLInputElement>(null)
    const lastSentValue = useRef(value)

    useEffect(() => {
        if (value === lastSentValue.current) return
        lastSentValue.current = value
        setDraft(toDisplayDate(value))
    }, [value])

    const updateDraft = (nextDraft: string) => {
        setDraft(nextDraft)
        const parsed = parseDisplayDate(nextDraft)
        textInputRef.current?.setCustomValidity(nextDraft && !parsed ? "Nhập ngày hợp lệ theo định dạng DD/MM/YYYY." : "")
        const nextValue = parsed ?? ""
        lastSentValue.current = nextValue
        onChange(nextValue)
    }

    const openPicker = () => {
        const picker = pickerRef.current
        if (!picker) return
        try {
            picker.showPicker()
        } catch {
            picker.focus()
            picker.click()
        }
    }

    const displayInputClass = `min-w-0 flex-1 ${className.replace(/\bw-full\b/g, "")}`
    return <div className="relative flex min-w-0 items-center gap-2">
        <input ref={textInputRef} type="text" inputMode="numeric" placeholder="DD/MM/YYYY" maxLength={10}
               aria-label="Ngày (DD/MM/YYYY)" className={displayInputClass} required={required} disabled={disabled}
               value={draft} onChange={(event) => updateDraft(event.target.value)}/>
        <button type="button" aria-label="Chọn ngày" disabled={disabled} onClick={openPicker}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50">
            <span className="material-symbols-outlined text-xl" aria-hidden="true">calendar_month</span>
        </button>
        <input ref={pickerRef} type="date" tabIndex={-1} aria-hidden="true" value={value}
               onChange={(event) => updateDraft(toDisplayDate(event.target.value))}
               className="pointer-events-none absolute h-px w-px opacity-0"/>
    </div>
}
