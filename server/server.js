import cors from 'cors'
import express from 'express'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { nanoid } from 'nanoid'
import { Server } from 'socket.io'
import mongoose from 'mongoose'
import dotenv from 'dotenv'
import { User, Couple, Message, Task, Memory, Journal, Permission } from './models.js'

dotenv.config()

const __dirname = dirname(fileURLToPath(import.meta.url))
const port = Number(process.env.PORT ?? 4000)

const app = express()
const httpServer = createServer(app)

const allowedOrigins = process.env.CORS_ORIGIN 
  ? process.env.CORS_ORIGIN.split(',') 
  : ['http://127.0.0.1:5173', 'http://localhost:5173']

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH'],
  },
})

app.use(cors({ origin: allowedOrigins }))
app.use(express.json())

const distPath = join(__dirname, '..', 'dist')
app.use(express.static(distPath))

// Mongoose connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/loveconnect')
  .then(() => console.log('Connected to MongoDB'))
  .catch(err => console.error('MongoDB connection error:', err))

async function getCoupleState(coupleId, userId) {
  const [user, couple] = await Promise.all([
    User.findOne({ id: userId }),
    Couple.findOne({ id: coupleId })
  ])

  if (!user || !couple || user.coupleId !== couple.id) {
    return null
  }

  const [partner, permissions, messages, tasks, memories, journals] = await Promise.all([
    User.findOne({ coupleId: couple.id, id: { $ne: user.id } }),
    Permission.findOne({ userId: user.id }),
    Message.find({ coupleId: couple.id }),
    Task.find({ coupleId: couple.id }),
    Memory.find({ coupleId: couple.id }),
    Journal.find({ coupleId: couple.id })
  ])

  let finalPermissions = permissions
  if (!finalPermissions) {
    finalPermissions = await createPermission(user.id, couple.id)
  }

  return {
    user,
    partner: partner || null,
    couple,
    permissions: finalPermissions,
    messages,
    tasks,
    memories,
    journals,
  }
}

async function createPermission(userId, coupleId) {
  const permission = new Permission({
    userId,
    coupleId,
    liveLocation: false,
    selectedGalleryAlbums: false,
    updatedAt: new Date().toISOString(),
  })
  await permission.save()
  return permission
}

async function requireCouple(req, res) {
  const userId = req.query.userId ?? req.body.userId
  const coupleId = req.query.coupleId ?? req.body.coupleId
  if (!userId || !coupleId) {
    res.status(400).json({ error: 'userId and coupleId are required' })
    return null
  }

  const state = await getCoupleState(coupleId, userId)
  if (!state) {
    res.status(404).json({ error: 'Couple data not found for this user' })
    return null
  }

  return state
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, database: 'MongoDB' })
})

app.post('/api/login', async (req, res) => {
  const email = String(req.body.email ?? '').trim().toLowerCase()
  const name = String(req.body.name ?? '').trim()
  const inviteCode = String(req.body.inviteCode ?? 'LOVE748').trim().toUpperCase()

  if (!email || !name) {
    res.status(400).json({ error: 'Email and name are required' })
    return
  }

  let couple = await Couple.findOne({ inviteCode })
  if (!couple) {
    couple = new Couple({
      id: `couple-${nanoid(8)}`,
      name: `${name}'s Couple`,
      inviteCode,
      anniversaryDate: req.body.anniversaryDate ?? new Date().toISOString().slice(0, 10),
      userIds: [],
      theme: 'rose',
      streak: 0,
      createdAt: new Date().toISOString(),
    })
    await couple.save()
  }

  let user = await User.findOne({ email })
  if (!user) {
    user = new User({
      id: `user-${nanoid(8)}`,
      email,
      name,
      nickname: req.body.nickname ?? name.slice(0, 1).toUpperCase(),
      birthday: req.body.birthday ?? '',
      anniversaryDate: couple.anniversaryDate,
      loveLanguage: req.body.loveLanguage ?? '',
      favoriteThings: req.body.favoriteThings ?? '',
      avatar: name.slice(0, 1).toUpperCase(),
      coupleId: couple.id,
      createdAt: new Date().toISOString(),
    })
    await user.save()
  } else {
    user.name = name
    user.nickname = req.body.nickname ?? user.nickname
    user.coupleId = couple.id
    await user.save()
  }

  if (!couple.userIds.includes(user.id)) {
    couple.userIds.push(user.id)
    await couple.save()
  }

  let permission = await Permission.findOne({ userId: user.id })
  if (!permission) {
    await createPermission(user.id, couple.id)
  }

  const state = await getCoupleState(couple.id, user.id)
  res.json({ userId: user.id, coupleId: couple.id, state })
})

