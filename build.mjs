/* 도구리 작업실 — build.mjs  (Vercel 빌드 단계에서 실행)
   사이트를 이렇게 조립해 public/ 에 내놓는다:
     1) 기준 파일:
        · GitHub에서 배포될 때(이 저장소를 받아 빌드 — 기본): 받아 온 저장소 파일 그대로. main에 푸시하면 그 커밋이 곧 사이트가 된다
        · 배포 묶음(build.mjs·package.json·vercel.json·api/)만 CLI로 올렸을 때: 공개 저장소 doguri25/doguri-studio 의 BASE_REF(기본 main) tarball
     2) 덮어쓰기:   Supabase 표 site_files 의 파일들을 그 위에 덮는다(큰 파일은 part로 나눠 저장)
     3) 살아 있는 내용(data/overrides.json, content/*.md)은 public/ 에서 빼고 api/content.js 가 Supabase에서 실시간으로 내보낸다
     4) 도메인 치환(OLD_HOST → SITE_HOST; 기본은 둘 다 doguri-studio.vercel.app 이라 생략됨), 자산 주소에 빌드 스탬프(?v=)를 새로 찍는다
   환경변수(선택): BASE_REF(묶음만 올릴 때) · SUPABASE_URL · SUPABASE_ANON_KEY · SITE_HOST  (없으면 아래 기본값)
                  · INQUIRY_URL(편지 보내기 → 구글 앱스크립트 웹 앱. 있으면 사이트 안 편지 칸을 켠다 — api/inquiry.js) */
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const ENV = process.env;
const BASE_REPO = ENV.BASE_REPO || 'doguri25/doguri-studio';
const BASE_REF = ENV.BASE_REF || 'main';                                          // 묶음만 올렸을 때 받을 커밋·브랜치
const SUPABASE_URL = (ENV.SUPABASE_URL || 'https://rvzczdvxfzmlqbwzqeok.supabase.co').replace(/\/$/, '');
const SUPABASE_ANON_KEY = ENV.SUPABASE_ANON_KEY || 'sb_publishable_ND9Ki7e0Ke6A0w-myVCSfQ_idHw2ZNI';
const OLD_HOST = ENV.OLD_HOST || 'doguri-studio.vercel.app';
const SITE_HOST = ENV.SITE_HOST || 'doguri-studio.vercel.app';
const CWD = process.cwd();
const OUT = join(CWD, 'public');
/* 사이트 파일(index.html·assets/)이 빌드 폴더에 함께 있으면 저장소째 받은 것 → 그 파일을 기준으로 쓴다 */
const LOCAL = !ENV.BASE_TARBALL_URL && existsSync(join(CWD, 'index.html')) && existsSync(join(CWD, 'assets'));
const PRUNE = new Set(['.git', 'node_modules', 'public', '.vercel']);           // 저장소를 훑을 때 들어가지 않을 폴더
/* site_patches 1~57번은 2026-11-02에, 58~63번(20~23번 카드·그 그림 CSS·사이트맵)은 2026-12-10에 저장소 코드에 합쳤다.
   표에서 켜져 있어도 두 번 들어가지 않게 건너뛴다. 새로 넣는 패치(64번~)는 그대로 적용된다 */
const FOLDED_THROUGH = 63;
/* 표(site_files)에 있던 화면 가운데 저장소로 옮겨 온 것. 값은 옮길 때 그 표 사본의 지문(?v= 스탬프를 뺀 내용의 sha1 앞 16자리)이다.
   표의 사본이 그때 그대로면 옛것이므로 저장소 파일을 쓰고, 나중에 표에서 새로 고쳤으면(지문이 다르면) 예전처럼 표가 이긴다 */
