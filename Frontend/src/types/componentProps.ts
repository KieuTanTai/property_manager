import type {FormHTMLAttributes, ReactNode, SubmitEvent} from "react"
import type {ContractStatus, InvoiceStatus, TicketType} from "./modules"
import type {PremiseStatus} from "./premise"

export type ProcessingFormProps = Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> & {
    processing?: boolean
    onSubmit: (event: SubmitEvent<HTMLFormElement>) => void | Promise<void>
}
export type ModulePageHeaderProps = { title: string; description?: ReactNode; children?: ReactNode; flush?: boolean }
export type PremiseStatusBadgeProps = { status: PremiseStatus }
export type ContractStatusBadgeProps = { status: ContractStatus }
export type InvoiceStatusBadgeProps = { status: InvoiceStatus }
export type TicketTypeBadgeProps = { type: TicketType }
export type ModalProps = {
    title: string
    headerAction?: ReactNode
    onClose: () => void
    children: ReactNode
    wide?: boolean
    compact?: boolean
    panelClassName?: string
    isClosing?: boolean
    closePlacement?: "left" | "right"
}
export type FormFieldProps = { label: string; children: ReactNode }
export type DateInputProps = {
    value: string
    onChange: (value: string) => void
    className?: string
    required?: boolean
    disabled?: boolean
}
export type BaseTableColumn<T> = {
    key: string
    header: ReactNode
    headerClassName?: string
    cellClassName?: string
    render: (row: T, index: number) => ReactNode
}
export type BaseTableProps<T> = {
    rows: T[]
    columns: BaseTableColumn<T>[]
    getRowKey: (row: T) => string
    isHaveStt?: boolean
    sttStart?: number
    pageSize?: number
    paginationResetKey?: string | number
    loading?: boolean
    emptyMessage?: string
    tableClassName?: string
    rowClassName?: (row: T, index: number) => string
    onRowClick?: (row: T) => void
    rowTitle?: string
    searchable?: boolean
    searchPlaceholder?: string
}

export type AvatarUploaderProps = {
    file: File | null
    currentUrl: string
    disabled: boolean
    onChange: (file: File | null) => void
}
export type AccountsModuleProps = { currentAccountId: string; roleCodes?: string[]; permissionCodes?: string[] }
export type PremisesModuleProps = { roleCodes?: string[]; permissionCodes?: string[]; accountId?: string }
export type InvoicesModuleProps = { roleCodes?: string[]; permissionCodes?: string[]; accountId?: string; ownOnly?: boolean }
export type RegulationsModuleProps = {
    canCreate?: boolean
    canUpdate?: boolean
    canRevoke?: boolean
}
export type TicketsModuleProps = {
    accountId?: string
    customerMode?: boolean
    ownOnly?: boolean
    canReadOwn?: boolean
    canCreateViolation?: boolean
    canHandleContractRequests?: boolean
    notificationsAll?: boolean
    roleCodes?: string[]
}
export type StatCardProps = { label: string; value: string | number; sub?: string; color: string }
export type PreviewImageProps = { file: File; onClick: () => void }
export type FullscreenImageProps = { file: File }
export type ImageAttachmentsProps = { files: File[]; onChange: (files: File[]) => void; maxCount?: number }
export type KpiCardProps = { label: string; value: string; sub?: string; trend?: { val: string; up: boolean }; color: string }
export type SectionHeadingProps = { title: string; sub?: string }
export type DistributionItem = { name: string; value: number; color: string }
export type DistributionListProps = { items: DistributionItem[] }
