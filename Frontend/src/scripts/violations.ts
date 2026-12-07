import type {ContractViolationModel} from "../types/contracts"
import type {Violation} from "../types/modules"
import {toDateInput} from "./format"

export const mapContractViolationToView = (item: ContractViolationModel, tenant: string): Violation => ({
    id: item.violationId,
    contractId: item.contractId,
    tenant,
    content: item.violationContent,
    penaltyAmount: item.violationPenaltyAmount ?? 0,
    date: toDateInput(item.violationDate),
    dueDate: toDateInput(item.violationDueDate),
    resolved: item.violationIsResolved,
    deleted: item.violationIsDeleted,
})

export const filterViolationsForAccount = (
    violations: Violation[],
    contracts: Array<{ contractId: string; contractAccountId: string }>,
    accountId?: string,
    readOnly = false,
) => readOnly
    ? violations.filter((violation) => contracts.some((contract) =>
        contract.contractId === violation.contractId && contract.contractAccountId === accountId,
    ))
    : violations
