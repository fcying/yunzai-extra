import fs from "node:fs/promises"
import { createReadStream } from "node:fs"
import path from "node:path"
import os from "node:os"
import { createServer } from "node:http"
import { pathToFileURL } from "node:url"
import { registerTelegramCommands } from "./telegram-commands.js"

const projectRoot = process.cwd()

async function getExportLog() {
  const { default: ExportLog } = await import(
    pathToFileURL(path.join(projectRoot, "plugins/genshin/model/exportLog.js")).href
  )
  return ExportLog
}

function telegramExportEvent(e) {
  const friend = Object.create(e.friend || null)
  Object.defineProperty(friend, "sendFile", {
    value: filePath => e.bot.sendDocument(e.chat.id, filePath, {}, { filename: path.basename(filePath) }),
  })

  const exportEvent = Object.create(e)
  Object.defineProperty(exportEvent, "friend", { value: friend })
  return exportEvent
}

async function backupExistingRecords(userId, uid, gameFolder) {
  const sourceDir = path.join(projectRoot, "data", gameFolder, path.basename(String(userId)), String(uid))
  let names
  try {
    names = await fs.readdir(sourceDir)
  } catch (error) {
    if (error.code === "ENOENT") return false
    throw error
  }

  const recordNames = names.filter(name => /^\d+\.json$/.test(name))
  if (!recordNames.length) return false

  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const backupDir = path.join(
    projectRoot,
    "data",
    `${gameFolder}-backups`,
    path.basename(String(userId)),
    `${uid}-${stamp}`,
  )
  await fs.mkdir(backupDir, { recursive: true })
  for (const name of recordNames) {
    await fs.copyFile(path.join(sourceDir, name), path.join(backupDir, name))
  }
  return backupDir
}

async function withLocalFileServer(filePath, callback) {
  const server = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/gacha.json") {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" })
    const stream = createReadStream(filePath)
    stream.on("error", () => response.destroy())
    stream.pipe(response)
  })

  await new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", resolve)
  })

  try {
    const address = server.address()
    return await callback(`http://127.0.0.1:${address.port}/gacha.json`)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

export async function updateGachaRecords(e, uid, link) {
  const backup = await backupExistingRecords(e.user_id, uid, "gachaJson")
  if (backup) await e.reply("更新前已备份该 UID 的现有卡池记录.")

  const { default: GachaLog } = await import(
    pathToFileURL(path.join(projectRoot, "plugins/genshin/model/gachaLog.js")).href
  )
  const updateEvent = Object.create(e)
  Object.defineProperty(updateEvent, "msg", { value: link, writable: true })
  const gacha = new GachaLog(updateEvent)
  gacha.logApi = async param => {
    const params = new URLSearchParams({
      authkey_ver: 1,
      lang: "zh-cn",
      gacha_type: 301,
      page: 1,
      size: 20,
      end_id: 0,
      ...param,
    })
    const response = await fetch(`https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog?${params}`, {
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error("gacha request failed")
    const result = await response.json()
    if (result.retcode !== 0) return { retcode: result.retcode }
    return result
  }
  await gacha.logUrl()
}

export async function exportExistingUIGF(pluginInstance) {
  const e = pluginInstance.e
  if (e.bot?.adapter?.id !== "Telegram" || e.isGroup) return false
  e.uigfver = /v2$/.test(e.msg) ? "v2" : "v4"
  return exportUIGF(pluginInstance)
}

export async function exportUIGF(pluginInstance) {
  const e = pluginInstance.e
  await registerTelegramCommands(e.bot)
  if (e.isGroup) return pluginInstance.reply("请私聊导出抽卡记录.")

  const exportEvent = e.bot?.adapter?.id === "Telegram" ? telegramExportEvent(e) : e
  const ExportLog = await getExportLog()
  const exporter = new ExportLog(exportEvent)
  const uid = await exporter.getUid()
  if (!uid) return false
  if (!exporter.getAllList().list.length) return pluginInstance.reply("当前 UID 没有可导出的抽卡记录.")

  exportEvent.uigfver = e.uigfver || "v4"
  await exporter.exportJson()
}

export async function importHelp(pluginInstance) {
  const e = pluginInstance.e
  if (e.bot?.adapter?.id !== "Telegram" || e.isGroup) return false
  await registerTelegramCommands(e.bot)
  return pluginInstance.reply("请直接在私聊中发送 UIGF 格式的 .json 文件, 无需先发导入命令.")
}

export function acceptTelegramDocument(e) {
  if (e.bot?.adapter?.id === "Telegram" && e.document?.file_id) {
    if (typeof e.msg !== "string") e.msg = ""
    return true
  }
}

export async function importTelegramJson(pluginInstance) {
  const e = pluginInstance.e
  const document = e.document
  if (e.bot?.adapter?.id !== "Telegram" || !document?.file_id) return false
  if (e.message_type !== "private") return pluginInstance.reply("请私聊发送 UIGF JSON 文件, 不要发到群里.")

  const fileName = path.basename(document.file_name || "")
  if (!fileName.toLowerCase().endsWith(".json")) return false

  await registerTelegramCommands(e.bot)
  await pluginInstance.reply("收到 JSON 文件, 正在导入抽卡记录...")

  let tempDir
  try {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "yunzai-gacha-import-"))
    const downloadedPath = await e.bot.downloadFile(document.file_id, tempDir)
    let importedJson
    try {
      importedJson = JSON.parse(await fs.readFile(downloadedPath, "utf8"))
    } catch {}

    const isStarRail = Boolean(importedJson?.hkrpg || importedJson?.info?.srgf_version)
    const uidValue = importedJson?.info?.uid ?? importedJson?.[isStarRail ? "hkrpg" : "hk4e"]?.[0]?.uid
    const uid = uidValue === undefined ? "" : String(uidValue)
    if (uid && !/^\d{9,10}$/.test(uid)) return pluginInstance.reply("JSON 中的 UID 格式不正确, 未导入.")

    const gameFolder = isStarRail ? "srJson" : "gachaJson"
    const backup = uid ? await backupExistingRecords(e.user_id, uid, gameFolder) : false
    if (backup) await pluginInstance.reply("导入前已备份该 UID 的现有卡池记录.")

    await withLocalFileServer(downloadedPath, async fileUrl => {
      const previousFile = e.file
      e.file = { name: fileName, url: fileUrl }
      try {
        const ExportLog = await getExportLog()
        await new ExportLog(e).logJson()
      } finally {
        if (previousFile === undefined) delete e.file
        else e.file = previousFile
      }
    })
  } catch {
    logger.error("Telegram UIGF JSON import failed.")
    await pluginInstance.reply("导入失败. 请检查 JSON 格式, 并查看 Yunzai 终端日志.")
  } finally {
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true })
  }
}
