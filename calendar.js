const newsUrl = "https://bbs-api-static.miyoushe.com/painter/wapi/getNewsList?gids=2&page_size=50&type=3"
const headers = { Referer: "https://www.miyoushe.com/" }
let latest
let expiresAt = 0

async function latestPreview() {
  if (Date.now() < expiresAt) return latest

  // The official feed also contains wish previews and unrelated news.
  let url = newsUrl
  for (let page = 0; page < 2; page++) {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error("News request failed")
    const { retcode, data } = await response.json()
    if (retcode !== 0) throw new Error("News unavailable")
    const item = data.list.find(({ post }) => post.subject.includes("版本活动速递"))
    if (item) {
      const { post_id, subject, cover, images } = item.post
      // The overview is the first article image after the landscape cover.
      const image = images.find(src => src !== cover)
      latest = { image, caption: `${subject}\nhttps://www.miyoushe.com/ys/article/${post_id}` }
      expiresAt = Date.now() + 10 * 60 * 1000
      return latest
    }
    if (data.is_last || !data.last_id) break
    url = `${newsUrl}&last_id=${encodeURIComponent(data.last_id)}`
  }
}

export async function showCalendar(e) {
  if (e.bot?.adapter?.id !== "Telegram" || e.message_type !== "private") return false
  const match = /^[\/#]calendar(?:@([A-Za-z0-9_]+))?$/.exec(e.msg)
  if (!match) return false
  if (match[1] && match[1].toLowerCase() !== e.bot.info?.username?.toLowerCase()) return false

  let preview
  try {
    preview = await latestPreview()
  } catch {
    return e.reply("暂时无法获取米游社资讯, 请稍后重试.")
  }
  if (!preview) return e.reply("近期米游社官方资讯中未找到原神版本活动速递.")
  const { image, caption } = preview
  if (!image?.startsWith("https://upload-bbs.miyoushe.com/")) return e.reply(caption)

  try {
    const response = await fetch(image, { headers, redirect: "error", signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error("Preview unavailable")
    const photo = Buffer.from(await response.arrayBuffer())
    await e.bot.sendPhoto(e.chat.id, photo, { caption })
    return true
  } catch {
    return e.reply(caption)
  }
}
