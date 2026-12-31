import {useCallback, useEffect, useRef, useState} from "react"
import {chatbotApi, ChatbotApiError} from "@/api/chatbot"
import type {ChatMessage} from "@/types/chatbot"
import type {UserSession} from "@/types/session"
import {usePopupTransition} from "../modules/shared"

const STORAGE_KEY = "premise-consultation.conversation-id"

function AssistantMessage({content}: { content: string }) {
    // Render the common inline Markdown styles produced by chat models as React nodes,
    // so model output is never interpreted as HTML.
    const parts = content.split(/(\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*(?!\*)[^*]+\*(?!\*)|(?<!_)_(?!_)[^_]+_(?!_)|`[^`]+`)/g)
    return <span className="whitespace-pre-wrap wrap-break-word">
        {parts.map((part, index) => {
            if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
                return <strong key={index}>{part.slice(2, -2)}</strong>
            }
            if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
                return <em key={index}>{part.slice(1, -1)}</em>
            }
            if (part.startsWith("`") && part.endsWith("`")) {
                return <code key={index}
                             className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.9em]">{part.slice(1, -1)}</code>
            }
            return part
        })}
    </span>
}

export function ConsultationChatWidget({session, onLoginRequired}: {
    session: UserSession | null;
    onLoginRequired: () => void
}) {
    const [isOpen, setIsOpen] = useState(false)
    const closing = useRef(false)
    const {isClosing, close: transitionClose, reopen} = usePopupTransition(() => {
        closing.current = false
        setIsOpen(false)
    })
    const [conversationId, setConversationId] = useState("")
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [draft, setDraft] = useState("")
    const [isSending, setIsSending] = useState(false)
    const [error, setError] = useState("")
    const [retryCount, setRetryCount] = useState(0)
    const scrollRef = useRef<HTMLDivElement>(null)
    const widgetRef = useRef<HTMLDivElement>(null)
    const initializing = useRef(false)

    const closeChat = useCallback(() => {
        if (closing.current) return
        closing.current = true
        if (!session?.accessToken) {
            transitionClose()
            return
        }

        void chatbotApi.flushPendingMessages(session.accessToken)
            .then(() => transitionClose())
            .catch((cause) => {
                closing.current = false
                setError(cause instanceof Error
                    ? `Không thể lưu tin nhắn trước khi đóng: ${cause.message}`
                    : "Không thể lưu tin nhắn trước khi đóng chatbot.")
            })
    }, [session?.accessToken, transitionClose])

    const openChat = () => {
        closing.current = false
        reopen()
        setIsOpen(true)
    }

    useEffect(() => {
        const accessToken = session?.accessToken
        if (!accessToken) return

        const flushBeforeUnload = () => {
            void chatbotApi.flushPendingMessages(accessToken, true).catch(() => undefined)
        }
        window.addEventListener("pagehide", flushBeforeUnload)
        return () => window.removeEventListener("pagehide", flushBeforeUnload)
    }, [session?.accessToken])

    useEffect(() => {
        if (!isOpen) return
        const closeOnOutsidePointer = (event: PointerEvent) => {
            if (event.target instanceof Node && !widgetRef.current?.contains(event.target)) closeChat()
        }
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") closeChat()
        }
        document.addEventListener("pointerdown", closeOnOutsidePointer)
        document.addEventListener("keydown", closeOnEscape)
        return () => {
            document.removeEventListener("pointerdown", closeOnOutsidePointer)
            document.removeEventListener("keydown", closeOnEscape)
        }
    }, [closeChat, isOpen])

    useEffect(() => {
        if (!isOpen || !session || conversationId || initializing.current) return
        initializing.current = true
        void (async () => {
            try {
                const storageKey = `${STORAGE_KEY}.${session.accountId}`
                let id = localStorage.getItem(storageKey) || ""
                if (id) {
                    try {
                        await chatbotApi.getConversation(id, session.accessToken)
                    } catch (cause) {
                        if (!(cause instanceof ChatbotApiError) || cause.status !== 404) throw cause
                        localStorage.removeItem(storageKey)
                        id = ""
                    }
                }
                if (!id) {
                    const created = await chatbotApi.createConversation(session.accessToken)
                    id = String(created.conversation_id ?? created.id ?? "")
                    if (!id) throw new Error("Chatbot không trả về mã hội thoại.")
                    localStorage.setItem(storageKey, id)
                }
                const history = await chatbotApi.getMessages(id, session.accessToken)
                setConversationId(id)
                setMessages(history)
                setError("")
            } catch (cause) {
                setError(cause instanceof Error ? cause.message : "Không thể kết nối chatbot.")
            } finally {
                initializing.current = false
            }
        })()
    }, [isOpen, conversationId, retryCount, session?.accountId, session?.accessToken])

    useEffect(() => {
        setConversationId("")
        setMessages([])
    }, [session?.accountId])

    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }, [messages, isOpen])

    const sendMessage = async () => {
        const content = draft.trim()
        if (!content || !conversationId || !session || isSending) return
        setDraft("")
        setError("")
        setMessages((current) => [...current, {id: `local-${Date.now()}`, role: "user", content}])
        setIsSending(true)
        try {
            const result = await chatbotApi.sendMessage(conversationId, {
                user_input: content,
            }, session.accessToken)
            const answer = result.assistant || result.assistant_message
            if (!answer) throw new Error("Chatbot chưa trả về nội dung tư vấn.")
            setMessages((current) => [...current, {id: `assistant-${Date.now()}`, role: "assistant", content: answer}])
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Không gửi được tin nhắn.")
        } finally {
            setIsSending(false)
        }
    }

    return (
        <div ref={widgetRef}
             className="fixed bottom-5 right-5 z-80 flex flex-col items-end gap-2 sm:bottom-7 sm:right-7">
            {isOpen && <section aria-label="Chat tư vấn"
                                className={`mb-1 flex h-[min(600px,calc(100dvh-120px))] w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_24px_80px_-20px_rgba(15,23,42,.45)] ${isClosing ? "popup-panel-exit" : "popup-panel-enter"}`}>
                <header
                    className="flex items-center gap-3 bg-linear-to-r from-teal-700 to-emerald-600 px-4 py-4 text-white">
                    <div className="grid h-10 w-10 place-items-center rounded-2xl bg-white/15">
                        <ChatbotIcon className="h-6 w-6"/>
                    </div>
                    <div className="min-w-0 flex-1"><p className="font-semibold">Tư vấn mặt bằng</p><p
                        className="text-xs text-teal-50">Sẵn sàng hỗ trợ bạn</p></div>
                    <button type="button" onClick={closeChat} aria-label="Đóng cửa sổ chat"
                            className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/15"><span
                        className="material-symbols-outlined" aria-hidden="true">close</span>
                    </button>
                </header>
                <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
                    {!session &&
                        <div className="mx-auto mt-10 max-w-65 text-center text-sm text-slate-600">Đăng nhập để bắt đầu
                            và lưu phiên tư vấn theo tài khoản của bạn.
                            <button type="button" onClick={onLoginRequired}
                                    className="mt-3 block w-full rounded-xl bg-teal-700 px-3 py-2 font-semibold text-white">Đăng
                                nhập
                            </button>
                        </div>}
                    {session && !messages.length && !error && <div
                        className="mx-auto mt-10 max-w-65 text-center text-sm text-slate-500">{conversationId ? "Xin chào! Bạn cần tư vấn về mặt bằng nào?" : "Đang kết nối với trợ lý tư vấn…"}</div>}
                    {messages.map((message) => <div key={message.id}
                                                    className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                        <p className={`max-w-[85%] whitespace-pre-wrap wrap-break-word rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${message.role === "user" ? "rounded-br-md bg-teal-700 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-700 shadow-sm"}`}>{message.role === "assistant" ?
                            <AssistantMessage content={message.content}/> : message.content}</p>
                    </div>)}
                    {isSending && <div className="text-xs text-slate-400">Đang soạn câu trả lời…</div>}
                    {error &&
                        <div role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}
                            <button className="ml-2 font-semibold underline" onClick={() => {
                                setConversationId("");
                                setError("");
                                setRetryCount((count) => count + 1)
                            }}>Thử lại
                            </button>
                        </div>}
                </div>
                <form onSubmit={(event) => {
                    event.preventDefault();
                    void sendMessage()
                }} className="flex items-end gap-2 border-t border-slate-100 bg-white p-3">
                    <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                        if (event.key === "ArrowUp" || event.key === "PageUp") {
                            event.preventDefault()
                            const latestUserMessage = [...messages].reverse().find((message) => message.role === "user")
                            if (latestUserMessage) setDraft(latestUserMessage.content)
                        } else if (event.key === "Enter" && !event.shiftKey) {
                            event.preventDefault();
                            event.currentTarget.form?.requestSubmit()
                        }
                    }} rows={1} placeholder="Nhập câu hỏi của bạn…" aria-label="Tin nhắn"
                              className="max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"/>
                    <button type="submit"
                            disabled={!session || !draft.trim() || !conversationId || isSending}
                            aria-label="Gửi tin nhắn"
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-teal-700 text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-40">
                        <SendIcon className="h-5 w-5"/></button>
                </form>
            </section>}
            <button type="button" onClick={() => {
                if (isOpen && !isClosing) closeChat()
                else openChat()
            }} aria-expanded={isOpen} aria-label={isOpen ? "Đóng tư vấn" : "Mở tư vấn"}
                    className="group flex flex-col items-center gap-1.5">
                <span
                    className="grid h-14 w-14 place-items-center rounded-full bg-teal-700 text-white shadow-lg shadow-teal-900/25 ring-4 ring-white transition duration-200 group-hover:-translate-y-0.5 group-hover:bg-teal-800 sm:h-16 sm:w-16"><ChatbotIcon
                    className="h-8 w-8"/></span>
                <span
                    className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-md">Tư vấn</span>
            </button>
        </div>
    )
}

function ChatbotIcon({className}: { className?: string }) {
    return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12"/>
        <path d="M9.5 9h.01M14.5 9h.01M9.5 13a3.5 3.5 0 0 0 5 0"/>
    </svg>
}

function SendIcon({className}: { className?: string }) {
    return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m22 2-7 20-4-9-9-4Z"/>
        <path d="M22 2 11 13"/>
    </svg>
}
