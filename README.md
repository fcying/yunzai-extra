# yunzai-extra

Yunzai 扩展插件, 提供 Telegram 祈愿记录 UIGF JSON 导入、导出, 以及常用 Telegram 私聊命令注册和映射.

## 安装

需要已运行的 Yunzai, `genshin` 插件和 Telegram 适配器.

在 Yunzai 目录中克隆到插件目录:

```sh
git clone https://github.com/fcying/yunzai-extra.git plugins/yunzai-extra
```

在 Yunzai 目录执行 `pnpm install`, 然后重启 Yunzai 加载插件.

## 祈愿记录导入和导出

- 在 Telegram 私聊中直接发送 UIGF `.json` 文件导入, 或发送 `导入记录` 查看提示. 导入前会备份识别到的 UID 的现有卡池文件, 备份位于 Yunzai 的 `data/gachaJson-backups/` 或 `data/srJson-backups/`.
- 发送 `导出记录` 或 `/gacha_export` 导出 UIGF v4 JSON; 发送 `导出记录v2` 导出 v2.3 JSON.

仅在成功创建新备份后清理同一用户、同一游戏、同一 UID 的旧备份, 不运行定时任务. 最新 5 份始终保留 (含本次备份), 其余仅删除创建时间超过 90 天的备份. 保留期按备份时间计算, 不影响实际抽卡记录.

请保留原始记录备份, 并确认导入文件的 UID 和数据正确. 不要分享账号 Cookie、Token 或含 `authkey` 的链接.

## 喵喵抽卡记录和统计长图

在 `plugins/miao-plugin/config/gacha.js` 中设置以下内容并重启 Yunzai, 可取消记录、分析和统计图的显示数量限制:

```js
export const detailCfg = {
  maxLog: 0
}

export const statCfg = {
  maxVersion: 0
}
```

未设置自定义配置时, 当前版本系统默认 `maxLog: 30`, 即记录图最多显示 30 条五星记录; `maxVersion: 10`, 即统计图每张最多显示 10 期卡池. `gacha_default.js` 模板对应的值分别是 `100` 和 `18`, 只有复制为 `gacha.js` 后才会生效.

设为 `0` 会影响喵喵插件的所有抽卡记录、分析和统计图, 普通命令也会显示全部本地五星记录及统计期数. 图片较长时, Telegram 适配器可能以文件发送; 极长的图片可能渲染或发送失败. 删除自定义文件或将两个值分别改回 `30` 和 `10` 后重启, 可恢复原来的限制.

## Telegram 私聊命令

插件加载或 Telegram 账号连接时, 会尝试注册以下私聊命令, 并保留 Telegram 中已有的其他命令. 命令改名或移除后, 需要手动从 Telegram 默认及私聊范围的命令列表中删除旧名称, 避免下次注册时再次合并. 部分功能需要 `miao-plugin`、绑定 UID 或 Cookie.

| 命令 | 功能 |
| --- | --- |
| `/miao_help` | 喵喵帮助 |
| `/miao_settings` | 喵喵配置, 仅主人可用 |
| `/miao_profile_service` | 原神面板服务设置, 仅主人可用 |
| `/calendar` | 米游社最新一期原神版本活动速览图和原帖链接, 无需绑定账号 |
| `/record_gacha_character` | 角色抽卡记录 |
| `/record_gacha_weapon` | 武器抽卡记录 |
| `/record_gacha_standard` | 常驻抽卡记录 |
| `/stats_gacha` | 抽卡统计 |
| `/stats_gacha_character` | 角色池统计 |
| `/stats_gacha_weapon` | 武器池统计 |
| `/stats_gacha_standard` | 常驻池统计 |
| `/analysis_gacha` | 全部抽卡分析 |
| `/gacha_export` | 导出祈愿记录 |
| `/gacha_link` | 导出国服原神抽卡记录链接, 消息在 30 秒后尝试删除 |
| `/gacha_update` | 更新国服原神抽卡记录 |
| `/profile_update` | 当前原神 UID 已绑定 Cookie 时通过米游社更新全部角色面板, 否则更新游戏展柜中的角色 |
| `/character_stats` | 练度统计 |
| `/bind_uid` | 绑定原神 UID |
| `/uid` | 查看已绑定的原神 UID; 发送 `/uid 序号` 切换 |
| `/ck_login` | 扫码登录米游社, 绑定 Cookie 并保存 stoken |
| `/ck_show` | 查看绑定的 Cookie, 回复含完整凭据, 请勿分享 |
| `/ck_delete` | 删除当前 UID 对应的 Cookie 绑定, 不删除 stoken |
| `/set_master` | 申请主人权限 |
| `/restart` | 重启 Yunzai, 仅主人可用 |
| `/update_all` | 更新 Yunzai 和全部插件, 仅主人可用 |

使用 `/ck_login` 扫码登录后, 插件会通过 genshin 绑定米游社 Cookie, 并将 stoken 保存在 `data/yunzai-extra/stokens/`. `/gacha_link` 和 `/gacha_update` 可复用同账号的 stoken; 未保存时也会提示扫码并绑定 Cookie. 使用前需绑定对应的国服原神 UID. 更换账号或 stoken 失效时, 发送 `/ck_login` 重新扫码. `/gacha_update` 更新前会备份该 UID 的现有记录. stoken 和链接均为敏感凭据, 请勿分享, 并限制服务器和该目录的访问权限.

抽卡记录链接也可直接在私聊中发送, 由 genshin 插件处理.

发送 `/bind_uid` 后按提示输入原神 UID, 或直接发送 `/bind_uid 你的UID`.

`/calendar` 显示官方已公布的当期活动时间, 包括尚未开始的活动, 不受喵喵 `#日历` 的 13 天窗口限制. 官方分期发布, 不代表整个版本的全部安排. 图片发送失败时可打开原帖查看.

面板服务设置示例: `/miao_profile_service 2` 选择 Enka, `/miao_profile_service 112` 分别设置国服、B服和外服. 单独发送 `/miao_profile_service` 查看参数说明, 不会修改配置. 设置操作由喵喵插件检查主人权限.

申请主人权限时, 需从 Yunzai 终端获取验证码并在同一私聊中发送. 不要分享验证码.

Yunzai 原生主程序更新会先还原 `package.json` 和 `pnpm-workspace.yaml` 的本地改动; 更新后可能安装依赖并重启. 请先备份需要保留的改动.

## 文件

- `index.js`: Yunzai 插件入口和命令路由.
- `gacha.js`: 祈愿记录导入、导出和备份.
- `gacha-link.js`: 抽卡链接生成和记录更新.
- `login.js`: 米游社扫码登录、Cookie 绑定和 stoken 保存.
- `calendar.js`: 米游社原神版本活动速览.
- `telegram-commands.js`: Telegram 命令菜单注册和消息映射.
