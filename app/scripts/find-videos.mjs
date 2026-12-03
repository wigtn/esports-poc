// 분석 대상 선수의 대회 영상 후보를 유튜브 공식 API로 찾아 목록으로 만든다.
// 영상 파일은 내려받지 않는다(유튜브 약관). 영상 ID·제목·채널·날짜·길이·앱 안 재생 가능 여부만 모은다.
//
// 실행: YOUTUBE_API_KEY=... node scripts/find-videos.mjs [players.json 경로]
//   - 선수 명단은 분석 데이터 players.json에서 읽는다(기본: fixtures/sample/players.json). 코드에 이름을 쓰지 않는다.
//   - 결과: out/video-candidates.json, out/video-candidates.csv
//   - 쿼터: 검색 1번 = 100, 영상 정보 50개 = 1. 선수 5명 × 검색어 2개 ≈ 1,000 (하루 기본 10,000)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KEY = process.env.YOUTUBE_API_KEY;
if (!KEY) {
  console.error("YOUTUBE_API_KEY 환경 변수가 없습니다. 구글 클라우드 콘솔에서 YouTube Data API v3 키를 만들어 넣으세요.");
  process.exit(1);
}
const playersPath = process.argv[2] ?? join(ROOT, "fixtures", "sample", "players.json");
const { players } = JSON.parse(readFileSync(playersPath, "utf8"));

// 캐릭터 영문 이름: 유튜브 제목은 대부분 영문이라 character_key로 검색한다 (bryan, fahkumram, zafina …)
// 영문 검색 이름: 이름이 영문이면 그대로, 아니면 person_name, 그것도 없으면 player_key (knee, lowhigh …)
const ascii = (x) => typeof x === "string" && /^[\x00-\x7F]+$/.test(x);
const searchName = (p) => (ascii(p.name) ? p.name : ascii(p.person_name) ? p.person_name : p.player_key.replace(/_/g, " "));
const queriesFor = (p) => {
  const name = searchName(p);
  const ch = p.character_key.replace(/_/g, " ");
  return [`${name} ${ch} Tekken 8`, `${name} Tekken 8 top 8`];
};

const api = async (path, params) => {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries({ ...params, key: KEY })) url.searchParams.set(k, String(v));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
};

const iso = (d) => {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d ?? "") ?? [];
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
};

// 검색 결과 제목은 &amp; 같은 HTML 기호로 온다
const unescape = (t) => t.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

const found = new Map(); // videoId → 후보
for (const p of players) {
  for (const q of queriesFor(p)) {
    const r = await api("search", { part: "snippet", type: "video", q, maxResults: 25, order: "relevance", videoDuration: "long" });
    for (const it of r.items ?? []) {
      const id = it.id.videoId;
      const c = found.get(id) ?? { youtube_id: id, title: unescape(it.snippet.title), channel: unescape(it.snippet.channelTitle), published: it.snippet.publishedAt.slice(0, 10), players: new Set(), queries: new Set() };
      c.players.add(p.player_key);
      c.queries.add(q);
      found.set(id, c);
    }
    console.log(`검색 "${q}": ${r.items?.length ?? 0}개`);
  }
}

// 영상 정보: 앱 안 재생 가능 여부(status.embeddable), 공개 상태, 길이
const ids = [...found.keys()];
for (let i = 0; i < ids.length; i += 50) {
  const r = await api("videos", { part: "status,contentDetails", id: ids.slice(i, i + 50).join(",") });
  for (const v of r.items ?? []) {
    const c = found.get(v.id);
    c.embeddable = v.status.embeddable === true;
    c.privacy = v.status.privacyStatus;
    c.duration_min = Math.round(iso(v.contentDetails.duration) / 60);
  }
}

const rows = [...found.values()]
  .map((c) => ({ ...c, players: [...c.players], queries: [...c.queries], title_mentions: players.filter((p) => c.title.toLowerCase().replace(/\s+/g, "").includes(searchName(p).toLowerCase().replace(/\s+/g, ""))).map((p) => p.player_key) }))
  .sort((a, b) => b.title_mentions.length - a.title_mentions.length || (b.published > a.published ? 1 : -1));

mkdirSync(join(ROOT, "out"), { recursive: true });
writeFileSync(join(ROOT, "out", "video-candidates.json"), JSON.stringify(rows, null, 2) + "\n");
const esc = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
writeFileSync(
  join(ROOT, "out", "video-candidates.csv"),
  ["youtube_id,제목,채널,날짜,길이(분),앱 안 재생,제목에 나온 선수,검색에 걸린 선수"]
    .concat(rows.map((r) => [r.youtube_id, esc(r.title), esc(r.channel), r.published, r.duration_min ?? "", r.embeddable ? "가능" : "막힘", r.title_mentions.join(" "), r.players.join(" ")].join(",")))
    .join("\n") + "\n",
);

const blocked = rows.filter((r) => !r.embeddable).length;
console.log(`\n후보 ${rows.length}개 (앱 안 재생 막힘 ${blocked}개) → out/video-candidates.csv`);
for (const p of players) {
  const n = rows.filter((r) => r.title_mentions.includes(p.player_key) && r.embeddable).length;
  console.log(`  ${p.name}(${p.character_name}): 제목에 이름이 나오고 재생 가능한 영상 ${n}개`);
}
console.log("제목에 캐릭터가 안 나오는 영상이 많으니, 실제 캐릭터는 분석 쪽이 확인해야 합니다.");
