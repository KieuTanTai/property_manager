import type {InvoiceStatus} from "./modules"
import type {InvoiceViolationModel} from "./contracts"
import type {ContractModel} from "./contracts"
import type {PremiseModel} from "./premise"

export type InvoiceTab = "invoices" | "receipts"
export type ReceiptPaymentMethod = "cash" | "vnpay" | "bank"

export interface MonthlyInvoice {
    invoiceId: string
    invoiceContractId: string
    invoicePaymentDate: string
    invoiceDueDate: string
    invoiceTotalAmount: number | null
    invoiceViolationTotalAmount: number
    invoiceViolations: InvoiceViolationModel[]
    invoiceStatus: InvoiceStatus
    invoiceCreatedAt: string
    invoiceUpdatedAt: string
}

export interface InvoiceDetail {
    invoiceDetailId: number
    invoiceDetailInvoiceId: string
    invoiceDetailPremiseId: string
    invoiceDetailRentalPrice: number
    invoiceDetailElectricityFee: number
    invoiceDetailWaterFee: number
    invoiceDetailGarbageFee: number
    invoiceDetailTotalAmount: number
}

export interface Receipt {
    receiptId: string
    receiptInvoiceId: string
    receiptCreatedByAccountId: string
    receiptPaymentMethod: ReceiptPaymentMethod
    receiptAmount: number
    receiptPaymentDate: string
    receiptTransactionReference: string | null
    receiptGatewayTransactionNumber: string | null
    receiptTransactionInfo: string | null
    receiptBankName: string | null
    receiptCreatedAt: string
    receiptUpdatedAt: string
}

export type InvoicesModuleData = {
    invoices: MonthlyInvoice[]
    details: InvoiceDetail[]
    receipts: Receipt[]
    contracts: ContractModel[]
    premises: PremiseModel[]
}

