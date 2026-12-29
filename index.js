import {
  acceptTelegramDocument,
  exportExistingUIGF,
  exportUIGF,
  importHelp,
  importTelegramJson,
} from "./gacha.js"
import { mapTelegramCommand, registerTelegramCommands } from "./telegram-commands.js"
import { exportGachaLink, updateGacha } from "./gacha-link.js"
import { qrLogin } from "./login.js"
import { showCalendar } from "./calendar.js"

const plugin = globalThis.plugin

export class YSGachaEnhancer extends plugin {
  constructor() {
    super({
      name: "原神祈愿功能增强",
      dsc: "Telegram UIGF 祈愿记录 JSON 导入导出",
      event: "message",
      priority: 1,
      rule: [
        { reg: "^[/#]miao_profile_service(?:@[A-Za-z0-9_]+)?(?:\\s+.*)?$", fnc: "profileServiceHelp" },
        { reg: "^[/#]bind_uid(?:@[A-Za-z0-9_]+)?\\s+.*$", fnc: "bindUidHelp" },
        { reg: "^#?(?:原神|星铁)?(?:强制)?导入记录(?:json)?$", fnc: "importHelp" },
        { reg: "^#?(?:原神|星铁)?(?:强制)?导出记录(?:json)?(?:v2|v4)?$", fnc: "exportExistingUIGF" },
        { reg: "^#?导出抽卡JSON$", fnc: "exportUIGF" },
        { reg: "^[/#]gacha_export(?:@[A-Za-z0-9_]+)?$", fnc: "exportUIGF" },
        { reg: "^[/#]gacha_link(?:@[A-Za-z0-9_]+)?(?:\\s+login)?$", fnc: "exportGachaLink" },
        { reg: "^[/#]gacha_update(?:@[A-Za-z0-9_]+)?(?:\\s+login)?$", fnc: "updateGacha" },
        { reg: "^[/#]ck_login(?:@[A-Za-z0-9_]+)?$", fnc: "qrLogin" },
        { reg: "^[/#]calendar(?:@[A-Za-z0-9_]+)?$", fnc: "showCalendar" },
        { reg: "^#?导入抽卡JSON$", fnc: "importHelp" },
        { reg: "^$", fnc: "importTelegramJson", log: false },
      ],
    })
  }

  init() {
    const onConnect = ({ self_id }) => { void registerTelegramCommands(Bot[self_id]) }
    Bot.on("connect", onConnect)
    for (const id of Bot.uin) void registerTelegramCommands(Bot[id])
    this.addCleanup(() => Bot.off("connect", onConnect))
  }

  accept(e) {
    mapTelegramCommand(e)
    return acceptTelegramDocument(e)
  }

  async profileServiceHelp() {
    const e = this.e
    if (e.bot?.adapter?.id !== "Telegram" || e.message_type !== "private") return false
    const match = /^[\/#]miao_profile_service(?:@([A-Za-z0-9_]+))?(?:\s+.*)?$/.exec(e.msg)
    if (match?.[1] && match[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return false
    return this.reply("用法: /miao_profile_service 0-4. 0 自动, 1 喵Api, 2 Enka, 3 MiniGG, 4 Hutao-Enka. 可使用三位数字分别设置国服、B服和外服, 例如 112.")
  }

  async bindUidHelp() {
    const e = this.e
    if (e.bot?.adapter?.id !== "Telegram" || e.message_type !== "private") return false
    const match = /^[\/#]bind_uid(?:@([A-Za-z0-9_]+))?\s+.*$/.exec(e.msg)
    if (match?.[1] && match[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return false
    return this.reply("UID 格式不正确. 请发送 /bind_uid 后按提示输入, 或发送 /bind_uid 你的原神UID.")
  }

  async exportExistingUIGF() {
    return exportExistingUIGF(this)
  }

  async exportUIGF() {
    return exportUIGF(this)
  }

  async exportGachaLink() {
    return exportGachaLink(this.e)
  }

  async updateGacha() {
    return updateGacha(this.e)
  }

  async qrLogin() {
    return qrLogin(this.e)
  }

  async showCalendar() {
    return showCalendar(this.e)
  }

  async importHelp() {
    return importHelp(this)
  }

  async importTelegramJson() {
    return importTelegramJson(this)
  }
}
