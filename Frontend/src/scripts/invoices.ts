import type {ContractPremiseOption} from "@/types/premise"
import {APP_SETTINGS} from "@/config/appSettings"

export type UtilityUsage = {
    electricityKwh: string
    waterCubicMeters: string
}

export function isUtilityQuantityValid(value: string, max: number) {
    return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) && Number.isFinite(Number(value)) && Number(value) <= max
}

export function isUtilityUsageValid(usage: UtilityUsage) {
    const {maxElectricityKwh, maxWaterCubicMeters} = APP_SETTINGS.invoice
    return isUtilityQuantityValid(usage.electricityKwh, maxElectricityKwh)
        && isUtilityQuantityValid(usage.waterCubicMeters, maxWaterCubicMeters)
}

export function formatUtilityQuantity(value: string) {
    const [whole, fraction] = value.split(".")
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
    return fraction === undefined ? grouped : `${grouped},${fraction}`
}

export function calculateUtilityFees(usage: UtilityUsage) {
    const {electricityPerKwh, waterPerCubicMeter, garbageFee} = APP_SETTINGS.invoice
    return {
        electricityFee: Math.round(Number(usage.electricityKwh) * electricityPerKwh * 100) / 100,
        waterFee: Math.round(Number(usage.waterCubicMeters) * waterPerCubicMeter * 100) / 100,
        garbageFee,
    }
}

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