app.get('/api/app-state', async (req, res) => {
  const state = await requireCouple(req, res)
  if (state) res.json(state)
})

app.post('/api/messages', async (req, res) => {
  const state = await requireCouple(req, res)
  if (!state) return

  const text = String(req.body.text ?? '').trim()
  if (!text) {
    res.status(400).json({ error: 'Message text is required' })
    return
  }

  const message = new Message({
    id: `msg-${nanoid(10)}`,
    coupleId: state.couple.id,
    userId: state.user.id,
    text,
    createdAt: new Date().toISOString(),
  })

  await message.save()
  io.to(state.couple.id).emit('message:created', message)
  res.status(201).json(message)
})

app.post('/api/tasks', async (req, res) => {
  const state = await requireCouple(req, res)
  if (!state) return

  const title = String(req.body.title ?? '').trim()
  if (!title) {
    res.status(400).json({ error: 'Task title is required' })
    return
  }

  const task = new Task({
    id: `task-${nanoid(10)}`,
    coupleId: state.couple.id,
    title,
    time: req.body.time ?? 'Anytime',
    done: false,
    createdAt: new Date().toISOString(),
  })

  await task.save()
  io.to(state.couple.id).emit('task:created', task)
  res.status(201).json(task)
})

app.patch('/api/tasks/:id', async (req, res) => {
  const state = await requireCouple(req, res)
  if (!state) return

  const task = await Task.findOne({ id: req.params.id, coupleId: state.couple.id })
  if (!task) {
    res.status(404).json({ error: 'Task not found' })
    return
  }

  if (typeof req.body.done === 'boolean') {
    task.done = req.body.done
  }
  if (typeof req.body.title === 'string') {
    task.title = req.body.title
  }
  if (typeof req.body.time === 'string') {
    task.time = req.body.time
  }

  await task.save()
  io.to(state.couple.id).emit('task:updated', task)
  res.json(task)
})

app.patch('/api/permissions', async (req, res) => {
  const state = await requireCouple(req, res)
  if (!state) return

  let permission = await Permission.findOne({ userId: state.user.id })
  if (!permission) {
    permission = await createPermission(state.user.id, state.couple.id)
  }

  if (typeof req.body.liveLocation === 'boolean') {
    permission.liveLocation = req.body.liveLocation
  }
  if (typeof req.body.selectedGalleryAlbums === 'boolean') {
    permission.selectedGalleryAlbums = req.body.selectedGalleryAlbums
  }
  permission.updatedAt = new Date().toISOString()

  await permission.save()
  io.to(state.couple.id).emit('permissions:updated', permission)
  res.json(permission)
})

app.post('/api/journals', async (req, res) => {
  const state = await requireCouple(req, res)
  if (!state) return

  const text = String(req.body.text ?? '').trim()
  if (!text) {
    res.status(400).json({ error: 'Journal text is required' })
    return
  }

  const journal = new Journal({
    id: `journal-${nanoid(10)}`,
    coupleId: state.couple.id,
    userId: state.user.id,
    text,
    mood: req.body.mood ?? 'Happy',
    isShared: req.body.isShared !== false,
    createdAt: new Date().toISOString(),
  })

  await journal.save()
  io.to(state.couple.id).emit('journal:created', journal)
  res.status(201).json(journal)
})

io.on('connection', (socket) => {
  socket.on('couple:join', (coupleId) => {
    if (typeof coupleId === 'string' && coupleId.length > 0) {
      socket.join(coupleId)
    }
  })
})

app.use((req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
    return res.status(404).json({ error: 'Not found' })
  }
  res.sendFile(join(distPath, 'index.html'))
})

httpServer.listen(port, () => {
  console.log(`Love Connect API running on port ${port}`)
})
