import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Bell,
  Camera,
  Check,
  ChevronRight,
  Gift,
  Heart,
  Home,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  NotebookPen,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Trophy,
  Video,
} from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { io } from 'socket.io-client'
import './App.css'

type TabId =
  | 'home'
  | 'chat'
  | 'tasks'
  | 'memories'
  | 'location'
  | 'journal'
  | 'games'

type User = {
  id: string
  email: string
  name: string
  nickname: string
  avatar: string
}

type Couple = {
  id: string
  name: string
  anniversaryDate: string
  inviteCode: string
  streak: number
}

type Message = {
  id: string
  coupleId: string
  userId: string
  text: string
  createdAt: string
}

type Task = {
  id: string
  coupleId: string
  title: string
  time: string
  done: boolean
}

type Memory = {
  id: string
  title: string
  date: string
  className: string
}

type Journal = {
  id: string
  userId: string
  text: string
  mood: string
  createdAt: string
}

type Permissions = {
  userId: string
  coupleId: string
  liveLocation: boolean
  selectedGalleryAlbums: boolean
}

type AppState = {
  user: User
  partner?: User
  couple: Couple
  permissions: Permissions
  messages: Message[]
  tasks: Task[]
  memories: Memory[]
  journals: Journal[]
}

const tabs = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'tasks', label: 'Tasks', icon: Check },
  { id: 'memories', label: 'Memories', icon: Camera },
  { id: 'location', label: 'Location', icon: MapPin },
  { id: 'journal', label: 'Journal', icon: NotebookPen },
  { id: 'games', label: 'Games', icon: Trophy },
] satisfies Array<{ id: TabId; label: string; icon: typeof Home }>

const defaultLogin = {
  email: 'aarav@example.com',
  name: 'Aarav',
  inviteCode: 'LOVE748',
}

const api = {
  async request<T>(path: string, options?: RequestInit) {
    const response = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    })
    if (!response.ok) {
      const detail = await response.json().catch(() => ({ error: 'Request failed' }))
      throw new Error(detail.error ?? 'Request failed')
    }
    return response.json() as Promise<T>
  },
}

