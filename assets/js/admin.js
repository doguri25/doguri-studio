/* 도구리 작업실 — admin.js
   브라우저는 /api/admin 하고만 이야기한다. 저장소 열쇠(Supabase 서비스 키)는 Vercel 환경변수에만 있고 여기엔 없다.
   흐름: 로그인(구글 또는 비밀번호) → 세션 토큰(12시간, localStorage) → apps.json+overrides.json 읽기 → 작품 편집/새 작품
        → 이미지 축소 → 이미지 업로드(장당 1요청, 스토리지) → 게시 1요청(overrides·글은 Supabase 표) → 배포 없이 사이트에 바로 반영 */
(() => {
'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const store={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}},del:k=>{try{localStorage.removeItem(k)}catch(e){}}};
/* 포커스 테두리는 키보드(Tab)로 움직일 때만: 마우스·터치로 누르거나 화면을 열고 닫으며 스크립트가 포커스를 옮길 때
   브라우저가 금색 테두리를 띄우던 것(「가끔 버튼에 두꺼운 주황 테두리」). html[data-input]을 보고 site.css가 숨긴다 */
document.documentElement.dataset.input='pointer';
addEventListener('keydown',e=>{ if(e.key==='Tab') document.documentElement.dataset.input='keyboard'; },true);
addEventListener('pointerdown',()=>{ document.documentElement.dataset.input='pointer'; },{capture:true,passive:true});
const SKEY='dgr-admin-session';
let CFG=null;                // /api/admin?op=config
let SESSION=null;            // {token, exp, who}
let APPSJSON=null, SEL='card-novel', DIRTY=false;
let NEW=[]; // {id,file,name,url(blob preview)}

/* ═══════════════ API ═══════════════ */
async function api(op,body,opts={}){
  const r=await fetch('/api/admin?op='+encodeURIComponent(op),{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(SESSION&&!opts.noAuth?{'Authorization':'Bearer '+SESSION.token}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});
  let j={}; try{ j=await r.json(); }catch(e){}
  if(!r.ok){ if(r.status===401&&SESSION&&!opts.noAuth){ logout('세션이 끝났어요. 다시 들어와 주세요.'); } throw new Error(j.error||`${r.status} ${r.statusText}`); }
  return j;
}
/* 기본값(apps.json, 코드와 함께 배포)과 덮어쓰기(overrides.json, 관리 화면이 소유)를 읽어 합친다.
   관리 화면은 언제나 overrides.json 만 쓴다 — 새 버전 zip을 덮어써도 올린 작품·고친 글이 남는 이유 */
let BASE=null, OV={apps:{}};
const OVK=['works','summary','notice','story','pin','allowRun','allowDownload','private','screens','thumb'];
/* 새 판으로 갈아 끼운 앱의 옛 스크린샷 묶음(apps.json의 oldShots)은 덮어쓰기에서 뺀다 — site.js와 같은 규칙 */
function retireShots(apps,ov){ for(const a of apps||[]){ const o=ov[a.slug], t=a.oldShots&&'/'+a.oldShots+'-'; if(!t||!o||typeof o!=='object') continue; if(Array.isArray(o.screens)&&o.screens.length){ const left=o.screens.filter(p=>!String(p).includes(t)); if(left.length) o.screens=left; else delete o.screens; } if(String(o.thumb||'').includes(t)) delete o.thumb; } return ov; }
async function readAppsJson(){
  const [b,o]=await Promise.all([api('file',{path:'data/apps.json'}),api('file',{path:'data/overrides.json'})]);
  BASE=JSON.parse(b.text); try{ OV=o.missing||!o.text?{apps:{}}:JSON.parse(o.text); }catch(e){ OV={apps:{}}; } if(!OV.apps||typeof OV.apps!=='object') OV.apps={};
  retireShots(BASE.apps,OV.apps);
  APPSJSON=JSON.parse(JSON.stringify(BASE)); APPSJSON.apps.forEach(a=>{ const ov=OV.apps[a.slug]; if(ov&&typeof ov==='object') for(const k of OVK) if(k in ov) a[k]=ov[k]; });
}
/* 지금 APPSJSON(합친 상태)에서 편집 가능한 항목만 골라 overrides.json 본문을 만든다 — 기본값과 다르거나 이미 덮어쓰기가 있던 앱만 */
function ovText(){
  const pick=a=>{ const o={}; for(const k of OVK){ if(k==='works'){ if(Array.isArray(a.works)) o.works=a.works; } else if(a[k]!==undefined) o[k]=a[k]; } return o; };
  const out={_readme:OV._readme||'관리 화면(/admin)이 쓰는 파일. 여기 있는 값이 data/apps.json 위에 덮입니다. 새 버전 zip에는 이 파일이 들어 있지 않으니 덮어써도 사라지지 않아요.',apps:{}};
  for(const a of APPSJSON.apps){ const base=BASE.apps.find(b=>b.slug===a.slug)||{}; const mine=pick(a), theirs=pick(base);
    if(OV.apps[a.slug]||JSON.stringify(mine)!==JSON.stringify(theirs)) out.apps[a.slug]=mine; }
  return JSON.stringify(out,null,2)+'\n';
}
const OVFILE=()=>({path:'data/overrides.json',text:ovText()});
/* 파일 여러 개 + apps.json 을 커밋 하나로: 이미지는 장당 블롭 1요청, 나머지는 서버가 트리·커밋 처리 */
async function commitFiles(message, files /* [{path, base64|text}] */, deletions /* [path] */, onProgress){
  const out=[]; let done=0; const imgs=files.filter(f=>f.base64);
  for(const f of files){
    if(f.base64){ const b=await api('blob',{base64:f.base64,path:f.path}); out.push({path:f.path,sha:b.sha}); done++; onProgress&&onProgress(done,imgs.length,f.path); }
    else out.push({path:f.path,text:f.text});
  }
  const c=await api('commit',{message,files:out,deletions:deletions||[]});
  return c.sha;
}

/* ═══════════════ 로그인 ═══════════════ */
const st=(el,msg,cls)=>{ el.textContent=msg; el.className='status'+(cls?' '+cls:''); };
function loadSession(){ try{ const s=JSON.parse(store.get(SKEY)||'null'); if(s&&s.token&&s.exp>Date.now()+60000) SESSION=s; }catch(e){} }
function showSetup(){
  const box=$('#setup'); const notes=(CFG&&CFG.notes)||[];
  if(!notes.length){ box.hidden=true; return; }
  box.hidden=false; box.innerHTML=`<p><b>아직 설정이 덜 됐어요.</b></p>${notes.map(n=>`<p>· ${esc(n)}</p>`).join('')}<p>Vercel → 프로젝트 doguri-studio → <b>Settings → Environment Variables</b>에 넣고 <b>Redeploy</b> 하면 됩니다. 필요한 것: <b>SUPABASE_SERVICE_KEY</b>(Supabase → Project Settings → API → service_role), <b>ADMIN_PASSWORD</b>.</p>`;
}
function mountGoogle(clientId){
  const box=$('#lmGoogle'); box.hidden=false;
  const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; s.async=true; s.defer=true;
  s.onload=()=>{ try{
    google.accounts.id.initialize({client_id:clientId,callback:r=>login({credential:r.credential}),ux_mode:'popup',auto_select:false,itp_support:true,use_fedcm_for_prompt:true});
    google.accounts.id.renderButton($('#gsi'),{theme:'filled_black',size:'large',text:'signin_with',shape:'rectangular',width:260,locale:'ko'});
  }catch(e){ st($('#stLogin'),'구글 버튼을 만들지 못했습니다: '+e.message,'err'); } };
  s.onerror=()=>{ $('#gsi').innerHTML='<span class="hint">구글 로그인 스크립트를 불러오지 못했습니다. 네트워크를 확인해 주세요.</span>'; };
  document.head.appendChild(s);
}
/* 잠금(5회 실패 → 1시간): 서버가 429로 lockedUntil을 주면 그 시각까지 입력을 막고 남은 시간을 보여 준다. 새로고침해도 유지(localStorage). */
const LKEY='dgr-admin-lock'; let lockTimer=null;
function lockedUntil(){ try{ const v=+store.get(LKEY)||0; return v>Date.now()?v:0; }catch(e){ return 0; } }
function showLock(until){
  store.set(LKEY,String(until)); const box=$('#lockBox'); box.hidden=false; $('#pw').disabled=true; $('#btnPw').disabled=true;
  const tick=()=>{ const left=until-Date.now(); if(left<=0){ clearInterval(lockTimer); box.hidden=true; $('#pw').disabled=false; $('#btnPw').disabled=false; store.del(LKEY); st($('#stLogin'),'다시 시도할 수 있어요.'); return; }
    const m=Math.floor(left/60000), sec=Math.floor(left%60000/1000); $('#lockMsg').textContent=`비밀번호를 5번 틀려서 로그인이 막혔습니다. ${m}분 ${String(sec).padStart(2,'0')}초 뒤에 다시 할 수 있어요.`; };
  clearInterval(lockTimer); tick(); lockTimer=setInterval(tick,1000);
}
async function login(body){
  const lu=lockedUntil(); if(lu){ showLock(lu); return; }
  st($('#stLogin'),'확인하는 중…');
  try{
    const r=await fetch('/api/admin?op=login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
    let j={}; try{ j=await r.json(); }catch(e){}
    if(r.status===429&&j.lockedUntil){ showLock(+j.lockedUntil); st($('#stLogin'),''); return; }
    if(!r.ok) throw new Error(j.error||`${r.status} ${r.statusText}`);
    store.del(LKEY); SESSION={token:j.token,exp:j.exp,who:j.who}; store.set(SKEY,JSON.stringify(SESSION)); await enter();
  }catch(e){ st($('#stLogin'),e.message,'err'); }
}
$('#btnPw').addEventListener('click',()=>{ const v=$('#pw').value; if(!v){ st($('#stLogin'),'비밀번호를 적어 주세요.','err'); $('#pw').focus(); return; } login({password:v}); });
$('#pw').addEventListener('keydown',e=>{ if(e.key==='Enter') $('#btnPw').click(); });
/* 비밀번호는 영문·숫자·기호만: 한글(IME)이 들어오면 즉시 지우고 알려 준다 */
(function(){ const pw=$('#pw'), hint=$('#pwHint'); let t=null;
  const clean=()=>{ const v=pw.value, c=v.replace(/[^\x20-\x7E]/g,''); if(c!==v){ pw.value=c; hint.classList.add('on'); clearTimeout(t); t=setTimeout(()=>hint.classList.remove('on'),2600); } };
  ['input','compositionend','change','blur'].forEach(ev=>pw.addEventListener(ev,clean)); })();
/* ═══════════════ 탭: 한 번에 한 칸 ═══════════════
   예전엔 다섯 칸이 세로로 이어져 앱이 늘 때마다 스크롤이 길어졌다. 이제 고른 칸만 펼치고, 마지막에 보던 칸을 기억한다.
   다른 칸으로 옮겨도 고치던 내용은 그대로 남고, 탭의 붉은 점이 「아직 게시하지 않았다」를 알려 준다 */
const TABS=['pWorks','pNew','pText','pOrder'], TABKEY='dgr-admin-tab'; let TAB='';
function showTab(id){ if(!TABS.includes(id)) id=TABS[0]; TAB=id; TABS.forEach(t=>$('#'+t).hidden=!SESSION||t!==id);
  $$('#qnav a').forEach(a=>{ const on=a.dataset.tab===id; a.classList.toggle('on',on); if(on) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); }); store.set(TABKEY,id); }
document.addEventListener('click',e=>{ const a=e.target.closest&&e.target.closest('[data-tab]'); if(!a||!SESSION) return; e.preventDefault(); showTab(a.dataset.tab); history.replaceState(null,'','#'+a.dataset.tab); scrollTo({top:0}); });
addEventListener('hashchange',()=>{ const id=location.hash.slice(1); if(SESSION&&TABS.includes(id)) showTab(id); });
/* 카드 편집을 열어 두고 바꾼 것도 「게시하지 않은 변경」이다 */
const editDirty=()=>{ if(!EDIT) return false; const w=((app()||{}).works||[])[EDIT.i]; return !w||EDIT.list.some(c=>c.gone||c.base64)||EDIT.list.map(c=>c.src).join('|')!==(w.cards||[]).join('|'); };
const worksDirty=()=>DIRTY||editDirty();
function dots(){ const d={pWorks:worksDirty(),pNew:NEW.length>0,pText:textDirty(),pOrder:ODIRTY}; $$('#qnav a').forEach(a=>{ const on=!!d[a.dataset.tab]; a.classList.toggle('dirty',on); if(on) a.title='게시하지 않은 변경이 있어요'; else a.removeAttribute('title'); }); return Object.values(d).some(Boolean); }
addEventListener('beforeunload',e=>{ if(SESSION&&dots()){ e.preventDefault(); e.returnValue=''; } });

function logout(msg){ SESSION=null; store.del(SKEY); $('#sessionBox').hidden=$('#qnav').hidden=true; $('#pLogin').hidden=false; TABS.forEach(id=>$('#'+id).hidden=true); $('#pw').value=''; st($('#stLogin'),msg||'나왔습니다.'); }
$('#btnLogout').addEventListener('click',()=>{ if(dots()&&!confirm('게시하지 않은 변경이 있어요. 버리고 나갈까요?')) return; discardWorks(); clearNew(); TORIG=null; ODIRTY=false; logout(); });
/* 최신 상태를 다시 읽되, 작품집에서 아직 게시하지 않은 변경은 그 위에 다시 얹는다 */
async function refresh(){ const keep=DIRTY&&APPSJSON&&app()?{slug:SEL,works:app().works}:null; await readAppsJson(); if(keep){ const a=APPSJSON.apps.find(x=>x.slug===keep.slug); if(a) a.works=keep.works; } }
async function enter(){
  try{
    await refresh();   // 세션이 끝나 다시 들어온 경우 고치던 내용을 잃지 않는다
    $('#pLogin').hidden=true; $('#sessionBox').hidden=$('#qnav').hidden=false;
    const until=new Date(SESSION.exp); const hh=String(until.getHours()).padStart(2,'0'), mm=String(until.getMinutes()).padStart(2,'0');
    st($('#stSession'),`들어왔습니다 · ${SESSION.who==='google'?'구글 계정':'비밀번호'} · 앱 ${APPSJSON.apps.length}개 · ${hh}:${mm}까지`,'ok'); st($('#stLogin'),'');
    const h=location.hash.slice(1); showTab(TABS.includes(h)?h:store.get(TABKEY)||'');
    buildAppSel(); renderWorks(); buildTextSel(); if(!textDirty()) loadText(); renderOrder(!ODIRTY);
  }catch(e){ st($('#stLogin'),'들어가지 못했습니다: '+e.message,'err'); if(!SESSION) return; }
}
async function boot(){
  try{ CFG=await api('config'); }catch(e){ st($('#stLogin'),'관리 서버(/api/admin)에 닿지 못했습니다: '+e.message+' — 배포에 api/ 폴더가 들어갔는지 확인해 주세요.','err'); return; }
  showSetup();
  const canGoogle=!!CFG.google, canPw=!!CFG.password;
  $('#loginMethods').hidden=!(canGoogle||canPw); $('#lmPass').hidden=!canPw; $('#lmOr').hidden=!(canGoogle&&canPw);
  if(canGoogle) mountGoogle(CFG.google);
  loadSession();
  if(SESSION){ st($('#stLogin'),'지난 로그인을 이어가는 중…'); await enter(); }
  else { st($('#stLogin'),(canGoogle||canPw)?'':'로그인 방법이 아직 없습니다.'); const lu=lockedUntil(); if(lu) showLock(lu); }
}
/* ═══════════════ 작품 목록 ═══════════════ */
/* 앱 선택 상자는 최신(올린 날짜)이 위로 — 새로 올린 앱을 고칠 일이 가장 많다. 「쓰는 중」은 맨 아래 */
const newestFirst=list=>list.map((a,i)=>({a,i})).sort((x,y)=>((x.a.status==='soon')-(y.a.status==='soon'))||((Date.parse(y.a.added||'')||0)-(Date.parse(x.a.added||'')||0))||(y.i-x.i)).map(x=>x.a);
const ymd=a=>{ const d=new Date(a.added||''); return isNaN(d)?'날짜 없음':`${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`; };
const subOf=a=>`No.${a.num||'—'} · ${ymd(a)}`;
/* <select>를 찾기 되는 고르기 상자로(picker.js). 못 받았으면 <select> 그대로 쓴다 */
const PK={}; function picker(id,label,items){ if(!window.DgrPicker) return; if(PK[id]) PK[id].sync(); else PK[id]=DgrPicker.mount($('#'+id),{label,items}); }
const workApps=()=>newestFirst(APPSJSON.apps.filter(a=>a.status!=='soon'));
const workItems=()=>workApps().map(a=>({app:a,sub:subOf(a),badge:(a.works||[]).length?`작품 ${a.works.length}편`:''}));
/* 「작품집」과 「새 작품」은 같은 앱을 본다 — 어느 쪽에서 골라도 함께 바뀐다(전에는 새 작품 칸에 어느 앱인지 보이지 않았다) */
function buildAppSel(){ const list=workApps(); if(!list.some(a=>a.slug===SEL)) SEL=list[0]?.slug||''; ['appSel','nAppSel'].forEach(id=>{ $('#'+id).innerHTML=list.map(a=>`<option value="${esc(a.slug)}">${esc(a.name)}</option>`).join(''); $('#'+id).value=SEL; picker(id,id==='appSel'?'작품집을 볼 앱':'작품을 올릴 앱',workItems); }); }
['appSel','nAppSel'].forEach(id=>$('#'+id).addEventListener('change',e=>{ if(worksDirty()&&!confirm('작품집에 게시하지 않은 변경이 있어요. 버리고 넘어갈까요?')){ e.target.value=SEL; return; } const back=DIRTY; SEL=e.target.value; discardWorks(); (back?readAppsJson():Promise.resolve()).catch(()=>{}).then(()=>{ buildAppSel(); renderWorks(); }); }));
const app=()=>APPSJSON.apps.find(a=>a.slug===SEL);
const ratioAR=r=>{ const m=String(r||'1:1').split(':'); return `${parseFloat(m[0])||1}/${parseFloat(m[1])||1}`; };
let DELETED=[];   // 지운 작품 {app,slug,cards}
let DELFILES=[];  // 작품에서 뺀 카드 파일 경로 (media/...)
let ADDS=[];      // 작품에 더한 카드 {path, base64}
let EDIT=null;    // 카드 편집 중인 작품 {i, list:[{src,path?,base64?,ext?,url?,gone}]}
function discardWorks(){ DIRTY=false; DELETED=[]; DELFILES=[]; ADDS=[]; EDIT=null; }
function renderWorks(){
  const a=app(); const ws=a.works||[]; const box=$('#wlist');
  box.innerHTML=ws.length?ws.map((w,i)=>`<div class="witem ${EDIT&&EDIT.i===i?'editing':''}" data-i="${i}"><div class="cv" style="aspect-ratio:${ratioAR(w.ratio)}">${w.cards&&w.cards[0]?`<img src="${esc(w.cards[0])}" alt="">`:''}</div><div class="ti"><b>${esc(w.title||w.slug)}</b><span>${(w.cards||[]).length}장 · ${esc(w.date||'')} · ${esc(w.ratio||'1:1')}${w.blurb?' · '+esc(w.blurb):''}</span></div><div class="ops"><button type="button" class="ib" data-op="up" data-i="${i}" ${i===0?'disabled':''}>▲</button><button type="button" class="ib" data-op="down" data-i="${i}" ${i===ws.length-1?'disabled':''}>▼</button><button type="button" class="ib" data-op="edit" data-i="${i}">제목·소개·비율</button><button type="button" class="ib" data-op="cards" data-i="${i}">${EDIT&&EDIT.i===i?'카드 편집 닫기':'카드 편집'}</button><button type="button" class="ib danger" data-op="del" data-i="${i}">지우기</button></div>${EDIT&&EDIT.i===i?editHTML(w):''}</div>`).join(''):'<p class="empty">이 앱에는 아직 작품집이 없습니다. <b>＋ 새 작품</b>에서 첫 작품을 올려 보세요.</p>';
  $$('.ib',box).forEach(b=>b.addEventListener('click',()=>workOp(b.dataset.op,+b.dataset.i)));
  if(EDIT) bindEdit(box);
  $('#btnSaveWorks').disabled=!DIRTY; st($('#stWorks'),DIRTY?'게시하지 않은 변경이 있습니다.':''); dots();
}
function workOp(op,i){ const a=app(); const ws=a.works||[]; const w=ws[i];
  if(op==='up'&&i>0){ [ws[i-1],ws[i]]=[ws[i],ws[i-1]]; if(EDIT) EDIT=null; }
  else if(op==='down'&&i<ws.length-1){ [ws[i+1],ws[i]]=[ws[i],ws[i+1]]; if(EDIT) EDIT=null; }
  else if(op==='edit'){ const t=prompt('제목',w.title||''); if(t===null)return; const d=prompt('날짜',w.date||''); if(d===null)return; const b=prompt('한 줄 소개 (비워도 됨)',w.blurb||''); if(b===null)return; const r=prompt('카드 비율 — 3:4(인스타 새 세로) · 4:5 · 1:1 · 9:16',w.ratio||'1:1'); if(r===null)return; w.title=t.trim()||w.title; w.date=d.trim(); w.blurb=b.trim(); if(/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(r.trim())) w.ratio=r.trim(); }
  else if(op==='cards'){ if(EDIT&&EDIT.i===i){ EDIT=null; } else { EDIT={i,list:(w.cards||[]).map(src=>({src,path:src.replace(/^\//,''),gone:false}))}; } renderWorks(); return; }
  else if(op==='del'){ if(!confirm(`「${w.title||w.slug}」을(를) 작품집에서 지울까요? 이미지 파일도 함께 지워집니다.`))return; ws.splice(i,1); DELETED.push({app:SEL,slug:w.slug,cards:w.cards||[]}); if(EDIT) EDIT=null; }
  else return;
  a.works=ws; DIRTY=true; renderWorks();
}
/* ── 작품 안 카드 편집: 순서 · 빼기 · 더하기 ── */
function editHTML(w){
  const ar=ratioAR(w.ratio);
  return `<div class="wedit" style="--ar:${ar}"><div class="cards" id="ecards">${EDIT.list.map((c,j)=>`<div class="cd ${c.gone?'gone':''}" draggable="true" data-j="${j}"><img src="${esc(c.url||c.src)}" alt=""><span class="n ${j===0&&!c.gone?'cover':''} ${c.base64?'new':''}">${String(j+1).padStart(2,'0')}</span><div class="ops"><button type="button" data-op="left" title="앞으로">◀</button><button type="button" data-op="right" title="뒤로">▶</button><button type="button" class="x" data-op="x" title="${c.gone?'되살리기':'빼기'}">${c.gone?'↺':'✕'}</button></div></div>`).join('')}</div>
  <label class="drop" id="edrop"><b>카드 더하기</b><span>끌어다 놓거나 눌러서 고르기 · 뒤에 붙습니다 (자동으로 줄여서 올림)</span><input type="file" id="efiles" accept="image/*" multiple></label>
  <div class="row"><button type="button" class="btn gold" id="btnEditApply">이 작품에 적용</button><button type="button" class="btn line" id="btnEditCancel">취소</button><span class="status" id="stEdit">순서를 바꾸고 <b>적용</b>을 누른 뒤, 아래 <b>변경 사항 게시</b>로 올립니다.</span></div></div>`;
}
function bindEdit(box){
  const grid=$('#ecards',box); if(!grid) return; const L=EDIT.list;
  $$('.cd',grid).forEach(el=>{ const j=+el.dataset.j;
    $$('button',el).forEach(b=>b.addEventListener('click',()=>{ const op=b.dataset.op; if(op==='x'){ if(L[j].base64){ if(L[j].url) URL.revokeObjectURL(L[j].url); L.splice(j,1); } else L[j].gone=!L[j].gone; } else if(op==='left'&&j>0){ [L[j-1],L[j]]=[L[j],L[j-1]]; } else if(op==='right'&&j<L.length-1){ [L[j+1],L[j]]=[L[j],L[j+1]]; } renderWorks(); }));
    el.addEventListener('dragstart',e=>{ e.dataTransfer.setData('text/plain','e'+j); el.classList.add('drag'); });
    el.addEventListener('dragend',()=>el.classList.remove('drag'));
    el.addEventListener('dragover',e=>{ e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave',()=>el.classList.remove('over'));
    el.addEventListener('drop',e=>{ e.preventDefault(); e.stopPropagation(); el.classList.remove('over'); const d=e.dataTransfer.getData('text/plain'); if(!d.startsWith('e'))return; const from=+d.slice(1); if(isNaN(from)||from===j)return; const [m]=L.splice(from,1); L.splice(j,0,m); renderWorks(); });
  });
  const drop=$('#edrop',box);
  ['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop',e=>addEditFiles(e.dataTransfer.files));
  $('#efiles',box).addEventListener('change',e=>{ addEditFiles(e.target.files); e.target.value=''; });
  $('#btnEditApply',box).addEventListener('click',applyEdit);
  $('#btnEditCancel',box).addEventListener('click',()=>{ EDIT.list.forEach(c=>{ if(c.url) URL.revokeObjectURL(c.url); }); EDIT=null; renderWorks(); });
}
async function addEditFiles(list){
  const arr=[...list].filter(f=>/^image\//.test(f.type)); arr.sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true})); if(!arr.length) return;
  st($('#stEdit'),`${arr.length}장 줄이는 중…`);
  for(const f of arr){ const r=await shrink(f); EDIT.list.push({src:'',base64:r.base64,ext:r.ext,url:URL.createObjectURL(f),gone:false}); }
  renderWorks();
}
function applyEdit(){
  const a=app(); const w=a.works[EDIT.i]; if(!w) { EDIT=null; renderWorks(); return; }
  const keep=EDIT.list.filter(c=>!c.gone); if(!keep.length){ st($('#stEdit'),'카드가 하나는 있어야 해요.','err'); return; }
  // 새 카드 번호: 기존 파일 번호(뺀 것 포함) 다음부터 — 같은 커밋에서 지우는 파일과 이름이 겹치지 않게
  let n=0; for(const c of (w.cards||[])){ const m=/(\d+)\.[a-z]+$/i.exec(c); if(m) n=Math.max(n,+m[1]); } for(const x of ADDS){ if(x.path.startsWith(`media/${a.slug}/works/${w.slug}/`)){ const m=/(\d+)\.[a-z]+$/i.exec(x.path); if(m) n=Math.max(n,+m[1]); } }
  const cards=[];
  for(const c of keep){ if(c.base64){ n++; const path=`media/${a.slug}/works/${w.slug}/${String(n).padStart(2,'0')}.${c.ext}`; ADDS.push({path,base64:c.base64}); cards.push('/'+path); if(c.url) URL.revokeObjectURL(c.url); } else cards.push(c.src); }
  for(const c of EDIT.list){ if(c.gone&&c.path&&c.path.startsWith('media/')) DELFILES.push(c.path); }
  w.cards=cards; EDIT=null; DIRTY=true; renderWorks();
}
$('#btnSaveWorks').addEventListener('click',async()=>{
  if(editDirty()){ st($('#stWorks'),'카드 편집이 아직 적용되지 않았어요. 「이 작품에 적용」이나 「취소」를 먼저 눌러 주세요.','err'); return; }
  const btn=$('#btnSaveWorks'); btn.disabled=true; st($('#stWorks'),'게시하는 중…');
  try{
    await refresh();   // 그사이 다른 칸·/shots 에서 바뀐 값(스크린샷·소개 글)을 옛 값으로 덮지 않게, 최신 상태 위에 이 작품집만 얹는다
    const deletions=[...DELFILES]; for(const d of DELETED){ for(const c of d.cards){ if(c.startsWith('/media/')) deletions.push(c.slice(1)); } }
    const files=ADDS.map(x=>({path:x.path,base64:x.base64})); files.push(OVFILE());
    await commitFiles(`작품집 정리 (${app().name})`,files,[...new Set(deletions)],(d,n)=>st($('#stWorks'),`카드 올리는 중 ${d}/${n}…`));
    discardWorks(); await readAppsJson(); buildAppSel(); renderWorks(); st($('#stWorks'),'게시했습니다. 약 1분 뒤 사이트에 반영돼요.','ok');
  }catch(e){ st($('#stWorks'),'실패: '+e.message,'err'); btn.disabled=false; }
});

/* ═══════════════ 새 작품: 파일 담기 · 순서 ═══════════════ */
const drop=$('#drop'), cards=$('#cards');
function addFiles(list){ const arr=[...list].filter(f=>/^image\//.test(f.type)); arr.sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true})); for(const f of arr){ NEW.push({id:Math.random().toString(36).slice(2),file:f,name:f.name,url:URL.createObjectURL(f)}); } renderCards(); }
$('#files').addEventListener('change',e=>{ addFiles(e.target.files); e.target.value=''; });
['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.add('over'); }));
['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop',e=>addFiles(e.dataTransfer.files));
function renderCards(){
  cards.innerHTML=NEW.map((c,i)=>`<div class="cd" draggable="true" data-i="${i}"><img src="${c.url}" alt=""><span class="n ${i===0?'cover':''}">${String(i+1).padStart(2,'0')}</span><div class="ops"><button type="button" data-op="left" title="앞으로">◀</button><button type="button" data-op="right" title="뒤로">▶</button><button type="button" class="x" data-op="x" title="빼기">✕</button></div></div>`).join('');
  $$('.cd',cards).forEach(el=>{ const i=+el.dataset.i;
    $$('button',el).forEach(b=>b.addEventListener('click',()=>{ const op=b.dataset.op; if(op==='x'){ URL.revokeObjectURL(NEW[i].url); NEW.splice(i,1); } else if(op==='left'&&i>0){ [NEW[i-1],NEW[i]]=[NEW[i],NEW[i-1]]; } else if(op==='right'&&i<NEW.length-1){ [NEW[i+1],NEW[i]]=[NEW[i],NEW[i+1]]; } renderCards(); }));
    el.addEventListener('dragstart',e=>{ e.dataTransfer.setData('text/plain',String(i)); el.classList.add('drag'); });
    el.addEventListener('dragend',()=>el.classList.remove('drag'));
    el.addEventListener('dragover',e=>{ e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave',()=>el.classList.remove('over'));
    el.addEventListener('drop',e=>{ e.preventDefault(); e.stopPropagation(); el.classList.remove('over'); const from=+e.dataTransfer.getData('text/plain'); if(isNaN(from)||from===i)return; const [m]=NEW.splice(from,1); NEW.splice(i,0,m); renderCards(); });
  });
  $('#btnPublish').disabled=!NEW.length; st($('#stNew'),NEW.length?`${NEW.length}장 · 첫 장이 표지가 됩니다.`:''); dots();
}
function clearNew(){ NEW.forEach(c=>URL.revokeObjectURL(c.url)); NEW=[]; renderCards(); $('#log').textContent=''; $('#done').hidden=true; $('#bar').hidden=true; }
$('#btnClear').addEventListener('click',clearNew);

/* ═══════════════ 이미지 축소 → base64 ═══════════════ */
async function shrink(file,maxSide=1080){
  const bmp=await createImageBitmap(file).catch(()=>null); let img=bmp;
  if(!img){ img=await new Promise((res,rej)=>{ const im=new Image(); im.onload=()=>res(im); im.onerror=rej; im.src=URL.createObjectURL(file); }); }
  const w=img.width,h=img.height; const s=Math.min(1,maxSide/Math.max(w,h)); const cw=Math.round(w*s),ch=Math.round(h*s);
  const cv=document.createElement('canvas'); cv.width=cw; cv.height=ch; cv.getContext('2d').drawImage(img,0,0,cw,ch);
  let blob=await new Promise(r=>cv.toBlob(r,'image/webp',.86)); let ext='webp';
  if(!blob||blob.type!=='image/webp'){ blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',.88)); ext='jpg'; }
  const base64=await new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(String(fr.result).split(',')[1]); fr.onerror=rej; fr.readAsDataURL(blob); });
  return {base64,ext,size:blob.size,w:cw,h:ch};
}
function slugify(s){ return s.toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,''); }
function autoSlug(){ const d=new Date(); const p=n=>String(n).padStart(2,'0'); return `w${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${Math.random().toString(36).slice(2,6)}`; }
const log=m=>{ const el=$('#log'); el.textContent+=m+'\n'; el.scrollTop=el.scrollHeight; };

/* ═══════════════ 게시 ═══════════════ */
$('#btnPublish').addEventListener('click',async()=>{
  const a=app(); if(!a) return;
  if(worksDirty()){ st($('#stNew'),'작품집 탭에 게시하지 않은 변경이 있어요. 거기서 「변경 사항 게시」를 먼저 눌러 주세요.','err'); return; }
  const title=$('#wTitle').value.trim(); if(!title){ st($('#stNew'),'제목을 적어 주세요.','err'); $('#wTitle').focus(); return; }
  let slug=slugify($('#wSlug').value.trim())||autoSlug(); const date=$('#wDate').value.trim(), ratio=$('#wRatio').value, blurb=$('#wBlurb').value.trim();
  if((a.works||[]).some(w=>w.slug===slug)){ st($('#stNew'),`폴더 이름 "${slug}"가 이미 있어요. 다른 이름을 적어 주세요.`,'err'); return; }
  const btn=$('#btnPublish'); btn.disabled=true; $('#btnClear').disabled=true; $('#log').textContent=''; $('#done').hidden=true; const bar=$('#bar'); bar.hidden=false; const fill=$('i',bar); fill.style.width='2%';
  try{
    log(`「${title}」 ${NEW.length}장 준비 중…`);
    const files=[]; const paths=[];
    for(let i=0;i<NEW.length;i++){ const r=await shrink(NEW[i].file); const name=`${String(i+1).padStart(2,'0')}.${r.ext}`; const path=`media/${a.slug}/works/${slug}/${name}`; files.push({path,base64:r.base64}); paths.push('/'+path); log(`  ${name}  ${r.w}×${r.h}  ${(r.size/1024).toFixed(0)} KB`); fill.style.width=(2+30*(i+1)/NEW.length)+'%'; }
    await readAppsJson(); // 최신 상태 위에 얹기
    const cur=app(); cur.works=cur.works||[]; cur.works.unshift({slug,title,date,ratio,blurb,cards:paths}); // 최신 작품이 맨 앞 — 상세에는 앞의 넷만 보인다
    files.push(OVFILE());
    log('저장하는 중…');
    const sha=await commitFiles(`작품 추가: ${title} (${a.name})`,files,[],(d,n,p)=>{ fill.style.width=(32+60*d/n)+'%'; log(`  올림 ${d}/${n}`); });
    log(`저장 완료 ${sha} · 사이트에 반영되는지 확인하는 중 (보통 몇 초)`); fill.style.width='94%';
    // 사이트에 반영됐는지 확인
    let seen=false; for(let k=0;k<10&&!seen;k++){ await new Promise(r=>setTimeout(r,3000)); try{ const j=await (await fetch('/data/overrides.json?_='+Date.now(),{cache:'no-store'})).json(); seen=!!((j.apps||{})[a.slug]?.works||[]).find(w=>w.slug===slug); }catch(e){} log(seen?'사이트에 반영됐습니다.':`  아직 반영 중… (${(k+1)*3}초)`); }
    fill.style.width='100%';
    $('#done').hidden=false; $('#done').innerHTML=seen?`게시 완료! <a href="/project/${esc(a.slug)}" target="_blank" rel="noopener">${esc(a.name)} 상세에서 보기 →</a>`:`저장은 됐습니다. 반영이 조금 더 걸리는 것 같아요 — 잠시 뒤 <a href="/project/${esc(a.slug)}" target="_blank" rel="noopener">${esc(a.name)} 상세</a>를 열어 확인해 주세요.`;
    NEW.forEach(c=>URL.revokeObjectURL(c.url)); NEW=[]; renderCards(); $('#wTitle').value=''; $('#wBlurb').value=''; $('#wSlug').value=''; DIRTY=false; buildAppSel(); renderWorks();
  }catch(e){ log('실패: '+e.message); st($('#stNew'),'게시 실패: '+e.message,'err'); btn.disabled=false; }
  $('#btnClear').disabled=false;
});

/* ═══════════════ 앱 소개 글: 한 줄 소개 · 속삭임 · 이야기의 시작 ═══════════════ */
let TSEL='', TORIG=null, TLOADING=false, TNOTE='';
const tApp=()=>APPSJSON.apps.find(a=>a.slug===TSEL);
const storyPath=a=>(a.story?a.story.replace(/^\//,''):`content/${a.slug}.md`);
function buildTextSel(){ const s=$('#tAppSel'); s.innerHTML=newestFirst(APPSJSON.apps).map(a=>`<option value="${esc(a.slug)}">${esc(a.name)}${a.status==='soon'?' (쓰는 중)':''}</option>`).join(''); if(![...s.options].some(o=>o.value===TSEL)) TSEL=SEL||s.options[0]?.value||''; s.value=TSEL; $('#tShots').href='/shots?app='+encodeURIComponent(TSEL);
  picker('tAppSel','소개를 고칠 앱',()=>newestFirst(APPSJSON.apps).map(a=>({app:a,sub:subOf(a),badge:a.status==='soon'?'쓰는 중':a.private?'비공개':''}))); }
const tFlags=()=>({allowRun:$('#tAllowRun').checked,allowDownload:$('#tAllowDl').checked,private:$('#tPrivate').checked});
function textDirty(){ if(!TORIG) return false; const f=tFlags(); return $('#tSummary').value!==TORIG.summary||$('#tNotice').value!==TORIG.notice||$('#tStory').value!==TORIG.story||f.allowRun!==TORIG.allowRun||f.allowDownload!==TORIG.allowDownload||f.private!==TORIG.private; }
function textState(){ const d=textDirty(); $('#btnSaveText').disabled=!d||TLOADING; if(!TLOADING) st($('#stText'),d?'고친 내용이 있어요. 저장하고 게시를 누르면 반영됩니다.':TNOTE); dots(); }
async function loadText(){
  const a=tApp(); if(!a) return; TLOADING=true; $('#btnSaveText').disabled=true; st($('#stText'),'불러오는 중…');
  $('#tSummary').value=a.summary||''; $('#tNotice').value=a.notice||''; $('#tStory').value='';
  $('#tAllowRun').checked=a.allowRun!==false; $('#tAllowDl').checked=a.allowDownload!==false; $('#tPrivate').checked=!!a.private; $('#tAllowRun').disabled=!(a.run&&a.run.url); $('#tAllowDl').disabled=!(a.downloads&&a.downloads.length);
  try{ const f=await api('file',{path:storyPath(a)}); $('#tStory').value=f.text||''; TORIG={summary:a.summary||'',notice:a.notice||'',story:f.text||'',...tFlags()}; TNOTE=f.missing?'이야기 글은 아직 없어요. 써서 저장하면 새로 만들어집니다.':''; }
  catch(e){ TORIG={summary:a.summary||'',notice:a.notice||'',story:'',...tFlags()}; TNOTE='이야기 글을 불러오지 못했습니다: '+e.message; }
  TLOADING=false; textState();
}
$('#tAppSel').addEventListener('change',e=>{ if(textDirty()&&!confirm('저장하지 않은 글이 있어요. 버리고 넘어갈까요?')){ e.target.value=TSEL; return; } TSEL=e.target.value; $('#tShots').href='/shots?app='+encodeURIComponent(TSEL); loadText(); });
['#tSummary','#tNotice','#tStory'].forEach(id=>$(id).addEventListener('input',textState)); ['#tAllowRun','#tAllowDl','#tPrivate'].forEach(id=>$(id).addEventListener('change',textState));
$('#btnReloadText').addEventListener('click',()=>{ if(textDirty()&&!confirm('고친 내용을 버리고 저장된 글로 되돌릴까요?')) return; loadText(); });
$('#btnSaveText').addEventListener('click',async()=>{
  if(DIRTY){ st($('#stText'),'작품집 탭에 게시하지 않은 변경이 있어요. 거기서 「변경 사항 게시」를 먼저 눌러 주세요.','err'); return; }
  const btn=$('#btnSaveText'); btn.disabled=true; st($('#stText'),'저장하는 중…');
  const summary=$('#tSummary').value.trim(), notice=$('#tNotice').value.trim(), story=$('#tStory').value.replace(/\r/g,'');
  try{
    await readAppsJson(); const a=tApp(); if(!a) throw new Error('앱을 찾지 못했습니다');
    a.summary=summary; a.notice=notice; const fl=tFlags(); a.allowRun=fl.allowRun; a.allowDownload=fl.allowDownload; a.private=!!fl.private; /* false도 명시해야 기본값(private:true)을 덮을 수 있다 */ const sp=storyPath(a); const files=[];
    if(story.trim()){ a.story='/'+sp; if(story!==(TORIG&&TORIG.story)||TNOTE) files.push({path:sp,text:story.replace(/\s+$/,'')+'\n'}); /* 글이 바뀌었거나 파일이 없을 때만 md를 쓴다 */ }
    else if(TORIG&&TORIG.story.trim()){ /* 글을 다 지웠으면 파일은 두고 연결만 끊는다 */ a.story=null; }
    files.push(OVFILE());
    await commitFiles(`소개 글·공개 설정 수정: ${a.name}`,files,[]);
    TORIG={summary,notice,story,...tFlags()}; TNOTE=''; $('#tSummary').value=summary; $('#tNotice').value=notice;
    st($('#stText'),'게시했습니다. 약 1분 뒤 사이트에 반영돼요. (상세 화면을 다시 열면 보입니다)','ok'); dots(); buildAppSel(); buildTextSel(); renderWorks();
  }catch(e){ st($('#stText'),'실패: '+e.message,'err'); btn.disabled=false; }
});

/* ═══════════════ 서가 순서: 고정(pin) + 자동(최신순) ═══════════════ */
let ODIRTY=false, OPINS=null; // OPINS: {slug: pin|null} 편집 중 상태
function shelfOrder(list){ const t=a=>Date.parse(a.added||'')||0;
  return list.map((a,i)=>({a,i})).sort((x,y)=>{ const A=x.a,B=y.a; const sa=A.status==='soon'?1:0, sb=B.status==='soon'?1:0; if(sa!==sb) return sa-sb; const pa=A.pin?1:0, pb=B.pin?1:0; if(pa!==pb) return pb-pa; if(pa&&pb&&A.pin!==B.pin) return A.pin-B.pin; const d=t(B)-t(A); if(d) return d; return x.i-y.i; }).map(x=>x.a); }
function normalizePins(){ const pinned=Object.keys(OPINS).filter(k=>OPINS[k]).sort((a,b)=>OPINS[a]-OPINS[b]); pinned.forEach((k,i)=>OPINS[k]=i+1); }
/* 고정한 것만 한 줄씩, 나머지는 작은 타일로 — 앱이 몇 편이든 접힌 채로는 높이가 같다(처음 OFEW편 + 펼치기·찾기) */
const OFEW=6; let OALL=false;
function renderOrder(reset){
  if(reset||!OPINS){ OPINS={}; APPSJSON.apps.forEach(a=>OPINS[a.slug]=a.pin||null); ODIRTY=false; }
  const list=shelfOrder(APPSJSON.apps.map(a=>({...a,pin:OPINS[a.slug]||null}))); /* 편집 중 pin은 그림자 사본에만 — 다른 칸의 커밋에 섞이지 않게 */
  const rank=new Map(list.map((a,i)=>[a.slug,i+1])), pinned=list.filter(a=>a.pin&&a.status!=='soon'), auto=list.filter(a=>!pinned.includes(a));
  const btn=(op,a,label,off)=>`<button type="button" class="ib" data-op="${op}" data-s="${esc(a.slug)}" aria-label="${esc(a.name)} ${label[1]}" title="${label[1]}" ${off?'disabled':''}>${label[0]}</button>`;
  const row=(a,ops)=>`<div class="oitem ${a.pin?'pinned':''} ${a.status==='soon'?'soon':''}"><span class="rk">${rank.get(a.slug)}</span><div class="th">${a.thumb?`<img src="${esc(a.thumb)}" alt="" loading="lazy" decoding="async">`:''}</div><div class="ti"><b title="${esc(a.name)}">${esc(a.name)}</b><span>${a.status==='soon'?'쓰는 중 · 항상 맨 뒤':esc(subOf(a))}</span></div><div class="ops">${ops}</div></div>`;
  $('#olist').innerHTML=pinned.map(a=>row(a,btn('up',a,['▲','앞으로'],a.pin===1)+btn('down',a,['▼','뒤로'],a.pin===pinned.length)+btn('unpin',a,['해제','고정 해제']))).join('')||'<p class="empty" style="padding:4px 0">고정한 이야기가 없어요. 아래에서 📌를 누르면 여기로 올라옵니다.</p>';
  $('#oPinN').textContent=pinned.length?`${pinned.length}편 · ▲▼로 순서를 바꿉니다`:'';
  const q=$('#oQ').value.trim(), hit=q?auto.filter(a=>window.DgrPicker?DgrPicker.match(a,q):a.name.includes(q)):auto, few=q||OALL?hit:hit.slice(0,OFEW);
  $('#ogrid').innerHTML=few.map(a=>row(a,a.status==='soon'?'':btn('pin',a,['📌','맨 앞에 고정']))).join('')||'<p class="empty">찾는 이야기가 없어요.</p>';
  $('#oAutoN').textContent=q?`${hit.length}편 찾음`:`${auto.length}편`;
  const more=$('#oMore'); more.hidden=!!q||auto.length<=OFEW; more.textContent=OALL?'접기':`나머지 ${auto.length-OFEW}편 펼치기`; more.setAttribute('aria-expanded',OALL);
  $('#btnSaveOrder').disabled=!ODIRTY; st($('#stOrder'),ODIRTY?'게시하지 않은 순서 변경이 있습니다.':''); dots();
}
$('#oQ').addEventListener('input',()=>renderOrder());
$('#oMore').addEventListener('click',()=>{ OALL=!OALL; renderOrder(); });
$('#pOrder').addEventListener('click',e=>{ const b=e.target.closest('.ib[data-op]'); if(!b) return; orderOp(b.dataset.op,b.dataset.s);
  /* 다시 그려도 키보드 자리를 잃지 않게: 같은 단추가 있으면 거기로, 없으면(고정·해제) 그 이야기의 첫 단추로 */
  const n=$$('#pOrder .ib[data-s]').filter(x=>x.dataset.s===b.dataset.s&&!x.disabled); const t=n.find(x=>x.dataset.op===b.dataset.op)||n[0]; if(t) t.focus({preventScroll:true}); });
function orderOp(op,slug){
  normalizePins(); const cur=OPINS[slug]||0; const pinnedN=Object.values(OPINS).filter(Boolean).length;
  if(op==='pin'){ OPINS[slug]=pinnedN+1; }
  else if(op==='unpin'){ OPINS[slug]=null; normalizePins(); }
  else if(op==='up'&&cur>1){ const other=Object.keys(OPINS).find(k=>OPINS[k]===cur-1); OPINS[other]=cur; OPINS[slug]=cur-1; }
  else if(op==='down'&&cur&&cur<pinnedN){ const other=Object.keys(OPINS).find(k=>OPINS[k]===cur+1); OPINS[other]=cur; OPINS[slug]=cur+1; }
  else return;
  ODIRTY=true; renderOrder();
}
$('#btnResetOrder').addEventListener('click',()=>renderOrder(true));
$('#btnSaveOrder').addEventListener('click',async()=>{
  if(DIRTY){ st($('#stOrder'),'작품집 탭에 게시하지 않은 변경이 있어요. 거기서 「변경 사항 게시」를 먼저 눌러 주세요.','err'); return; }
  const btn=$('#btnSaveOrder'); btn.disabled=true; st($('#stOrder'),'게시하는 중…');
  try{ const pins={...OPINS}; await readAppsJson(); APPSJSON.apps.forEach(a=>{ a.pin=pins[a.slug]||null; });
    await commitFiles('서가 순서 변경',[OVFILE()],[]);
    renderOrder(true); st($('#stOrder'),'게시했습니다. 약 1분 뒤 서가 순서가 바뀝니다.','ok'); }
  catch(e){ st($('#stOrder'),'실패: '+e.message,'err'); btn.disabled=false; }
});

/* ═══════════════ 시작 ═══════════════ */
(function(){ const d=new Date(); $('#wDate').value=`${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}`; })();
boot();
})();
