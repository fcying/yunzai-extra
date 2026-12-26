import crypto from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { setTimeout as delay } from "node:timers/promises"
import QRCode from "qrcode"

const pending = new Set()
const passport = "https://passport-api.mihoyo.com/account/ma-cn-passport/app"
const credentialRoot = path.join(process.cwd(), "data", "yunzai-extra", "stokens")

class LoginError extends Error {}

function errorCode(result) {
  if (typeof result?.retcode === "number" && Number.isSafeInteger(result.retcode)) {
    return ` (错误码 ${result.retcode})`
  }
  return ""
}

export function credentialPath(e, uid) {
  const account = String(e.self_id).replace(/[^a-zA-Z0-9_-]/g, "_")
  const user = String(e.user_id).replace(/[^a-zA-Z0-9_-]/g, "_")
  return path.join(credentialRoot, account, user, `${uid}.json`)
}

export async function readCredential(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"))
  } catch (error) {
    if (error.code === "ENOENT") return null
    throw error
  }
}

async function saveCredential(file, credential) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${crypto.randomBytes(8).toString("hex")}.tmp`
  try {
    await fs.writeFile(temporary, JSON.stringify(credential), { mode: 0o600, flag: "wx" })
    await fs.rename(temporary, file)
  } finally {
    await fs.rm(temporary, { force: true })
  }
}

export async function api(url, options, phase = "米游社接口") {
  let response
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) })
  } catch {
    throw new LoginError(`${phase}请求失败, 请检查网络.`)
  }
  if (!response.ok) throw new LoginError(`${phase}请求失败 (HTTP ${response.status}).`)
  try {
    return await response.json()
  } catch {
    throw new LoginError(`${phase}返回的数据无法解析.`)
  }
}

export async function scanLogin(e) {
  const deviceId = crypto.randomBytes(8).toString("hex")
  const headers = {
    "User-Agent": "HYPContainer/1.3.3.182",
    "x-rpc-app_id": "ddxf5dufpuyo",
    "x-rpc-client_type": "3",
    "x-rpc-device_id": deviceId,
    "Content-Type": "application/json",
  }
  const qr = await api(`${passport}/createQRLogin`, { method: "POST", headers, body: "{}" }, "创建二维码")
  if (qr.retcode !== 0 || !qr.data?.url || !qr.data?.ticket) {
    throw new LoginError(`创建二维码失败${errorCode(qr)}.`)
  }
  const image = await QRCode.toBuffer(qr.data.url)
  const message = await e.bot.sendPhoto(e.chat.id, image, { caption: "请使用米游社扫描并确认登录. 二维码仅供本人使用.", protect_content: true }, { filename: "login.png", contentType: "image/png" })

  try {
    for (let i = 0; i < 60; i++) {
      await delay(3000)
      const status = await api(`${passport}/queryQRLoginStatus`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ticket: qr.data.ticket }),
      }, "扫码状态查询")
      if (status.retcode !== 0) throw new LoginError(`扫码状态查询失败${errorCode(status)}.`)
      if (status.data?.status !== "Confirmed") continue
      const info = status.data.user_info
      const token = status.data.tokens?.find(item => item.token_type === 1 || item.name === "stoken" || item.name === "stoken_v2")?.token
      const accountId = info?.aid || info?.uid || info?.account_id
      if (!/^\d+$/.test(String(accountId || "")) || !token || !info?.mid) {
        throw new LoginError("扫码已确认, 但返回的账号或 stoken 信息不完整.")
      }
      return { accountId: String(accountId), stoken: token, mid: info.mid }
    }
    throw new LoginError("等待扫码确认超时, 请重新扫码.")
  } finally {
    try {
      await e.bot.deleteMessage(e.chat.id, message.message_id)
    } catch {
      logger.warn("删除米游社登录二维码消息失败.")
    }
  }
}

async function exchangeToken(credential, type) {
  const body = JSON.stringify({
    dst_token_type: type,
    src_token: { token: credential.stoken, token_type: 1 },
    mid: credential.mid,
  })
  const time = Math.floor(Date.now() / 1000)
  const nonce = crypto.randomBytes(6).toString("hex").slice(0, 6)
  const digest = crypto.createHash("md5").update(`salt=JwYDpKvLj6MrMqqYU6jTKF17KNO2PXoS&t=${time}&r=${nonce}&b=${body}&q=`).digest("hex")
  let name = "Cookie Token"
  if (type === 2) name = "ltoken"
  const result = await api("https://passport-api.mihoyo.com/account/ma-cn-session/app/exchange", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/103.0.5060.129 Mobile Safari/537.36 miHoYoBBS/2.106.2",
      "x-rpc-app_version": "2.106.2",
      "x-rpc-client_type": "2",
      "x-rpc-app_id": "bll8iq97cem8",
      "x-rpc-device_id": crypto.randomBytes(16).toString("hex").toUpperCase(),
      "x-rpc-device_name": "Mihoyo Capture",
      "x-rpc-device_model": "Mi 14",
      "x-rpc-game_biz": "bbs_cn",
      "x-rpc-sdk_version": "2.44.0",
      "x-rpc-account_version": "2.44.0",
      "x-rpc-lifecycle_id": crypto.randomBytes(5).toString("hex"),
      DS: `${time},${nonce},${digest}`,
    },
    body,
  }, `获取 ${name}`)
  if (Number(result.retcode) !== 0 || !result.data?.token?.token) {
    throw new LoginError(`获取 ${name} 失败${errorCode(result)}.`)
  }
  return result.data.token.token
}

export async function bindScannedAccount(e, credential) {
  const ltoken = await exchangeToken(credential, 2)
  const cookieToken = await exchangeToken(credential, 4)
  const cookie = []
  if (ltoken.startsWith("v2_")) {
    cookie.push(`ltoken_v2=${ltoken}`, `ltuid_v2=${credential.accountId}`, `ltmid_v2=${credential.mid}`)
  } else {
    cookie.push(`ltoken=${ltoken}`, `ltuid=${credential.accountId}`)
  }
  if (cookieToken.startsWith("v2_")) {
    cookie.push(`cookie_token_v2=${cookieToken}`, `account_id_v2=${credential.accountId}`, `account_mid_v2=${credential.mid}`)
  } else {
    cookie.push(`cookie_token=${cookieToken}`)
  }

  const { default: User } = await import(
    pathToFileURL(path.join(process.cwd(), "plugins/genshin/model/user.js")).href
  )
  const bindingEvent = Object.create(e)
  let bound = false
  Object.defineProperty(bindingEvent, "ck", { value: cookie.join(";"), writable: true })
  Object.defineProperty(bindingEvent, "reply", {
    value: async message => {
      if (typeof message === "string" && message.startsWith("绑定Cookie成功")) bound = true
    },
  })
  try {
    await new User(bindingEvent).bing()
  } catch (error) {
    let kind = "Error"
    if (error instanceof TypeError) kind = "TypeError"
    logger.error(`genshin Cookie 绑定过程异常 (${kind}).`)
    throw new LoginError("调用 genshin 绑定流程时发生异常. 请查看 Yunzai 日志中的绑定阶段信息.")
  }
  if (!bound) throw new LoginError("genshin 拒绝绑定 Cookie. 请确认米游社账号已绑定游戏角色.")

  try {
    await saveCredential(credentialPath(e, `account-${credential.accountId}`), credential)
  } catch {
    await e.reply("Cookie 已绑定, 但 stoken 保存失败. 请检查服务器存储后重新扫码.")
    return false
  }
  return true
}

async function scanAndBind(e) {
  const credential = await scanLogin(e)
  if (!(await bindScannedAccount(e, credential))) return false
  return credential
}

export async function withLoginLock(e, message, action) {
  const identity = `${e.self_id}:${e.user_id}`
  if (pending.has(identity)) return e.reply(message)
  pending.add(identity)
  try {
    return await action()
  } finally {
    pending.delete(identity)
  }
}

export async function qrLogin(e) {
  if (e.bot?.adapter?.id !== "Telegram" || e.message_type !== "private") return false
  const match = /^[\/#]ck_login(?:@([A-Za-z0-9_]+))?$/.exec(e.msg)
  if (!match) return false
  if (match[1] && match[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return false
  return withLoginLock(e, "已有扫码登录或抽卡记录操作进行中, 请先等待完成.", async () => {
    try {
      const credential = await scanAndBind(e)
      if (!credential) return true
      await e.reply("米游社 Cookie 已绑定, stoken 已保存. 可以使用 /uid 查看绑定的游戏 UID.")
      return true
    } catch (error) {
      if (error instanceof LoginError) {
        await e.reply(`${error.message} 如绑定过程已开始, 请用 /uid 检查结果.`)
      } else {
        let kind = "Error"
        if (error instanceof TypeError) kind = "TypeError"
        logger.error(`米游社扫码登录过程异常 (${kind}).`)
        await e.reply("扫码登录过程发生异常. 请查看 Yunzai 日志中的登录阶段信息, 并用 /uid 检查绑定结果.")
      }
      return true
    }
  })
}
