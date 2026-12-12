/**
 * 本地存储：当前比赛、名单、历史场次、开局设置。
 * 全部存在浏览器 localStorage 里，不需要后端、不联网。
 */
;(function (root) {
  'use strict'

  var SESSION_KEY = 'pk_king_session_v1'
  var ROSTER_KEY = 'pk_king_roster_v1'
  var ARCHIVE_KEY = 'pk_king_archive_v1'
  var SETTINGS_KEY = 'pk_king_settings_v1'
  var ARCHIVE_LIMIT = 10
  var ROSTER_LIMIT = 24
  var NAME_LIMIT = 12

  var DEFAULT_SETTINGS = {
    courts: 2,
    mode: 'classic',
    scoreMode: 'winner',
    targetScore: 11
  }

  function safeGet (key, fallback) {
    try {
      var raw = root.localStorage.getItem(key)
      if (!raw) return fallback
      return JSON.parse(raw)
    } catch (error) {
      return fallback
    }
  }

  function safeSet (key, value) {
    try {
      root.localStorage.setItem(key, JSON.stringify(value))
      return true
    } catch (error) {
      return false
    }
  }

  function safeRemove (key) {
    try {
      root.localStorage.removeItem(key)
    } catch (error) {
      // storage failures should never break the game flow
    }
  }

  function loadSession () {
    var session = safeGet(SESSION_KEY, null)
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
    var seen = {}
    var list = []
    ;(names || []).forEach(function (name) {
      var text = String(name || '').trim().slice(0, NAME_LIMIT)
      if (!text || seen[text]) return
      seen[text] = true
      list.push(text)
    })
    return list.slice(0, ROSTER_LIMIT)
  }

  function loadRoster () {
    var roster = safeGet(ROSTER_KEY, [])
    if (!Array.isArray(roster)) return []
    return cleanNames(roster)
  }

  function saveRoster (names) {
    var list = cleanNames(names)
    safeSet(ROSTER_KEY, list)
    return list
  }

  function loadArchive () {
    var archive = safeGet(ARCHIVE_KEY, [])
    if (!Array.isArray(archive)) return []
    return archive.filter(function (session) {
      return session && session.id && session.status === 'finished'
    })
  }

  function addArchive (session) {
    var archive = loadArchive().filter(function (item) { return item.id !== session.id })
    archive.unshift(session)
    var limited = archive.slice(0, ARCHIVE_LIMIT)
    safeSet(ARCHIVE_KEY, limited)
    return limited
  }

  function loadSettings () {
    var settings = safeGet(SETTINGS_KEY, null)
    if (!settings) return Object.assign({}, DEFAULT_SETTINGS)
    var mode = settings.mode
    if (mode !== 'classic' && mode !== 'king' && mode !== 'ladder') mode = 'classic'
    return {
      courts: Number(settings.courts) || DEFAULT_SETTINGS.courts,
      mode: mode,
      scoreMode: settings.scoreMode === 'points' ? 'points' : 'winner',
      targetScore: Number(settings.targetScore) || DEFAULT_SETTINGS.targetScore
    }
  }

  function saveSettings (settings) {
    var mode = settings.mode
    if (mode !== 'classic' && mode !== 'king' && mode !== 'ladder') mode = 'classic'
    safeSet(SETTINGS_KEY, {
      courts: Number(settings.courts) || DEFAULT_SETTINGS.courts,
      mode: mode,
      scoreMode: settings.scoreMode === 'points' ? 'points' : 'winner',
      targetScore: Number(settings.targetScore) || DEFAULT_SETTINGS.targetScore
    })
  }

  function clearAll () {
    safeRemove(SESSION_KEY)
    safeRemove(ROSTER_KEY)
    safeRemove(ARCHIVE_KEY)
    safeRemove(SETTINGS_KEY)
  }

  root.PKStore = {
    KEYS: {
      session: SESSION_KEY,
      roster: ROSTER_KEY,
      archive: ARCHIVE_KEY,
      settings: SETTINGS_KEY
    },
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    NAME_LIMIT: NAME_LIMIT,
    ROSTER_LIMIT: ROSTER_LIMIT,
    loadSession: loadSession,
    saveSession: saveSession,
    clearSession: clearSession,
    loadRoster: loadRoster,
    saveRoster: saveRoster,
    loadArchive: loadArchive,
    addArchive: addArchive,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    clearAll: clearAll
  }
})(window)
