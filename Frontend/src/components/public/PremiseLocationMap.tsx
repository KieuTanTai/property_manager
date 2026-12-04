export function PremiseLocationMap({location, name}: { location: string; name: string }) {
    const query = location.trim() || name
    const mapUrl = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&output=embed`
    const openUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`

    return <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
            <div className="min-w-0"><h4 className="text-xs font-semibold text-slate-800">Vị trí mặt bằng</h4><p className="truncate text-[11px] text-slate-500">{location || "Chưa có địa chỉ"}</p></div>
            <a href={openUrl} target="_blank" rel="noreferrer" className="shrink-0 text-[11px] font-semibold text-blue-700 hover:underline">Mở Google Maps</a>
        </div>
        {location.trim() ? <iframe
            title={`Bản đồ Google Maps: ${name}`}
            src={mapUrl}
            className="h-[min(65vh,40rem)] min-h-[18rem] w-full border-0"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
        /> : <div className="grid h-[min(65vh,40rem)] min-h-[18rem] place-items-center bg-slate-50 px-4 text-center text-sm text-slate-500">Chưa có địa chỉ để hiển thị vị trí.</div>}
    </section>
}
