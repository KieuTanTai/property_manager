import {contractApi} from "@/api/contracts"
import {identityApi} from "@/api/identity"
import {premiseApi} from "@/api/premise"
import type {MonthlyInvoiceModel, ReceiptModel} from "@/types/contracts"
import type {InvoiceDetail, MonthlyInvoice, Receipt, ReceiptPaymentMethod} from "@/types/invoices"
import {loadCursorPages} from "@/utils/pagination"
import type {InvoicesModuleData} from "@/types/invoices"

export const toUiInvoice = (invoice: MonthlyInvoiceModel): MonthlyInvoice => ({
    ...invoice,
    invoiceStatus: invoice.invoiceStatus.toLowerCase() as MonthlyInvoice["invoiceStatus"],
})

const toUiDetail = (detail: MonthlyInvoiceModel["invoiceDetails"][number]): InvoiceDetail => ({...detail})

export const toUiReceipt = (receipt: ReceiptModel): Receipt => ({
    ...receipt,
    receiptPaymentMethod: receipt.receiptPaymentMethod.toLowerCase() as ReceiptPaymentMethod,
})

export async function loadInvoicesModuleData(includeReceipts: boolean, signal: AbortSignal): Promise<InvoicesModuleData> {
    const [receipts, contracts, premises, invoiceModels] = await Promise.all([
        includeReceipts ? contractApi.receipts(signal) : Promise.resolve([]),
        loadCursorPages((cursor, pageSignal) => contractApi.contracts(cursor, pageSignal), signal),
        premiseApi.getPremise(signal),
        loadCursorPages((cursor, pageSignal) => contractApi.invoices(cursor, pageSignal), signal),
    ])
    return {
        invoices: invoiceModels.map(toUiInvoice),
        details: invoiceModels.flatMap((invoice) => invoice.invoiceDetails.map(toUiDetail)),
        receipts: receipts.map(toUiReceipt),
        contracts,
        premises,
    }
}
