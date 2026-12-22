import { useEffect, useRef, useState } from 'react'
import Message from './Message.jsx'
import { getMessages } from '../messages.js'

const NUMBER = import.meta.env.VITE_EMERGENCY_NUMBER || '999'
const STORAGE_KEY = 'first-aid-assistant-chats'
const LANGUAGE_KEY = 'first-aid-assistant-language'

function readChatState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    const chats = Array.isArray(saved.chats)
      ? saved.chats.filter((chat) =>
        chat &&
        typeof chat.id === 'string' &&
        typeof chat.title === 'string' &&
        typeof chat.updatedAt === 'string' &&
        Array.isArray(chat.messages),
      )
      : []
    return {
      chats,
      activeId: chats.some((chat) => chat.id === saved.activeId) ? saved.activeId : null,
    }
  } catch (error) {
    console.error('Could not load saved chats.', error)
    return { chats: [], activeId: null }
  }
}

function readLanguage() {
  try {
    return localStorage.getItem(LANGUAGE_KEY) === 'bn' ? 'bn' : 'en'
  } catch (error) {
    console.error('Could not load saved language.', error)
    return 'en'
  }
}

export default function App() {
  const [chatState, setChatState] = useState(readChatState)
  const [language, setLanguage] = useState(readLanguage)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const endRef = useRef(null)
  const sendingRef = useRef(false)
  const activeChat = chatState.chats.find((chat) => chat.id === chatState.activeId)
  const messages = activeChat?.messages || []
  const text = getMessages(language)

  useEffect(() => {
    try {
      localStorage.setItem(LANGUAGE_KEY, language)
    } catch (error) {
      console.error('Could not save language preference.', error)
    }
  }, [language])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(chatState))
    } catch (error) {
      console.error('Could not save chat history.', error)
    }
  }, [chatState])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  function startNewChat() {
    setChatState((current) => ({ ...current, activeId: null }))
    setInput('')
    setSidebarOpen(false)
  }

  function updateChat(chatId, update) {
    setChatState((current) => ({
      ...current,
      chats: current.chats.map((chat) => chat.id === chatId ? update(chat) : chat),
    }))
  }

  async function send(text) {
    const content = text.trim()
    if (!content || sendingRef.current) return

    sendingRef.current = true
    const chatId = chatState.activeId || crypto.randomUUID()
    const timestamp = new Date().toISOString()
    const chat = activeChat || { id: chatId, title: content.slice(0, 40), updatedAt: timestamp, messages: [] }
    const next = [...chat.messages, { role: 'user', content }]
    setChatState((current) => ({
      activeId: chatId,
      chats: [
        ...current.chats.filter((item) => item.id !== chatId),
        { ...chat, title: chat.messages.length ? chat.title : content.slice(0, 40), updatedAt: timestamp, messages: next },
      ],
    }))
    setInput('')
    setLoading(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, messages: next.filter((message) => message.role !== 'error').slice(-12) }),
      })
      const data = await res.json()
      if (!res.ok) {
        const error = new Error(data.error || text.noAnswer)
        error.apiMessage = true
        throw error
      }
      updateChat(chatId, (current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        messages: [...current.messages, { role: 'assistant', content: data.reply }],
      }))
    } catch (error) {
      const reason = error.apiMessage ? error.message : text.connectionError
      updateChat(chatId, (current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        messages: [...current.messages, { role: 'error', content: text.emergencyError.replace('{reason}', reason).replace('{number}', NUMBER) }],
      }))
    } finally {
      sendingRef.current = false
      setLoading(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    send(input)
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) handleSubmit(event)
  }

  function deleteChat(event, chatId) {
    event.stopPropagation()
    setChatState((current) => ({
      chats: current.chats.filter((chat) => chat.id !== chatId),
      activeId: current.activeId === chatId ? null : current.activeId,
    }))
  }

  return (
    <div lang={language} className="flex h-dvh w-full bg-white text-slate-900">
      {sidebarOpen && <button aria-label={text.closeHistory} onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-10 bg-black/30 md:hidden" />}
      <aside className={`${sidebarOpen ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-20 w-72 flex-col bg-slate-100 p-3 md:static md:z-auto md:flex`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="px-2 text-sm font-bold text-slate-700">{text.history}</h2>
          <button onClick={startNewChat} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-white">
            {text.newChat}
          </button>
        </div>
        <nav aria-label={text.history} className="flex-1 space-y-1 overflow-y-auto">
          {chatState.chats
            .slice()
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .map((chat) => (
              <div key={chat.id} className={`group flex items-center rounded-lg ${chat.id === chatState.activeId ? 'bg-white shadow-sm' : 'hover:bg-white/70'}`}>
                <button
                  onClick={() => {
                    setChatState((current) => ({ ...current, activeId: chat.id }))
                    setSidebarOpen(false)
                  }}
                  className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm"
                  aria-current={chat.id === chatState.activeId ? 'page' : undefined}
                >
                  {chat.title || text.chatTitle}
                </button>
                <button
                  onClick={(event) => deleteChat(event, chat.id)}
                  aria-label={text.deleteChat(chat.title || text.chatTitle)}
                  className="mr-1 rounded px-2 py-1 text-slate-500 opacity-100 hover:bg-slate-200 md:opacity-0 md:group-hover:opacity-100"
                >
                  ×
                </button>
              </div>
            ))}
        </nav>
        <p className="px-2 pt-3 text-xs text-slate-500">{text.savedHistory}</p>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label={text.openHistory}
            className="rounded-lg border border-slate-300 px-3 py-2 md:hidden"
          >
            ☰
          </button>
          <h1 className="text-xl font-bold text-aid">✚ First Aid Assistant</h1>
          <label className="ml-auto flex items-center gap-2 text-sm font-semibold">
            <span>{text.language}</span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              aria-label={text.language}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
            >
              <option value="en">{text.english}</option>
              <option value="bn">{text.bangla}</option>
            </select>
          </label>
        </header>

        <main className="flex-1 space-y-4 overflow-y-auto px-4 py-6 md:px-8" aria-live="polite">
          <div className="mx-auto w-full max-w-3xl space-y-4">
            <Message
              role="assistant"
              content={`${text.intro}\n\n${text.emergency.replace('{number}', NUMBER)}`}
            />
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {text.topics.map((topic) => (
                  <button key={topic} onClick={() => send(language === 'bn' ? `প্রাথমিক চিকিৎসা: ${topic}` : `First aid for: ${topic}`)} className="rounded-lg border border-aid px-3 py-2 text-aid hover:bg-mist">
                    {topic}
                  </button>
                ))}
              </div>
            )}
            {messages.map((message, index) => (
              <Message key={`${chatState.activeId}-${index}`} {...message} />
            ))}
            {loading && <p className="text-sm text-slate-600">{text.writing.replace('{number}', NUMBER)}</p>}
            <div ref={endRef} />
          </div>
        </main>

        <footer className="border-t border-slate-200 px-4 py-4 md:px-8">
          <div className="mx-auto max-w-3xl">
            <form onSubmit={handleSubmit} className="flex gap-2">
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                maxLength={1000}
                aria-label={text.question}
                placeholder={text.placeholder}
                className="flex-1 resize-none rounded-lg border border-slate-400 p-3 focus:border-aid focus:outline-none focus:ring-1 focus:ring-aid"
              />
              <button disabled={loading || !input.trim()} className="rounded-lg bg-aid px-5 font-bold text-white disabled:opacity-40">
                {text.send}
              </button>
            </form>
            <p className="mt-2 text-sm text-slate-600">{text.disclaimer}</p>
          </div>
        </footer>
      </section>
    </div>
  )
}
