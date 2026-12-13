import React, {useEffect, useMemo, useRef, useState} from "react"
import {APP_SETTINGS} from "@/config/appSettings"
import {contractApi} from "@/api/contracts"
import {identityApi} from "@/api/identity"
import {premiseApi} from "@/api/premise"
import type {PremiseDetailsModel, PublicPremise} from "@/types/premise"
import type {ContactInfoModel} from "@/types/contracts"
import {Modal, PremiseStatusBadge, premiseStatusSurface, ProcessingForm, usePopupTransition} from "../modules/shared"
import {PublicHomeProps} from "@/components/public/types.ts";
import debounce from "lodash.debounce"
import {MyAccountDialog} from "./MyAccountDialog"
import {PremiseLocationMap} from "./PremiseLocationMap"
import {useDatabaseMutationVersion} from "@/hooks/useDatabaseMutationVersion"
import {
    isVietnamesePhoneNumberValid,
    VIETNAMESE_PHONE_NUMBER_ERROR,
    VIETNAMESE_PHONE_NUMBER_PATTERN
} from "@/utils/phoneValidation"

const PREMISE_STATUS_TABS = [
    {key: "all", label: "Tất cả"},
    {key: "available", label: "Còn trống"},
    {key: "rented", label: "Đang thuê"},
    {key: "reserved", label: "Đã đặt cọc"},
    {key: "pending", label: "Chờ ký"},
    {key: "maintenance", label: "Bảo trì"},
    {key: "deleted", label: "Đã xóa"}
] as const

const PREMISE_STATUS_LABELS: Record<PublicPremise["status"], string> = {
    available: "Còn trống",
    rented: "Đang thuê",
    reserved: "Đã đặt cọc",
    pending: "Chờ ký hợp đồng",
    maintenance: "Bảo trì",
    deleted: "Đã xóa",
}

type PremiseStatusTab = (typeof PREMISE_STATUS_TABS)[number]["key"]