function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home')
  const [darkMode, setDarkMode] = useState(false)
  const [appState, setAppState] = useState<AppState | null>(null)
  const [loginForm, setLoginForm] = useState(defaultLogin)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const loadState = useCallback(async (userId: string, coupleId: string) => {
    try {
      setError('')
      const state = await api.request<AppState>(
        `/api/app-state?userId=${encodeURIComponent(userId)}&coupleId=${encodeURIComponent(
          coupleId,
        )}`,
      )
      setAppState(state)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load app data')
      localStorage.removeItem('love-connect:userId')
      localStorage.removeItem('love-connect:coupleId')
    }
  }, [])

  useEffect(() => {
    const userId = localStorage.getItem('love-connect:userId')
    const coupleId = localStorage.getItem('love-connect:coupleId')

    if (!userId || !coupleId) {
      return
    }

    const timer = window.setTimeout(() => {
      void loadState(userId, coupleId)
    }, 0)

    return () => window.clearTimeout(timer)
  }, [loadState])

  useEffect(() => {
    if (!appState?.couple.id) return undefined

    const socket = io()
    socket.emit('couple:join', appState.couple.id)
    socket.on('message:created', (message: Message) => {
      setAppState((current) =>
        current
          ? {
              ...current,
              messages: mergeById(current.messages, message),
            }
          : current,
      )
    })
    socket.on('task:created', (task: Task) => {
      setAppState((current) =>
        current ? { ...current, tasks: mergeById(current.tasks, task) } : current,
      )
    })
    socket.on('task:updated', (task: Task) => {
      setAppState((current) =>
        current
          ? {
              ...current,
              tasks: current.tasks.map((item) => (item.id === task.id ? task : item)),
            }
          : current,
      )
    })
    socket.on('permissions:updated', (permissions: Permissions) => {
      setAppState((current) =>
        current && permissions.userId === current.user.id
          ? { ...current, permissions }
          : current,
      )
    })
    socket.on('journal:created', (journal: Journal) => {
      setAppState((current) =>
        current
          ? {
              ...current,
              journals: mergeById(current.journals, journal),
            }
          : current,
      )
    })

    return () => {
      socket.disconnect()
    }
  }, [appState?.couple.id, appState?.user.id])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    try {
      setError('')
      const result = await api.request<{ userId: string; coupleId: string; state: AppState }>(
        '/api/login',
        {
          method: 'POST',
          body: JSON.stringify(loginForm),
        },
      )
      localStorage.setItem('love-connect:userId', result.userId)
      localStorage.setItem('love-connect:coupleId', result.coupleId)
      setAppState(result.state)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  function logout() {
    localStorage.removeItem('love-connect:userId')
    localStorage.removeItem('love-connect:coupleId')
    setAppState(null)
    setActiveTab('home')
  }

  async function sendMessage(text: string) {
    if (!appState) return
    const optimistic: Message = {
      id: `pending-${Date.now()}`,
      coupleId: appState.couple.id,
      userId: appState.user.id,
      text,
      createdAt: new Date().toISOString(),
    }
    setAppState({ ...appState, messages: [...appState.messages, optimistic] })
    try {
      const saved = await api.request<Message>('/api/messages', {
        method: 'POST',
        body: JSON.stringify({
          userId: appState.user.id,
          coupleId: appState.couple.id,
          text,
        }),
      })
      setAppState((current) =>
        current
          ? {
              ...current,
              messages: current.messages.map((message) =>
                message.id === optimistic.id ? saved : message,
              ),
            }
          : current,
      )
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Message was not saved')
      setAppState((current) =>
        current
          ? {
              ...current,
              messages: current.messages.filter((message) => message.id !== optimistic.id),
            }
          : current,
      )
    }
  }

  async function toggleTask(task: Task) {
    if (!appState) return
    const updated = { ...task, done: !task.done }
    setAppState({
      ...appState,
      tasks: appState.tasks.map((item) => (item.id === task.id ? updated : item)),
    })

    try {
      await api.request<Task>(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          userId: appState.user.id,
          coupleId: appState.couple.id,
          done: updated.done,
        }),
      })
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Task was not saved')
      setAppState((current) =>
        current
          ? {
              ...current,
              tasks: current.tasks.map((item) => (item.id === task.id ? task : item)),
            }
          : current,
      )
    }
  }

  async function addTask() {
    if (!appState) return
    const title = window.prompt('Task name', 'Drink water')
    if (!title?.trim()) return

    try {
      const task = await api.request<Task>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          userId: appState.user.id,
          coupleId: appState.couple.id,
          title,
          time: 'Anytime',
        }),
      })
      setAppState((current) =>
        current ? { ...current, tasks: mergeById(current.tasks, task) } : current,
      )
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Task was not created')
    }
  }

  async function updatePermissions(next: Partial<Permissions>) {
    if (!appState) return
    const optimistic = { ...appState.permissions, ...next }
    setAppState({ ...appState, permissions: optimistic })

    try {
      const permissions = await api.request<Permissions>('/api/permissions', {
        method: 'PATCH',
        body: JSON.stringify({
          userId: appState.user.id,
          coupleId: appState.couple.id,
          ...next,
        }),
      })
      setAppState((current) => (current ? { ...current, permissions } : current))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Permission was not saved')
      setAppState((current) =>
        current ? { ...current, permissions: appState.permissions } : current,
      )
    }
  }

  async function saveJournal(text: string, mood: string) {
    if (!appState) return

    try {
      const journal = await api.request<Journal>('/api/journals', {
        method: 'POST',
        body: JSON.stringify({
          userId: appState.user.id,
          coupleId: appState.couple.id,
          text,
          mood,
        }),
      })
      setAppState((current) =>
        current ? { ...current, journals: mergeById(current.journals, journal) } : current,
      )
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Journal was not saved')
    }
  }

  if (loading) {
    return (
      <main className={darkMode ? 'app-shell dark' : 'app-shell'}>
        <FloatingHearts />
        <section className="login-panel">
          <Heart fill="currentColor" size={38} />
          <h1>Loading Couples Connect</h1>
          <p className="muted">Connecting to your private app database.</p>
        </section>
      </main>
    )
  }

  if (!appState) {
    return (
      <main className={darkMode ? 'app-shell dark' : 'app-shell'}>
        <FloatingHearts />
        <section className="login-panel">
          <Heart fill="currentColor" size={42} />
          <div>
            <p className="eyebrow">Database Login</p>
            <h1>Couples Connect</h1>
            <p className="muted">Login details are stored in the backend database.</p>
          </div>
          <form className="login-form" onSubmit={login}>
            <label>
              Email
              <input
                value={loginForm.email}
                onChange={(event) =>
                  setLoginForm((current) => ({ ...current, email: event.target.value }))
                }
              />
            </label>
            <label>
              Name
              <input
                value={loginForm.name}
                onChange={(event) =>
                  setLoginForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </label>
            <label>
              Couple invite code
              <input
                value={loginForm.inviteCode}
                onChange={(event) =>
                  setLoginForm((current) => ({
                    ...current,
                    inviteCode: event.target.value.toUpperCase(),
                  }))
                }
              />
            </label>
            {error && <p className="error-text">{error}</p>}
            <button className="primary-button login-button" type="submit">
              <ShieldCheck size={18} />
              Login and sync
            </button>
          </form>
        </section>
      </main>
    )
  }

  const completedTasks = appState.tasks.filter((task) => task.done).length
  const loveScore = 82 + completedTasks * 3

  return (
    <main className={darkMode ? 'app-shell dark' : 'app-shell'}>
      <FloatingHearts />

      <section className="phone-frame" aria-label="Couples Connect app preview">
        <header className="top-bar">
          <div>
            <p className="eyebrow">Database synced</p>
            <h1>{appState.couple.name}</h1>
          </div>
          <div className="header-actions">
            <button className="icon-button" type="button" aria-label="Notifications">
              <Bell size={18} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Toggle theme"
              onClick={() => setDarkMode((value) => !value)}
            >
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className="icon-button" type="button" aria-label="Logout" onClick={logout}>
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {error && <p className="inline-error">{error}</p>}

        <AnimatePresence mode="wait">
          <motion.section
            key={activeTab}
            className="screen"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -15, scale: 0.98 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          >
            {activeTab === 'home' && (
              <HomeScreen
                appState={appState}
                completedTasks={completedTasks}
                loveScore={loveScore}
              />
            )}
            {activeTab === 'chat' && (
              <ChatScreen appState={appState} onSendMessage={sendMessage} />
            )}
            {activeTab === 'tasks' && (
              <TasksScreen tasks={appState.tasks} onAddTask={addTask} onToggleTask={toggleTask} />
            )}
            {activeTab === 'memories' && <MemoriesScreen memories={appState.memories} />}
            {activeTab === 'location' && (
              <PrivacyScreen permissions={appState.permissions} onUpdate={updatePermissions} />
            )}
            {activeTab === 'journal' && (
              <JournalScreen journals={appState.journals} onSave={saveJournal} />
            )}
            {activeTab === 'games' && <GamesScreen />}
          </motion.section>
        </AnimatePresence>

        <nav className="bottom-nav" aria-label="Main navigation">
          {tabs.map((tab) => {
            const Icon = tab.icon
            return (
              <button
                className={activeTab === tab.id ? 'nav-item active' : 'nav-item'}
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-label={tab.label}
                title={tab.label}
              >
                <Icon size={18} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </nav>
      </section>
    </main>
  )
}

function mergeById<T extends { id: string }>(items: T[], next: T) {
  return items.some((item) => item.id === next.id)
    ? items.map((item) => (item.id === next.id ? next : item))
    : [...items, next]
}

function FloatingHearts() {
  return (
    <div className="heart-field" aria-hidden="true">
      {Array.from({ length: 14 }).map((_, index) => (
        <motion.span
          key={index}
          className="heart-particle"
          initial={{ y: 40, opacity: 0, scale: 0.6 }}
          animate={{ y: -660, opacity: [0, 0.65, 0], scale: [0.6, 1, 0.8] }}
          transition={{
            repeat: Infinity,
            duration: 8 + (index % 4),
            delay: index * 0.55,
            ease: 'easeOut',
          }}
          style={{
            left: `${6 + index * 7}%`,
          }}
        />
      ))}
    </div>
  )
}

function HomeScreen({
  appState,
  completedTasks,
  loveScore,
}: {
  appState: AppState
  completedTasks: number
  loveScore: number
}) {
  const anniversary = new Date(appState.couple.anniversaryDate)
  const daysTogether = Math.max(
    1,
    Math.floor((Date.now() - anniversary.getTime()) / 86_400_000),
  )

  return (
    <>
      <section className="hero-panel">
        <div className="couple-art" aria-hidden="true">
          <motion.div
            className="pulse-heart"
            animate={{ scale: [1, 1.07, 1] }}
            transition={{ repeat: Infinity, duration: 1.4 }}
          >
            <Heart fill="currentColor" size={54} />
          </motion.div>
          <div className="avatar avatar-left">{appState.partner?.avatar ?? 'P'}</div>
          <div className="avatar avatar-right">{appState.user.avatar}</div>
        </div>
        <div>
          <p className="eyebrow">Together for</p>
          <h2>{daysTogether} days</h2>
          <p className="muted">Invite code {appState.couple.inviteCode}</p>
        </div>
      </section>

      <section className="metric-grid">
        <Metric icon={Sparkles} label="Love score" value={`${loveScore}%`} />
        <Metric icon={Check} label="Tasks done" value={`${completedTasks}/${appState.tasks.length}`} />
        <Metric icon={Trophy} label="Streak" value={`${appState.couple.streak} days`} />
      </section>

      <section className="band">
        <div className="section-heading">
          <h3>Today</h3>
          <button className="text-button" type="button">
            Open <ChevronRight size={16} />
          </button>
        </div>
        <div className="timeline">
          <Activity
            icon={MessageCircle}
            title={`${appState.messages.length} stored messages`}
            time="Database"
          />
          <Activity
            icon={Camera}
            title={`${appState.memories.length} selected memories saved`}
            time="Vault"
          />
          <Activity
            icon={MapPin}
            title={
              appState.permissions.liveLocation
                ? 'Live location sharing enabled'
                : 'Live location sharing off'
            }
            time="Permission"
          />
        </div>
      </section>

      <section className="assistant-card">
        <div>
          <p className="eyebrow">AI Love Assistant</p>
          <h3>Plan a low-key dinner date tonight</h3>
        </div>
        <button className="primary-button" type="button">
          <Sparkles size={18} />
          Ideas
        </button>
      </section>
    </>
  )
}

function ChatScreen({
  appState,
  onSendMessage,
}: {
  appState: AppState
  onSendMessage: (text: string) => Promise<void>
}) {
  const [message, setMessage] = useState('')
  const usersById = useMemo(
    () => new Map([appState.user, appState.partner].filter(Boolean).map((user) => [user!.id, user!])),
    [appState.partner, appState.user],
  )

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!message.trim()) return
    await onSendMessage(message.trim())
    setMessage('')
  }

  return (
    <>
      <section className="call-strip">
        <button className="call-button" type="button">
          <Video size={18} />
          Video
        </button>
        <button className="call-button" type="button">
          <Play size={18} />
          Voice
        </button>
        <button className="call-button" type="button">
          <Gift size={18} />
          Gift
        </button>
      </section>
      <section className="chat-list">
        {appState.messages.map((item) => {
          const sender = usersById.get(item.userId)
          return (
            <motion.div
              layout
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              className={item.userId === appState.user.id ? 'message mine' : 'message'}
              key={item.id}
            >
              <span>{sender?.name ?? 'Partner'}</span>
              <p>{item.text}</p>
            </motion.div>
          )
        })}
      </section>
      <form className="composer" onSubmit={submit}>
        <button className="icon-button" type="button" aria-label="Add media">
          <Plus size={18} />
        </button>
        <input
          aria-label="Message"
          placeholder="Type something sweet"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <button className="send-button" type="submit" aria-label="Send message">
          <Send size={18} />
        </button>
      </form>
    </>
  )
}

function TasksScreen({
  onAddTask,
  onToggleTask,
  tasks,
}: {
  onAddTask: () => Promise<void>
  onToggleTask: (task: Task) => Promise<void>
  tasks: Task[]
}) {
  return (
    <section className="band fill-band">
      <div className="section-heading">
        <h3>Shared To-Do</h3>
        <button className="primary-button compact" type="button" onClick={onAddTask}>
          <Plus size={17} />
          Task
        </button>
      </div>
      <div className="task-list">
        {tasks.map((task) => (
          <motion.button
            layout
            initial={{ opacity: 0, x: -15 }}
            animate={{ opacity: 1, x: 0 }}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            className={task.done ? 'task-row done' : 'task-row'}
            type="button"
            key={task.id}
            onClick={() => onToggleTask(task)}
          >
            <span className="checkmark">{task.done && <Check size={15} />}</span>
            <span>
              <strong>{task.title}</strong>
              <small>{task.time}</small>
            </span>
          </motion.button>
        ))}
      </div>
    </section>
  )
}

function MemoriesScreen({ memories }: { memories: Memory[] }) {
  return (
    <>
      <section className="memory-grid">
        {memories.map((memory) => (
          <motion.article 
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            whileHover={{ y: -6, scale: 1.03 }}
            transition={{ type: "spring", stiffness: 300 }}
            className={`memory-card ${memory.className}`} 
            key={memory.id}
          >
            <div>
              <p>{memory.date}</p>
              <h3>{memory.title}</h3>
            </div>
          </motion.article>
        ))}
      </section>
      <section className="band">
        <div className="section-heading">
          <h3>Vault</h3>
          <button className="text-button" type="button">
            Backup <ChevronRight size={16} />
          </button>
        </div>
        <Activity icon={ShieldCheck} title="Only selected photos are shared" time="Privacy safe" />
        <Activity icon={Camera} title="Auto-sync album: Date Nights" time="Enabled" />
      </section>
    </>
  )
}

function PrivacyScreen({
  onUpdate,
  permissions,
}: {
  onUpdate: (next: Partial<Permissions>) => Promise<void>
  permissions: Permissions
}) {
  return (
    <section className="band fill-band">
      <div className="privacy-hero">
        <Lock size={28} />
        <div>
          <h3>Permission Center</h3>
          <p className="muted">
            Access is optional, limited to chosen features, and can be revoked anytime.
          </p>
        </div>
      </div>
      <PermissionRow
        title="Live location"
        detail="Share real-time location until you switch it off."
        enabled={permissions.liveLocation}
        onToggle={() => onUpdate({ liveLocation: !permissions.liveLocation })}
      />
      <PermissionRow
        title="Selected gallery albums"
        detail="Share only albums you pick for the couple vault."
        enabled={permissions.selectedGalleryAlbums}
        onToggle={() =>
          onUpdate({ selectedGalleryAlbums: !permissions.selectedGalleryAlbums })
        }
      />
    </section>
  )
}

function JournalScreen({
  journals,
  onSave,
}: {
  journals: Journal[]
  onSave: (text: string, mood: string) => Promise<void>
}) {
  const [text, setText] = useState(
    journals.at(-1)?.text ??
      'Today I felt grateful for the small call during lunch. Save this as a shared note?',
  )
  const [mood, setMood] = useState(journals.at(-1)?.mood ?? 'Happy')

  return (
    <section className="band fill-band">
      <div className="section-heading">
        <h3>Love Journal</h3>
        <button className="primary-button compact" type="button" onClick={() => onSave(text, mood)}>
          <Plus size={17} />
          Save
        </button>
      </div>
      <textarea
        className="journal-box"
        aria-label="Journal entry"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="mood-row" aria-label="Mood selection">
        {['Calm', 'Happy', 'Miss you'].map((item) => (
          <button
            className={mood === item ? 'selected' : ''}
            type="button"
            key={item}
            onClick={() => setMood(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <p className="saved-count">{journals.length} journal entries stored</p>
    </section>
  )
}

function GamesScreen() {
  return (
    <section className="game-stack">
      {['Couple Quiz', 'Truth or Dare', 'Memory Match', 'Compatibility Test'].map(
        (game, index) => (
          <article className="game-card" key={game}>
            <div className="game-icon">{index + 1}</div>
            <div>
              <h3>{game}</h3>
              <p className="muted">Play together and earn love points.</p>
            </div>
            <ChevronRight size={18} />
          </article>
        ),
      )}
    </section>
  )
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Heart
  label: string
  value: string
}) {
  return (
    <motion.article 
      className="metric-card"
      whileHover={{ scale: 1.06, y: -4 }}
      transition={{ type: "spring", stiffness: 300 }}
    >
      <Icon size={18} />
      <span>{label}</span>
      <strong>{value}</strong>
    </motion.article>
  )
}

function Activity({
  icon: Icon,
  title,
  time,
}: {
  icon: typeof Heart
  title: string
  time: string
}) {
  return (
    <div className="activity">
      <span className="activity-icon">
        <Icon size={17} />
      </span>
      <div>
        <strong>{title}</strong>
        <small>{time}</small>
      </div>
    </div>
  )
}

function PermissionRow({
  detail,
  enabled,
  onToggle,
  title,
}: {
  detail: string
  enabled: boolean
  onToggle: () => void
  title: string
}) {
  return (
    <button className="permission-row" type="button" onClick={onToggle}>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <span className={enabled ? 'switch enabled' : 'switch'}>
        <span />
      </span>
    </button>
  )
}

export default App
