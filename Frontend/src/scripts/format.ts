export const fmt = (value: number) =>
    new Intl.NumberFormat("vi-VN").format(value) + " ₫"

export const formatCompactNumber = (value: number) =>
    value >= 1_000_000
        ? `${(value / 1_000_000).toFixed(1)}tr`
        : value >= 1_000
            ? `${(value / 1_000).toFixed(0)}k`
            : String(value)

export const isIntegerAmountInput = (value: string) => /^\d*$/.test(value)

export const formatIntegerAmountInput = (value: string | number | null | undefined) => {
    const digits = String(value ?? "").replace(/\D/g, "")
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
}

export const PREMISE_AREA_PATTERN = /^[0-9]+(?:\.[0-9]+)?$/

export const normalizePremiseArea = (value: string) =>
    value.trim().replace(/\s*m(?:²|2)$/i, "").trim()

export const formatPremiseArea = (value: string) => {
    const area = normalizePremiseArea(value)
    return area ? `${area} m²` : "—"
}

export const toLocalDateInput = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`

export const toDateInput = (value: string) => {
    if (!value) return ""
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? "" : toLocalDateInput(date)
}

export const today = () => toLocalDateInput(new Date())

export const formatDate = (value: string | Date | null | undefined) => {
    if (!value) return "—"
    if (typeof value === "string") {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
        if (match) return `${match[3]}/${match[2]}/${match[1]}`
    }
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return "—"
    return new Intl.DateTimeFormat("en-GB", {day: "2-digit", month: "2-digit", year: "numeric"}).format(date)
}

export const formatDateTime = (value: string | Date) => {
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return "—"
    const time = new Intl.DateTimeFormat("vi-VN", {hour: "2-digit", minute: "2-digit"}).format(date)
    return `${formatDate(date)} ${time}`
}
