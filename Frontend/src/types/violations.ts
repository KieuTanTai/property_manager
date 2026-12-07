import type {Violation} from "./modules"

export type ViolationFilter = "all" | "unresolved" | "resolved" | "deleted"
export type ViolationForm = Pick<Violation, "contractId" | "tenant" | "content" | "penaltyAmount" | "date" | "dueDate">

export interface ViolationsModuleProps {
    accountId?: string
    readOnly?: boolean
    canCreate?: boolean
    canUpdate?: boolean
    ownOnly?: boolean
}
