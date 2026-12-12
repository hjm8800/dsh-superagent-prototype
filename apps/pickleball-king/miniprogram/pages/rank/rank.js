'use strict'

const king = require('../../utils/king')
const view = require('../../utils/view')

const APP = getApp()
const MEDALS = { first: '🥇', second: '🥈', third: '🥉' }

Page({
  data: {
    loaded: false,
    hasSession: false,
    isLive: true,
    pointsMode: false,
    standings: [],
    podium: [],
    history: [],
    champion: null,
    dateLabel: '',
    metaLine: '',
    totalRounds: 0
  },

  onLoad (options) {
    this.options = options || {}
  },

  onShow () {
    APP.refresh()
    this.build(this.options)
  },

  build (options) {
    let session = null
    let mode = 'live'

    if (options && (options.view === 'finished' || options.view === 'archive')) {
      session = APP.globalData.viewSession
      mode = options.view === 'archive' ? 'archive' : 'finished'
      if (!session) {
        const archive = APP.globalData.archive || []
        session = archive[0] || null
      }
    } else {
      session = APP.globalData.session
      if (!session) {
        session = APP.globalData.viewSession || null
        if (session) mode = 'finished'
      }
    }

    if (!session) {
      this.session = null
      this.setData({ loaded: true, hasSession: false })
      return
    }

    this.session = session
    const rounds = view.decorateRounds(session)
    const standings = king.computeStandings(session)
    const decorated = view.decorateStandings(session, standings)
    const isLive = session.status === 'playing'
    const totalRounds = rounds.length
    const pointsMode = session.config.scoreMode === king.SCORE_MODE_POINTS

    const podium = []
    const layout = [
      { place: 'second', index: 1 },
      { place: 'first', index: 0 },
      { place: 'third', index: 2 }
    ]
    layout.forEach((slot) => {
      const stat = decorated[slot.index]
      if (!stat) return
      podium.push(Object.assign({}, stat, {
        place: slot.place,
        medal: MEDALS[slot.place] || ''
      }))
    })

    const stamp = session.endedAt || session.updatedAt || session.createdAt
    this.setData({
      loaded: true,
      hasSession: true,
      isLive: isLive,
      pointsMode: pointsMode,
      standings: decorated,
      podium: podium,
      history: rounds,
      champion: decorated[0] || null,
      totalRounds: totalRounds,
      dateLabel: view.formatDate(stamp) + ' ' + view.formatTime(stamp),
      metaLine: totalRounds + ' 轮 · ' + session.players.length + ' 人 · ' + session.config.courts + ' 片场'
    })

    wx.setNavigationBarTitle({ title: isLive ? '战绩排名' : '本场战报' })
  },

  copyResult () {
    if (!this.session) return
    const text = king.buildShareText(this.session)
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '战绩已复制，去群里粘贴吧', icon: 'none' })
      }
    })
  },

  continueGame () {
    wx.navigateBack({
      fail: () => {
        wx.reLaunch({ url: '/pages/game/game' })
      }
    })
  },

  playAgain () {
    wx.reLaunch({ url: '/pages/home/home' })
  },

  goHome () {
    wx.reLaunch({ url: '/pages/home/home' })
  },

  onShareAppMessage () {
    if (this.session && this.session.status === 'finished') {
      const champion = this.data.champion ? '国王是' + this.data.champion.name + '！' : ''
      return {
        title: '匹克球国王赛战报：' + champion,
        path: '/pages/home/home'
      }
    }
    return {
      title: '匹克球国王赛 · 今晚谁当国王？',
      path: '/pages/home/home'
    }
  }
})
