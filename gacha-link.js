import crypto from "node:crypto"
import { api, bindScannedAccount, credentialPath, readCredential, scanLogin, withLoginLock } from "./login.js"
import { updateGachaRecords } from "./gacha.js"

const authEndpoint = "https://api-takumi.miyoushe.com/binding/api/genAuthKey"
const gachaEndpoint = "https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog"

async function createLink(uid, credential) {
  let region
  if (uid.startsWith("1") || uid.startsWith("2")) region = "cn_gf01"
  if (uid.startsWith("5")) region = "cn_qd01"
  if (!region) return null

  const time = Math.floor(Date.now() / 1000)
  const nonce = crypto.randomBytes(6).toString("hex").slice(0, 6)
  const digest = crypto.createHash("md5").update(`salt=d07ea534b4de60624e6fdeaab893c2f6&t=${time}&r=${nonce}`).digest("hex")
  const result = await api(authEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 miHoYoBBS/2.121.0",
      "x-rpc-app_version": "2.121.0",
      "x-rpc-client_type": "5",
      "x-rpc-device_id": crypto.randomUUID(),
      DS: `${time},${nonce},${digest}`,
      Cookie: `stuid=${credential.accountId};stoken=${credential.stoken};mid=${credential.mid}`,
    },
    body: JSON.stringify({ auth_appid: "webview_gacha", game_biz: "hk4e_cn", game_uid: Number(uid), region }),
  })
  if (result.retcode !== 0 || !result.data?.authkey) throw new Error("authorization failed")
  const params = new URLSearchParams({ authkey_ver: "1", lang: "zh-cn", gacha_type: "301", region, authkey: result.data.authkey })
  return `${gachaEndpoint}?${params}`
}

async function withGachaLink(e, command, action) {
  if (e.bot?.adapter?.id !== "Telegram" || e.message_type !== "private") return false
  const match = new RegExp(`^[\\/#]${command}(?:@([A-Za-z0-9_]+))?(?:\\s+(login))?$`).exec(e.msg)
  if (!match) return false
  if (match[1] && match[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return false
  const uid = String(await e.runtime.getUid() || "")
  if (!/^[125]\d{8}$/.test(uid)) return e.reply("请先绑定国服原神 UID, 再使用此命令.")
  return withLoginLock(e, "已有抽卡记录操作进行中, 请先等待完成.", async () => {
    try {
      const uidFile = credentialPath(e, uid)
      const accountId = e.user?.getUidData?.(uid, "gs")?.ltuid
      let credential
      if (accountId && /^\d+$/.test(String(accountId))) {
        credential = await readCredential(credentialPath(e, `account-${accountId}`))
      }
      if (!credential) credential = await readCredential(uidFile)
      let fresh = false
      if (!credential || match[2]) {
        credential = await scanLogin(e)
        fresh = true
      }
      const link = await createLink(uid, credential)
      if (!link) return e.reply("仅支持国服原神 UID.")
      if (fresh && !(await bindScannedAccount(e, credential))) return true
      await action(e, uid, link)
      return true
    } catch {
      await e.reply("操作失败. 请检查网络或重新发送 /gacha_link login 扫码, 并确认所登录账号与当前 UID 对应.")
      return true
    }
  })
}

export async function exportGachaLink(e) {
  return withGachaLink(e, "gacha_link", async (event, uid, link) => {
    const message = await event.bot.sendMessage(event.chat.id, link, { disable_web_page_preview: true, protect_content: true })
    const timer = setTimeout(async () => {
      try {
        await event.bot.deleteMessage(event.chat.id, message.message_id)
      } catch {
        logger.warn("删除抽卡链接消息失败.")
      }
    }, 30000)
    timer.unref()
  })
}

export async function updateGacha(e) {
  return withGachaLink(e, "gacha_update", updateGachaRecords)
}
