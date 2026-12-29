/* 도구리 작업실 — api/keep-alive.mjs  (Vercel 예약 함수 · 공개 주소 없음)
   무료 Supabase 프로젝트는 일주일 동안 데이터베이스 요청이 너무 적으면 멈춘다. 방문이 뜸한 날에도 멈추지 않게
   정해진 시각마다 표 세 개를 한 줄씩 읽는다. 시각은 vercel.json 의 schedules.keep-alive (한국 시간 4시간마다, 하루 6번).
   - api/content.js 를 거치지 않고 Supabase에 바로 묻는다. 그쪽 응답은 Vercel 앞단에 보관돼 요청이 Supabase까지 가지 않을 수 있다
   - 읽기만 한다. 키도 화면이 쓰는 것과 같은 공개 키라 새로 넣을 환경 변수가 없다
   - 예약 함수는 실패해도 Vercel이 다시 불러 주지 않아서, 안 된 표는 여기서 한 번 더 읽는다. 그래도 안 되면 오류로 끝내 실행 기록에 남긴다 */
import { handleSchedule } from '@vercel/schedules';

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://rvzczdvxfzmlqbwzqeok.supabase.co').replace(/\/$/, '');
const ANON = process.env.SUPABASE_ANON_KEY || 'sb_publishable_ND9Ki7e0Ke6A0w-myVCSfQ_idHw2ZNI';
const READS = ['site_content?select=path&limit=1', 'site_files?select=path&limit=1', 'site_patches?select=id&limit=1'];
const RETRY_MS = 5000;

async function read(q) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${q}`, {
    headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'User-Agent': 'doguri-studio-keep-alive' },   // Supabase 로그에서 이 이름으로 찾는다
    cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error('Supabase ' + r.status);
  await r.json();
}

export const POST = handleSchedule(async ({ name, scheduledAt }) => {
  const failed = [];
  for (const q of READS) {
    const table = q.split('?')[0];
    try {
      await read(q).catch(async () => { await new Promise(ok => setTimeout(ok, RETRY_MS)); await read(q); });
    } catch (e) { failed.push(`${table}: ${e.message || e}`); }
  }
  const ok = READS.length - failed.length;
  console.log(`[${name}] ${scheduledAt.toISOString()} 예약 · Supabase 읽기 ${ok}/${READS.length}`);
  if (failed.length) throw new Error('Supabase 읽기 실패 — ' + failed.join(' / '));
});
