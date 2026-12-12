'use strict'

/**
 * 网页版静态校验：文件齐全、HTML 引用可解析、JS 语法正确、引擎可在 Node 里加载。
 * 用法：node scripts/validate.js
 */

const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const WEB = path.join(ROOT, 'web')
const errors = []
const warnings = []

function fail (message) {
  errors.push(message)
}

function warn (message) {
  warnings.push(message)
}

function exists (relative) {
  const file = path.join(ROOT, relative)
  if (!fs.existsSync(file)) {
    fail('缺少文件: ' + relative)
    return false
  }
  return true
}

function checkRequiredFiles () {
  ;[
    'README.md',
    'package.json',
    'engine/king.js',
    'scripts/serve.js',
    'tests/king.test.js',
    'web/index.html',
    'web/game.html',
    'web/rank.html',
    'web/rules.html',
    'web/style.css',
    'web/app.js',
    'web/home.js',
    'web/game.js',
    'web/rank.js',
    'web/store.js',
    'web/view.js'
  ].forEach(exists)
}

function checkPackageJson () {
  const file = path.join(ROOT, 'package.json')
  if (!fs.existsSync(file)) return
  try {
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!pkg.scripts || !pkg.scripts.test) fail('package.json 缺少 test 脚本')
    if (!pkg.scripts.start) fail('package.json 缺少 start 脚本')
    if (!pkg.scripts.check) fail('package.json 缺少 check 脚本')
  } catch (error) {
    fail('package.json 不是合法 JSON: ' + error.message)
  }
}

function checkHtml () {
  const pages = ['index.html', 'game.html', 'rank.html', 'rules.html']
  const scriptOrder = ['../engine/king.js', 'store.js', 'view.js', 'app.js']
  pages.forEach((page) => {
    const file = path.join(WEB, page)
    if (!fs.existsSync(file)) return
    const source = fs.readFileSync(file, 'utf8')
    if (!/<meta charset="utf-8">/i.test(source)) fail(page + ' 缺少 utf-8 meta')
    if (!/name="viewport"/.test(source)) fail(page + ' 缺少 viewport meta')
    if (!/style\.css/.test(source)) fail(page + ' 没有引用 style.css')

    const scripts = []
    const scriptPattern = /<script src="([^"]+)"><\/script>/g
    let match = scriptPattern.exec(source)
    while (match) {
      scripts.push(match[1])
      const relative = path.resolve(path.dirname(file), match[1])
      if (relative.startsWith(WEB) === false) {
        // 允许引用 web 目录之外的共享引擎
      }
      if (!fs.existsSync(relative)) fail(page + ' 引用了不存在的脚本: ' + match[1])
      match = scriptPattern.exec(source)
    }
    const needsApp = page !== 'rules.html'
    if (needsApp) {
      scriptOrder.forEach((required) => {
        if (!scripts.includes(required)) fail(page + ' 缺少脚本引用: ' + required)
      })
    }

    const linkPattern = /(?:href|src)="([^"#]+)"/g
    let link = linkPattern.exec(source)
    while (link) {
      const target = link[1]
      if (/^(https?:|mailto:|data:)/.test(target)) {
        link = linkPattern.exec(source)
        continue
      }
      const resolved = path.resolve(path.dirname(file), target)
      if (!fs.existsSync(resolved)) fail(page + ' 引用了不存在的资源: ' + target)
      link = linkPattern.exec(source)
    }
  })
}

function checkScriptSyntax () {
  const jsFiles = []
  function walk (dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.js')) jsFiles.push(full)
    })
  }
  walk(path.join(ROOT, 'web'))
  walk(path.join(ROOT, 'engine'))
  walk(path.join(ROOT, 'scripts'))
  jsFiles.forEach((file) => {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
    } catch (error) {
      fail('JS 语法错误: ' + path.relative(ROOT, file) + '\n' + String(error.stderr || error.message))
    }
  })
}

function checkEngine () {
  const king = require(path.join(ROOT, 'engine', 'king.js'))
  ;['createSession', 'getCurrentAssignment', 'completeRound', 'undoLastRound',
    'finishSession', 'computeStandings', 'validateSetup', 'buildShareText',
    'summarizeSession', 'validateRosterChange', 'applyRosterChange'].forEach((name) => {
    if (typeof king[name] !== 'function') fail('引擎缺少函数: ' + name)
  })
  const check = king.validateSetup(['甲', '乙', '丙', '丁'], { courts: 1 })
  if (!check.ok) fail('引擎校验 4 人 1 场应通过：' + check.errors.join('; '))
  const session = king.createSession({
    players: ['甲', '乙', '丙', '丁', '戊', '己'],
    config: { courts: 1, mode: 'classic', scoreMode: 'winner' },
    rng: king.createRng(1)
  })
  const assignment = king.getCurrentAssignment(session)
  if (!assignment || assignment.courts.length !== 1) fail('引擎首轮编排异常')
  if (!Array.isArray(assignment.restQueue)) fail('引擎轮空队列应为数组')
}

function main () {
  checkRequiredFiles()
  checkPackageJson()
  checkHtml()
  checkScriptSyntax()
  checkEngine()

  warnings.forEach((message) => console.log('警告: ' + message))
  if (errors.length) {
    errors.forEach((message) => console.error('错误: ' + message))
    console.error('\n静态校验失败：' + errors.length + ' 个错误')
    process.exit(1)
  }
  console.log('静态校验通过：文件齐全、HTML 引用有效、JS 语法正确、引擎可加载')
}

main()
