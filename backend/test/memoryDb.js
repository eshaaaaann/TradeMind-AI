/*
 * A small in-memory stand-in for MongoDB, used by the tests and by `npm run demo`.
 * It implements only what the TradeMind API uses: findOne, find().sort().limit(),
 * insertOne, updateOne ($set, $inc, $push, $pull, upsert) and the ping command.
 * Query matching uses mingo, a MongoDB query engine written in JavaScript.
 */
import { ObjectId } from 'mongodb'
import { Query } from 'mingo'

/** Deep copy that keeps ObjectId and Date instances intact */
function clone(v) {
  if (v instanceof ObjectId) return new ObjectId(v.toHexString())
  if (v instanceof Date) return new Date(v.getTime())
  if (Array.isArray(v)) return v.map(clone)
  if (v && typeof v === 'object') {
    const out = {}
    for (const [k, x] of Object.entries(v)) out[k] = clone(x)
    return out
  }
  return v
}

/** Comparable form for matching: ObjectIds become strings, Dates become numbers */
function searchable(v) {
  if (v instanceof ObjectId) return `oid:${v.toHexString()}`
  if (v instanceof Date) return v.getTime()
  if (Array.isArray(v)) return v.map(searchable)
  if (v && typeof v === 'object') {
    const out = {}
    for (const [k, x] of Object.entries(v)) out[k] = searchable(x)
    return out
  }
  return v
}

const matcher = (filter) => {
  const q = new Query(searchable(filter || {}))
  return (doc) => q.test(searchable(doc))
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

function setPath(obj, path, value) {
  const keys = path.split('.')
  let o = obj
  for (const k of keys.slice(0, -1)) {
    if (o[k] == null || typeof o[k] !== 'object') o[k] = {}
    o = o[k]
  }
  o[keys[keys.length - 1]] = value
}

function compareValues(a, b) {
  const x = searchable(a)
  const y = searchable(b)
  if (x === y) return 0
  if (x === undefined || x === null) return -1
  if (y === undefined || y === null) return 1
  return x < y ? -1 : 1
}

function sortDocs(docs, spec) {
  if (!spec) return docs
  const keys = Object.entries(spec)
  return [...docs].sort((a, b) => {
    for (const [k, dir] of keys) {
      const c = compareValues(getPath(a, k), getPath(b, k))
      if (c) return c * (dir < 0 ? -1 : 1)
    }
    return 0
  })
}

function project(doc, projection) {
  if (!doc || !projection) return doc
  const out = clone(doc)
  for (const [k, v] of Object.entries(projection)) if (!v) delete out[k]
  return out
}

function applyUpdate(doc, update) {
  for (const [op, fields] of Object.entries(update)) {
    for (const [path, value] of Object.entries(fields)) {
      if (op === '$set') setPath(doc, path, clone(value))
      else if (op === '$inc') setPath(doc, path, (Number(getPath(doc, path)) || 0) + value)
      else if (op === '$push') {
        const arr = getPath(doc, path) || []
        arr.push(clone(value))
        setPath(doc, path, arr)
      } else if (op === '$pull') {
        const arr = getPath(doc, path) || []
        const isCondition = value && typeof value === 'object' && !(value instanceof ObjectId) && !(value instanceof Date)
        const test = isCondition ? matcher(value) : (x) => compareValues(x, value) === 0
        setPath(doc, path, arr.filter((x) => !test(x)))
      } else throw new Error(`memoryDb: unsupported update operator ${op}`)
    }
  }
}

class Cursor {
  constructor(docs) {
    this.docs = docs
    this.n = null
  }
  sort(spec) {
    this.docs = sortDocs(this.docs, spec)
    return this
  }
  limit(n) {
    this.n = n
    return this
  }
  async toArray() {
    const list = this.n ? this.docs.slice(0, this.n) : this.docs
    return list.map(clone)
  }
}

class Collection {
  constructor() {
    this.docs = []
  }

  async findOne(filter, opts = {}) {
    const docs = sortDocs(this.docs.filter(matcher(filter)), opts.sort)
    return docs[0] ? project(clone(docs[0]), opts.projection) : null
  }

  find(filter) {
    return new Cursor(this.docs.filter(matcher(filter)))
  }

  async insertOne(doc) {
    if (!doc._id) doc._id = new ObjectId()
    this.docs.push(clone(doc))
    return { acknowledged: true, insertedId: doc._id }
  }

  async updateOne(filter, update, opts = {}) {
    const doc = this.docs.find(matcher(filter))
    if (doc) {
      const before = JSON.stringify(searchable(doc))
      applyUpdate(doc, update)
      const modified = JSON.stringify(searchable(doc)) !== before ? 1 : 0
      return { matchedCount: 1, modifiedCount: modified, upsertedId: null }
    }
    if (!opts.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedId: null }
    const fresh = { _id: new ObjectId() }
    for (const [k, v] of Object.entries(filter)) {
      if (!k.startsWith('$') && (typeof v !== 'object' || v === null || v instanceof Date || v instanceof ObjectId)) {
        setPath(fresh, k, clone(v))
      }
    }
    applyUpdate(fresh, update)
    this.docs.push(fresh)
    return { matchedCount: 0, modifiedCount: 0, upsertedId: fresh._id }
  }
}

export function createMemoryDb() {
  const collections = new Map()
  const db = {
    collection(name) {
      if (!collections.has(name)) collections.set(name, new Collection())
      return collections.get(name)
    },
    async command() {
      return { ok: 1 }
    },
  }
  // No startSession: the trade engine then uses its standalone-server path
  const client = { db: () => db, close: async () => {} }
  return { db, client }
}
