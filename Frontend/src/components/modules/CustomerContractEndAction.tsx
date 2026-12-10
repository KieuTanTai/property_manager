import {useState} from "react"
import {ticketApi} from "@/api/ticketAndNotification"
import type {ContractModel} from "@/types/contracts"
import {Modal} from "./shared"

export function CustomerContractEndAction({contract, onComplete}: {contract: ContractModel; onComplete?: () => void}) {
    const [step, setStep] = useState<0 | 1 | 2>(0)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")
    const [message, setMessage] = useState("")
    const action = contract.contractStatus === "Signed" ? "chấm dứt" : "hủy"
    if (!["PendingApproval", "PendingSignature", "Signed"].includes(contract.contractStatus)) return null
    const execute = async () => {
        if (step !== 2) { setStep((step + 1) as 1 | 2); return }
        setBusy(true); setError("")
        try { await ticketApi.requestCustomerContractEnd(contract.contractId, contract.contractStatus === "Signed" ? "Terminate" : "Cancel", message); setStep(0); setMessage(""); onComplete?.() }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Không gửi được yêu cầu.") }
        finally { setBusy(false) }
    }
    return <>
        <button className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" onClick={() => {setError(""); setMessage(""); setStep(1)}}>Tạo yêu cầu {action} hợp đồng</button>
        {step > 0 && <Modal title="Xác nhận yêu cầu" onClose={() => !busy && setStep(0)}>
            <p className="text-sm text-slate-700">{step === 1 ? `Bạn sắp tạo yêu cầu ${action} hợp đồng ${contract.contractId}. Tiếp tục để xác nhận lần cuối.` : `Xác nhận lần cuối: gửi yêu cầu ${action} hợp đồng này?`}</p>
            {step === 1 && <label className="mt-4 block text-sm font-medium text-slate-700">Lý do (không bắt buộc)<textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={255} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" placeholder="Nhập lý do hủy hoặc chấm dứt hợp đồng nếu có"/></label>}
            {step === 2 && message.trim() && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Lý do: {message.trim()}</p>}
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="mt-5 flex justify-end gap-2"><button className="rounded-lg border px-4 py-2 text-sm" disabled={busy} onClick={() => setStep(0)}>Quay lại</button><button className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy} onClick={() => void execute()}>{busy ? "Đang gửi…" : step === 1 ? "Xác nhận tiếp" : "Gửi yêu cầu"}</button></div>
        </Modal>}
    </>
}
