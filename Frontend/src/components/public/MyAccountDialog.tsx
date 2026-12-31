import {type SubmitEvent, useEffect, useState} from "react"
import {compressImageToDataUrl} from "@/utils/compressImage"
import {usePopupTransition} from "../modules/shared"
import {identityApi} from "@/api/identity"
import type {UserSession} from "@/types/session"
import type {UserProfileModel} from "@/types/identity"
import {
    isVietnamesePhoneNumberValid,
    VIETNAMESE_PHONE_NUMBER_ERROR,
    VIETNAMESE_PHONE_NUMBER_PATTERN
} from "@/utils/phoneValidation"
import {contractApi} from "@/api/contracts"
import {loadCursorPages} from "@/utils/pagination"
import type {ContractModel} from "@/types/contracts"
import {recordStatuses, statuses} from "@/types/contracts"

const contractStatusCardColors: Record<(typeof statuses)[number], string> = {
    PendingApproval: "border-amber-200 bg-amber-50 text-amber-700",
    PendingSignature: "border-blue-200 bg-blue-50 text-blue-700",
    Signed: "border-emerald-200 bg-emerald-50 text-emerald-700",
    Canceled: "border-rose-200 bg-rose-50 text-rose-700",
    Expired: "border-red-200 bg-red-50 text-red-700",
    Terminated: "border-slate-200 bg-slate-100 text-slate-700",
}

