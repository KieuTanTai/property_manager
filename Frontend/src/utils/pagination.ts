import type {CursorPage} from "@/types/identity"

export async function loadCursorPages<T>(
    loadPage: (cursor: string | null, signal: AbortSignal) => Promise<CursorPage<T>>,
    signal: AbortSignal,
): Promise<T[]> {
    const items: T[] = []
    let cursor: string | null = null
    do {
        const page = await loadPage(cursor, signal)
        items.push(...page.items)
        cursor = page.isHasMore ? page.nextCursor : null
    } while (cursor && !signal.aborted)
    return items
}
