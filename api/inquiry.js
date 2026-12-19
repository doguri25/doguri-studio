/* 도구리 작업실 — api/inquiry.js  (편지 보내기 → 구글 시트에 한 줄 + 내 Gmail 알림)
   사이트의 「편지 보내기」 칸이 여기로 보내면, 이 함수가 내 구글 앱스크립트 웹 앱으로 넘긴다.
   앱스크립트(tools/inquiry/문의접수.gs)가 시트에 한 줄을 쌓고 Gmail로 알림을 보낸다.
     INQUIRY_URL     앱스크립트 웹 앱 주소(https://script.google.com/macros/s/…/exec) — Vercel 환경 변수. 비어 있으면 편지 칸이 꺼진다
     INQUIRY_SECRET  (선택) 앱스크립트의 「비밀열쇠」와 같은 글자. 웹 앱 주소가 새어 나가도 이 열쇠 없이 들어온 글은 버린다
   브라우저가 앱스크립트로 직접 보내지 않고 이 함수를 거치는 까닭:
     · 웹 앱 주소가 사이트 코드에 드러나지 않아 광고 글이 덜 들어온다
     · 구글의 답(시트에 들어갔는지)을 읽을 수 있어, 정말 들어갔을 때만 「보냈습니다」를 보여 준다 */
const TARGET = (process.env.INQUIRY_URL || '').trim();
const SECRET = process.env.INQUIRY_SECRET || '';
const LIMIT = { name: 50, contact: 100, app: 80, page: 200, message: 2000 };
const WINDOW_MS = 10 * 60 * 1000, PER_WINDOW = 5;           // 한 주소에서 10분에 5통까지(같은 함수 인스턴스 안에서만 세는 대략적인 거름망)
const hits = new Map();

const clip = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, n);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const send = (code, obj) => { res.statusCode = code; res.end(JSON.stringify(obj)); };

  if (req.method === 'GET') return send(200, { enabled: !!TARGET });
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(405, { ok: false, error: 'POST로만 받습니다.' }); }
  if (!TARGET) return send(503, { ok: false, error: '편지함이 아직 연결되지 않았습니다.' });

  /* 다른 사이트에서 몰래 보내는 글은 받지 않는다(브라우저가 붙이는 Origin이 이 사이트가 아니면 거절) */
  const origin = req.headers.origin || '';
  if (origin) { let ok = false; try { ok = new URL(origin).host === req.headers.host; } catch (e) {} if (!ok) return send(403, { ok: false, error: '이 사이트에서만 보낼 수 있습니다.' }); }

  let body;
  try { body = await readBody(req); } catch (e) { return send(400, { ok: false, error: '보낸 내용을 읽지 못했습니다.' }); }
  if (!body || typeof body !== 'object') return send(400, { ok: false, error: '보낸 내용을 읽지 못했습니다.' });

  /* 사람 눈에 안 보이는 칸(website)이 채워져 있으면 자동 프로그램 — 성공한 척 조용히 버린다 */
  if (clip(body.website, 200)) return send(200, { ok: true });

  const name = clip(body.name, LIMIT.name), contact = clip(body.contact, LIMIT.contact), app = clip(body.app, LIMIT.app);
  const message = clip(body.message, LIMIT.message), page = clip(body.page, LIMIT.page);
  if (!name || !message) return send(400, { ok: false, error: '이름과 문의 내용은 꼭 적어 주세요.' });
  if (body.agree !== true) return send(400, { ok: false, error: '개인정보 수집에 동의해야 보낼 수 있어요.' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket && req.socket.remoteAddress || '').split(',')[0].trim() || 'unknown';
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (list.length >= PER_WINDOW) { res.setHeader('Retry-After', '600'); return send(429, { ok: false, error: '잠시 뒤에 다시 보내 주세요. (10분에 5통까지)' }); }
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();

  /* 앱스크립트는 폼 형식(e.parameter)으로 읽는다. message에는 관련 이야기를 앞에 붙여 두어
     워크숍 원본 문의접수.gs(이름·연락처·내용만 받는 코드)를 그대로 써도 어느 이야기에 대한 편지인지 남게 하고,
     이 저장소의 문의접수.gs는 body(원문)와 app을 따로 받아 「관련 이야기」 칸에 적는다 */
  const form = new URLSearchParams({
    name, contact, app, page, body: message,
    message: app ? `[${app}] ${message}` : message,
    website: '', key: SECRET,
  });
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(TARGET, { method: 'POST', body: form, redirect: 'follow', signal: ctl.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' } });
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) {}
    if (r.ok && j && j.ok) return send(200, { ok: true });
    console.error('inquiry: apps script answered', r.status, (r.headers.get('content-type') || ''), text.slice(0, 200));
    if (j && j.error) return send(502, { ok: false, error: String(j.error).slice(0, 200) });
    return send(502, { ok: false, error: '편지함에 닿지 못했습니다. 잠시 뒤 다시 보내 주세요.' });
  } catch (e) {
    console.error('inquiry: fetch failed', e && e.name, e && e.message);
    return send(504, { ok: false, error: '편지함이 답하지 않습니다. 잠시 뒤 다시 보내 주세요.' });
  } finally { clearTimeout(timer); }
};

async function readBody(req) {
  if (req.body !== undefined) {                       // Vercel이 미리 파싱해 준 경우
    if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
    if (Buffer.isBuffer(req.body)) return req.body.length ? JSON.parse(req.body.toString('utf8')) : {};
    return req.body || {};
  }
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 20000) throw new Error('too large'); }
  return raw ? JSON.parse(raw) : {};
}
