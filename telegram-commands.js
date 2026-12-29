const registeredTelegramBots = new WeakSet()

const commands = [
  { command: "miao_help", description: "喵喵帮助", message: "#喵喵帮助" },
  { command: "miao_settings", description: "喵喵配置 (仅主人)", message: "#喵喵设置" },
  { command: "miao_profile_service", description: "设置原神面板服务 (仅主人)" },
  { command: "calendar", description: "原神版本活动速览" },
  { command: "record_gacha_character", description: "角色抽卡记录", message: "角色记录" },
  { command: "record_gacha_weapon", description: "武器抽卡记录", message: "武器记录" },
  { command: "record_gacha_standard", description: "常驻抽卡记录", message: "常驻记录" },
  { command: "stats_gacha", description: "抽卡统计", message: "抽卡统计" },
  { command: "stats_gacha_character", description: "角色池统计", message: "角色池统计" },
  { command: "stats_gacha_weapon", description: "武器池统计", message: "武器池统计" },
  { command: "stats_gacha_standard", description: "常驻池统计", message: "常驻统计" },
  { command: "analysis_gacha", description: "全部抽卡分析", message: "全部抽卡分析" },
  { command: "gacha_export", description: "导出祈愿记录" },
  { command: "gacha_link", description: "导出国服抽卡记录链接" },
  { command: "gacha_update", description: "更新原神抽卡记录" },
  { command: "profile_update", description: "更新角色面板", message: "#更新面板" },
  { command: "character_stats", description: "练度统计", message: "#练度统计" },
  { command: "bind_uid", description: "绑定原神 UID", message: "#绑定uid" },
  { command: "uid", description: "查看或切换已绑定的 UID", message: "#uid" },
  { command: "ck_login", description: "扫码登录并绑定米游社" },
  { command: "ck_show", description: "查看绑定的 Cookie", message: "#我的ck" },
  { command: "ck_delete", description: "删除当前绑定的 Cookie", message: "#删除Cookie" },
  { command: "set_master", description: "申请主人权限", message: "#设置主人" },
  { command: "restart", description: "重启 Yunzai (仅主人)", message: "#重启" },
  { command: "update_all", description: "更新 Yunzai 和全部插件 (仅主人)", message: "#全部更新" },
]

const commandNames = new Set(commands.map(command => command.command))
const commandMessages = new Map(commands.filter(command => command.message).map(command => [command.command, command.message]))

export function mapTelegramCommand(e) {
  if (e.bot?.adapter?.id !== "Telegram" || e.message_type !== "private" || typeof e.msg !== "string") return
  const bindUid = /^[\/#]bind_uid(?:@([A-Za-z0-9_]+))?\s+([1-9][0-9]{7,8}|1[0-9]{9})$/.exec(e.msg)
  if (bindUid) {
    if (bindUid[1] && bindUid[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return
    e.msg = `#绑定uid ${bindUid[2]}`
    e.original_msg = e.msg
    return
  }
  const uid = /^[\/#]uid(?:@([A-Za-z0-9_]+))?\s+([0-9]{1,2})$/.exec(e.msg)
  if (uid) {
    if (uid[1] && uid[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return
    e.msg = `#uid${uid[2]}`
    e.original_msg = e.msg
    return
  }
  const profileService = /^[\/#]miao_profile_service(?:@([A-Za-z0-9_]+))?\s+([0-4]{1,3})$/.exec(e.msg)
  if (profileService) {
    if (profileService[1] && profileService[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return
    e.msg = `#喵喵设置面板服务${profileService[2]}`
    e.original_msg = e.msg
    return
  }
  const match = /^[\/#]([a-z0-9_]+)(?:@([A-Za-z0-9_]+))?$/.exec(e.msg)
  if (!match) return
  if (match[2] && match[2].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return
  let message = commandMessages.get(match[1])
  if (!message) return
  if (match[1] === "profile_update") {
    const current = e.user?.getUidData("", "gs")
    if (current?.type === "ck") message = "#米游社更新面板"
  }
  e.msg = message
  e.original_msg = message
}

export async function registerTelegramCommands(bot) {
  if (bot?.adapter?.id !== "Telegram" || registeredTelegramBots.has(bot)) return

  try {
    const existing = new Map()
    for (const form of [{}, { scope: { type: "all_private_chats" } }]) {
      for (const command of await bot.getMyCommands(form)) {
        if (!commandNames.has(command.command)) existing.set(command.command, command)
      }
    }

    for (const { command, description } of commands) {
      existing.set(command, { command, description })
    }

    await bot.setMyCommands([...existing.values()], { scope: { type: "all_private_chats" } })
    registeredTelegramBots.add(bot)
  } catch {
    logger.error("注册 Telegram 命令菜单失败.")
  }
}
