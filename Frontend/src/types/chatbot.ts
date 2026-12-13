export type ChatMessage = { id: string; role: "assistant" | "user"; content: string }
export type ChatConversation = { conversation_id?: string | number; id?: string | number }
export type SendChatMessageRequest = {
    user_input: string
}
export type ChatMessageResponse = { messages?: Array<{ id?: string | number; role?: string; content?: string }> }
