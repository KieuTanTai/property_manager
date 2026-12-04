import {
    type BusinessTypeModel,
    type LocationModel,
    type PremiseMediaModel,
    type PremiseModel,
    type ProductResponse,
} from "@/components/premises/types"
import {compressImageToDataUrl} from "@/utils/compressImage"
import {createApiHeaders} from "@/api/authHeaders"
import {apiErrorMessage, networkErrorMessage} from "@/api/apiError"

const apiBase = (import.meta.env.VITE_IDENTITY_API_BASE_URL || "/api").replace(/\/$/, "")

export type PremiseRequest = {
    premiseName: string
    premiseBasePrice: number
    premiseLocationId: string
    premiseStatus: "Available" | "Reserved" | "Pending" | "Rented" | "Maintenance" | "Deleted"
    premisePosition: number
    premiseFloor: number
    premiseArea: string
    premiseDescription: string | null
}

export type ProductRequest = {
    productName: string
    productDescription: string | null
}

export type BusinessTypeRequest = {
    businessTypeName: string
    businessTypeDescription: string | null
    businessTypeIsActive: boolean
}

export type PremiseBusinessTypeResponse = {
    businessTypeId: string
    name: string
    description: string | null
    isActive: boolean
}

export type PublicPremise = {
    id: string
    name: string
    floor: number
    position: number
    area: string
    status: "available" | "reserved" | "pending" | "rented" | "maintenance" | "deleted"
    locationId: string
    location: string
    description: string
    media: { id: number; url: string }[]
    openingHours?: string
    floorArea?: string
    leasableArea?: string
    storeCount?: string
    parkingCapacity?: string
    basePrice: number
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let response: Response
    try {
        const headers = createApiHeaders(init?.headers)
        if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json")
        response = await fetch(`${apiBase}${path}`, {...init, headers})
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") throw error
        throw new Error(networkErrorMessage("Premise API"))
    }

    if (!response.ok) {
        const body = await response.text()
        const detail = apiErrorMessage(response.status, body, "Premise request failed.")
        if (response.status === 404 && /no (premises|locations|products) found/i.test(detail)) {
            return [] as T
        }
        throw new Error(detail || `Premise API trả về HTTP ${response.status}.`)
    }
    if (response.status === 204) return undefined as T
    return await response.json() as Promise<T>
}

