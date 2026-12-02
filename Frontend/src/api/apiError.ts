const statusMessages: Record<number, { code: string; message: string }> = {
    400: {code: "INVALID_REQUEST", message: "The request could not be processed."},
    401: {code: "AUTHENTICATION_REQUIRED", message: "Please sign in again."},
    403: {code: "FORBIDDEN", message: "You are not allowed to perform this action."},
    404: {code: "NOT_FOUND", message: "The requested item was not found."},
    408: {code: "REQUEST_CANCELLED", message: "The request was cancelled."},
    409: {code: "CONFLICT", message: "The request conflicts with the current data."},
    429: {code: "RATE_LIMITED", message: "Too many requests. Please wait and try again."},
    502: {code: "UPSTREAM_ERROR", message: "A connected service returned an error."},
    503: {code: "SERVICE_UNAVAILABLE", message: "A required service is temporarily unavailable."},
    504: {code: "UPSTREAM_TIMEOUT", message: "A required service did not respond in time."},
}

function fallbackForStatus(status: number) {
    return statusMessages[status] ?? (status >= 500
        ? {code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred. Please try again later."}
        : {code: `HTTP_${status || "ERROR"}`, message: "The request could not be completed."})
}

function isStackTrace(value: string) {
    return /\bSystem\.[\w.]+Exception\b|\bat\s+(?:System|Microsoft|Identity|Contract|Gateway|Payment)\.|\s--->\s|\bSocketException\b|\bHttpRequestException\b|localhost:\d{2,5}|\binner exception\b/i.test(value)
}

export function apiErrorMessage(status: number, body: string, fallbackLabel?: string) {
    const defaultError = fallbackForStatus(status)
    const text = body.trim()
    if (!text) return `${defaultError.code}: ${fallbackLabel || defaultError.message}`

    let detail = text
    let code: string | undefined
    try {
        const value = JSON.parse(text) as Record<string, unknown>
        code = typeof value.code === "string" ? value.code : undefined
        const message = value.message ?? value.detail ?? value.title ?? value.error
        if (typeof message === "string") detail = message
        else if (message && typeof message === "object") {
            const nested = message as Record<string, unknown>
            detail = typeof nested.message === "string" ? nested.message : text
        }
    } catch {
        const codedMessage = /^([A-Z][A-Z0-9_]{1,50}):\s*(.+)$/s.exec(text)
        if (codedMessage) {
            code = codedMessage[1]
            detail = codedMessage[2]
        }
    }

    if (isStackTrace(detail) || isStackTrace(text)) {
        if (/HttpRequestException|SocketException|Connection refused|actively refused/i.test(text)) {
            return "DEPENDENCY_UNAVAILABLE: A required service is temporarily unavailable."
        }
        if (/OperationCanceledException|TaskCanceledException/i.test(text)) {
            return "REQUEST_CANCELLED: The request was cancelled."
        }
        return `${defaultError.code}: ${fallbackLabel || defaultError.message}`
    }

    const safeDetail = detail.replace(/\s+/g, " ").slice(0, 300)
    return `${code || defaultError.code}: ${safeDetail || fallbackLabel || defaultError.message}`
}

export function networkErrorMessage(service: string) {
    return `NETWORK_UNAVAILABLE: Cannot connect to ${service}. Check that the Gateway is running.`
}
