export type UserProfileModel = {
    userProfileId: string
    userProfileAccountId: string
    userProfileFirstName: string | null
    userProfileLastName: string | null
    userProfileDateOfBirth: string | null
    userProfileGender: "Unspecified" | "Male" | "Female" | null
    userProfilePhoneNumber: string | null
    userProfileAddress: string | null
    userProfileAvatarUrl: string | null
}

export type ApiProfile = {
    identityCode?: string
    accountId?: string
    firstName?: string | null
    lastName?: string | null
    dateOfBirth?: string | null
    gender?: UserProfileModel["userProfileGender"]
    phoneNumber?: string | null
    address?: string | null
    avatarUrl?: string | null
    userProfileId?: string
    userProfileAccountId?: string
    userProfileFirstName?: string | null
    userProfileLastName?: string | null
    userProfileDateOfBirth?: string | null
    userProfileGender?: UserProfileModel["userProfileGender"]
    userProfilePhoneNumber?: string | null
    userProfileAddress?: string | null
    userProfileAvatarUrl?: string | null
}

export type ApiAccount = Omit<AccountModel, "userProfile"> & { userProfile: ApiProfile | null }

export type UserProfileDraft = {
    firstName: string
    lastName: string
    dateOfBirth: string
    gender: NonNullable<UserProfileModel["userProfileGender"]>
    phoneNumber: string
    address: string
    avatarUrl: string
}

export type AccountProfileDraft = UserProfileDraft & { identityCode: string }

export type PermissionModel = {
    permissionId: string
    permissionCode: string
    permissionName: string
    permissionDescription: string | null
    permissionIsActive: boolean
    permissionCreatedAt: string | null
    permissionUpdatedAt: string | null
}

export type RoleModel = {
    roleId: string
    roleCode: string
    roleName: string
    roleDescription: string | null
    roleIsActive: boolean
    roleCreatedAt: string | null
    roleUpdatedAt: string | null
    permissions: PermissionModel[]
}

export type AccountModel = {
    accountId: string
    accountEmail: string
    accountGoogleId?: string | null
    accountIsActive: boolean
    accountCreatedAt: string
    accountUpdatedAt: string
    roles: RoleModel[]
    additionalPermissions: PermissionModel[]
    userProfile: UserProfileModel | null
    roleCodes: string[]
    permissionCodes: string[]
}

export type AccountProfileOption = Pick<AccountModel, "accountId" | "accountEmail" | "userProfile">

export type CursorPage<T> = { items: T[]; nextCursor: string | null; isHasMore: boolean }
export type RecordAuthResponse = {
    accountId: string
    email: string
    isActive: boolean
    roleCodes: string[]
    rolePermissionCodes: string[]
    additionalPermissionCodes: string[]
    accountCreatedAt: string
    accountUpdatedAt: string
}
export type RecordLoginResponse = {
    account: RecordAuthResponse
    profile: UserProfileModel | null
    accessToken: string
    hasPassword: boolean
}
