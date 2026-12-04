export {toDateInput} from "./format"
import type {ContractStatus} from "@/types/contracts"

export function allowedContractStatuses(current: ContractStatus): ContractStatus[] {
    switch (current) {
        case "PendingApproval": return ["PendingApproval", "PendingSignature", "Canceled"]
        case "PendingSignature": return ["PendingSignature", "Signed", "Canceled"]
        case "Signed": return ["Signed"]
        default: return []
    }
}
