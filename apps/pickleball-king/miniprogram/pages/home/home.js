'use strict'

const king = require('../../utils/king')
const store = require('../../utils/store')
const view = require('../../utils/view')

const APP = getApp()
const MAX_COURTS = king.MAX_COURTS
const MAX_PLAYERS = 24

Page({
  data: {
    players: [],
    nameInput: '',
    courts: 2,
    scoreMode: 'winner',
    targetScore: 11,
    targetOptions: [11, 15, 21],
    maxCourts: 1,
    restingCount: 0,
    settingHint: '',
    resume: null,
    lastRoster: [],
    archive: [],
    todayLabel: '',
    holes: [
      'left:30rpx;top:34rpx',
      'left:82rpx;top:22rpx',
      'left:62rpx;top:74rpx',
      'left:26rpx;top:92rpx',
      'left:106rpx;top:96rpx',
      'left:92rpx;top:52rpx'
    ]
  },

  onLoad () {
    const settings = store.loadSettings()
    const roster = APP.globalData.roster || []
    const names = roster.slice(0, MAX_PLAYERS)
    const courts = Math.min(MAX_COURTS, Math.max(1, Math.floor(names.length / 4))) || settings.courts

    this.setData({
      scoreMode: settings.scoreMode,
      targetScore: settings.targetScore,
      todayLabel: view.formatDate(Date.now()) + ' ' + this.weekdayLabel()
    })
    this.applyPlayers(names, Math.min(settings.courts, Math.max(1, Math.floor(names.length / 4))) || courts)
  },

  onShow () {
    APP.refresh()
    this.setData({ lastRoster: APP.globalData.roster || [] })
    this.refreshResume()
    this.refreshArchive()
  },

  weekdayLabel () {
    const labels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    return labels[new Date().getDay()]
  },

  buildPlayers (names) {
    return names.map((name, index) => ({
      name: name,
      initial: view.initialOf(name),
      color: view.avatarFor(index)
    }))
  },

  applyPlayers (names, courts) {
    const maxCourts = Math.min(MAX_COURTS, Math.max(1, Math.floor(names.length / 4)))
    let nextCourts = this.data.courts
    if (typeof courts === 'number' && courts > 0) nextCourts = courts
    if (nextCourts > maxCourts) nextCourts = maxCourts
    if (nextCourts < 1) nextCourts = 1
    this.setData({
      players: this.buildPlayers(names),
      courts: nextCourts
    }, () => {
      this.refreshDerived()
    })
  },

  refreshDerived () {
    const players = this.data.players
    const courts = this.data.courts
    const playing = courts * 4
    const resting = Math.max(0, players.length - playing)
    const maxCourts = Math.min(MAX_COURTS, Math.max(1, Math.floor(players.length / 4)))
    let hint = ''

    if (players.length < 4) {
      hint = '国王赛每片场地 4 人、双打配对，先凑齐 4 位球友'
    } else if (players.length % 2 === 1) {
      hint = '当前 ' + players.length + ' 人为奇数：再添加 1 人或删掉 1 人才能开赛'
    } else if (resting > 0) {
      hint = playing + ' 人上场，' + resting + ' 人排队轮空；每轮由最低场负方和排队最久的一对互换'
    } else {
      hint = '人数刚好：' + playing + ' 人全部上场，没有人轮空'
    }

    this.setData({
      restingCount: resting,
      maxCourts: maxCourts,
      settingHint: hint
    })
  },

  refreshResume () {
    const session = APP.globalData.session
    if (!session || session.status !== 'playing') {
      this.setData({ resume: null })
      return
    }
    this.setData({
      resume: {
        nextRound: session.rounds.length + 1,
        rounds: session.rounds.length,
        playerCount: session.players.length,
        courts: session.config.courts
      }
    })
  },

  refreshArchive () {
    const archive = (APP.globalData.archive || []).map((session) => {
      const summary = king.summarizeSession(session)
      return Object.assign(summary, {
        dateLabel: view.formatDate(session.endedAt || session.updatedAt || session.createdAt)
      })
    })
    this.setData({ archive: archive })
  },

  onNameInput (event) {
    this.setData({ nameInput: event.detail.value })
  },

  addPlayer () {
    const name = String(this.data.nameInput || '').trim().slice(0, king.MAX_NAME_LENGTH)
    if (!name) {
      wx.showToast({ title: '先输入球友名字', icon: 'none' })
      return
    }
    if (this.data.players.length >= MAX_PLAYERS) {
      wx.showToast({ title: '单场最多 ' + MAX_PLAYERS + ' 人', icon: 'none' })
      return
    }
    const duplicate = this.data.players.some((player) => player.name === name)
    if (duplicate) {
      wx.showToast({ title: '已经有「' + name + '」啦', icon: 'none' })
      return
    }
    const names = this.data.players.map((player) => player.name)
    names.push(name)
    const autoCourts = Math.min(MAX_COURTS, Math.floor(names.length / 4))
    const courts = autoCourts > this.data.courts ? autoCourts : this.data.courts
    this.applyPlayers(names, courts)
    this.setData({ nameInput: '' })
  },

  removePlayer (event) {
    const name = event.currentTarget.dataset.name
    const names = this.data.players
      .map((player) => player.name)
      .filter((item) => item !== name)
    const maxCourts = Math.min(MAX_COURTS, Math.max(1, Math.floor(names.length / 4)))
    this.applyPlayers(names, Math.min(this.data.courts, maxCourts))
  },

  loadRoster () {
    const roster = this.data.lastRoster || []
    if (!roster.length) return
    const names = roster.slice(0, MAX_PLAYERS)
    const courts = Math.min(MAX_COURTS, Math.max(1, Math.floor(names.length / 4)))
    this.applyPlayers(names, courts)
    wx.showToast({ title: '已载入上次名单', icon: 'none' })
  },

  clearPlayers () {
    if (!this.data.players.length) return
    wx.showModal({
      title: '清空本场名单？',
      content: '只清空当前名单，上次名单仍可一键载入。',
      confirmText: '清空',
      confirmColor: '#B0524A',
      success: (result) => {
        if (result.confirm) this.applyPlayers([], 1)
      }
    })
  },

  changeCourts (event) {
    const delta = Number(event.currentTarget.dataset.delta)
    const maxCourts = Math.min(MAX_COURTS, Math.max(1, Math.floor(this.data.players.length / 4)))
    let courts = this.data.courts + delta
    if (courts > maxCourts) {
      wx.showToast({ title: '人不够，最多 ' + maxCourts + ' 片场', icon: 'none' })
      courts = maxCourts
    }
    if (courts < 1) courts = 1
    if (courts === this.data.courts) return
    this.setData({ courts: courts }, () => this.refreshDerived())
  },

  changeScoreMode (event) {
    this.setData({ scoreMode: event.currentTarget.dataset.mode }, () => this.refreshDerived())
  },

  changeTargetScore (event) {
    this.setData({ targetScore: Number(event.currentTarget.dataset.score) })
  },

  resumeGame () {
    if (!APP.globalData.session) return
    wx.navigateTo({ url: '/pages/game/game' })
  },

  startGame () {
    const existing = APP.globalData.session
    if (existing && existing.status === 'playing') {
      wx.showModal({
        title: '已有一场没打完',
        content: '现在开始新比赛会覆盖上一场（已打 ' + existing.rounds.length + ' 轮）。确定要重新开局吗？',
        confirmText: '重新开局',
        cancelText: '取消',
        confirmColor: '#B0524A',
        success: (result) => {
          if (result.confirm) this.createAndStart()
        }
      })
      return
    }
    this.createAndStart()
  },

  createAndStart () {
    const names = this.data.players.map((player) => player.name)
    const config = {
      courts: this.data.courts,
      scoreMode: this.data.scoreMode,
      targetScore: this.data.targetScore
    }
    const check = king.validateSetup(names, config)
    if (!check.ok) {
      wx.showModal({
        title: '还不能开始',
        content: check.errors.join('\n'),
        showCancel: false,
        confirmText: '知道了'
      })
      return
    }
    try {
      const session = king.createSession({ players: names, config: config })
      APP.setSession(session)
      APP.saveRoster(names)
      store.saveSettings(config)
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
      wx.navigateTo({ url: '/pages/game/game' })
    } catch (error) {
      wx.showToast({ title: error.message || '开局失败', icon: 'none' })
    }
  },

  viewArchive (event) {
    const id = event.currentTarget.dataset.id
    const target = (APP.globalData.archive || []).find((session) => session.id === id)
    if (!target) return
    APP.globalData.viewSession = target
    wx.navigateTo({ url: '/pages/rank/rank?view=archive' })
  },

  goRank () {
    APP.globalData.viewSession = null
    wx.navigateTo({ url: '/pages/rank/rank' })
  },

  goRules () {
    wx.navigateTo({ url: '/pages/rules/rules' })
  },

  onShareAppMessage () {
    return {
      title: '匹克球国王赛 · 今晚谁当国王？',
      path: '/pages/home/home'
    }
  }
})
