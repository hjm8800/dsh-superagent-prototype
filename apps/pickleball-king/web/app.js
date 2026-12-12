/**
 * 网页版通用工具：页面导航、轻提示、确认弹窗、复制战绩、演示数据。
 */
;(function (root) {
  'use strict'

  var document = root.document
  var King = root.King
  var Store = root.PKStore
  var View = root.PKView

  var PK = {}

  PK.King = King
  PK.store = Store
  PK.view = View

  PK.param = function (name) {
    try {
      return new root.URLSearchParams(root.location.search).get(name)
    } catch (error) {
      return null
    }
  }

  PK.$ = function (selector, scope) {
    return (scope || document).querySelector(selector)
  }

  PK.$$ = function (selector, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(selector))
  }

  PK.escape = function (text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  PK.go = function (url) {
    root.location.href = url
  }

  var toastTimer = null
  PK.toast = function (message) {
    var box = PK.$('#toast')
    if (!box) {
      box = document.createElement('div')
      box.id = 'toast'
      box.className = 'toast'
      document.body.appendChild(box)
    }
    box.textContent = message
    box.classList.add('toast--show')
    if (toastTimer) root.clearTimeout(toastTimer)
    toastTimer = root.setTimeout(function () {
      box.classList.remove('toast--show')
    }, 2200)
  }

  /** 返回 Promise<boolean> 的确认弹窗；cancelText 传 null 时只有一个确认按钮。 */
  PK.confirm = function (options) {
    options = options || {}
    return new Promise(function (resolve) {
      var mask = document.createElement('div')
      mask.className = 'modal'
      var cancelHtml = options.cancelText === null
        ? ''
        : '<button type="button" class="ghost-btn" data-action="cancel">' + PK.escape(options.cancelText || '取消') + '</button>'
      mask.innerHTML =
        '<div class="modal__mask" data-action="cancel"></div>' +
        '<div class="modal__box">' +
        '  <h3 class="modal__title">' + PK.escape(options.title || '确认') + '</h3>' +
        '  <p class="modal__text">' + PK.escape(options.message || '').replace(/\n/g, '<br>') + '</p>' +
        '  <div class="modal__actions">' +
        cancelHtml +
        '    <button type="button" class="primary-btn primary-btn--sm" data-action="ok">' + PK.escape(options.confirmText || '确定') + '</button>' +
        '  </div>' +
        '</div>'
      document.body.appendChild(mask)
      root.setTimeout(function () { mask.classList.add('modal--show') }, 10)

      function close (value) {
        mask.classList.remove('modal--show')
        root.setTimeout(function () {
          if (mask.parentNode) mask.parentNode.removeChild(mask)
        }, 180)
        resolve(value)
      }

      mask.addEventListener('click', function (event) {
        var action = event.target.getAttribute('data-action')
        if (!action) return
        close(action === 'ok')
      })
    })
  }

  PK.copy = function (text) {
    function fallback () {
      var area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      try {
        document.execCommand('copy')
        PK.toast('战绩已复制，去群里粘贴吧')
      } catch (error) {
        PK.toast('复制失败，请手动复制')
      }
      document.body.removeChild(area)
    }
    if (root.navigator.clipboard && root.navigator.clipboard.writeText) {
      root.navigator.clipboard.writeText(text).then(function () {
        PK.toast('战绩已复制，去群里粘贴吧')
      }).catch(fallback)
    } else {
      fallback()
    }
  }

  PK.formatDate = View.formatDate
  PK.formatTime = View.formatTime

  /** 演示数据：只在 URL 带 ?demo=xxx 时写入 localStorage，方便截图和体验。 */
  function buildDemoSessions () {
    var now = Date.now()
    var names = ['阿强', '小雨', '老王', '晓婷', '大刘', '阿杰', '子豪', '小美', '阿凯', '玲玲', '老陈', '林姐']

    function build (playerNames, config, seed, rounds, startedAt) {
      var players = playerNames.map(function (name, index) {
        return { id: 'p' + (index + 1), name: name }
      })
      var session = King.createSession({
        players: players,
        config: config,
        rng: King.createRng(seed),
        now: startedAt
      })
      for (var round = 0; round < rounds; round++) {
        var assignment = King.getCurrentAssignment(session)
        var results = assignment.courts.map(function (court, index) {
          var winner = (round + index) % 2 === 0 ? 'A' : 'B'
          var loserScore = 4 + ((round * 3 + index * 2) % 6)
          return {
            court: court.court,
            winner: winner,
            scoreA: winner === 'A' ? config.targetScore : loserScore,
            scoreB: winner === 'B' ? config.targetScore : loserScore
          }
        })
        session = King.completeRound(session, results, startedAt + (round + 1) * 60000)
      }
      return session
    }

    var playing = build(
      names.slice(0, 10),
      { courts: 2, mode: 'classic', scoreMode: 'points', targetScore: 11 },
      2026121201,
      3,
      now - 75 * 60 * 1000
    )
    var playingLadder = build(
      names.slice(0, 10),
      { courts: 2, mode: 'ladder', scoreMode: 'points', targetScore: 11 },
      2026121203,
      3,
      now - 45 * 60 * 1000
    )
    var finished = King.finishSession(build(
      names,
      { courts: 3, mode: 'classic', scoreMode: 'points', targetScore: 11 },
      2026121202,
      4,
      now - 26 * 60 * 60 * 1000
    ), now - 25 * 60 * 60 * 1000)

    return {
      roster: names,
      settings: { courts: 2, mode: 'classic', scoreMode: 'points', targetScore: 11 },
      playing: playing,
      playingLadder: playingLadder,
      finished: finished
    }
  }

  /**
   * 根据 kind 写入演示数据，返回 kind。
   * 注意：会覆盖本地数据，只用于体验/截图，正常使用不要带 ?demo 参数。
   */
  PK.applyDemo = function (kind) {
    if (!kind) return null
    if (kind === 'empty') {
      Store.clearAll()
      return kind
    }
    var data = buildDemoSessions()
    if (kind === 'home') {
      Store.saveRoster(data.roster.slice(0, 10))
      Store.saveSettings(data.settings)
      Store.clearSession()
      Store.addArchive(data.finished)
    } else if (kind === 'game' || kind === 'result' || kind === 'rank') {
      Store.saveRoster(data.roster)
      Store.saveSettings(data.settings)
      Store.saveSession(data.playing)
      Store.addArchive(data.finished)
    } else if (kind === 'ladder') {
      Store.saveRoster(data.roster)
      Store.saveSettings({ courts: 2, mode: 'ladder', scoreMode: 'points', targetScore: 11 })
      Store.saveSession(data.playingLadder)
      Store.addArchive(data.finished)
    } else if (kind === 'report') {
      Store.saveRoster(data.roster)
      Store.saveSettings(data.settings)
      Store.clearSession()
      Store.addArchive(data.finished)
    }
    return kind
  }

  PK.avatars = View.AVATAR_COLORS

  root.PK = PK
})(window)
