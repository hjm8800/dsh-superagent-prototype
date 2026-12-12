'use strict'

const SESSION_KEY = 'pk_king_session_v1'
const ROSTER_KEY = 'pk_king_roster_v1'
const ARCHIVE_KEY = 'pk_king_archive_v1'
const SETTINGS_KEY = 'pk_king_settings_v1'
const ARCHIVE_LIMIT = 10
const ROSTER_LIMIT = 24
const NAME_LIMIT = 12

const DEFAULT_SETTINGS = {
  courts: 2,
  scoreMode: 'winner',
  targetScore: 11
}

function safeGet (key, fallback) {
  try {
    const value = wx.getStorageSync(key)
    if (value === '' || value === null || value === undefined) return fallback
    return value
  } catch (error) {
    return fallback
  }
}

function safeSet (key, value) {
  try {
    wx.setStorageSync(key, value)
    return true
  } catch (error) {
    return false
  }
}

function safeRemove (key) {
  try {
    wx.removeStorageSync(key)
  } catch (error) {
    // ignore storage failures: the app keeps working in memory
  }
}

function loadSession () {
  const session = safeGet(SESSION_KEY, null)
  if (!session || !session.id || !session.players || !session.config) return null
  return session
}

function saveSession (session) {
  if (!session) {
    safeRemove(SESSION_KEY)
    return
  }
  safeSet(SESSION_KEY, session)
}

function clearSession () {
  safeRemove(SESSION_KEY)
}

function cleanNames (names) {
  const seen = {}
  const list = []
  ;(names || []).forEach((name) => {
    const text = String(name || '').trim().slice(0, NAME_LIMIT)
    if (!text || seen[text]) return
    seen[text] = true
    list.push(text)
  })
  return list.slice(0, ROSTER_LIMIT)
}

function loadRoster () {
  const roster = safeGet(ROSTER_KEY, [])
  if (!Array.isArray(roster)) return []
  return cleanNames(roster)
}

function saveRoster (names) {
  const list = cleanNames(names)
  safeSet(ROSTER_KEY, list)
  return list
}

function loadArchive () {
  const archive = safeGet(ARCHIVE_KEY, [])
  if (!Array.isArray(archive)) return []
  return archive.filter((session) => session && session.id && session.status === 'finished')
}

function addArchive (session) {
  const archive = loadArchive().filter((item) => item.id !== session.id)
  archive.unshift(session)
  const limited = archive.slice(0, ARCHIVE_LIMIT)
  safeSet(ARCHIVE_KEY, limited)
  return limited
}

function loadSettings () {
  const settings = safeGet(SETTINGS_KEY, null)
  if (!settings) return Object.assign({}, DEFAULT_SETTINGS)
  return {
    courts: Number(settings.courts) || DEFAULT_SETTINGS.courts,
    scoreMode: settings.scoreMode === 'points' ? 'points' : 'winner',
    targetScore: Number(settings.targetScore) || DEFAULT_SETTINGS.targetScore
  }
}

function saveSettings (settings) {
  safeSet(SETTINGS_KEY, {
    courts: Number(settings.courts) || DEFAULT_SETTINGS.courts,
    scoreMode: settings.scoreMode === 'points' ? 'points' : 'winner',
    targetScore: Number(settings.targetScore) || DEFAULT_SETTINGS.targetScore
  })
}

module.exports = {
  SESSION_KEY,
  ROSTER_KEY,
  ARCHIVE_KEY,
  SETTINGS_KEY,
  DEFAULT_SETTINGS,
  loadSession,
  saveSession,
  clearSession,
  loadRoster,
  saveRoster,
  loadArchive,
  addArchive,
  loadSettings,
  saveSettings
}
