'use strict'

const store = require('./utils/store')

App({
  globalData: {
    session: null,
    roster: [],
    archive: [],
    viewSession: null
  },

  onLaunch () {
    this.globalData.session = store.loadSession()
    this.globalData.roster = store.loadRoster()
    this.globalData.archive = store.loadArchive()
  },

  refresh () {
    this.globalData.session = store.loadSession()
    this.globalData.roster = store.loadRoster()
    this.globalData.archive = store.loadArchive()
  },

  setSession (session) {
    this.globalData.session = session || null
    store.saveSession(session)
  },

  saveRoster (names) {
    this.globalData.roster = store.saveRoster(names)
  },

  archiveSession (session) {
    this.globalData.archive = store.addArchive(session)
    this.globalData.session = null
    store.clearSession()
  }
})