const FOLDED_FILES = { 'shots.html': 'd11212091a28cb98', 'admin.html': 'edad0e6422b55ea1' };
const foldedHash = buf => createHash('sha1').update(buf.toString('utf8').replace(/\?v=[0-9a-z]+/g, '').trim()).digest('hex').slice(0, 16);
const LIVE = [/^data\/overrides\.json$/, /^content\/[a-z0-9-]+\.md$/];          // api/content.js 가 서빙 → 정적 파일에서 제외
const SKIP = [/^\.github\//, /^tools\//, /^README\.md$/, /^\.gitignore$/, /^api\//, /^vercel\.json$/, /^package(-lock)?\.json$/, /^build\.mjs$/, /^\.vercel/]; // 배포 설정·문서는 공개 파일로 내보내지 않는다
const TEXT_EXT = /\.(html|css|js|mjs|json|md|xml|txt|svg|webmanifest)$/i;

const log = (...a) => console.log('[build]', ...a);

async function main() {
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });

  /* 1) 기준 파일 */
  let nBase = 0, nSkip = 0, base;
  const take = (rel, data) => { if (SKIP.some(re => re.test(rel)) || LIVE.some(re => re.test(rel))) { nSkip++; return; } put(rel, data); nBase++; };
  if (LOCAL) {
    const sha = ENV.VERCEL_GIT_COMMIT_SHA || '';
    base = 'checkout' + (sha ? ':' + sha : '');
    log('base', 'checkout', ENV.VERCEL_GIT_COMMIT_REF || '(local)', sha.slice(0, 7));
    for (const f of walkSrc(CWD)) take(f.slice(CWD.length + 1).split('\\').join('/'), readFileSync(f));
  } else {
    const url = ENV.BASE_TARBALL_URL || `https://codeload.github.com/${BASE_REPO}/tar.gz/${BASE_REF}`;
    base = BASE_REF;
    log('base', BASE_REPO, BASE_REF.slice(0, 7));
    const r = await fetch(url, { headers: { 'User-Agent': 'doguriroom-build' } });
    if (!r.ok) throw new Error(`기준 스냅샷을 받지 못했습니다: ${r.status} ${url}`);
    const tar = gunzipSync(Buffer.from(await r.arrayBuffer()));
    for (const ent of untar(tar)) {
      const rel = ent.name.split('/').slice(1).join('/');               // 최상위 폴더(repo-sha/) 제거
      if (!rel || rel.endsWith('/')) continue;
      take(rel, ent.data);
    }
  }
  log(`base files: ${nBase} (skipped ${nSkip})`);

  /* 2) Supabase 덮어쓰기 — 실패해도 기준 스냅샷만으로 사이트는 살아 있어야 하므로 경고로 남기고 계속 */
  let nOver = 0, nDel = 0, patches = [], bad = [], folded = [], changed = [];
  const warnings = [];
  try {
    const rows = await sb(`/rest/v1/site_files?select=path,part,content,encoding,deleted&order=path.asc,part.asc`);
    const byPath = new Map();
    for (const row of rows) { if (!byPath.has(row.path)) byPath.set(row.path, []); byPath.get(row.path).push(row); }
    for (const [path, parts] of byPath) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(path) || path.includes('..')) { log('skip odd path', path); continue; }
      if (parts.some(p => p.deleted)) { const f = join(OUT, path); if (existsSync(f)) { rmSync(f); nDel++; } continue; }
      if (LIVE.some(re => re.test(path))) continue;                        // 살아 있는 내용은 site_content 가 담당
      const data = Buffer.concat(parts.sort((a, b) => a.part - b.part).map(decode));
      if (FOLDED_FILES[path] && LOCAL) { const h = foldedHash(data); if (h === FOLDED_FILES[path]) { log(`${path}: 저장소에 합쳐진 옛 사본이라 건너뜀`); folded.push(path); continue; } log(`${path}: 표의 사본이 새로 바뀜(${h}) → 표의 것을 씀`); changed.push(path + '@' + h); }
      put(path, data); nOver++;
    }
    log(`overrides: ${nOver} files, deleted ${nDel}`);
  } catch (e) { warnings.push('site_files: ' + (e && e.message || e)); log('WARN', warnings.at(-1)); }

  /* 2b) 작은 수정(site_patches): 파일을 통째로 다시 올리지 않고 문자열 치환. find 가 정확히 한 번 있어야 한다(all_matches면 전부) */
  try {
    patches = await sb(`/rest/v1/site_patches?select=id,path,find,replace,all_matches&enabled=is.true&order=id.asc`);
    const nFolded = patches.filter(p => p.id <= FOLDED_THROUGH).length;
    if (nFolded) log(`patches: ${nFolded}개는 저장소에 이미 합쳐져 있어 건너뜀 (#1~#${FOLDED_THROUGH})`);
    patches = patches.filter(p => p.id > FOLDED_THROUGH);
    for (const p of patches) {
      const f = join(OUT, p.path);
      if (!/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(p.path) || p.path.includes('..') || !existsSync(f)) { bad.push({ id: p.id, why: 'no file' }); log(`patch #${p.id} skip: 파일 없음 ${p.path}`); continue; }
      const s = readFileSync(f, 'utf8'); const n = s.split(p.find).length - 1;
      if (n === 0 || (n > 1 && !p.all_matches)) { bad.push({ id: p.id, why: `found ${n}` }); log(`patch #${p.id} skip: ${p.path} 에서 ${n}번 발견`); continue; }
      writeFileSync(f, p.all_matches ? s.split(p.find).join(p.replace) : s.replace(p.find, () => p.replace));
    }
    log(`patches: ${patches.length - bad.length}/${patches.length} applied`);
  } catch (e) { warnings.push('site_patches: ' + (e && e.message || e)); log('WARN', warnings.at(-1)); }

  /* 2c) 이야기별 공유 페이지 — 카카오톡·페이스북 링크 미리보기는 JS를 실행하지 않아 /project/<slug> 를 보내도 사이트 공통 제목만 보였다.
         그 주소마다 앱의 제목·한 줄 소개·대표 이미지를 <meta>에 넣은 index.html 사본을 만들어 둔다(화면과 동작은 index.html 그대로) */
  /* 관리 화면이 고친 덮어쓰기(소개·대표 이미지·고정 순서 등) — 첫 카드 사진 미리 받기와 공유 페이지가 같이 쓴다 */
  let ov = {};
  try { const rows = await sb(`/rest/v1/site_content?path=eq.data/overrides.json&select=text`); if (rows && rows[0]) ov = (JSON.parse(rows[0].text) || {}).apps || {}; }
  catch (e) { warnings.push('overrides: ' + (e && e.message || e)); }
  try { retireShots(JSON.parse(readFileSync(join(OUT, 'data', 'apps.json'), 'utf8')).apps, ov); } catch (e) { warnings.push('old shots: ' + (e && e.message || e)); }
  try { const t = lcpPreload(ov); log('lcp preload:', t || '(none)'); }
  catch (e) { warnings.push('lcp preload: ' + (e && e.message || e)); log('WARN', warnings.at(-1)); }
  /* 편지 칸 스위치: INQUIRY_URL(Vercel 환경 변수)이 있으면 index.html에 표시를 넣고, site.js가 그걸 보고 「편지 보내기」를 사이트 안 문의 칸으로 연다.
     주소 자체는 넣지 않는다(api/inquiry.js만 안다). 환경 변수를 바꾸면 다시 배포해야 반영된다 — 함수도 마찬가지 */
  try { const idx = join(OUT, 'index.html'); if (ENV.INQUIRY_URL && existsSync(idx)) { const h = readFileSync(idx, 'utf8'); if (!h.includes('<meta name="dgr-inquiry" content="on">')) writeFileSync(idx, h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="dgr-inquiry" content="on">')); } log('inquiry:', ENV.INQUIRY_URL ? 'on' : 'off (Google Form)'); }
  catch (e) { warnings.push('inquiry flag: ' + (e && e.message || e)); }
  try { log('shelf head:', shelfHead(ov) ? 'chips·count pre-rendered' : '(skipped)'); }
  catch (e) { warnings.push('shelf head: ' + (e && e.message || e)); log('WARN', warnings.at(-1)); }

  let nPages = 0;
  try { nPages = await sharePages(warnings, ov); log(`share pages: ${nPages}`); }
  catch (e) { warnings.push('share pages: ' + (e && e.message || e)); log('WARN', warnings.at(-1)); }

  /* 3) 도메인 치환 */
  const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().replace(/[-:T]/g, '').slice(0, 12);  // KST YYYYMMDDHHmm
  let nHost = 0;
  const texts = [...walk(OUT)].filter(f => TEXT_EXT.test(f) && !/^apps\//.test(rel(f)));   // 호스팅 앱(apps/) 원문은 건드리지 않는다
  if (OLD_HOST !== SITE_HOST) for (const file of texts) {
    const s = readFileSync(file, 'utf8'); if (s.includes(OLD_HOST)) { writeFileSync(file, s.split(OLD_HOST).join(SITE_HOST)); nHost++; }
  }
  /* 3a) 스타일 줄이기 — 첫 그림이 site.css를 기다리므로(렌더 차단) 주석과 군더더기 공백을 빼고 내보낸다(압축 후 19KB → 15KB). 원본은 저장소에 그대로 */
  for (const file of texts) {
    if (!/^assets\/css\/[a-z]+\.css$/.test(rel(file))) continue;
    const s = readFileSync(file, 'utf8'), t = slimCSS(s);
    if (t.length < s.length) { writeFileSync(file, t); log(`css: ${rel(file)} ${s.length} → ${t.length}자`); }
  }
  /* 3b) 스탬프 — HTML이 부르는 /assets/css·js 주소 뒤 ?v= 를 그 파일 내용의 지문(sha1 앞 10자리)으로 찍는다.
         내용이 같으면 주소도 같아 배포 뒤에도 브라우저 캐시를 그대로 쓰고, 바뀐 파일만 새 주소가 된다(vercel.json이 ?v= 붙은 자산을 1년 캐시) */
  const vers = new Map();
  const verOf = p => { if (!vers.has(p)) { const f = join(OUT, p.slice(1)); vers.set(p, existsSync(f) ? createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 10) : stamp); } return vers.get(p); };
  let nStamp = 0;
  for (const file of texts) {
    if (!/\.html$/i.test(file)) continue;
    const s = readFileSync(file, 'utf8');
    const t = s.replace(/(\/assets\/(?:css|js)\/[a-z]+\.(?:css|js))(\?v=[0-9a-z]+)?/g, (_, p) => `${p}?v=${verOf(p)}`);
    if (t !== s) { writeFileSync(file, t); nStamp++; }
  }
  log(`rewritten text files: host ${nHost}, stamp ${nStamp} (${[...vers].map(([p, v]) => p.split('/').pop() + '@' + v).join(' ')})`);
  writeFileSync(join(OUT, '_build.json'), JSON.stringify({ base, stamp, versions: Object.fromEntries(vers), at: new Date().toISOString(), node: process.version, inquiry: !!ENV.INQUIRY_URL, overrides: nOver, folded, changed, deleted: nDel, patches: patches.length, patchesSkipped: bad, sharePages: nPages, warnings }, null, 2));
  log('done →', OUT);
}

/* ─── CSS 줄이기 ───
   문자열과 url() 안은 글자 그대로 두고 주석·연속 공백·마지막 세미콜론만 뺀다. 선택자와 calc() 안의 공백은 뜻이 있어 한 칸으로만 줄인다 */
function slimCSS(s) {
  let o = '', i = 0; const n = s.length, ws = c => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f';
  while (i < n) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; if (o && !ws(o.at(-1)) && !'{};,'.includes(o.at(-1))) o += ' '; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < n && s[j] !== c) j += s[j] === '\\' ? 2 : 1; o += s.slice(i, j + 1); i = j + 1; continue; }
    if ((c === 'u' || c === 'U') && /^url\(\s*[^"'\s]/i.test(s.slice(i, i + 24))) { const e = s.indexOf(')', i); o += s.slice(i, e + 1); i = e + 1; continue; }
    if (ws(c)) { while (i < n && ws(s[i])) i++; const p = o.at(-1); if (p === undefined || ws(p) || '{};,'.includes(p) || '{};,'.includes(s[i] || '')) continue; o += ' '; continue; }
    if ('{};,'.includes(c) && o.endsWith(' ')) o = o.slice(0, -1);
    if (c === '}' && o.endsWith(';')) o = o.slice(0, -1);
    o += c; i++;
  }
  return o.trim() + '\n';
}

/* ─── 폰 첫 화면의 가장 큰 그림(LCP) 미리 받기 ───
   폰(≤760px)에서 첫 화면의 가장 큰 요소는 서가 첫 카드의 사진인데, site.js가 앱 목록을 받아 카드를 그린 뒤에야 요청되어
   느린 4G에서 요청 전 대기만 5초였다(Lighthouse 모바일 LCP 7초대). 빌드 때 서가 첫 카드(site.js shelfOrder와 같은 순서, 덮어쓰기 반영)의
   사진을 <head>에서 바로 받게 한다. 관리 화면에서 고정 순서·대표 이미지를 바꾸면 다음 배포 때 따라간다 */
const LCP_LINK_RE = /<link rel="preload" as="image"[^>]*data-lcp>\n?/;
function shelfOrder(list) {
  const t = a => Date.parse(a.added || '') || 0;
  return list.map((a, i) => ({ a, i })).sort((x, y) => {
    const A = x.a, B = y.a, sa = A.status === 'soon' ? 1 : 0, sb = B.status === 'soon' ? 1 : 0; if (sa !== sb) return sa - sb;
    const pa = A.pin ? 1 : 0, pb = B.pin ? 1 : 0; if (pa !== pb) return pb - pa;
    if (pa && pb && A.pin !== B.pin) return A.pin - B.pin;
    return (t(B) - t(A)) || (x.i - y.i);
  }).map(x => x.a);
}
/* 새 판으로 갈아 끼운 앱의 옛 스크린샷 묶음(apps.json의 oldShots)은 덮어쓰기에서 뺀다 — site.js와 같은 규칙 */
function retireShots(apps,ov){ for(const a of apps||[]){ const o=ov[a.slug], t=a.oldShots&&'/'+a.oldShots+'-'; if(!t||!o||typeof o!=='object') continue; if(Array.isArray(o.screens)&&o.screens.length){ const left=o.screens.filter(p=>!String(p).includes(t)); if(left.length) o.screens=left; else delete o.screens; } if(String(o.thumb||'').includes(t)) delete o.thumb; } return ov; }
function lcpPreload(ov) {
  const idxFile = join(OUT, 'index.html'), appsFile = join(OUT, 'data', 'apps.json');
  if (!existsSync(idxFile) || !existsSync(appsFile)) return null;
  const data = JSON.parse(readFileSync(appsFile, 'utf8'));
  const apps = shelfOrder((data.apps || []).map(a => { const o = ov[a.slug]; return o && typeof o === 'object' ? { ...a, ...Object.fromEntries(['pin', 'thumb'].filter(k => k in o).map(k => [k, o[k]])) } : a; }));
  const thumb = apps.length && apps[0].thumb;
  let html = readFileSync(idxFile, 'utf8').replace(LCP_LINK_RE, '');
  if (!thumb || !/^\/[^"<>\s]+$/.test(thumb)) { writeFileSync(idxFile, html); return null; }
  const link = `<link rel="preload" as="image" href="${escHTML(thumb)}" fetchpriority="high" media="(max-width:760px)" data-lcp>\n`;
  const at = html.search(/<link rel="preload" href="\/data\/apps\.json/);
  if (at < 0) return null;
  writeFileSync(idxFile, html.slice(0, at) + link + html.slice(at));
  return thumb;
}

/* ─── 서가 머리(집계 줄·태그 칩)를 HTML에 미리 그려 둔다 ───
   비어 있던 집계 줄이 채워지면 길어져 폰에서 제목 아래로 내려가고(1~2줄), 칩 줄도 늦게 채워져 그 아래 서가가 40~60px 밀렸다(폰 CLS 0.12).
   site.js(renderChips·updateCount)와 똑같은 마크업을 같은 순서·덮어쓰기로 만들어 넣으면, 나중에 site.js가 다시 그려도 자리가 그대로다 */
const OVK_SITE = ['works', 'summary', 'notice', 'story', 'pin', 'allowRun', 'allowDownload', 'private', 'screens', 'thumb'];   // site.js boot 의 OVK
function shelfHead(ov) {
  const idxFile = join(OUT, 'index.html'), appsFile = join(OUT, 'data', 'apps.json');
  if (!existsSync(idxFile) || !existsSync(appsFile)) return false;
  const data = JSON.parse(readFileSync(appsFile, 'utf8'));
  const apps = shelfOrder((data.apps || []).map(a => { const o = ov[a.slug]; if (!o || typeof o !== 'object') return a; const m = { ...a }; for (const k of OVK_SITE) if (k in o) m[k] = o[k]; return m; }));
  const cnt = t => apps.filter(a => (a.tags || []).includes(t)).length;
  const tags = [...new Set(apps.flatMap(a => a.tags || []))].filter(t => t !== '준비 중').map((t, i) => ({ t, i, n: cnt(t) })).sort((x, y) => y.n - x.n || x.i - y.i).map(x => x.t);
  const chips = [`<button type="button" class="chip on" data-tag="all" aria-pressed="true">전체<span class="n">${apps.length}</span></button>`, ...tags.map(t => `<button type="button" class="chip" data-tag="${escHTML(t)}" aria-pressed="false">${escHTML(t)}<span class="n">${cnt(t)}</span></button>`)].join('');
  const soon = apps.filter(a => a.status === 'soon').length, priv = apps.filter(a => a.private && a.status !== 'soon').length, live = apps.length - soon - priv;
  const seg = (label, n, unit) => `<span class="seg">${label} <b>${n}</b>${unit}</span>`;
  const count = [seg('서가의 봉인', apps.length, '통'), seg('열 수 있는 이야기', live, '편'), priv ? seg('비공개', priv, '편') : '', seg('쓰는 중', soon, '편')].filter(Boolean).join(' · ');
  const html = readFileSync(idxFile, 'utf8');
  const out = html.replace(/<div class="count" id="count"><\/div>/, `<div class="count" id="count">${count}</div>`)
                  .replace(/(<div class="chips" id="chips"[^>]*>)<\/div>/, `$1${chips}</div>`);
  if (out === html) return false;
  writeFileSync(idxFile, out); return true;
}

/* ─── 이야기별 공유 페이지 ─── */
const escHTML = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
async function sharePages(warnings, ov = {}) {
  const idxFile = join(OUT, 'index.html'), appsFile = join(OUT, 'data', 'apps.json');
  if (!existsSync(idxFile) || !existsSync(appsFile)) return 0;
  const html0 = readFileSync(idxFile, 'utf8');
  const data = JSON.parse(readFileSync(appsFile, 'utf8'));
  /* 공유 주소로 바로 들어오면 첫 화면의 큰 그림은 서가 첫 카드가 아니라 그 앱의 대표 이미지(상세)·작품 표지(작품집)다 — 미리 받는 그림도 그것으로 바꾼다 */
  const withLcp = img => html0.replace(LCP_LINK_RE, img ? `<link rel="preload" as="image" href="${escHTML(img)}" fetchpriority="high" data-lcp>\n` : '');
  const origin = `https://${SITE_HOST}`, NAME = (data.site && data.site.name) || '도구리 작업실';
  let n = 0;
  for (const a0 of data.apps || []) {
    if (!a0 || a0.status === 'soon' || !/^[a-z0-9-]+$/.test(a0.slug || '')) continue;
    const a = { ...a0 }, o = ov[a.slug];
    if (o && typeof o === 'object') for (const k of ['summary', 'thumb', 'works']) if (k in o) a[k] = o[k];
    const path = `/project/${a.slug}`;
    put(path.slice(1) + '/index.html', shareHTML(withLcp(a.thumb), { url: origin + path, title: `${a.name} · ${NAME}`, desc: a.summary, image: a.thumb, size: [800, 500], alt: `${a.name} 화면` }, origin));
    const works = (a.works || []).filter(w => w && Array.isArray(w.cards) && w.cards.length);
    if (works.length) put(path.slice(1) + '/works/index.html', shareHTML(withLcp(works[0].cards[0]), { url: origin + path + '/works', title: `${a.name} 작품집 · ${NAME}`, desc: `${a.name}의 작품 ${works.length}편 — 표지를 누르면 한 장씩 넘겨 읽을 수 있어요.`, image: works[0].cards[0], alt: `「${works[0].title || ''}」 표지` }, origin));
    n++;
  }
  return n;
}
function shareHTML(html, p, origin) {
  const abs = u => /^https?:\/\//.test(u) ? u : origin + u;
  const meta = (attr, key, val) => { const re = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(">)`); s = s.replace(re, (_, a, b) => a + escHTML(val) + b); };
  let s = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escHTML(p.title)}</title>`);
  if (p.desc) { meta('name', 'description', p.desc); meta('property', 'og:description', p.desc); }
  meta('property', 'og:title', p.title);
  s = s.replace(/<meta property="og:image:(?:width|height|alt)" content="[^"]*">\n?/g, '');
  if (p.image) {
    meta('property', 'og:image', abs(p.image));
    const extra = (p.size ? `<meta property="og:image:width" content="${p.size[0]}">\n<meta property="og:image:height" content="${p.size[1]}">\n` : '') + (p.alt ? `<meta property="og:image:alt" content="${escHTML(p.alt)}">\n` : '');
    s = s.replace(/(<meta property="og:image" content="[^"]*">\n)/, (_, a) => a + extra);
  }
  return s.replace('</head>', () => `<meta property="og:url" content="${escHTML(p.url)}">\n<link rel="canonical" href="${escHTML(p.url)}">\n</head>`);
}

/* ─── Supabase REST (anon 읽기) ─── */
async function sb(path) {
  const r = await fetch(SUPABASE_URL + path, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}
function decode(row) {
  const enc = row.encoding || 'utf8';
  if (enc === 'utf8') return Buffer.from(row.content, 'utf8');
  if (enc === 'base64') return Buffer.from(row.content.replace(/\s+/g, ''), 'base64');
  if (enc === 'gzip-base64') return gunzipSync(Buffer.from(row.content.replace(/\s+/g, ''), 'base64'));
  throw new Error('모르는 encoding: ' + enc);
}

/* ─── 파일 유틸 ─── */
function put(relPath, data) { const f = join(OUT, relPath); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data); }
function rel(f) { return f.slice(OUT.length + 1).split('\\').join('/'); }
function* walk(dir) { for (const n of readdirSync(dir)) { const f = join(dir, n); if (statSync(f).isDirectory()) yield* walk(f); else yield f; } }
function* walkSrc(dir) { for (const n of readdirSync(dir)) { if (PRUNE.has(n)) continue; const f = join(dir, n); if (statSync(f).isDirectory()) yield* walkSrc(f); else yield f; } }

/* ─── 최소 tar 파서 (ustar/pax; GitHub tarball용) ─── */
function* untar(buf) {
  let off = 0, longName = null;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every(b => b === 0)) break;
    const str = (a, b) => h.subarray(a, a + b).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 12).trim() || '0', 8);
    const type = String.fromCharCode(h[156] || 48);
    let name = str(0, 100); const prefix = str(345, 155); if (prefix) name = prefix + '/' + name;
    const data = buf.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = data.toString('utf8').replace(/\0.*$/s, ''); continue; }   // GNU long name
    if (type === 'x' || type === 'g') {                                                        // pax 헤더: path= 만 본다
      const m = /\d+ path=([^\n]+)\n/.exec(data.toString('utf8')); if (type === 'x' && m) longName = m[1]; continue;
    }
    if (longName) { name = longName; longName = null; }
    if (type === '0' || type === '\0' || type === '7') yield { name, data };
  }
}

main().catch(e => {
  console.error('[build] 실패:', e);
  try { mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, '_build.json'), JSON.stringify({ failed: true, error: String(e && e.stack || e), at: new Date().toISOString() }, null, 2)); } catch (e2) {}
  process.exit(1);
});
