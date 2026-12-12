'use strict'

/**
 * 小程序静态校验：不依赖微信开发者工具，检查项目结构、JSON 合法性和 WXML 绑定的事件是否存在。
 * 用法：node scripts/validate.js
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const MINIPROGRAM = path.join(ROOT, 'miniprogram')
const errors = []
const warnings = []

function fail (message) {
  errors.push(message)
}

function warn (message) {
  warnings.push(message)
}

function readJson (file) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    return JSON.parse(raw)
  } catch (error) {
    fail(path.relative(ROOT, file) + ' 不是合法 JSON: ' + error.message)
    return null
  }
}

function walk (dir, extension, list) {
  list = list || []
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, extension, list)
    else if (entry.name.endsWith(extension)) list.push(full)
  })
  return list
}

function checkJsonFiles () {
  const files = walk(MINIPROGRAM, '.json')
  if (!files.length) fail('miniprogram 目录下没有 JSON 文件')
  files.forEach((file) => readJson(file))
}

function checkProject () {
  const projectFile = path.join(ROOT, 'project.config.json')
  if (!fs.existsSync(projectFile)) {
    fail('缺少 project.config.json')
    return
  }
  const project = readJson(projectFile)
  if (!project) return
  if (project.miniprogramRoot !== 'miniprogram/') {
    fail('project.config.json 的 miniprogramRoot 应为 "miniprogram/"')
  }
  if (!fs.existsSync(path.join(ROOT, 'miniprogram', 'app.json'))) {
    fail('miniprogram/app.json 不存在')
  }
  if (!project.appid) warn('project.config.json 未填写 appid')
}

function checkPages () {
  const app = readJson(path.join(MINIPROGRAM, 'app.json'))
  if (!app) return
  if (!Array.isArray(app.pages) || app.pages.length === 0) {
    fail('app.json 的 pages 为空')
    return
  }
  const seen = {}
  app.pages.forEach((page) => {
    if (seen[page]) fail('app.json 页面重复: ' + page)
    seen[page] = true
    const base = path.join(MINIPROGRAM, page)
    ;['.js', '.json', '.wxml', '.wxss'].forEach((extension) => {
      if (!fs.existsSync(base + extension)) fail('页面缺少文件: ' + page + extension)
    })
  })

  // tabBar 里引用的页面必须存在
  if (app.tabBar && Array.isArray(app.tabBar.list)) {
    app.tabBar.list.forEach((item) => {
      if (!app.pages.includes(item.pagePath)) fail('tabBar 页面未在 pages 中: ' + item.pagePath)
    })
  }
}

function checkWxmlBindings () {
  const pages = walk(MINIPROGRAM, '.wxml')
  pages.forEach((wxmlFile) => {
    const jsFile = wxmlFile.replace(/\.wxml$/, '.js')
    const source = fs.readFileSync(wxmlFile, 'utf8')
    if (!source.trim()) fail(path.relative(ROOT, wxmlFile) + ' 是空文件')
    if (!fs.existsSync(jsFile)) return
    const script = fs.readFileSync(jsFile, 'utf8')
    const handlerPattern = /\b(?:bind|catch)(?::)?(?:tap|input|confirm|change|scrolltolower|longpress|blur|focus)\s*=\s*"([A-Za-z_$][\w$]*)"/g
    let match = handlerPattern.exec(source)
    while (match) {
      const name = match[1]
      const declared = new RegExp('(?:^|[\\s,{])' + name + '\\s*(?:\\(|:)', 'm').test(script) ||
        new RegExp('\\b' + name + '\\s*\\(', 'm').test(script)
      if (!declared) fail(path.relative(ROOT, wxmlFile) + ' 绑定了不存在的事件处理函数: ' + name)
      match = handlerPattern.exec(source)
    }
  })
}

function checkAppJs () {
  const appFile = path.join(MINIPROGRAM, 'app.js')
  if (!fs.existsSync(appFile)) {
    fail('缺少 miniprogram/app.js')
    return
  }
  if (!fs.readFileSync(appFile, 'utf8').includes('App(')) {
    fail('miniprogram/app.js 没有调用 App()')
  }
}

function checkUtils () {
  ;['utils/king.js', 'utils/store.js', 'utils/view.js'].forEach((relative) => {
    const file = path.join(MINIPROGRAM, relative)
    if (!fs.existsSync(file)) fail('缺少工具模块: ' + relative)
  })
}

function main () {
  checkProject()
  checkJsonFiles()
  checkPages()
  checkAppJs()
  checkUtils()
  checkWxmlBindings()

  if (warnings.length) {
    warnings.forEach((message) => console.log('警告: ' + message))
  }
  if (errors.length) {
    errors.forEach((message) => console.error('错误: ' + message))
    console.error('\n静态校验失败：' + errors.length + ' 个错误')
    process.exit(1)
  }
  console.log('静态校验通过：JSON 合法、页面文件齐全、WXML 事件绑定均存在')
}

main()
