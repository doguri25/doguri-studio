/* 도구리 작업실 — picker.js : 앱 고르기 상자 (관리 화면 /admin · 스크린샷 올리기 /shots 공용)
   앱이 스무 편을 넘으면서 <select> 목록이 화면보다 길어졌다. 원래 <select>는 값의 주인으로 그대로 두고(숨김),
   그 자리에 「지금 고른 앱」 단추와, 누르면 열리는 찾기 칸 + 안에서만 스크롤되는 목록을 얹는다.
   고르면 <select>의 값을 바꾸고 change를 보낸다 — 화면 쪽 코드가 「버리고 넘어갈까요?」에서 취소해 값을 되돌리면 단추도 따라 돌아온다.
   이 파일을 못 받으면 원래 <select>가 그대로 보인다. */
(() => {
'use strict';
const CHO='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const norm=s=>String(s==null?'':s).toLowerCase().replace(/\s+/g,'');
const cho=s=>[...s].map(c=>{ const n=c.charCodeAt(0)-0xAC00; return n>=0&&n<11172?CHO[Math.floor(n/588)]:c; }).join('');
/* 이름·번호·태그·폴더 이름으로 찾는다. 자음만 치면 초성으로(ㅁㅋㄷㅇ → 마크다운) */
function match(app,q){
  q=norm(q); if(!q) return true;
  const num=String(app.num||''), name=norm(app.name);
  if(/^(no\.?)?\d+$/.test(q)){ const d=q.replace(/\D/g,''); if(num===d||num.replace(/^0+/,'')===d.replace(/^0+/,'')) return true; }
  if(/^[ㄱ-ㅎ]+$/.test(q)&&cho(name).includes(q)) return true;
  return name.includes(q)||norm(app.slug).includes(q)||(app.tags||[]).some(t=>norm(t).includes(q));
}
let uid=0;
/* items(): [{app, sub, badge}] 를 보여 줄 순서대로 */
function mount(select,{items,label}){
  const id='pk'+(++uid), box=document.createElement('div'); box.className='pk';
  box.innerHTML=`<button type="button" class="pk-btn" aria-haspopup="listbox" aria-expanded="false"></button>
    <div class="pk-pop" hidden><input type="search" class="pk-q" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${id}" aria-label="${esc(label)} 찾기" placeholder="이름 · 번호 · 태그 · 초성으로 찾기" autocomplete="off" spellcheck="false" enterkeyhint="done">
    <div class="pk-list" id="${id}" role="listbox" aria-label="${esc(label)}"></div></div>`;
  const btn=box.querySelector('.pk-btn'), pop=box.querySelector('.pk-pop'), q=box.querySelector('.pk-q'), list=box.querySelector('.pk-list');
  select.hidden=true; select.after(box); btn.id=id+'b'; if(select.id) document.querySelectorAll(`label[for="${select.id}"]`).forEach(l=>l.htmlFor=btn.id);
  let shown=[], at=0;
  const pic=(a,lazy)=>`<span class="pk-th">${a.thumb?`<img src="${esc(a.thumb)}" alt="" ${lazy?'loading="lazy" decoding="async"':''}>`:''}</span>`;
  const text=i=>`<span class="pk-ti"><b>${esc(i.app.name)}</b><small>${esc(i.sub||'')}</small></span>${i.badge?`<span class="pk-bd">${esc(i.badge)}</span>`:''}`;
  function sync(){ const i=items().find(x=>x.app.slug===select.value); if(!i){ btn.textContent='앱을 골라 주세요'; return; }
    btn.innerHTML=pic(i.app)+text(i)+'<i class="pk-ar" aria-hidden="true">▾</i>'; btn.setAttribute('aria-label',`${label}: ${i.app.name} — 바꾸려면 누르세요`); }
  function mark(n,scroll){ const o=[...list.children].filter(e=>e.dataset.v); at=Math.max(0,Math.min(o.length-1,n)); o.forEach((e,k)=>e.classList.toggle('at',k===at));
    const e=o[at]; if(e){ q.setAttribute('aria-activedescendant',e.id); if(scroll){ const t=e.offsetTop-list.offsetTop; if(t<list.scrollTop) list.scrollTop=t; else if(t+e.offsetHeight>list.scrollTop+list.clientHeight) list.scrollTop=t+e.offsetHeight-list.clientHeight; } } else q.removeAttribute('aria-activedescendant'); }
  function draw(){ shown=items().filter(i=>match(i.app,q.value));
    list.innerHTML=shown.map((i,k)=>`<div class="pk-op" role="option" id="${id}-${k}" data-v="${esc(i.app.slug)}" aria-selected="${i.app.slug===select.value}">${pic(i.app,true)}${text(i)}</div>`).join('')||'<p class="pk-no">찾는 앱이 없어요.</p>';
    list.scrollTop=0; mark(0); }   // 늘 최신 앱부터 보이게 — 지금 고른 앱은 위 단추에 이미 보인다
  function open(){ if(!pop.hidden) return; pop.hidden=false; btn.setAttribute('aria-expanded','true'); q.value=''; draw();
    /* 폰에서는 자판이 목록을 가리지 않게 찾기 칸에 바로 커서를 두지 않는다 */
    if(matchMedia('(hover:hover) and (pointer:fine)').matches||document.documentElement.dataset.input==='keyboard') q.focus({preventScroll:true});
    pop.scrollIntoView({block:'nearest'}); }
  function close(back){ if(pop.hidden) return; pop.hidden=true; btn.setAttribute('aria-expanded','false'); if(back) btn.focus({preventScroll:true}); }
  function pick(v){ close(true); if(v&&v!==select.value){ select.value=v; select.dispatchEvent(new Event('change',{bubbles:true})); } sync(); }
  btn.addEventListener('click',()=>pop.hidden?open():close());
  btn.addEventListener('keydown',e=>{ if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); open(); q.focus({preventScroll:true}); } });
  q.addEventListener('input',draw);
  q.addEventListener('keydown',e=>{ if(e.isComposing) return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); mark(at+(e.key==='ArrowDown'?1:-1),true); }
    else if(e.key==='Enter'){ e.preventDefault(); if(shown[at]) pick(shown[at].app.slug); } });
  box.addEventListener('keydown',e=>{ if(e.key==='Escape'&&!pop.hidden){ e.preventDefault(); e.stopPropagation(); close(true); } });
  list.addEventListener('click',e=>{ const o=e.target.closest('.pk-op'); if(o) pick(o.dataset.v); });
  document.addEventListener('pointerdown',e=>{ if(!box.contains(e.target)) close(); });
  box.addEventListener('focusout',e=>{ if(e.relatedTarget&&!box.contains(e.relatedTarget)) close(); });
  sync(); return {sync};
}
window.DgrPicker={mount,match};
})();
