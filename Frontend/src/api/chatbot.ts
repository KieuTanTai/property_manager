import type {ChatConversation, ChatMessage, ChatMessageResponse, SendChatMessageRequest} from "@/types/chatbot"
import {apiErrorMessage, networkErrorMessage} from "@/api/apiError"

export class ChatbotApiError extends Error {
    constructor(message: string, readonly status: number) {
        super(message)
    }
}

const apiBase = (import.meta.env.VITE_AI_API_BASE_URL || "/chatbot-api/api").replace(/\/$/, "")

async function request<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
    let response: Response
    try {
        response = await fetch(`${apiBase}${path}`, {
            ...init,
            headers: {
                "Content-Type": "application/json",
                ...(accessToken ? {Authorization: `Bearer ${accessToken}`} : {}),
                ...init?.headers,
            },
        })
    } catch {
        throw new ChatbotApiError(networkErrorMessage("chatbot"), 503)
    }
    if (!response.ok) {
        throw new ChatbotApiError(apiErrorMessage(response.status, await response.text(), "Chatbot request failed."), response.status)
    }
    if (response.status === 204) return undefined as T
    return await response.json() as T
}

export const chatbotApi = {
    getConversation(conversationId: string, accessToken: string) {
        return request(`/conversations/${encodeURIComponent(conversationId)}`, accessToken)
    },

    createConversation(accessToken: string): Promise<ChatConversation> {
        return request<ChatConversation>("/conversations/", accessToken, {
            method: "POST",
            body: JSON.stringify({title: "Tư vấn mặt bằng"}),
        })
    },

    async getMessages(conversationId: string, accessToken: string): Promise<ChatMessage[]> {
        const response = await request<ChatMessageResponse>(
            `/conversations/${encodeURIComponent(conversationId)}/messages?limit=100`, accessToken,
        )
        return (response.messages || []).flatMap((message, index) => {
            if (!message.content || (message.role !== "assistant" && message.role !== "user")) return []
            return [{id: String(message.id ?? `message-${index}`), role: message.role, content: message.content}]
        })
    },

    sendMessage(conversationId: string, payload: SendChatMessageRequest, accessToken: string) {
        return request<{ assistant?: string; assistant_message?: string }>(
            `/conversations/${encodeURIComponent(conversationId)}/messages`, accessToken, {
                method: "POST",
                body: JSON.stringify(payload),
            },
        )
    },

    flushPendingMessages(accessToken: string, keepalive = false): Promise<void> {
        return request<void>("/conversations/flush", accessToken, {
            method: "POST",
            keepalive,
        })
    },
}
