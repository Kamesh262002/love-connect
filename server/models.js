import mongoose from 'mongoose'

const userSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  email: { type: String, required: true },
  name: { type: String, required: true },
  nickname: { type: String },
  birthday: { type: String },
  anniversaryDate: { type: String },
  loveLanguage: { type: String },
  favoriteThings: { type: String },
  avatar: { type: String },
  coupleId: { type: String },
  createdAt: { type: String },
})

const coupleSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  name: { type: String },
  inviteCode: { type: String },
  anniversaryDate: { type: String },
  userIds: [{ type: String }],
  theme: { type: String },
  streak: { type: Number },
  createdAt: { type: String },
})

const messageSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  coupleId: { type: String, required: true },
  userId: { type: String, required: true },
  text: { type: String, required: true },
  createdAt: { type: String },
})

const taskSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  coupleId: { type: String, required: true },
  title: { type: String, required: true },
  time: { type: String },
  done: { type: Boolean },
  createdAt: { type: String },
})

const memorySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  coupleId: { type: String, required: true },
  title: { type: String },
  date: { type: String },
  className: { type: String },
  createdAt: { type: String },
})

const journalSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  coupleId: { type: String, required: true },
  userId: { type: String, required: true },
  text: { type: String },
  mood: { type: String },
  isShared: { type: Boolean },
  createdAt: { type: String },
})

const permissionSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  coupleId: { type: String, required: true },
  liveLocation: { type: Boolean },
  selectedGalleryAlbums: { type: Boolean },
  updatedAt: { type: String },
})

export const User = mongoose.model('User', userSchema)
export const Couple = mongoose.model('Couple', coupleSchema)
export const Message = mongoose.model('Message', messageSchema)
export const Task = mongoose.model('Task', taskSchema)
export const Memory = mongoose.model('Memory', memorySchema)
export const Journal = mongoose.model('Journal', journalSchema)
export const Permission = mongoose.model('Permission', permissionSchema)
