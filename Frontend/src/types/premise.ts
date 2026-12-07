export type PremiseStatus = "available" | "reserved" | "pending" | "rented" | "maintenance" | "deleted"
export type PremisesSubTab = "locations" | "business-types" | "products" | "premises"

// Backend Premise models are returned with ASP.NET's camel-cased property names.
// Keep these wire types separate from the presentation types below until this
// module exposes its own API controllers/response DTOs.
export type EPremiseStatus = "Available" | "Reserved" | "Pending" | "Rented" | "Maintenance" | "Deleted"

export type PremiseRequest = {
    premiseName: string
    premiseBasePrice: number
    premiseLocationId: string
    premiseStatus: EPremiseStatus
    premisePosition: number
    premiseFloor: number
    premiseArea: string
    premiseDescription: string | null
}

export type ProductRequest = { productName: string; productDescription: string | null }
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
export type ContractPremiseOption = Pick<PremiseModel,
    "premiseId" | "premiseName" | "premiseBasePrice" | "premiseArea" | "premiseFloor" | "premisePosition" | "premiseStatus">
export type PremiseSummaryModel = Pick<PremiseModel,
    "premiseId" | "premiseName" | "premiseBasePrice" | "premiseLocationId" | "premiseStatus" | "premisePosition" | "premiseFloor" | "premiseArea" | "premiseDescription">
export type PublicPremise = {
    id: string
    name: string
    floor: number
    position: number
    area: string
    status: PremiseStatus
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

export interface PremiseModel {
    premiseId: string
    premiseName: string
    premiseBasePrice: number
    premiseLocationId: string
    premiseStatus: EPremiseStatus
    premisePosition: number
    premiseFloor: number
    premiseArea: string
    premiseDescription: string | null
    premiseCreatedAt: string
    premiseUpdatedAt: string
    premiseLocation: LocationModel | null
    premiseMedia: PremiseMediaModel[]
    premiseBusinessTypes: BusinessTypeModel[]
}

export type PremiseDetailsModel = {
    premise: PremiseModel
    location: LocationModel | null
    images: PremiseMediaModel[]
    businessTypes: BusinessTypeModel[]
}

export interface PremiseMediaModel {
    imageId: number
    premiseId: string
    imageUrl: string
    createdAt: string
    updatedAt: string
}

export interface LocationModel {
    locationId: string
    locationAddress: string
    locationCreatedAt: string
    locationUpdatedAt: string
}

export interface BusinessTypeModel {
    businessTypeId: string
    businessTypeName: string
    businessTypeDescription: string | null
    businessTypeIsActive: boolean
    businessTypeCreatedAt: string
    businessTypeUpdatedAt: string
    premises: PremiseModel[]
    whitelistProducts: WhitelistProductModel[]
}

export interface WhitelistProductModel {
    whitelistProductId: string
    whitelistProductName: string
    whitelistProductDescription: string | null
    whitelistProductStatus: boolean
    whitelistProductCreatedAt: string
    whitelistProductUpdatedAt: string
}

export interface ProductResponse {
    productId: string
    productName: string
    productDescription: string | null
    productCreatedAt: string
    productUpdatedAt: string
}

export interface PremiseBusinessTypeModel {
    premiseId: string
    businessTypeId: string
    assignedAt: string
}

export interface ProductBusinessTypeModel {
    productId: string
    businessTypeId: string
    assignedAt: string
}

export type PremiseBusinessTypeProductGroup = {
    businessTypeId: string
    businessTypeName: string
    products: ProductResponse[]
}

export interface RentedPremiseModel {
    contractId: string
    premiseId: string
}

export interface Premise {
    id: string
    name: string
    floor: number
    position: number
    area: string
    status: PremiseStatus
    basePrice: number
    locationId: string
    location: string
    description: string
    website?: string
    hotline?: string
    email?: string
    openingHours?: string
    landArea?: string
    floorArea?: string
    leasableArea?: string
    storeCount?: string
    parkingCapacity?: string
    isMockData?: boolean
}

export interface PremiseMedia {
    premiseMediaId: number
    premiseMediaPremiseId: string
    premiseMediaImageUrl: string
    premiseMediaCreatedAt: string
    premiseMediaUpdatedAt: string
}

export interface Location {
    locationId: string
    address: string
    createdAt: string
    updatedAt: string
}

export interface BusinessType {
    businessTypeId: string
    name: string
    description: string | null
    active: boolean
    createdAt: string
    updatedAt: string
}

export interface WhitelistProduct {
    productId: string
    businessTypeId: string
    name: string
    description: string | null
}

export interface WhitelistProductBusinessType {
    whitelistProductId: string
    whitelistProductName: string
    whitelistProductDescription: string | null
    whitelistProductStatus: boolean
    whitelistProductUpdatedAt: string
    businessTypeId: string
    businessName: string
    businessDescription: string
    businessStatus: boolean
    pbusinessUpdatedAt: string
}

export interface LocationsTabProps {
    locations: Location[]
    onEdit: (location: Location) => void
    onDelete: (location: Location) => void
    canEdit?: boolean
    canDelete?: boolean
}

export interface BusinessTypesTabProps {
    businessTypes: BusinessType[]
    onView: (businessType: BusinessType) => void
    onToggleActive: (businessType: BusinessType) => void
    canToggleActive?: boolean
}

export interface PremisesTabProps {
    premises: Premise[]
    premiseMedia: PremiseMedia[]
    filteredPremises: Premise[]
    filter: PremiseStatus | "all"
    onFilterChange: (filter: PremiseStatus | "all") => void
    onView: (premise: Premise) => void
}

export interface PremisesSubTabsProps {
    activeTab: PremisesSubTab
    locationCount: number
    businessTypeCount: number
    productCount: number
    premiseCount: number
    onChange: (tab: PremisesSubTab) => void
    visibleTabs?: PremisesSubTab[]
}

export interface ProductsTabProps {
    products: ProductResponse[]
    onEdit: (product: ProductResponse) => void
    onDelete: (product: ProductResponse) => void
    canEdit?: boolean
    canDelete?: boolean
}
