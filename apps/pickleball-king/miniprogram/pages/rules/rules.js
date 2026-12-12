'use strict'

Page({
  goHome () {
    wx.reLaunch({ url: '/pages/home/home' })
  },

  onShareAppMessage () {
    return {
      title: '匹克球国王赛 · 玩法规则',
      path: '/pages/home/home'
    }
  }
})
