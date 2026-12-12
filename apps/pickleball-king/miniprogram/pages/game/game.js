'use strict'

const king = require('../../utils/king')
const view = require('../../utils/view')

const APP = getApp()

Page({
  data: {
    session: null,
    roundNumber: 1,
    roundCount: 0,
    hasRounds: false,
    pointsMode: false,
    targetScore: 11,
    totalPlayers: 0,
    courts: 1,
    playingCount: 4,
    restCount: 0,
    restPlayers: [],
    roundView: null,
    lastRoundMap: {},
    lastRoundNumber: 0,
    showSheet: false,
    draft: []
  },

  onLoad () {
    this.computeView()
  },

  onShow () {
    APP.refresh()
    this.computeView()
  },

  computeView () {
    const session = APP.globalData.session
    if (!session || session.status !== 'playing') {
      wx.redirectTo({ url: '/pages/home/home' })
      return
    }
    const assignment = king.getCurrentAssignment(session)
    const roundView = view.decorateAssignment(session, assignment)
    const lastRoundMap = view.buildLastRoundMap(session)
    const rounds = session.rounds
    const restPlayers = roundView.restPlayers || []

    const courts = roundView.courts.map((court) => {
      let ruleText = ''
      if (court.court === 1) {
        if (session.config.courts > 1) {
          ruleText = '胜者留场，迎战 2 号场的胜方'
        } else if (restPlayers.length) {
          ruleText = '胜者守擂，排队最久的一对上来挑战'
        } else {
          ruleText = '胜者留场，与负方拆对重赛'
        }
      } else if (court.court === session.config.courts) {
        ruleText = restPlayers.length ? '负方下场轮空，排队最久的一对补位' : '负方留场，与上方下来的负方拆对重赛'
      } else {
        ruleText = '胜方升场 · 负方降场'
      }
      return Object.assign({}, court, { ruleText: ruleText })
    })

    this.setData({
      session: session,
      roundNumber: rounds.length + 1,
      roundCount: rounds.length,
      hasRounds: rounds.length > 0,
      pointsMode: session.config.scoreMode === king.SCORE_MODE_POINTS,
      targetScore: session.config.targetScore,
      totalPlayers: session.players.length,
      courts: session.config.courts,
      playingCount: session.config.courts * 4,
      restCount: restPlayers.length,
      restPlayers: restPlayers,
      roundView: Object.assign({}, roundView, { courts: courts }),
      lastRoundMap: lastRoundMap,
      lastRoundNumber: rounds.length ? rounds[rounds.length - 1].number : 0
    })
  },

  openResultSheet () {
    if (!this.data.roundView) return
    const pointsMode = this.data.pointsMode
    const draft = this.data.roundView.courts.map((court) => ({
      court: court.court,
      teamA: court.teamA,
      teamB: court.teamB,
      winner: '',
      scoreA: '',
      scoreB: ''
    }))
    this.setData({
      showSheet: true,
      draft: draft,
      pointsMode: pointsMode,
      sheetBodyHeight: Math.min(56, 15 + draft.length * 19)
    })
  },

  closeResultSheet () {
    this.setData({ showSheet: false })
  },

  noop () {},

  pickWinner (event) {
    const court = Number(event.currentTarget.dataset.court)
    const team = event.currentTarget.dataset.team
    const draft = this.data.draft.map((item) => {
      if (item.court !== court) return item
      const next = Object.assign({}, item, { winner: team })
      const pointsMode = this.data.pointsMode
      if (pointsMode && next.scoreA === '' && next.scoreB === '') {
        next.scoreA = team === 'A' ? String(this.data.targetScore) : '0'
        next.scoreB = team === 'B' ? String(this.data.targetScore) : '0'
      }
      return next
    })
    this.setData({ draft: draft })
  },

  onScoreInput (event) {
    const court = Number(event.currentTarget.dataset.court)
    const field = event.currentTarget.dataset.field
    const value = event.detail.value
    const draft = this.data.draft.map((item) => {
      if (item.court !== court) return item
      const next = Object.assign({}, item)
      next[field] = value
      return next
    })
    this.setData({ draft: draft })
  },

  confirmResult () {
    const session = APP.globalData.session
    if (!session) return
    const results = this.data.draft.map((item) => ({
      court: item.court,
      winner: item.winner,
      scoreA: item.scoreA,
      scoreB: item.scoreB
    }))
    try {
      const updated = king.completeRound(session, results)
      APP.setSession(updated)
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
      this.setData({ showSheet: false })
      this.computeView()
      wx.pageScrollTo({ scrollTop: 0, duration: 200 })
      wx.showToast({ title: '第 ' + this.data.lastRoundNumber + ' 轮完成', icon: 'none' })
    } catch (error) {
      wx.showModal({
        title: '还差一点',
        content: (error.validation && error.validation.join('\n')) || error.message || '结果无效',
        showCancel: false,
        confirmText: '知道了'
      })
    }
  },

  undoRound () {
    const session = APP.globalData.session
    if (!session || !session.rounds.length) return
    const roundNumber = session.rounds.length
    wx.showModal({
      title: '撤销第 ' + roundNumber + ' 轮？',
      content: '记错比分时可以回退，本轮比分和排名会一起回滚。',
      confirmText: '撤销',
      confirmColor: '#B0524A',
      success: (result) => {
        if (!result.confirm) return
        APP.setSession(king.undoLastRound(session))
        this.computeView()
        wx.showToast({ title: '已撤销第 ' + roundNumber + ' 轮', icon: 'none' })
      }
    })
  },

  goRank () {
    APP.globalData.viewSession = null
    wx.navigateTo({ url: '/pages/rank/rank' })
  },

  finishGame () {
    const session = APP.globalData.session
    if (!session) return
    wx.showModal({
      title: '结束本场比赛？',
      content: '已打 ' + session.rounds.length + ' 轮。结束后生成本场战报，并存进历史场次。',
      confirmText: '结束',
      confirmColor: '#0B3D2E',
      success: (result) => {
        if (!result.confirm) return
        const finished = king.finishSession(session)
        APP.archiveSession(finished)
        APP.globalData.viewSession = finished
        wx.redirectTo({ url: '/pages/rank/rank?view=finished' })
      }
    })
  },

  onShareAppMessage () {
    return {
      title: '匹克球国王赛 · 战报',
      path: '/pages/home/home'
    }
  }
})
