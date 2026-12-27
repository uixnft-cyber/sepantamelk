export interface ChatMessage { id: number; sender: 'visitor' | 'admin'; body: string; createdAt: string }
export interface ChatFaq { id: string; question: string; answer: string; sortOrder: number; enabled: number }
export interface ChatThread { id: string; preview: string; updatedAt: string; unread: number }
export interface ChatSync { threads: ChatThread[]; unread: number; latest: number }
export interface PublicChat { online: boolean; faqs: ChatFaq[]; messages: ChatMessage[] }
