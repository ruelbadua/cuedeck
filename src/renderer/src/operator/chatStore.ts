import { create } from 'zustand'
import type { ChatMessage } from '@shared/chat'
import { useOperator } from './store'

interface ChatStore {
  messages: ChatMessage[]
  unread: number
  open: boolean
  init: () => Promise<void>
  setOpen: (o: boolean) => void
  send: (text: string) => Promise<void>
  markRead: () => void
  clear: () => Promise<void>
}

let started = false

export const useChat = create<ChatStore>((set, get) => ({
  messages: [],
  unread: 0,
  open: false,
  init: async () => {
    if (started) return // the operator view can start more than once (React strict mode): listen only once
    started = true
    window.api.chat.onUpdate((s) => {
      set({ messages: s.messages, unread: get().open ? 0 : s.unread })
      if (get().open && s.unread > 0) void window.api.chat.markRead()
    })
    const s = await window.api.chat.state()
    set({ messages: s.messages, unread: s.unread })
  },
  setOpen: (open) => {
    set({ open, ...(open ? { unread: 0 } : {}) })
    if (open) void window.api.chat.markRead()
  },
  send: async (text) => {
    try { await window.api.chat.send(text) } catch (e) { useOperator.getState().setNotice((e as Error).message) }
  },
  markRead: () => { set({ unread: 0 }); void window.api.chat.markRead() },
  clear: async () => { await window.api.chat.clear(); set({ messages: [], unread: 0 }) }
}))
