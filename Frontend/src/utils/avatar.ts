export const fallbackAvatarUrl = "/assets/avatar-placeholder.svg"

export function isStoredImageReference(url: string | null | undefined): url is string {
    if (url?.startsWith("data:image/")) return true
    try {
        return !!url && new URL(url).protocol === "https:"
    } catch {
        return false
    }
}

export function avatarDisplayUrl(url: string | null | undefined): string {
    return isStoredImageReference(url) ? url : fallbackAvatarUrl
}
