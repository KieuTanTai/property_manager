import type {AccountModel} from "@/types/identity"
import {formatDate} from "@/scripts/format"

export const accountName = (account: Pick<AccountModel, "accountEmail" | "userProfile">) => {
    const profile = account.userProfile
    return [profile?.userProfileLastName, profile?.userProfileFirstName]
        .filter(Boolean)
        .join(" ") || account.accountEmail
}

export const dateLabel = (value: string) => formatDate(value)

export const formatProfileFullName = (profile: Pick<NonNullable<AccountModel["userProfile"]>,
    "userProfileLastName" | "userProfileFirstName"> | null | undefined) =>
    [profile?.userProfileLastName, profile?.userProfileFirstName]
        .map((part) => part?.trim())
        .filter((part): part is string => Boolean(part))
        .join(" ")
