import type {PublicPremise} from "./premise"

export type ChatMessage = { id: string; role: "assistant" | "user"; content: string }
export type ChatConversation = { conversation_id?: string | number; id?: string | number }
export type SendChatMessageRequest = {
    user_input: string
    premises: PublicPremise[]
    provider_name: string
    model_name: string
    pipeline_type: string
}
export type ChatMessageResponse = { messages?: Array<{ id?: string | number; role?: string; content?: string }> }
