export const APP_SETTINGS = {
    debounceDelayMs: 300,
    dataRefreshIntervalMs: 15_000,
    contract: {
        defaultDepositPercentage: 20,
    },
    invoice: {
        electricityPerKwh: 4500,
        waterPerCubicMeter: 10000,
        garbageFee: 30000,
        maxElectricityKwh: 400000,
        maxWaterCubicMeters: 500000,
    },
    pagination: {
        defaultPageSize: 6,
        defaultPageLoaded: 5,
        maxPageLoaded: 20
    },
} as const