const formatArea = (value: string) => value.replace(/m²?$/i, " m²")
const formatPrice = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} ₫`
const PRICE_STEP = 100_000
const PREMISES_PAGE_SIZE = 12
const parseArea = (value: string) => {
    const match = value.replace(",", ".").match(/[0-9]+(?:\.[0-9]+)?/)
    return match ? Number(match[0]) : null
}
const cityFromLocation = (location: string) => {
    const segments = location.split(",").map((segment) => segment.trim()).filter(Boolean)
    return (segments[segments.length - 1] ?? location).replace(/^(?:tp\.?|thành phố|tỉnh)\s*/i, "").trim()
}

function mergePremiseDetails(fallback: PublicPremise, details: PremiseDetailsModel): PublicPremise {
    return {
        ...fallback,
        name: details.premise.premiseName,
        basePrice: details.premise.premiseBasePrice,
        floor: details.premise.premiseFloor,
        position: details.premise.premisePosition,
        area: details.premise.premiseArea,
        status: details.premise.premiseStatus.toLowerCase() as PublicPremise["status"],
        locationId: details.premise.premiseLocationId,
        location: details.location?.locationAddress ?? "",
        description: details.premise.premiseDescription ?? "",
        media: details.images.map((image) => ({id: image.imageId, url: image.imageUrl})),
    }
}

export function PublicHome({
                               onManager,
                               onCustomerLogin,
                               onCustomerRegister,
                               onPremisesLoaded,
                               session,
                               onLogout,
                               onPasswordChanged
                           }: PublicHomeProps) {
    const mutationVersion = useDatabaseMutationVersion()
    const managerNavigationDisabled = Boolean(session && session.roleCodes.length === 0)
    const [query, setQuery] = useState("")
    const [areaRange, setAreaRange] = useState<[number, number] | null>(null)
    const [cityFilter, setCityFilter] = useState("")
    const [priceRange, setPriceRange] = useState<[number, number] | null>(null)
    const [isAreaFilterOpen, setIsAreaFilterOpen] = useState(false)
    const [isPriceFilterOpen, setIsPriceFilterOpen] = useState(false)
    const areaFilterRef = useRef<HTMLDivElement>(null)
    const priceFilterRef = useRef<HTMLDivElement>(null)
    const [activeAreaThumb, setActiveAreaThumb] = useState<"min" | "max">("max")
    const [activePriceThumb, setActivePriceThumb] = useState<"min" | "max">("max")
    const [allPremises, setAllPremises] = useState<PublicPremise[]>([])
    const [premisesLoading, setPremisesLoading] = useState(true)
    const [premisesError, setPremisesError] = useState<string | null>(null)
    const [debouncedQuery, setDebouncedQuery] = useState("")
    const updateDebouncedQuery = useMemo(() => debounce(setDebouncedQuery, APP_SETTINGS.debounceDelayMs), [])
    useEffect(() => () => updateDebouncedQuery.cancel(), [updateDebouncedQuery])
    useEffect(() => {
        if (!isAreaFilterOpen) return
        const closeOnOutside = (event: PointerEvent) => {
            if (!areaFilterRef.current?.contains(event.target as Node)) setIsAreaFilterOpen(false)
        }
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setIsAreaFilterOpen(false)
        }
        document.addEventListener("pointerdown", closeOnOutside)
        document.addEventListener("keydown", closeOnEscape)
        return () => {
            document.removeEventListener("pointerdown", closeOnOutside)
            document.removeEventListener("keydown", closeOnEscape)
        }
    }, [isAreaFilterOpen])
    useEffect(() => {
        if (!isPriceFilterOpen) return
        const closeOnOutside = (event: PointerEvent) => {
            if (!priceFilterRef.current?.contains(event.target as Node)) setIsPriceFilterOpen(false)
        }
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setIsPriceFilterOpen(false)
        }
        document.addEventListener("pointerdown", closeOnOutside)
        document.addEventListener("keydown", closeOnEscape)
        return () => {
            document.removeEventListener("pointerdown", closeOnOutside)
            document.removeEventListener("keydown", closeOnEscape)
        }
    }, [isPriceFilterOpen])
    useEffect(() => {
        const elements = [["about", aboutRef.current], ["spaces", spacesRef.current], ["contact", footerRef.current]] as const
        if (typeof IntersectionObserver === "undefined") {
            setRevealed({about: true, spaces: true, contact: true})
            return
        }
        const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
            if (!entry.isIntersecting) return
            const key = (entry.target as HTMLElement).dataset.reveal
            if (key) setRevealed((current) => ({...current, [key]: true}))
            observer.unobserve(entry.target)
        }), {threshold: 0.08})
        elements.forEach(([key, element]) => {
            if (!element) return
            element.dataset.reveal = key
            observer.observe(element)
        })
        return () => observer.disconnect()
    }, [])
    const [statusTab, setStatusTab] = useState<PremiseStatusTab>("all")
    const [page, setPage] = useState(1)
    const [pageInput, setPageInput] = useState("1")
    const [isEditingPage, setIsEditingPage] = useState(false)
    const aboutRef = useRef<HTMLElement>(null)
    const spacesRef = useRef<HTMLElement>(null)
    const footerRef = useRef<HTMLElement>(null)
    const [revealed, setRevealed] = useState<Record<string, boolean>>({})
    const [contactName, setContactName] = useState("")
    const [contactPhoneNumber, setContactPhoneNumber] = useState("")
    const [contactPremiseId, setContactPremiseId] = useState("")
    const [contactMessage, setContactMessage] = useState("")
    const [contactError, setContactError] = useState<string | null>(null)
    const [contactSuccess, setContactSuccess] = useState<string | null>(null)
    const [contactSending, setContactSending] = useState(false)
    const [selectedPremise, setSelectedPremise] = useState<PublicPremise | null>(null)
    const [isCheckingPremiseStatus, setIsCheckingPremiseStatus] = useState(false)
    const premiseDetailLoadSequence = useRef(0)
    const {
        isClosing: isPremiseClosing,
        close: closePremise,
        reopen: reopenPremise
    } = usePopupTransition(() => {
        premiseDetailLoadSequence.current += 1
        setIsCheckingPremiseStatus(false)
        setSelectedPremise(null)
    })
    const [ownerContact, setOwnerContact] = useState<ContactInfoModel | null>(null)
    const [activeMediaIndex, setActiveMediaIndex] = useState(0)
    const [isImageFullscreen, setIsImageFullscreen] = useState(false)
    const [isAccountOpen, setIsAccountOpen] = useState(false)
    const [accountAvatarUrl, setAccountAvatarUrl] = useState<string | null>(null)

    useEffect(() => {
        if (!session) {
            setAccountAvatarUrl(null);
            return
        }
        let active = true
        void identityApi.getProfileByAccountId(session.accountId).then((profile) => {
            if (active) setAccountAvatarUrl(profile.userProfileAvatarUrl)
        }).catch(() => {
            if (active) setAccountAvatarUrl(null)
        })
        return () => {
            active = false
        }
    }, [session?.accountId])

    useEffect(() => {
        let active = true
        const controller = new AbortController()
        void premiseApi.getPublicPremises(controller.signal).then((premises) => {
            if (active) {
                setAllPremises(premises)
                setSelectedPremise((current) => current
                    ? premises.find((premise) => premise.id === current.id) ?? null
                    : current)
            }
        }).catch((cause) => {
            if (active && !controller.signal.aborted) {
                onPremisesLoaded(null)
                setPremisesError(cause instanceof Error ? cause.message : "Không tải được danh sách mặt bằng.")
            }
        }).finally(() => {
            if (active && !controller.signal.aborted) setPremisesLoading(false)
        })
        return () => {
            active = false
            controller.abort()
        }
    }, [mutationVersion, onPremisesLoaded])

    useEffect(() => {
        onPremisesLoaded(allPremises)
    }, [allPremises, onPremisesLoaded])

    useEffect(() => {
        let active = true
        const refreshStatuses = async () => {
            try {
                const premises = await premiseApi.getPremise()
                if (!active) return
                const statusById = new Map(premises.map((premise) => [
                    premise.premiseId,
                    premise.premiseStatus.toLowerCase() as PublicPremise["status"],
                ]))
                setAllPremises((current) => current.map((premise) => {
                    const status = statusById.get(premise.id)
                    return status ? {...premise, status} : premise
                }))
                setSelectedPremise((current) => {
                    if (!current) return current
                    const status = statusById.get(current.id)
                    return status ? {...current, status} : current
                })
            } catch {
                // Keep the last successfully loaded public data and retry on the next refresh.
            }
        }

        const refreshIfVisible = () => {
            if (document.visibilityState === "visible") void refreshStatuses()
        }
        const timer = window.setInterval(refreshIfVisible, 15_000)
        window.addEventListener("focus", refreshIfVisible)
        return () => {
            active = false
            window.clearInterval(timer)
            window.removeEventListener("focus", refreshIfVisible)
        }
    }, [])
    useEffect(() => {
        let isCurrent = true
        void contractApi.contactInfos().then((contacts) => {
            const currentContact = [...contacts].sort((left, right) =>
                new Date(right.contactInfoUpdatedAt).getTime() - new Date(left.contactInfoUpdatedAt).getTime(),
            )[0]
            if (isCurrent && currentContact) setOwnerContact(currentContact)
        }).catch(() => {
            if (isCurrent) setOwnerContact(null)
        })
        return () => {
            isCurrent = false
        }
    }, [])

    useEffect(() => {
        if (!selectedPremise && !isImageFullscreen) return
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return
            if (isImageFullscreen) {
                setIsImageFullscreen(false)
            } else {
                closePremise()
            }
        }
        window.addEventListener("keydown", closeOnEscape)
        return () => window.removeEventListener("keydown", closeOnEscape)
    }, [closePremise, isImageFullscreen, selectedPremise])

    const contactEmail = ownerContact?.contactInfoEmail?.trim() ?? ""
    const contactPhone = ownerContact?.contactInfoPhone?.trim() ?? ""
    const zaloContactUrl = contactPhone
        ? `https://zalo.me/${contactPhone.replace(/\D/g, "")}/`
        : null

    const availablePremises = useMemo(
        () => allPremises.filter((premise) => premise.status === "available"),
        [allPremises],
    )
    const areaBounds = useMemo(() => {
        const areas = allPremises.map((premise) => parseArea(premise.area)).filter((area): area is number => area !== null)
        if (areas.length === 0) return {min: 0, max: 1}
        const min = Math.floor(Math.min(...areas))
        const max = Math.ceil(Math.max(...areas))
        return {min, max: max > min ? max : min + 1}
    }, [allPremises])
    const priceBounds = useMemo(() => {
        const prices = allPremises.map((premise) => premise.basePrice).filter((price) => Number.isFinite(price) && price >= 0)
        if (prices.length === 0) return {min: 0, max: PRICE_STEP}
        const min = Math.floor(Math.min(...prices) / PRICE_STEP) * PRICE_STEP
        const max = Math.ceil(Math.max(...prices) / PRICE_STEP) * PRICE_STEP
        return {min, max: max > min ? max : min + PRICE_STEP}
    }, [allPremises])
    const cities = useMemo(() => [...new Set(allPremises.map((premise) => cityFromLocation(premise.location)).filter(Boolean))]
        .sort((left, right) => left.localeCompare(right, "vi")), [allPremises])
    const selectedMinArea = areaRange?.[0] ?? areaBounds.min
    const selectedMaxArea = areaRange?.[1] ?? areaBounds.max
    const selectedMinPrice = priceRange?.[0] ?? priceBounds.min
    const selectedMaxPrice = priceRange?.[1] ?? priceBounds.max
    const areaSpan = areaBounds.max - areaBounds.min
    const selectedMinPercent = areaSpan > 0 ? ((selectedMinArea - areaBounds.min) / areaSpan) * 100 : 0
    const selectedMaxPercent = areaSpan > 0 ? ((selectedMaxArea - areaBounds.min) / areaSpan) * 100 : 100
    const priceSpan = priceBounds.max - priceBounds.min
    const selectedMinPricePercent = priceSpan > 0 ? ((selectedMinPrice - priceBounds.min) / priceSpan) * 100 : 0
    const selectedMaxPricePercent = priceSpan > 0 ? ((selectedMaxPrice - priceBounds.min) / priceSpan) * 100 : 100
    const heroPremise = availablePremises[0] ?? allPremises[0] ?? null
    const heroMedia = heroPremise?.media ?? []
    const selectedPremiseMedia = selectedPremise
        ? selectedPremise.media
        : []
    const searchedPremises = allPremises.filter((premise) => {
        const searchText = `${premise.name} ${premise.location} ${premise.description}`.toLowerCase()
        const area = parseArea(premise.area)
        return searchText.includes(debouncedQuery.trim().toLowerCase())
            && (areaRange === null || (area !== null && area >= selectedMinArea && area <= selectedMaxArea))
            && (!cityFilter || cityFromLocation(premise.location) === cityFilter)
            && (priceRange === null || (premise.basePrice >= selectedMinPrice && premise.basePrice <= selectedMaxPrice))
    })
    const visiblePremises = statusTab === "all"
        ? searchedPremises
        : searchedPremises.filter((premise) => premise.status === statusTab)
    const pageCount = Math.max(1, Math.ceil(visiblePremises.length / PREMISES_PAGE_SIZE))
    const currentPage = Math.min(page, pageCount)
    useEffect(() => setPageInput(String(currentPage)), [currentPage])
    const commitPageInput = () => {
        const parsed = Number.parseInt(pageInput, 10)
        const next = Number.isFinite(parsed) ? Math.max(1, Math.min(pageCount, parsed)) : currentPage
        setPage(next)
        setPageInput(String(next))
        setIsEditingPage(false)
    }
    const pagedPremises = visiblePremises.slice(
        (currentPage - 1) * PREMISES_PAGE_SIZE,
        currentPage * PREMISES_PAGE_SIZE,
    )

    const openPremise = (premise: PublicPremise) => {
        const loadSequence = ++premiseDetailLoadSequence.current
        setContactPremiseId(premise.id)
        setContactError(null)
        setActiveMediaIndex(0)
        setIsImageFullscreen(false)
        reopenPremise()
        setSelectedPremise(premise)
        setIsCheckingPremiseStatus(true)
        void premiseApi.getDetailsById(premise.id).then((details) => {
            if (loadSequence !== premiseDetailLoadSequence.current) return
            const latest = mergePremiseDetails(premise, details)
            setSelectedPremise(latest)
            setAllPremises((current) => current.map((item) => item.id === latest.id ? latest : item))
        }).catch(() => {
            if (loadSequence === premiseDetailLoadSequence.current) {
                setContactError("Không thể kiểm tra trạng thái mặt bằng. Vui lòng thử lại.")
            }
        }).finally(() => {
            if (loadSequence === premiseDetailLoadSequence.current) setIsCheckingPremiseStatus(false)
        })
    }

    const sendInquiry = async (event: React.SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!session) {
            setContactError("Vui lòng đăng nhập tài khoản khách hàng để gửi yêu cầu tư vấn.")
            return
        }
        if (!isVietnamesePhoneNumberValid(contactPhoneNumber)) {
            setContactError(VIETNAMESE_PHONE_NUMBER_ERROR)
            return
        }
        setContactError(null)
        setContactSuccess(null)
        setContactSending(true)
        const premise = availablePremises.find((item) => item.id === contactPremiseId)
        try {
            const result = await contractApi.sendConsultationRequest({
                name: contactName,
                phone: contactPhoneNumber,
                senderEmail: session.email,
                premiseName: premise?.name ?? null,
                message: contactMessage,
            })
            setContactSuccess(`Đã gửi yêu cầu tư vấn đến ${result.recipientEmail}.`)
            setContactName("")
            setContactPhoneNumber("")
            setContactPremiseId("")
            setContactMessage("")
        } catch (cause) {
            setContactError(cause instanceof Error ? cause.message : "Không gửi được yêu cầu tư vấn.")
        } finally {
            setContactSending(false)
        }
    }

    const requestPremiseConsultation = async () => {
        if (!selectedPremise || selectedPremise.status !== "available" || isCheckingPremiseStatus) return
        try {
            const details = await premiseApi.getDetailsById(selectedPremise.id)
            const latest = mergePremiseDetails(selectedPremise, details)
            setSelectedPremise(latest)
            setAllPremises((current) => current.map((premise) => premise.id === latest.id ? latest : premise))
            if (latest.status !== "available") return
        } catch {
            setContactError("Không thể xác nhận trạng thái mặt bằng. Vui lòng thử lại.")
            return
        }

        setContactPremiseId(selectedPremise.id)
        closePremise()
        window.setTimeout(() => {
            document.getElementById("contact")?.scrollIntoView({behavior: "smooth", block: "start"})
        }, 220)
    }

    return (
        <div className="public-home min-h-screen bg-[#f4f8f6] text-slate-900">
            <header
                className="sticky top-0 z-40 border-b border-white/10 bg-[#142422]/95 text-white shadow-lg shadow-emerald-950/10 backdrop-blur">
                <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 lg:px-8">
                    <a href="#top" className="flex items-center gap-3" aria-label="ManagerSpace trang chủ">
                        <span
                            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 to-sky-400 text-white shadow-lg shadow-teal-900/20"><span
                            className="material-symbols-outlined" aria-hidden="true">apartment</span></span>
                        <span>
              <span className="block text-sm font-semibold tracking-wide">ManagerSpace</span>
              <span className="block text-[11px] text-slate-400">Mặt bằng kinh doanh</span>
            </span>
                    </a>
                    <nav className="hidden items-center gap-8 text-sm text-slate-300 md:flex">
                        <a href="#about" className="transition hover:text-white">Giới thiệu</a>
                        <a href="#spaces" className="transition hover:text-white">Mặt bằng</a>
                        <a href="#contact" className="transition hover:text-white">Liên hệ</a>
                    </nav>
                    <div className="flex items-center gap-2">
                        {session && <>
                            <button type="button" onClick={() => setIsAccountOpen(true)} aria-label="Tài khoản của tôi"
                                    title="Tài khoản của tôi"
                                    className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-linear-to-br from-blue-400 to-violet-500 text-sm font-bold text-white ring-offset-2 transition hover:ring-2 hover:ring-blue-300">{accountAvatarUrl ?
                                <img src={accountAvatarUrl} alt="" onError={(event) => {
                                    event.currentTarget.onerror = null;
                                    event.currentTarget.src = "/assets/avatar-placeholder.svg"
                                }}
                                     className="h-full w-full rounded-full object-cover"/> : session.email.charAt(0).toUpperCase()}</button>
                            <button type="button" onClick={onLogout}
                                    className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-400/30">Thoát
                            </button>
                        </>}
                        {!session && <>
                            <button type="button" onClick={onCustomerLogin}
                                    className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/30">Đăng
                                nhập
                            </button>
                            <button type="button" onClick={onCustomerRegister}
                                    className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-blue-50">Đăng
                                ký
                            </button>
                        </>}
                        {session &&
                            <button type="button" onClick={onManager} disabled={managerNavigationDisabled}
                                    className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">ManagerSpace</button>}
                        <a href="/manager/" onClick={(event) => {
                            event.preventDefault();
                            if (!managerNavigationDisabled) onManager()
                        }}
                           aria-disabled={managerNavigationDisabled}
                           tabIndex={managerNavigationDisabled ? -1 : undefined}
                           className={`hidden whitespace-nowrap rounded-xl px-3 py-2.5 text-xs font-medium text-slate-300 transition sm:inline-flex ${managerNavigationDisabled ? "cursor-not-allowed opacity-50" : "hover:bg-white/10 hover:text-white"}`}>Quản
                            lý</a>
                    </div>
                </div>
            </header>

            <main id="top">
                <section className="relative isolate overflow-hidden bg-[#142422] text-white">
                    <div className="absolute inset-0 -z-10 opacity-35">
                        <img src={heroMedia[0]?.url} alt=""
                             className="h-full w-full object-cover"/>
                        <div
                            className="absolute inset-0 bg-linear-to-r from-[#142422] via-[#142422]/90 to-[#142422]/35"/>
                    </div>
                    <div
                        className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 md:grid-cols-[1.1fr_0.9fr] md:py-28 lg:px-8">
                        <div>
                            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-blue-200">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/>
                                Không gian kinh doanh đang sẵn sàng
                            </p>
                            <h1 className="max-w-2xl text-4xl font-semibold leading-[1.12] tracking-tight sm:text-5xl lg:text-6xl">Tìm
                                mặt bằng phù hợp để bắt đầu điều bạn tin tưởng.</h1>
                            <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">Khám phá các mặt
                                bằng kinh doanh, xem diện tích, vị trí và tiện ích. Liên hệ ban quản lý để được tư vấn
                                lịch xem và điều kiện thuê.</p>
                            <div className="mt-9 flex flex-wrap gap-3">
                                <a href="#spaces"
                                   className="rounded-xl bg-blue-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-950/30 transition hover:bg-blue-400">Khám
                                    phá mặt bằng <span className="material-symbols-outlined align-middle text-base"
                                                       aria-hidden="true">arrow_downward</span></a>
                                <a href="#contact"
                                   className="rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10">Liên
                                    hệ tư vấn</a>
                            </div>
                            <div className="mt-12 flex gap-10 border-t border-white/10 pt-6">
                                <div><p className="text-2xl font-semibold">{availablePremises.length}</p><p
                                    className="mt-1 text-xs text-slate-400">Mặt bằng còn trống</p></div>
                                <div><p
                                    className="text-2xl font-semibold">{new Set(allPremises.map((premise) => premise.floor)).size}</p>
                                    <p
                                        className="mt-1 text-xs text-slate-400">Tầng kinh doanh</p></div>
                                <div><p className="text-lg font-semibold">Trực tiếp</p><p
                                    className="mt-1 text-xs text-slate-400">Tư vấn cùng ban quản lý</p></div>
                            </div>
                        </div>
                        <div className="relative mx-auto w-full max-w-lg">
                            <div className="absolute -inset-5 rounded-4xl bg-blue-400/15 blur-2xl"/>
                            <div
                                className="relative overflow-hidden rounded-[1.75rem] border border-white/15 bg-white/5 p-3 shadow-2xl backdrop-blur-sm">
                                <img src={heroMedia[0]?.url}
                                     alt={`Mặt bằng ${heroPremise?.name ?? ""}`}
                                     className="h-85 w-full rounded-[1.25rem] object-cover sm:h-105"/>
                                <div
                                    className="absolute inset-x-3 bottom-3 rounded-b-[1.25rem] bg-linear-to-t from-slate-950/90 to-transparent p-6 pt-20">
                                    <p className="text-xs uppercase tracking-[0.18em] text-blue-200">Không gian được
                                        chọn</p>
                                    <p className="mt-2 text-xl font-semibold">Mặt bằng {heroPremise?.name}</p>
                                    <p className="mt-1 text-sm text-slate-300">{heroPremise && `${formatArea(heroPremise.area)} · Tầng ${heroPremise.floor} · ${heroPremise.location}`}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                <section ref={aboutRef} id="about"
                         className={`scroll-mt-24 border-y border-slate-100 bg-white scroll-reveal ${revealed.about ? "is-visible" : ""}`}>
                    <div
                        className="mx-auto grid max-w-7xl gap-12 px-5 py-16 md:grid-cols-2 md:items-center lg:px-8 lg:py-20">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">ManagerSpace</p>
                            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Tìm nơi kinh doanh
                                phù hợp, bắt đầu thuận lợi.</h2>
                            <p className="mt-5 text-sm leading-7 text-slate-600">Ban quản lý hỗ trợ khách thuê tìm hiểu
                                mặt bằng, sắp xếp lịch tham quan và trao đổi các điều khoản hợp đồng. Tài khoản khách
                                thuê sẽ được cấp trực tiếp sau khi hợp đồng được ký.</p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {["Thông tin mặt bằng rõ ràng", "Hỗ trợ sắp xếp lịch xem", "Trao đổi trực tiếp với quản lý", "Hợp đồng và tài khoản minh bạch"].map((item, index) => (
                                <div key={item} className="rounded-2xl border border-slate-100 bg-[#f8fafc] p-5"><span
                                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-sm font-semibold text-blue-700">0{index + 1}</span>
                                    <p className="mt-4 text-sm font-semibold text-slate-800">{item}</p></div>
                            ))}
                        </div>
                    </div>
                </section>

                <section ref={spacesRef} id="spaces"
                         className={`mx-auto max-w-7xl scroll-mt-24 px-5 py-20 lg:px-8 lg:py-24 scroll-reveal ${revealed.spaces ? "is-visible" : ""}`}>
                    <div className="flex flex-col gap-6">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">Danh sách mặt
                                bằng</p>
                            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Không gian đang
                                sẵn sàng</h2>
                            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-500">Thông tin cơ bản để bạn chọn
                                nơi phù hợp. Gọi hoặc gửi yêu cầu để xác nhận tình trạng và lịch xem thực tế.</p>
                        </div>

                    </div>

                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-slate-700">Lọc theo trạng thái</span>
                        <div className="flex w-fit flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="group"
                             aria-label="Lọc mặt bằng theo trạng thái">
                            {PREMISE_STATUS_TABS.map((tab) => {
                                const count = tab.key === "all" ? searchedPremises.length : searchedPremises.filter((premise) => premise.status === tab.key).length
                                return <button type="button" key={tab.key} aria-pressed={statusTab === tab.key}
                                               onClick={() => {
                                                   setStatusTab(tab.key)
                                                   setPage(1)
                                               }}
                                               className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20 ${statusTab === tab.key ? "bg-[#111b2e] text-white shadow-sm" : "text-slate-500 hover:bg-white hover:text-slate-900"}`}>
                                    {tab.label}<span
                                    className={`min-w-5 rounded-full px-1 text-center text-[10px] ${statusTab === tab.key ? "bg-white/15 text-white" : "bg-white text-slate-500"}`}>{count}</span>
                                </button>
                            })}
                        </div>
                    </div>

                    <div
                        className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                            <label className="relative min-w-52 flex-1 sm:max-w-xs">
                                <span
                                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><span
                                    className="material-symbols-outlined text-[20px]"
                                    aria-hidden="true">search</span></span>
                                <input value={query} onChange={(event) => {
                                    const value = event.target.value
                                    setQuery(value)
                                    updateDebouncedQuery(value)
                                    setPage(1)
                                }} placeholder="Tìm tên hoặc địa chỉ..." aria-label="Tìm mặt bằng theo tên hoặc địa chỉ"
                                       className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm outline-none transition duration-300 placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"/>
                            </label>
                            <label className="sr-only" htmlFor="premise-city-filter">Thành phố</label>
                            <select id="premise-city-filter" value={cityFilter} onChange={(event) => {
                                setCityFilter(event.target.value)
                                setPage(1)
                            }} disabled={premisesLoading || cities.length === 0}
                                    className="h-11 min-w-40 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10">
                                <option value="">Tất cả thành phố</option>
                                {cities.map((city) => <option key={city} value={city}>{city}</option>)}
                            </select>
                            <div ref={priceFilterRef} className="relative">
                                <button type="button" aria-expanded={isPriceFilterOpen} aria-haspopup="dialog"
                                        onClick={() => setIsPriceFilterOpen((open) => !open)}
                                        className={`inline-flex h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20 ${priceRange ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"}`}>
                                    <span className="material-symbols-outlined text-[20px]"
                                          aria-hidden="true">payments</span>
                                    Giá/tháng
                                    {priceRange && <span
                                        className="rounded-full bg-blue-100 px-2 py-0.5 text-xs">{formatPrice(selectedMinPrice)}–{formatPrice(selectedMaxPrice)}</span>}
                                    <span className="material-symbols-outlined text-base"
                                          aria-hidden="true">{isPriceFilterOpen ? "keyboard_arrow_up" : "keyboard_arrow_down"}</span>
                                </button>
                                {isPriceFilterOpen && <div role="dialog" aria-label="Lọc theo giá thuê"
                                                           className="absolute left-0 z-30 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-900/10 ui-switch-enter">
                                    <div className="flex items-start justify-between gap-3">
                                        <div><p className="text-sm font-semibold text-slate-900">Khoảng giá thuê mỗi
                                            tháng</p><p className="mt-1 text-xs text-slate-500">Kéo hai đầu để chọn
                                            khoảng giá.</p></div>
                                        <button type="button" aria-label="Đóng bộ lọc giá"
                                                onClick={() => setIsPriceFilterOpen(false)}
                                                className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                            <span className="material-symbols-outlined" aria-hidden="true">close</span>
                                        </button>
                                    </div>
                                    <p className="mt-4 text-sm font-semibold text-blue-700">{premisesLoading ? "Đang tải…" : `${formatPrice(selectedMinPrice)} – ${formatPrice(selectedMaxPrice)}`}</p>
                                    <div
                                        className={`relative mt-2 flex h-11 items-center px-2 ${premisesLoading || allPremises.length === 0 ? "opacity-50" : ""}`}>
                                        <div className="absolute left-2 right-2 h-1.5 rounded-full bg-slate-200">
                                            <div className="absolute inset-y-0 rounded-full bg-blue-600" style={{
                                                left: `${selectedMinPricePercent}%`,
                                                right: `${100 - selectedMaxPricePercent}%`
                                            }}/>
                                        </div>
                                        <input type="range" min={priceBounds.min} max={priceBounds.max}
                                               step={PRICE_STEP}
                                               value={selectedMinPrice} aria-label="Giá tối thiểu"
                                               aria-valuetext={`${formatPrice(selectedMinPrice)} mỗi tháng`}
                                               disabled={premisesLoading || allPremises.length === 0}
                                               onPointerDown={() => setActivePriceThumb("min")}
                                               onFocus={() => setActivePriceThumb("min")} onChange={(event) => {
                                            const value = Math.min(Number(event.target.value), selectedMaxPrice)
                                            setPriceRange([value, selectedMaxPrice])
                                            setPage(1)
                                        }}
                                               className="dual-area-range absolute inset-x-0 top-1/2 z-20 w-full -translate-y-1/2"
                                               style={{zIndex: activePriceThumb === "min" ? 30 : 20}}/>
                                        <input type="range" min={priceBounds.min} max={priceBounds.max}
                                               step={PRICE_STEP}
                                               value={selectedMaxPrice} aria-label="Giá tối đa"
                                               aria-valuetext={`${formatPrice(selectedMaxPrice)} mỗi tháng`}
                                               disabled={premisesLoading || allPremises.length === 0}
                                               onPointerDown={() => setActivePriceThumb("max")}
                                               onFocus={() => setActivePriceThumb("max")} onChange={(event) => {
                                            const value = Math.max(Number(event.target.value), selectedMinPrice)
                                            setPriceRange([selectedMinPrice, value])
                                            setPage(1)
                                        }}
                                               className="dual-area-range absolute inset-x-0 top-1/2 z-20 w-full -translate-y-1/2"
                                               style={{zIndex: activePriceThumb === "max" ? 30 : 20}}/>
                                    </div>
                                    <div className="mt-3 flex items-center justify-between">
                                        <button type="button" onClick={() => {
                                            setPriceRange(null);
                                            setPage(1)
                                        }}
                                                className="text-xs font-semibold text-slate-500 transition hover:text-slate-900">Đặt
                                            lại
                                        </button>
                                        <button type="button" onClick={() => setIsPriceFilterOpen(false)}
                                                className="rounded-lg bg-[#111b2e] px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800">Áp
                                            dụng
                                        </button>
                                    </div>
                                </div>}
                            </div>
                            <div ref={areaFilterRef} className="relative">
                                <button type="button" aria-expanded={isAreaFilterOpen} aria-haspopup="dialog"
                                        onClick={() => setIsAreaFilterOpen((open) => !open)}
                                        className={`inline-flex h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20 ${areaRange ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"}`}>
                                    <span className="material-symbols-outlined text-[20px]"
                                          aria-hidden="true">tune</span>
                                    Diện tích
                                    {areaRange && <span
                                        className="rounded-full bg-blue-100 px-2 py-0.5 text-xs">{selectedMinArea}–{selectedMaxArea} m²</span>}
                                    <span className="material-symbols-outlined text-base"
                                          aria-hidden="true">{isAreaFilterOpen ? "keyboard_arrow_up" : "keyboard_arrow_down"}</span>
                                </button>
                                {isAreaFilterOpen && <div role="dialog" aria-label="Lọc theo diện tích"
                                                          className="absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-900/10 ui-switch-enter">
                                    <div className="flex items-start justify-between gap-3">
                                        <div><p className="text-sm font-semibold text-slate-900">Khoảng diện tích</p><p
                                            className="mt-1 text-xs text-slate-500">Kéo hai đầu để chọn khoảng phù
                                            hợp.</p></div>
                                        <button type="button" aria-label="Đóng bộ lọc diện tích"
                                                onClick={() => setIsAreaFilterOpen(false)}
                                                className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                            <span className="material-symbols-outlined" aria-hidden="true">close</span>
                                        </button>
                                    </div>
                                    <p className="mt-4 text-sm font-semibold text-blue-700">{premisesLoading ? "Đang tải..." : `${selectedMinArea}–${selectedMaxArea} m²`}</p>
                                    <div
                                        className={`relative mt-2 flex h-11 items-center px-2 ${premisesLoading || allPremises.length === 0 ? "opacity-50" : ""}`}>
                                        <div className="absolute left-2 right-2 h-1.5 rounded-full bg-slate-200">
                                            <div className="absolute inset-y-0 rounded-full bg-blue-600" style={{
                                                left: `${selectedMinPercent}%`,
                                                right: `${100 - selectedMaxPercent}%`
                                            }}/>
                                        </div>
                                        <input type="range" min={areaBounds.min} max={areaBounds.max} step="0.1"
                                               value={selectedMinArea} aria-label="Diện tích tối thiểu"
                                               aria-valuetext={`${selectedMinArea} mét vuông`}
                                               disabled={premisesLoading || allPremises.length === 0}
                                               onPointerDown={() => setActiveAreaThumb("min")}
                                               onFocus={() => setActiveAreaThumb("min")} onChange={(event) => {
                                            const value = Math.min(Number(event.target.value), selectedMaxArea);
                                            setAreaRange([value, selectedMaxArea]);
                                            setPage(1)
                                        }}
                                               className="dual-area-range absolute inset-x-0 top-1/2 z-20 w-full -translate-y-1/2"
                                               style={{zIndex: activeAreaThumb === "min" ? 30 : 20}}/>
                                        <input type="range" min={areaBounds.min} max={areaBounds.max} step="0.1"
                                               value={selectedMaxArea} aria-label="Diện tích tối đa"
                                               aria-valuetext={`${selectedMaxArea} mét vuông`}
                                               disabled={premisesLoading || allPremises.length === 0}
                                               onPointerDown={() => setActiveAreaThumb("max")}
                                               onFocus={() => setActiveAreaThumb("max")} onChange={(event) => {
                                            const value = Math.max(Number(event.target.value), selectedMinArea);
                                            setAreaRange([selectedMinArea, value]);
                                            setPage(1)
                                        }}
                                               className="dual-area-range absolute inset-x-0 top-1/2 z-20 w-full -translate-y-1/2"
                                               style={{zIndex: activeAreaThumb === "max" ? 30 : 20}}/>
                                    </div>
                                    <div className="mt-3 flex items-center justify-between">
                                        <button type="button" onClick={() => {
                                            setAreaRange(null);
                                            setPage(1)
                                        }}
                                                className="text-xs font-semibold text-slate-500 transition hover:text-slate-900">Đặt
                                            lại
                                        </button>
                                        <button type="button" onClick={() => setIsAreaFilterOpen(false)}
                                                className="rounded-lg bg-[#111b2e] px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800">Áp
                                            dụng
                                        </button>
                                    </div>
                                </div>}
                            </div>
                        </div>
                    </div>

                    {premisesLoading ? (
                        <p className="mt-8 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Đang
                            tải danh sách mặt bằng...</p>
                    ) : premisesError ? (
                        <div role="alert"
                             className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
                            <p>Không thể tải dữ liệu mặt bằng từ máy chủ: {premisesError}</p>
                            <button type="button" className="mt-3 font-semibold underline"
                                    onClick={() => window.location.reload()}>Thử tải lại
                            </button>
                        </div>
                    ) : visiblePremises.length ? (
                        <div key={`${statusTab}-${currentPage}`}
                             className="ui-switch-enter mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                            {pagedPremises.map((premise) => {
                                const media = premise.media
                                const canRequestConsultation = premise.status === "available"
                                return (
                                    <button
                                        type="button"
                                        key={premise.id}
                                        onClick={() => openPremise(premise)}
                                        className={`group flex w-full flex-col overflow-hidden rounded-3xl border border-slate-200 ${premiseStatusSurface[premise.status]} text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-2xl hover:shadow-slate-900/10 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/25`}
                                    >
                                        <div
                                            className="relative aspect-16/9 w-full shrink-0 overflow-hidden bg-slate-100">
                                            {media[0] ? (
                                                <img
                                                    src={media[0].url}
                                                    alt={`Mặt bằng ${premise.name}`}
                                                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                                                />
                                            ) : (
                                                <div
                                                    className="flex h-full items-center justify-center text-sm text-slate-400">
                                                    Chưa có hình ảnh
                                                </div>
                                            )}
                                            <span className="absolute left-4 top-4">
                                                <PremiseStatusBadge status={premise.status}/>
                                            </span>
                                            {media.length > 1 && <span
                                                className="absolute bottom-3 right-3 rounded-full bg-slate-950/65 px-2.5 py-1 text-xs text-white">{media.length} ảnh</span>}
                                        </div>
                                        <div className="flex flex-1 flex-col p-4">
                                            <div className="min-h-16">
                                                <h3 className="text-lg font-semibold leading-6 text-slate-950">
                                                    Mặt bằng {premise.name}
                                                </h3>
                                                <p className="mt-1 min-h-9 text-xs leading-5 text-slate-500">{premise.location}</p>
                                            </div>
                                            <div
                                                className="mt-3 flex min-h-16 gap-4 border-y border-slate-100 py-3 text-sm">
                                                <div><p className="text-xs text-slate-400">Diện tích</p><p
                                                    className="mt-1 font-semibold text-slate-800">{formatArea(premise.area)}</p>
                                                    <p className="mt-1 text-xs font-semibold text-blue-700">Từ {Number(premise.basePrice).toLocaleString("vi-VN")} ₫/tháng</p>
                                                </div>
                                                <div><p className="text-xs text-slate-400">Vị trí</p><p
                                                    className="mt-1 font-semibold text-slate-800">Tầng {premise.floor} ·
                                                    Vị trí {premise.position}</p></div>
                                            </div>
                                            <p className="mt-3 line-clamp-2 min-h-10 text-xs leading-5 text-slate-600">{premise.description}</p>
                                            <span
                                                className={`mt-auto flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold transition duration-200 ${
                                                    canRequestConsultation ? "bg-linear-to-r from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/20 group-hover:shadow-md group-hover:shadow-blue-600/25" : "bg-white text-slate-700 ring-1 ring-slate-200 group-hover:bg-slate-50"
                                                }`}>
                                                {canRequestConsultation ? "Xem chi tiết và liên hệ" : "Xem chi tiết mặt bằng"}
                                                <span
                                                    className="material-symbols-outlined text-base transition-transform duration-200 group-hover:translate-x-0.5"
                                                    aria-hidden="true">
                                                    open_in_new
                                                </span>
                                            </span>
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    ) : (
                        <div
                            className="mt-9 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">Không
                            tìm thấy mặt bằng phù hợp.</div>
                    )}
                    {pageCount > 1 && <div className="mt-8 flex justify-center">
                        <nav className="inline-flex items-center gap-2 rounded-xl bg-slate-50 p-1"
                             aria-label="Phân trang mặt bằng">
                            <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1}
                                    aria-label="Trang trước"
                                    className="grid size-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35">
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
                            </button>
                            <span className="flex min-w-16 items-center justify-center gap-1 text-sm text-slate-500"
                                  aria-live="polite">
                                {isEditingPage ? <input type="number" min={1} max={pageCount} step={1} autoFocus
                                                        aria-label="Chuyển đến trang" value={pageInput}
                                                        onChange={(event) => setPageInput(event.target.value)}
                                                        onBlur={commitPageInput} onKeyDown={(event) => {
                                        if (event.key === "Enter") commitPageInput()
                                        if (event.key === "Escape") {
                                            setPageInput(String(currentPage));
                                            setIsEditingPage(false)
                                        }
                                    }}
                                                        className="w-12 rounded-lg border border-blue-300 px-1 py-1 text-center font-semibold text-blue-700 outline-none focus:ring-2 focus:ring-blue-200"/> :
                                    <button type="button"
                                            aria-label={`Trang hiện tại ${currentPage}, bấm để nhập số trang`}
                                            onClick={() => {
                                                setPageInput(String(currentPage));
                                                setIsEditingPage(true)
                                            }}
                                            className="rounded-lg px-2 py-1 font-semibold text-blue-700 transition hover:bg-blue-50">{currentPage}</button>}
                                <span>/</span>{pageCount}
                            </span>
                            <button type="button" onClick={() => setPage(currentPage + 1)}
                                    disabled={currentPage === pageCount} aria-label="Trang sau"
                                    className="grid size-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35">
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                            </button>
                        </nav>
                    </div>}
                    <p className="mt-5 text-xs text-slate-400">Tình trạng và thông tin thuê có thể thay đổi. Vui lòng
                        liên hệ ban quản lý để xác nhận.</p>
                </section>


            </main>

            <footer ref={footerRef} id="contact"
                    className={`relative isolate scroll-mt-24 overflow-hidden bg-[#0b1220] text-white scroll-reveal ${revealed.contact ? "is-visible" : ""}`}>
                <div
                    className="pointer-events-none absolute -right-40 -top-40 -z-10 size-96 rounded-full bg-blue-500/10 blur-3xl"/>
                <div className="mx-auto max-w-7xl px-5 py-16 sm:py-20 lg:px-8 lg:py-24">
                    <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
                        <div>
                            <p className="inline-flex items-center gap-2 rounded-full border border-blue-300/15 bg-blue-300/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-blue-200">
                                <span className="material-symbols-outlined text-base"
                                      aria-hidden="true">support_agent</span>Liên hệ</p>
                            <h2 className="mt-5 max-w-lg text-3xl font-semibold tracking-tight sm:text-4xl">Cùng tìm mặt
                                bằng cho kế hoạch của bạn.</h2>
                            <p className="mt-4 max-w-lg text-sm leading-7 text-slate-300">Gửi nhu cầu cho ban quản lý
                                hoặc liên hệ trực tiếp để được tư vấn và sắp xếp lịch tham quan.</p>
                            <div className="mt-8 space-y-3 text-sm">
                                {contactPhone && zaloContactUrl &&
                                    <a className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                                       href={zaloContactUrl} target="_blank" rel="noreferrer"><span
                                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10"><span
                                        className="material-symbols-outlined"
                                        aria-hidden="true">chat</span></span><span
                                        className="flex-1">Zalo: {contactPhone}</span><span
                                        className="material-symbols-outlined text-base text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-white"
                                        aria-hidden="true">open_in_new</span></a>}
                                {contactEmail ?
                                    <a className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                                       href={`https://mail.google.com/mail/?view=cm&fs=1&to=${contactEmail}`}
                                       target="_blank"><span
                                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10"><span
                                        className="material-symbols-outlined"
                                        aria-hidden="true">mail</span></span><span
                                        className="flex-1">{contactEmail}</span><span
                                        className="material-symbols-outlined text-base text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-white"
                                        aria-hidden="true">open_in_new</span></a> :
                                    <p className="text-xs text-slate-400">Chưa có email liên hệ trong dữ liệu.</p>}
                                {ownerContact?.contactInfoAddress &&
                                    <a className="group -mx-2 flex items-start gap-3 rounded-xl px-2 py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                                       href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(ownerContact.contactInfoAddress)}`}
                                       target="_blank" rel="noreferrer"><span
                                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10"><span
                                        className="material-symbols-outlined"
                                        aria-hidden="true">location_on</span></span><span
                                        className="flex-1 pt-2">{ownerContact.contactInfoAddress}</span><span
                                        className="material-symbols-outlined mt-2 text-base text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-white"
                                        aria-hidden="true">open_in_new</span></a>}
                                {ownerContact?.contactSocialLink &&
                                    <a className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                                       href={ownerContact.contactSocialLink} target="_blank" rel="noreferrer"><span
                                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10"><span
                                        className="material-symbols-outlined"
                                        aria-hidden="true">share</span></span><span
                                        className="flex-1">Mạng xã hội</span><span
                                        className="material-symbols-outlined text-base text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-white"
                                        aria-hidden="true">open_in_new</span></a>}
                            </div>
                        </div>
                        <ProcessingForm processing={contactSending} onSubmit={sendInquiry}
                                        className="min-w-0 space-y-5 rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl shadow-black/20 sm:p-8">
                            <div>
                                <h3 className="text-xl font-semibold">Gửi yêu cầu tư vấn</h3>
                                <p className="mt-2 text-sm text-slate-500">Thông tin sẽ được gửi trực tiếp đến ban quản
                                    lý.</p>
                            </div>
                            {!session ? <div
                                    className="flex flex-col gap-3 rounded-2xl my-2 border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex items-start gap-3 text-sm text-blue-950">
                                        <span className="material-symbols-outlined mt-0.5 text-blue-600"
                                              aria-hidden="true">lock</span>
                                        <p><strong className="font-semibold">Cần đăng nhập để gửi yêu
                                            cầu.</strong><br/><span className="text-blue-800">Đăng nhập tài khoản khách hàng để điền và gửi form này.</span>
                                        </p>
                                    </div>
                                    <button type="button" onClick={() => {
                                        setContactError(null);
                                        onCustomerLogin()
                                    }}
                                            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20">
                                        Đăng nhập <span className="material-symbols-outlined text-base"
                                                        aria-hidden="true">arrow_forward</span>
                                    </button>
                                </div> :
                                <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                                    <span className="material-symbols-outlined text-base"
                                          aria-hidden="true">verified_user</span>
                                    Đang gửi yêu cầu với tài khoản <strong
                                    className="font-semibold">{session.email}</strong>
                                </p>}
                            <fieldset disabled={!session || contactSending}
                                      className="grid gap-4 disabled:opacity-55 sm:grid-cols-2">
                                <label className="block"><span
                                    className="mb-1.5 block text-xs font-medium text-slate-600">Họ tên</span><input
                                    required value={contactName}
                                    onChange={(event) => setContactName(event.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                                    placeholder="Tên của bạn"/></label>
                                <label className="block"><span
                                    className="mb-1.5 block text-xs font-medium text-slate-600">Số điện thoại</span><input
                                    required type="tel" inputMode="numeric" maxLength={10}
                                    pattern={VIETNAMESE_PHONE_NUMBER_PATTERN}
                                    title="Nhập số điện thoại Việt Nam hợp lệ gồm 10 chữ số, ví dụ 0912345678."
                                    value={contactPhoneNumber}
                                    onChange={(event) => setContactPhoneNumber(event.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                                    placeholder="0912345678"/>
                                    {contactPhoneNumber && !isVietnamesePhoneNumberValid(contactPhoneNumber) &&
                                        <span
                                            className="mt-1 block text-xs text-rose-600">{VIETNAMESE_PHONE_NUMBER_ERROR}</span>}
                                </label>
                                <label className="block sm:col-span-2"><span
                                    className="mb-1.5 block text-xs font-medium text-slate-600">Mặt bằng quan tâm</span><select
                                    value={contactPremiseId}
                                    onChange={(event) => setContactPremiseId(event.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10">
                                    <option value="">Chưa chọn</option>
                                    {availablePremises.map((premise) => <option key={premise.id}
                                                                                value={premise.id}>{premise.name} · {formatArea(premise.area)} ·
                                        Tầng {premise.floor}</option>)}</select></label>
                                <label className="block sm:col-span-2"><span
                                    className="mb-1.5 block text-xs font-medium text-slate-600">Nội dung cần tư vấn</span><textarea
                                    rows={3} value={contactMessage}
                                    onChange={(event) => setContactMessage(event.target.value)}
                                    className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                                    placeholder="Thời gian muốn tham quan, mô hình kinh doanh..."/></label>
                            </fieldset>
                            {contactError && <p role="alert"
                                                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800">{contactError}</p>}
                            {contactSuccess && <p role="status"
                                                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">{contactSuccess}</p>}
                            <button type="submit" disabled={!session || contactSending}
                                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition duration-200 hover:from-blue-500 hover:to-indigo-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-45">
                                {contactSending ? "Đang gửi yêu cầu..." : <>Gửi yêu cầu tư vấn <span
                                    className="material-symbols-outlined text-base"
                                    aria-hidden="true">arrow_forward</span></>}
                            </button>
                        </ProcessingForm>
                    </div>
                    <div
                        className="mt-14 flex flex-col gap-4 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
                        <span>© {new Date().getFullYear()} ManagerSpace · Thông tin mặt bằng</span>
                        <a href="/manager/" onClick={(event) => {
                            event.preventDefault();
                            if (!managerNavigationDisabled) onManager()
                        }}
                           aria-disabled={managerNavigationDisabled}
                           tabIndex={managerNavigationDisabled ? -1 : undefined}
                           className={`inline-flex items-center gap-2 font-medium text-slate-300 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 ${managerNavigationDisabled ? "cursor-not-allowed opacity-50" : "hover:text-white"}`}><span>Dành cho ban quản lý</span><span
                            className="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span></a>
                    </div>
                </div>
            </footer>

            {selectedPremise && (
                <Modal
                    title={`Thông tin mặt bằng: ${selectedPremise.name}`}
                    onClose={closePremise}
                    isClosing={isPremiseClosing}
                    wide
                    panelClassName={premiseStatusSurface[selectedPremise.status]}
                >
                    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(17rem,0.9fr)]">
                        <div className="min-w-0">
                            <div className="relative overflow-hidden rounded-xl bg-slate-900">
                                <div className="absolute left-3 top-3 z-10">
                                    <PremiseStatusBadge status={selectedPremise.status}/>
                                </div>
                                {selectedPremiseMedia[activeMediaIndex] ? (
                                    <img
                                        src={selectedPremiseMedia[activeMediaIndex].url}
                                        alt={`Mặt bằng ${selectedPremise.name} - ảnh ${activeMediaIndex + 1}`}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => setIsImageFullscreen(true)}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter" || event.key === " ") {
                                                event.preventDefault()
                                                setIsImageFullscreen(true)
                                            }
                                        }}
                                        className="h-48 w-full cursor-zoom-in object-contain"
                                    />
                                ) : (
                                    <div className="flex h-48 items-center justify-center text-sm text-slate-400">Chưa
                                        có hình ảnh</div>
                                )}
                                {selectedPremiseMedia.length > 1 && (
                                    <>
                                        <button
                                            type="button"
                                            aria-label="Ảnh trước"
                                            onClick={() => setActiveMediaIndex((index) => (index - 1 + selectedPremiseMedia.length) % selectedPremiseMedia.length)}
                                            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-slate-950/65 text-white shadow-lg backdrop-blur-md transition duration-200 hover:scale-105 hover:bg-slate-950 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300/30"
                                        >
                                            <span className="material-symbols-outlined"
                                                  aria-hidden="true">chevron_left</span>
                                        </button>
                                        <button
                                            type="button"
                                            aria-label="Ảnh tiếp theo"
                                            onClick={() => setActiveMediaIndex((index) => (index + 1) % selectedPremiseMedia.length)}
                                            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-slate-950/65 text-white shadow-lg backdrop-blur-md transition duration-200 hover:scale-105 hover:bg-slate-950 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300/30"
                                        >
                                            <span className="material-symbols-outlined"
                                                  aria-hidden="true">chevron_right</span>
                                        </button>
                                        <span
                                            className="absolute bottom-3 right-3 rounded-full bg-slate-950/70 px-2.5 py-1 text-xs font-semibold text-white">
                                            {activeMediaIndex + 1} / {selectedPremiseMedia.length}
                                        </span>
                                    </>
                                )}
                            </div>
                            {selectedPremiseMedia.length > 1 && (
                                <div className="mt-3 flex justify-center gap-1.5">
                                    {selectedPremiseMedia.map((media, index) => (
                                        <button
                                            key={media.id}
                                            type="button"
                                            onClick={() => setActiveMediaIndex(index)}
                                            aria-label={`Xem ảnh ${index + 1}`}
                                            aria-current={index === activeMediaIndex ? "true" : undefined}
                                            className="grid h-8 w-8 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                        ><span
                                            className={`h-1.5 rounded-full transition-all ${index === activeMediaIndex ? "w-6 bg-blue-600" : "w-1.5 bg-slate-300 hover:bg-slate-400"}`}/>
                                        </button>
                                    ))}
                                </div>
                            )}
                            <div className="mt-4">
                                <h3 className="text-lg font-semibold text-slate-900">Mặt
                                    bằng {selectedPremise.name}</h3>
                                <p className="mt-1 text-sm text-slate-500">{selectedPremise.location}</p>
                            </div>
                            <div className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-200 py-4 text-sm">
                                <div>
                                    <p className="text-xs text-slate-400">Diện tích</p>
                                    <p className="mt-1 font-semibold text-slate-800">{formatArea(selectedPremise.area)}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-slate-400">Vị trí</p>
                                    <p className="mt-1 font-semibold text-slate-800">Tầng {selectedPremise.floor} · Vị
                                        trí {selectedPremise.position}</p>
                                </div>
                            </div>
                        </div>
                        <div className="min-w-0 rounded-xl bg-white/65 p-5">
                            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Mô tả</p>
                            <p className="mt-3 text-sm leading-6 text-slate-600">{selectedPremise.description}</p>
                            {(selectedPremise.openingHours || selectedPremise.floorArea || selectedPremise.leasableArea || selectedPremise.storeCount || selectedPremise.parkingCapacity) && (
                                <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 text-sm">
                                    {selectedPremise.openingHours &&
                                        <div><p className="text-xs text-slate-400">Giờ hoạt động</p><p
                                            className="mt-1 text-slate-700">{selectedPremise.openingHours}</p></div>}
                                    {selectedPremise.floorArea &&
                                        <div><p className="text-xs text-slate-400">Diện tích mặt sàn</p><p
                                            className="mt-1 text-slate-700">{selectedPremise.floorArea}</p></div>}
                                    {selectedPremise.leasableArea &&
                                        <div><p className="text-xs text-slate-400">Diện tích cho thuê</p><p
                                            className="mt-1 text-slate-700">{selectedPremise.leasableArea}</p></div>}
                                    {selectedPremise.storeCount &&
                                        <div><p className="text-xs text-slate-400">Cửa hàng</p><p
                                            className="mt-1 text-slate-700">{selectedPremise.storeCount}</p></div>}
                                    {selectedPremise.parkingCapacity &&
                                        <div><p className="text-xs text-slate-400">Bãi đỗ xe</p><p
                                            className="mt-1 text-slate-700">{selectedPremise.parkingCapacity}</p></div>}
                                </div>
                            )}
                            {(contactPhone || contactEmail) && (
                                <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-sm">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Liên hệ
                                        ban quản lý</p>
                                    {contactPhone && zaloContactUrl &&
                                        <a href={zaloContactUrl} target="_blank" rel="noreferrer"
                                           className="group flex items-center gap-2 rounded-lg py-1 text-slate-700 transition hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><span
                                            className="material-symbols-outlined text-base"
                                            aria-hidden="true">chat</span>Zalo · {contactPhone}<span
                                            className="material-symbols-outlined text-sm opacity-60 transition group-hover:translate-x-0.5"
                                            aria-hidden="true">open_in_new</span></a>}
                                    {contactEmail && <a href={`mailto:${contactEmail}`}
                                                        className="group flex items-center gap-2 rounded-lg py-1 text-slate-700 transition hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><span
                                        className="material-symbols-outlined text-base"
                                        aria-hidden="true">mail</span>{contactEmail}<span
                                        className="material-symbols-outlined text-sm opacity-60 transition group-hover:translate-x-0.5"
                                        aria-hidden="true">arrow_forward</span></a>}
                                </div>
                            )}
                        </div>
                        <PremiseLocationMap location={selectedPremise.location} name={selectedPremise.name}/>
                        {selectedPremise.status === "available" ?
                            <div className="rounded-xl border border-emerald-200 bg-emerald-100/70 p-4 lg:col-span-2">
                                <p className="text-sm leading-6 text-slate-700">Mặt bằng đang còn trống và có thể tiếp
                                    nhận yêu cầu tư vấn.</p>
                                <button type="button" onClick={requestPremiseConsultation}
                                        disabled={isCheckingPremiseStatus}
                                        className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-900/15 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/25 disabled:cursor-wait disabled:opacity-60">
                                    {isCheckingPremiseStatus ? "Đang kiểm tra trạng thái..." : "Yêu cầu tư vấn"} <span
                                    className="material-symbols-outlined text-base"
                                    aria-hidden="true">arrow_forward</span>
                                </button>
                            </div> : <div className="rounded-2xl border border-slate-100 bg-slate-50 p-6 lg:col-span-2">
                                <h3 className="text-lg font-semibold text-slate-900">Mặt bằng hiện không nhận tư
                                    vấn</h3>
                                <p className="mt-2 text-sm leading-6 text-slate-600">
                                    Mặt bằng này hiện đang ở trạng
                                    thái <strong>{PREMISE_STATUS_LABELS[selectedPremise.status]}</strong>.
                                    Bạn có thể xem thông tin chi tiết, nhưng chưa thể gửi yêu cầu liên hệ cho mặt bằng
                                    này.
                                </p>
                                <div className="flex justify-end">
                                    <button type="button" onClick={closePremise}
                                            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20">
                                        Đóng
                                    </button>
                                </div>
                            </div>}
                    </div>
                </Modal>
            )}
            {isImageFullscreen && selectedPremise && selectedPremiseMedia[activeMediaIndex] && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Ảnh ${activeMediaIndex + 1} của mặt bằng ${selectedPremise.name}`}
                    className="fixed inset-0 z-60 flex items-center justify-center bg-black/95 p-4"
                    onClick={() => setIsImageFullscreen(false)}
                >
                    <button
                        type="button"
                        aria-label="Đóng ảnh toàn màn hình"
                        onClick={() => setIsImageFullscreen(false)}
                        className="absolute right-5 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-2xl leading-none text-white shadow-lg backdrop-blur-md transition hover:rotate-90 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/25"
                    >
                        &times;
                    </button>
                    <img
                        src={selectedPremiseMedia[activeMediaIndex].url}
                        alt={`Mặt bằng ${selectedPremise.name} - ảnh ${activeMediaIndex + 1}`}
                        className="max-h-[calc(100vh-3rem)] max-w-[calc(100vw-3rem)] object-contain"
                        onClick={(event) => event.stopPropagation()}
                    />
                    {selectedPremiseMedia.length > 1 && (
                        <>
                            <button
                                type="button"
                                aria-label="Ảnh trước"
                                onClick={(event) => {
                                    event.stopPropagation()
                                    setActiveMediaIndex((index) => (index - 1 + selectedPremiseMedia.length) % selectedPremiseMedia.length)
                                }}
                                className="absolute left-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/25"
                            >
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
                            </button>
                            <button
                                type="button"
                                aria-label="Ảnh tiếp theo"
                                onClick={(event) => {
                                    event.stopPropagation()
                                    setActiveMediaIndex((index) => (index + 1) % selectedPremiseMedia.length)
                                }}
                                className="absolute right-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/25"
                            >
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                            </button>
                            <span
                                className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-sm text-white">
                                {activeMediaIndex + 1} / {selectedPremiseMedia.length}
                            </span>
                        </>
                    )}
                </div>
            )}
            {isAccountOpen && session && <MyAccountDialog session={session} onClose={() => setIsAccountOpen(false)}
                                                          onAvatarChanged={setAccountAvatarUrl}
                                                          onPasswordChanged={onPasswordChanged}/>}
        </div>
    )
}
