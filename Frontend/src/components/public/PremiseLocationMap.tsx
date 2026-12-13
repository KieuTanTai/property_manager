export function PremiseLocationMap({location, name, compact = false}: {
    location: string;
    name: string;
    compact?: boolean
}) {
    const query = location.trim() || name
    const mapUrl = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&output=embed`
    const openUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`

    return <section
        className={`relative h-full ${compact ? "min-h-[18rem]" : "min-h-[24rem]"} overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-inner`}>
        <a href={openUrl} target="_blank" rel="noreferrer"
           className="absolute right-4 top-4 z-10 rounded-full border border-white/80 bg-white/95 px-3 py-2 text-xs font-semibold text-blue-700 shadow-md transition hover:bg-blue-50">Mở
            Google Maps</a>
        {location.trim() ? <iframe
            title={`Bản đồ Google Maps: ${name}`}
            src={mapUrl}
            className={`${compact ? "h-[18rem] min-h-[18rem]" : "h-[min(70vh,48rem)] min-h-[24rem]"} w-full border-0`}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
        /> : <div
            className={`grid ${compact ? "h-[18rem] min-h-[18rem]" : "h-[min(70vh,48rem)] min-h-[24rem]"} place-items-center bg-slate-50 px-4 text-center text-sm text-slate-500`}>Chưa
            có địa chỉ để hiển thị vị trí.</div>}
    </section>
}
