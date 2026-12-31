export {toDateInput} from "./format"
import type {ContractStatus} from "@/types/contracts"

export function allowedContractStatuses(current: ContractStatus): ContractStatus[] {
    switch (current) {
        case "PendingApproval":
            return ["PendingApproval", "PendingSignature", "Canceled"]
        case "PendingSignature":
            return ["PendingSignature", "Signed", "Canceled"]
        case "Signed":
            return ["Signed", "Expired", "Terminated"]
        case "Expired":
            return ["Expired"]
        default:
            return []
    }
}

export function canManuallyUpdateExpiredContract(returnDate: string, now = new Date()): boolean {
    const [year, month, day] = returnDate.slice(0, 10).split("-").map(Number)
    if (!year || !month || !day) return false
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    return today.getTime() >= new Date(year, month - 1, day).getTime()
}
