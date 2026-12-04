import type {AccountModel} from "@/types/identity"
import {formatDate} from "@/scripts/format"

export const accountName = (account: Pick<AccountModel, "accountEmail" | "userProfile">) => {
    const profile = account.userProfile
    return [profile?.userProfileLastName, profile?.userProfileFirstName]
        .filter(Boolean)
        .join(" ") || account.accountEmail
}

export const dateLabel = (value: string) => formatDate(value)
