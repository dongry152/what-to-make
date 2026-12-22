// 인기 검색어 10개씩을 가져와 site/trends.json 으로 저장합니다.
// 한 곳이 실패하면 지금 홈페이지에 있는 마지막 순위와 시각을 그대로 씁니다.
import { readFile, writeFile } from "node:fs/promises";

const text = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();
const all = (html, re) => [...html.matchAll(re)].map(m => text(m[1]));

const SOURCES = [
  { name: "구글", tag: "한국", link: "https://www.google.com/search?q=",
    url: "https://trends.google.com/trending/rss?geo=KR",
    read: h => all(h, /<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g) },
  { name: "에펨코리아", tag: "남성향", link: "https://www.fmkorea.com/search.php?act=IS&is_keyword=",
    url: "https://www.fmkorea.com/",
    read: h => all(h, /data-keyword="([^"]+)"/g) },
  { name: "인스티즈", tag: "여성향", link: "https://search.naver.com/search.naver?query=",
    url: "https://www.instiz.net/include_keyword.php?id=&category=&mode=1",
    read: h => text(h).split(/(?:인기\s*)?\b\d{1,2}\.\s+/).slice(1).map(s => s.replace(/\s*인기$/, "").trim()) },
];

const get = async url => {
  const r = await fetch(url, { headers: { "User-Agent": "trend-board/1.0" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
};

// 에펨코리아는 GitHub 서버를 막아서, 매일 아침 업데이트할 때 seed.json 에 넣어 둔 순위를 씁니다.
const seed = await readFile(new URL("./seed.json", import.meta.url), "utf8").then(JSON.parse).catch(() => []);
let before = [];
if (process.env.PREV) before = await get(process.env.PREV).then(r => r.json()).catch(() => []);

const at = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  .formatToParts(new Date()).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
const now = `${at.month}/${at.day} ${at.hour}:${at.minute}`;

const lists = await Promise.all(SOURCES.map(async ({ name, tag, link, url, read }) => {
  try {
    const words = [...new Set(read(await (await get(url)).text()))].filter(w => w && w.length <= 40).slice(0, 10);
    if (words.length < 5) throw new Error(`검색어 ${words.length}개만 읽힘`);
    console.log(`${name}: ${words.join(", ")}`);
    return { name, tag, link, at: now, words };
  } catch (e) {
    console.log(`::warning::${name} 실패 (${e.message}), 지난 순위를 유지합니다`);
    return seed.find(s => s.name === name) ?? (Array.isArray(before) ? before.find(b => b.name === name) : undefined);
  }
}));

await writeFile(new URL("../site/trends.json", import.meta.url), JSON.stringify(lists.filter(Boolean)));
