import type {ContractPremiseOption} from "@/types/premise"

export function allocateContractRent(total: number, premises: ContractPremiseOption[]): Record<string, number> {
    const totalCents = Math.round(total * 100)
    const weights = premises.map((premise) => Math.max(0, premise.premiseBasePrice))
    const weightTotal = weights.reduce((sum, value) => sum + value, 0)
    const effectiveWeights = weightTotal > 0 ? weights : premises.map(() => 1)
    const denominator = effectiveWeights.reduce((sum, value) => sum + value, 0)
    let allocated = 0
    return Object.fromEntries(premises.map((premise, index) => {
        const amountCents = index === premises.length - 1
            ? totalCents - allocated
            : Math.round(totalCents * effectiveWeights[index] / denominator)
        allocated += amountCents
        return [premise.premiseId, amountCents / 100]
    }))
}