export const premiseApi = {
    async getPublicPremises(signal?: AbortSignal): Promise<PublicPremise[]> {
        const [premises, locations] = await Promise.all([
            request<Array<{
                premiseId: string
                premiseName: string
                premiseBasePrice: number
                premiseLocationId: string
                premiseStatus: "Available" | "Reserved" | "Pending" | "Rented" | "Maintenance"
                premisePosition: number
                premiseFloor: number
                premiseArea: string
                premiseDescription: string | null
            }>>("/Premise", {signal}),
            request<LocationModel[]>("/Location", {signal}),
        ])
        const locationById = new Map(locations.map((location) => [location.locationId, location.locationAddress]))
        const mediaByPremise = await Promise.all(premises.map(async (premise): Promise<
            readonly [string, PublicPremise["media"]]
        > => {
            try {
                const images = await request<PremiseMediaModel[]>(`/Premise/${encodeURIComponent(premise.premiseId)}/images`, {signal})
                return [premise.premiseId, images.map((image) => ({id: image.imageId, url: image.imageUrl}))]
            } catch {
                if (signal?.aborted) throw new DOMException("The request was aborted.", "AbortError")
                return [premise.premiseId, []]
            }
        }))
        const mediaMap = new Map(mediaByPremise)
        return premises.map((premise) => ({
            id: premise.premiseId,
            name: premise.premiseName,
            basePrice: premise.premiseBasePrice,
            floor: premise.premiseFloor,
            position: premise.premisePosition,
            area: premise.premiseArea,
            status: premise.premiseStatus.toLowerCase() as PublicPremise["status"],
            locationId: premise.premiseLocationId,
            location: locationById.get(premise.premiseLocationId) ?? "",
            description: premise.premiseDescription ?? "",
            media: mediaMap.get(premise.premiseId) ?? [],
        }))
    },
    premisesByContract(contractId: string, signal?: AbortSignal) {
        return request<Array<{premiseId: string; premiseName: string; premiseBasePrice: number; premiseStatus: string; premiseArea: string; premiseFloor: number; premisePosition: number}>>(`/Premise/by-contract/${encodeURIComponent(contractId)}`, {signal})
    },
    getPremise(signal?: AbortSignal) {
        return request<PremiseModel[]>("/Premise", {signal})
    },
    getLocations(signal?: AbortSignal) {
        return request<LocationModel[]>("/Location", {signal})
    },
    getBusinessTypes(signal?: AbortSignal) {
        return request<BusinessTypeModel[]>("/BusinessType", {signal})
    },
    createBusinessType(body: BusinessTypeRequest) {
        return request<BusinessTypeModel>("/BusinessType", {
            method: "POST",
            body: JSON.stringify(body),
        })
    },
    updateBusinessType(id: string, body: BusinessTypeRequest) {
        return request<BusinessTypeModel>(`/BusinessType/${encodeURIComponent(id)}`, {
            method: "PUT",
            body: JSON.stringify(body),
        })
    },
    setBusinessTypeActive(id: string, isActive: boolean) {
        return request<BusinessTypeModel>(`/BusinessType/${encodeURIComponent(id)}/active`, {
            method: "PATCH",
            body: JSON.stringify(isActive),
        })
    },
    getProducts() {
        return request<ProductResponse[]>("/Product")
    },
    getProductsByBusinessType(businessTypeId: string) {
        return request<ProductResponse[]>(
            `/Product/by-business-type/${encodeURIComponent(businessTypeId)}`,
        )
    },
    createProduct(body: ProductRequest) {
        return request<ProductResponse>("/Product", {
            method: "POST",
            body: JSON.stringify(body),
        })
    },
    updateProduct(productId: string, body: ProductRequest) {
        return request<ProductResponse>(`/Product/${encodeURIComponent(productId)}`, {
            method: "PUT",
            body: JSON.stringify(body),
        })
    },
    deleteProduct(productId: string) {
        return request<void>(`/Product/${encodeURIComponent(productId)}`, {
            method: "DELETE",
        })
    },
    addProductBusinessType(productId: string, businessTypeId: string) {
        return request<void>(`/Product/${encodeURIComponent(productId)}/business-types`, {
            method: "POST",
            body: JSON.stringify({businessTypeId}),
        })
    },
    removeProductBusinessType(productId: string, businessTypeId: string) {
        return request<void>(
            `/Product/${encodeURIComponent(productId)}/business-types/${encodeURIComponent(businessTypeId)}`,
            {method: "DELETE"},
        )
    },
    getImages(premiseId: string, signal?: AbortSignal) {
        return request<PremiseMediaModel[]>(`/Premise/${encodeURIComponent(premiseId)}/images`, {signal})
    },
    getBusinessTypesByPremise(premiseId: string) {
        return request<PremiseBusinessTypeResponse[]>(
            `/Premise/${encodeURIComponent(premiseId)}/business-types`,
        )
    },
    createPremise(body: PremiseRequest) {
        return request<PremiseModel>("/Premise", {method: "POST", body: JSON.stringify(body)})
    },
    updatePremise(premiseId: string, body: PremiseRequest) {
        return request<PremiseModel>(`/Premise/${encodeURIComponent(premiseId)}`, {
            method: "PUT",
            body: JSON.stringify(body),
        })
    },
    deletePremise(premiseId: string) {
        return request<void>(`/Premise/${encodeURIComponent(premiseId)}`, {method: "DELETE"})
    },
    async addImage(premiseId: string, file: File) {
        const imageUrl = await compressImageToDataUrl(file)
        return request<PremiseMediaModel>(`/Premise/${encodeURIComponent(premiseId)}/images`, {
            method: "POST",
            body: JSON.stringify({imageUrl}),
        })
    },
    async updateImage(premiseId: string, imageId: number, file: File) {
        const imageUrl = await compressImageToDataUrl(file)
        return request<PremiseMediaModel>(
            `/Premise/${encodeURIComponent(premiseId)}/images/${imageId}`,
            {method: "PUT", body: JSON.stringify({imageUrl})},
        )
    },
    deleteImage(premiseId: string, imageId: number) {
        return request<void>(
            `/Premise/${encodeURIComponent(premiseId)}/images/${imageId}`,
            {method: "DELETE"},
        )
    },
    createLocation(locationAddress: string) {
        return request<LocationModel>("/Location", {
            method: "POST",
            body: JSON.stringify({locationAddress}),
        })
    },
    updateLocation(locationId: string, locationAddress: string) {
        return request<LocationModel>(`/Location/${encodeURIComponent(locationId)}`, {
            method: "PUT",
            body: JSON.stringify({locationAddress}),
        })
    },
    deleteLocation(locationId: string) {
        return request<void>(`/Location/${encodeURIComponent(locationId)}`, {method: "DELETE"})
    },
}
