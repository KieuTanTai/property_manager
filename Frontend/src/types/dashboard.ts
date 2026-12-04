import type {ContractModel, MonthlyInvoiceModel} from "./contracts"
import type {AccountProfileOption} from "./identity"
import type {PremiseModel} from "./premise"
import type {TicketModel} from "./tickets"

export type DashboardData = {
    premises: PremiseModel[]
    contracts: ContractModel[]
    invoices: MonthlyInvoiceModel[]
    tickets: TicketModel[]
    customerAccounts: AccountProfileOption[]
}