export function MyAccountDialog({session, onClose, onPasswordChanged, onAvatarChanged}: {
    session: UserSession;
    onClose: () => void;
    onPasswordChanged: () => void;
    onAvatarChanged?: (url: string | null) => void
}) {
    const [profile, setProfile] = useState<UserProfileModel | null>(null)
    const [loading, setLoading] = useState(true)
    const [editing, setEditing] = useState(false)
    const [identityCode, setIdentityCode] = useState("")
    const [draft, setDraft] = useState({
        first: "",
        last: "",
        phone: "",
        address: "",
        gender: "Unspecified" as NonNullable<UserProfileModel["userProfileGender"]>
    })
    const [oldPassword, setOldPassword] = useState("")
    const [newPassword, setNewPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [isChangingPassword, setIsChangingPassword] = useState(false)
    const [error, setError] = useState("")
    const [notice, setNotice] = useState("")
    const [saving, setSaving] = useState(false)
    const [avatarFile, setAvatarFile] = useState<File | null>(null)
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
    const [contracts, setContracts] = useState<ContractModel[]>([])
    const [contractsError, setContractsError] = useState("")
    const [contractsLoading, setContractsLoading] = useState(true)
    const {isClosing, close} = usePopupTransition(onClose)

    useEffect(() => {
        if (!avatarFile) {
            setAvatarPreview(null);
            return
        }
        const preview = URL.createObjectURL(avatarFile)
        setAvatarPreview(preview)
        return () => URL.revokeObjectURL(preview)
    }, [avatarFile])

    useEffect(() => {
        let active = true
        void identityApi.getProfileByAccountId(session.accountId).then((value) => {
            if (active) setProfile(value)
        }).catch((cause) => {
            if (active && !/profile was not found/i.test(cause instanceof Error ? cause.message : "")) setError(cause instanceof Error ? cause.message : "Không tải được hồ sơ.")
        }).finally(() => {
            if (active) setLoading(false)
        })
        return () => {
            active = false
        }
    }, [session.accountId])

    useEffect(() => {
        const controller = new AbortController()
        void loadCursorPages((cursor, signal) => contractApi.contracts(cursor, signal), controller.signal)
            .then((items) => setContracts(items.filter((contract) => contract.contractAccountId.toLowerCase() === session.accountId.toLowerCase())))
            .catch((cause) => { if (!controller.signal.aborted) setContractsError(cause instanceof Error ? cause.message : "Không tải được hợp đồng.") })
            .finally(() => { if (!controller.signal.aborted) setContractsLoading(false) })
        return () => controller.abort()
    }, [session.accountId])

    const startEdit = () => {
        if (!profile) return
        setDraft({
            first: profile.userProfileFirstName ?? "",
            last: profile.userProfileLastName ?? "",
            phone: profile.userProfilePhoneNumber ?? "",
            address: profile.userProfileAddress ?? "",
            gender: profile.userProfileGender ?? "Unspecified"
        })
        setAvatarFile(null)
        setEditing(true)
    }
    const saveProfile = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!profile) return
        if (draft.phone.trim() && !isVietnamesePhoneNumberValid(draft.phone)) {
            setError(VIETNAMESE_PHONE_NUMBER_ERROR)
            return
        }
        setSaving(true);
        setError("");
        setNotice("")
        try {
            const avatarUrl = avatarFile ? await compressImageToDataUrl(avatarFile, "avatar") : profile.userProfileAvatarUrl
            const updated = await identityApi.updateProfile({
                ...profile,
                userProfileAvatarUrl: avatarUrl,
                userProfileFirstName: draft.first.trim() || null,
                userProfileLastName: draft.last.trim() || null,
                userProfilePhoneNumber: draft.phone.trim() || null,
                userProfileAddress: draft.address.trim() || null,
                userProfileGender: draft.gender
            })
            setProfile(updated);
            onAvatarChanged?.(updated.userProfileAvatarUrl);
            setEditing(false);
            setNotice("Đã cập nhật hồ sơ.")
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không cập nhật được hồ sơ.")
        } finally {
            setSaving(false)
        }
    }
    const createProfile = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSaving(true);
        setError("")
        try {
            const created = await identityApi.createProfile(session.accountId, identityCode);
            setProfile(created);
            onAvatarChanged?.(created.userProfileAvatarUrl);
            setNotice("Đã tạo hồ sơ.");
            setIdentityCode("")
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không tạo được hồ sơ.")
        } finally {
            setSaving(false)
        }
    }
    const changePassword = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError("");
        setNotice("")
        if (newPassword !== confirmPassword) {
            setError("Mật khẩu mới và xác nhận không khớp.");
            return
        }
        if (session.hasPassword && !oldPassword.trim()) {
            setError("Vui lòng nhập mật khẩu hiện tại.");
            return
        }
        setSaving(true)
        try {
            await identityApi.changePassword(session.email, oldPassword || null, newPassword);
            setOldPassword("");
            setNewPassword("");
            setConfirmPassword("");
            setIsChangingPassword(false);
            onPasswordChanged();
            setNotice("Đã cập nhật mật khẩu.")
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không cập nhật được mật khẩu.")
        } finally {
            setSaving(false)
        }
    }

    return <div onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
    }}
                className={`fixed inset-0 z-[100] grid place-items-center bg-slate-950/50 p-4 ${isClosing ? "popup-backdrop-exit" : "popup-backdrop-enter"}`}>
        <section role="dialog" aria-modal="true" aria-labelledby="my-account-title"
                 className={`max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7 ${isClosing ? "popup-panel-exit" : "popup-panel-enter"}`}>
            <header className="mb-5 flex items-center justify-between">
                <div><h2 id="my-account-title" className="text-xl font-semibold text-slate-900">Tài khoản của tôi</h2><p
                    className="mt-1 text-sm text-slate-500">{session.email}</p></div>
                <button type="button" onClick={close} aria-label="Đóng"
                        className="grid h-9 w-9 place-items-center rounded-full hover:bg-slate-100"><span className="material-symbols-outlined" aria-hidden="true">close</span>
                </button>
            </header>
            {error &&
                <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{notice &&
            <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
            <div className="grid gap-4 md:grid-cols-2">
                <section className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Hồ sơ cá
                        nhân</h3>{profile && !editing &&
                        <button onClick={startEdit} className="text-sm font-semibold text-teal-700">Chỉnh sửa</button>}
                    </div>
                    {loading ? <p className="text-sm text-slate-500">Đang tải...</p> : profile ? editing ?
                            <form onSubmit={saveProfile} className="space-y-3">
                                <div className="mb-4 flex items-center gap-4"><img
                                    src={avatarPreview || profile.userProfileAvatarUrl || "/assets/avatar-placeholder.svg"}
                                    onError={(event) => {
                                        event.currentTarget.onerror = null;
                                        event.currentTarget.src = "/assets/avatar-placeholder.svg"
                                    }} alt="Ảnh đại diện"
                                    className="size-20 rounded-full border border-slate-200 object-cover"/><label
                                    className="text-xs font-medium text-slate-600">Ảnh đại diện<input type="file"
                                                                                                      accept="image/*"
                                                                                                      onChange={(event) => setAvatarFile(event.target.files?.[0] ?? null)}
                                                                                                      className="mt-2 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:font-semibold file:text-blue-700 hover:file:bg-blue-100"/></label>
                                </div>
                                <div className="grid grid-cols-2 gap-3"><label className="text-xs">Họ<input
                                    value={draft.last} onChange={e => setDraft({...draft, last: e.target.value})}
                                    className="mt-1 w-full rounded-lg border p-2 text-sm"/></label><label
                                    className="text-xs">Tên<input value={draft.first} onChange={e => setDraft({
                                    ...draft,
                                    first: e.target.value
                                })} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label><label
                                    className="text-xs">Điện thoại<input type="tel" inputMode="numeric" pattern={VIETNAMESE_PHONE_NUMBER_PATTERN} value={draft.phone} maxLength={10}
                                                                         onChange={e => setDraft({
                                                                             ...draft,
                                                                             phone: e.target.value
                                                                         })}
                                                                         className="mt-1 w-full rounded-lg border p-2 text-sm"/>
                                    {draft.phone && !isVietnamesePhoneNumberValid(draft.phone) && <span className="mt-1 block text-xs text-rose-600">{VIETNAMESE_PHONE_NUMBER_ERROR}</span>}
                                </label><label
                                    className="text-xs">Giới tính<select value={draft.gender} onChange={e => setDraft({
                                    ...draft,
                                    gender: e.target.value as typeof draft.gender
                                })} className="mt-1 w-full rounded-lg border p-2 text-sm">
                                    <option value="Unspecified">Chưa xác định</option>
                                    <option value="Male">Nam</option>
                                    <option value="Female">Nữ</option>
                                </select></label><label className="col-span-2 text-xs">Địa chỉ<input value={draft.address}
                                                                                                     onChange={e => setDraft({
                                                                                                         ...draft,
                                                                                                         address: e.target.value
                                                                                                     })}
                                                                                                     className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
                                </div>
                                <div className="mt-4 flex justify-end gap-2">
                                    <button type="button" onClick={() => setEditing(false)}
                                            className="rounded-lg border px-3 py-2 text-sm">Hủy
                                    </button>
                                    <button disabled={saving}
                                            className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white">Lưu
                                        hồ sơ
                                    </button>
                                </div>
                            </form> : <div className="flex items-center gap-4"><img
                                src={profile.userProfileAvatarUrl || "/assets/avatar-placeholder.svg"} onError={(event) => {
                                event.currentTarget.onerror = null;
                                event.currentTarget.src = "/assets/avatar-placeholder.svg"
                            }} alt="Ảnh đại diện" className="size-20 rounded-full border border-slate-200 object-cover"/>
                                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
                                    <dt className="text-slate-500">Họ tên</dt>
                                    <dd>{[profile.userProfileLastName, profile.userProfileFirstName].filter(Boolean).join(" ") || "—"}</dd>
                                    <dt className="text-slate-500">Điện thoại</dt>
                                    <dd>{profile.userProfilePhoneNumber || "—"}</dd>
                                    <dt className="text-slate-500">Địa chỉ</dt>
                                    <dd>{profile.userProfileAddress || "—"}</dd>
                                    <dt className="text-slate-500">Giới tính</dt>
                                    <dd>{profile.userProfileGender || "Chưa xác định"}</dd>
                                </dl>
                            </div> :
                        <form onSubmit={createProfile} className="space-y-3"><p className="text-sm text-slate-500">Tài
                            khoản chưa có hồ sơ. Nhập mã định danh để tạo.</p><input required inputMode="numeric"
                                                                                     pattern="[0-9]{12}" maxLength={12}
                                                                                     minLength={12} value={identityCode}
                                                                                     onChange={e => setIdentityCode(e.target.value.replace(/\D/g, "").slice(0, 12))}
                                                                                     placeholder="Mã định danh 12 chữ số"
                                                                                     className="w-full rounded-lg border p-2 text-sm"/>
                            <button disabled={saving}
                                    className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white">Tạo hồ
                                sơ
                            </button>
                        </form>}
                </section>
                <section className="rounded-xl border border-slate-200 p-4"><h3 className="mb-3 font-semibold">Thông tin
                    tài khoản</h3>
                    <dl className="space-y-3 text-sm">
                        <div>
                            <dt className="text-slate-500">Email</dt>
                            <dd className="mt-1 font-medium">{session.email}</dd>
                        </div>
                        <div>
                            <dt className="text-slate-500">Account ID</dt>
                            <dd className="mt-1 break-all font-mono text-xs">{session.accountId}</dd>
                        </div>
                    </dl>
                </section>
            </div>
            <section className="mt-4 rounded-xl border border-slate-200 p-4">
                <div className="mb-3 flex items-center justify-between gap-3"><h3 className="font-semibold">Tổng quan hợp đồng</h3><span className="text-xs text-slate-500">Tổng: {contracts.length}</span></div>
                {contractsError ? <p role="alert" className="text-sm text-rose-700">{contractsError}</p> : contractsLoading ? <p className="text-sm text-slate-500">Đang tải thống kê...</p> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{statuses.map((status) => <div key={status} className={`flex items-center justify-between rounded-xl border px-4 py-3 ${contractStatusCardColors[status]}`}><span className="text-sm font-medium">{recordStatuses[status]}</span><strong className="text-lg font-semibold">{contracts.filter((contract) => contract.contractStatus === status).length}<span className="ml-1 text-xs font-medium">hợp đồng</span></strong></div>)}</div>}
            </section>
            <section className="mt-4 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Mật
                    khẩu</h3>{!isChangingPassword && <button type="button" onClick={() => {
                    setError("");
                    setNotice("");
                    setIsChangingPassword(true)
                }} className="text-sm font-semibold text-teal-700">Đổi mật khẩu</button>}</div>
                {!isChangingPassword ?
                    <p className="mt-2 text-xs text-slate-500">Chọn “Đổi mật khẩu” để cập nhật mật khẩu tài
                        khoản.</p> : <><p
                        className="my-2 text-xs text-slate-500">{session.hasPassword ? "Nhập mật khẩu hiện tại để xác nhận." : "Tài khoản chưa có mật khẩu. Tạo mật khẩu để đăng nhập bằng email."}</p>
                        <form onSubmit={changePassword} className="grid gap-3 sm:grid-cols-3">{session.hasPassword &&
                            <label className="text-xs">Mật khẩu hiện tại<input required type="password"
                                                                               value={oldPassword}
                                                                               onChange={e => setOldPassword(e.target.value)}
                                                                               className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>}<label
                            className="text-xs">Mật khẩu mới<input required minLength={8} type="password"
                                                                   value={newPassword}
                                                                   onChange={e => setNewPassword(e.target.value)}
                                                                   className="mt-1 w-full rounded-lg border p-2 text-sm"/></label><label
                            className="text-xs">Xác nhận mật khẩu<input required minLength={8} type="password"
                                                                        value={confirmPassword}
                                                                        onChange={e => setConfirmPassword(e.target.value)}
                                                                        className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
                            <div className="flex gap-2 sm:col-span-3">
                                <button type="button" onClick={() => {
                                    setIsChangingPassword(false);
                                    setOldPassword("");
                                    setNewPassword("");
                                    setConfirmPassword("")
                                }} className="rounded-lg border px-3 py-2 text-sm">Hủy
                                </button>
                                <button disabled={saving}
                                        className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white">{saving ? "Đang lưu..." : "Cập nhật mật khẩu"}</button>
                            </div>
                        </form>
                    </>}</section>
            <footer className="mt-5 flex justify-end">
                <button onClick={close} className="rounded-lg border px-4 py-2 text-sm">Đóng</button>
            </footer>
        </section>
    </div>
}
