# 도구리 작업실 (doguri-studio)

내가 만든 창작 도구와 게임을 "밤의 서가"에 봉인해 두는 개인 포트폴리오 사이트.
프레임워크 없음. HTML 1장 + CSS 1장 + JS 1장 + 앱 목록 JSON 1개. **GitHub `main`에 푸시하면 Vercel이 `build.mjs`로 조립해 곧바로 배포한다**(Supabase에 둔 덮어쓰기·패치를 얹는다 — 아래 「배포 방식」). 로컬에서 따로 빌드할 필요는 없다.

## 폴더 구조

```
doguri-studio/
├─ index.html              홈 · 이야기 상세(/project/<slug>) · 소개(/about) 를 모두 이 한 장이 처리
├─ 404.html                없는 주소
├─ vercel.json             빌드 명령·출력 폴더(public) · /project/:slug 등 → index.html · /data/overrides.json·/content/*.md → api/content · /media/* 없으면 Supabase 저장소 · 캐시 헤더
├─ admin.html + assets/js/admin.js   관리 화면 (/admin)
├─ build.mjs               Vercel 빌드 — 저장소 파일 + Supabase 덮어쓰기(·새 패치) → 이야기별 공유 페이지 → 스탬프 → public/
├─ package.json            빌드 명령·Node 버전만 (의존성 없음)
├─ api/admin.js            관리 화면의 서버 쪽 (Vercel 함수) — 로그인 검사 · Supabase에 저장 대행
├─ api/content.js          작품집·소개(overrides.json)와 이야기 글(content/*.md)을 Supabase에서 실시간으로 내보냄
├─ robots.txt, sitemap.xml
├─ site.webmanifest        홈 화면에 추가할 때의 이름·아이콘·색
├─ tools/stamp.py           로컬에서 볼 때 캐시 스탬프(?v=) 갱신 (배포 때는 build.mjs가 알아서 찍는다)
├─ assets/
│  ├─ css/site.css         디자인 토큰 + 모든 스타일
│  ├─ js/site.js           apps.json 읽기 · 카드 · 필터 · 상세 전환 · 효과
│  └─ img/                 favicon.svg, og.jpg(링크 공유 미리보기), apple-touch-icon.png·icon-192/512·icon-maskable-512(홈 화면 아이콘)
├─ data/
│  ├─ apps.json            ★ 앱 목록 기본값(코드와 함께 배포)
│  └─ overrides.json       예전 시드 — 실제 덮어쓰기(작품집·소개·고정·공개 설정)는 Supabase에 있다(관리 화면이 씀)
├─ content/
│  └─ <slug>.md            앱별 「이 이야기의 시작」(마크다운)
├─ media/
│  └─ <slug>/              썸네일·스크린샷·데모 영상
└─ apps/
   └─ <slug>/index.html    사이트 안에서 실행할 앱 파일 (hosted 앱만)
```

## 새 앱 추가하기 (10분)

1. `apps/<slug>/index.html` 에 앱 파일을 넣는다. (외부 주소로 여는 앱이면 생략)
2. `media/<slug>/` 에 썸네일 1장(16:10, 가로 800px, webp 권장) + 스크린샷 3~6장(가로 1600px)을 넣는다.
3. `content/<slug>.md` 에 만든 이야기를 쓴다. 문단·`## 제목`·`- 목록`·`> 인용`·`**굵게**`·링크·이미지가 된다. 관리 화면에서 그 앱의 글을 한 번이라도 저장하면 그때부터는 Supabase의 글이 우선이다(아래 「두 종류의 파일」).
4. `data/apps.json` 의 `apps` 배열에 항목을 추가한다. 아래 필드 설명 참고.
5. 로컬에서 확인 → GitHub에 push → Vercel이 30초~1분 뒤 자동 배포.

### apps.json 필드

| 필드 | 설명 |
|---|---|
| `slug` | 영문 소문자·하이픈. 주소(`/project/<slug>`)와 폴더 이름에 그대로 쓰임 |
| `num` | 카드에 찍히는 번호 `"01"` |
| `name`, `summary` | 이름, 한 줄 소개 |
| `tags` | 배열. 필터 칩은 여기서 자동 생성 (`"준비 중"` 태그는 칩에서 제외) |
| `status` | `live` · `soon`(준비 중 카드, 실행·다운로드 비활성) · `archived` |
| `period` | 표시용 시기 `"2026.09"` |
| `art` | 스크린샷이 없을 때(또는 사진이 뜨기 전) 쓰는 벡터 그림. `site.css`의 `.art.<이름>` 규칙 — 예: `cards` · `door` · `sun` · `road` · `orbit` · `soon-art`. 새로 만들 때 `lens`처럼 이미 다른 데 쓰는 클래스 이름은 피한다(카드 확대경이 `.lens`) |
| `thumb` | 카드 썸네일 경로 또는 `null`. 있으면 벡터 그림 위에 사진이 덮임 |
| `screens` | 상세 화면 스크린샷 경로 배열. 비어 있으면 벡터 그림이 자리 표시 |
| `video` | 데모 영상 경로 또는 `null` (10MB 이하 mp4 권장, 크면 유튜브 링크를 story에) |
| `run` | `{ "type": "hosted", "url": "/apps/<slug>/" }` 또는 `{ "type": "external", "url": "https://…" }` 또는 `null` |
| `altRun` | 보조 실행 링크 `{ "label": "…", "url": "…" }` 또는 `null` (예: AI 기능 포함 버전) |
| `downloads` | `[{ "label": "HTML", "file": "/apps/<slug>/index.html", "filename": "저장이름.html", "size": "2 MB" }]`. 외부 파일(GitHub Releases)은 새 탭으로 열림 |
| `notice` | 상세 상단 안내 한 줄 또는 `null` (예: "AI 기능은 claude.ai 버전에서만") |
| `facts` | `[["러닝타임","45분"], …]` 표로 나오는 짧은 사실들 |
| `story` | `"/content/<slug>.md"` |
| `allowRun`, `allowDownload` | `false`면 실행/다운로드 버튼이 닫힌다(실행은 회색 비활성, 다운로드는 목록 숨김). 기본 `true`. 관리 화면 04 「공개 설정」 스위치로 켜고 끈다 |
| `private` | `true`면 비공개 — 실행·다운로드를 누르면 「비공개입니다」만 뜨고 카드에 PRIVATE 표시(탐정게임). 관리 화면 04에서 토글 |
| `cardButton` | `"works"`면 서가 카드의 실행 버튼이 **「작품 보기」**가 되어 작품집 전체 화면(`/project/<slug>/works`)을 연다 (카드소설 제작소). 상세 화면의 실행 버튼은 그대로 도구를 연다 |
| `pin` | 서가에서 고정할 자리 `1`, `2`, … 또는 `null`. 고정한 앱이 번호 순으로 맨 앞, 나머지는 `added` 최신순, `soon`은 맨 뒤 (관리 화면 05에서 조절) |
| `added` | 올린 날짜 `"2026-09-08T17:00:00+09:00"` — 고정하지 않은 앱의 자동 순서 기준 |

`site` 항목: `name`, `tagline`, `url`(sitemap·robots에 쓴 주소와 맞추기), `feedbackForm`(구글 폼 주소, 비우면 "준비 중" 안내), `feedbackField`(폼에서 앱 이름이 들어갈 항목의 `entry.xxxxx` 값 — 폼의 "미리 채운 링크 받기"로 확인), `whispers`(속삭임에 추가할 문장 배열 — 비워도 됨).

**속삭임**(첫 화면에서 촛불을 움직이면 보이는 세 문장)은 `site.js`의 기본 84문장(미스터리 30 + 밤 감성 30 + 짧은 문장 24) + 서가 상태로 만드는 문장(봉인 수·비공개 수·작품 장 수·최근 앱) + `site.whispers`에서 올 때마다 3개를 무작위로 뽑는다. 직전 방문에 나온 문장은 피한다. 폰(≤560px)에서는 18자 이하 문장만 골라 한 줄로 두고, 그려 놓은 뒤 위치를 재서 층 밖(마스크에 잘리는 영역)으로 나가면 안쪽으로 밀어 넣는다(`fitWhispers`).


## 작품집(카드 묶음) 올리기 — 카드소설처럼 "한 장씩 넘겨 보는" 작품

앱 항목에 `works` 배열을 두면 상세 화면에 「작품집」 칸이 생기고, 표지를 누르면 카드 뷰어가 떠서 한 장씩 넘겨 읽는다(← → 키, 옆으로 밀기, 화면 좌·우 탭, 점 표시, 마지막에 "THE END").

1. `media/<slug>/works/<작품slug>/` 폴더에 카드 이미지를 순서대로 넣는다. 이름은 `01.webp`, `02.webp`… 처럼 번호 순이면 된다(jpg·png도 됨). 한 변 1080px면 충분.
2. `data/apps.json`의 해당 앱에 아래처럼 추가한다.

```json
"works": [
  {
    "slug": "dry-umbrella",
    "title": "젖지 않은 우산",
    "date": "2026.09",
    "ratio": "1:1",
    "blurb": "비 오는 밤, 우산꽂이에 우산이 하나 남았다.",
    "cards": ["/media/card-novel/works/dry-umbrella/01.webp", "/media/card-novel/works/dry-umbrella/02.webp", "…"]
  }
]
```

`ratio`는 카드 비율(`1:1` · `4:5` · `3:4` · `9:16`), `blurb`는 한 줄 소개(없어도 됨). 작품이 여러 개면 배열에 계속 추가 — **배열 앞이 최신**이고, 상세 화면에는 앞의 네 편만 보이며 다섯 편째부터는 「+N 작품 모두 보기」 타일과 `/project/<slug>/works` 갤러리에서 본다(관리 화면에서 올린 새 작품은 자동으로 맨 앞에 들어간다). 지금 들어 있는 「젖지 않은 우산」은 앱의 예시 원고로 만든 샘플이니 본인 작품으로 바꿔도 된다.


## 관리 화면 (/admin) — 카드소설을 브라우저에서 바로 올리기

`https://doguri-studio.vercel.app/admin` 을 열면 관리 화면이 나온다. **관리자만** 들어올 수 있고(구글 로그인 또는 비밀번호), 저장소 열쇠(Supabase 서비스 키)는 Vercel 서버에만 있어 브라우저로 내려오지 않는다. 사진을 넣고 순서를 맞춘 뒤 **게시하기**를 누르면 이미지가 자동으로 줄어(긴 변 1080px, webp) Supabase에 올라가고, **배포 없이 1분 안에** 사이트에 나타난다. 올라간 작품의 순서 바꾸기·제목 고치기·지우기도 여기서 한다. 스크린샷·대표 이미지는 `/shots`(폰에서 사진첩으로 올리기)에서.

구조: 브라우저 → `api/admin.js`(Vercel 서버리스 함수) → Supabase. 함수가 로그인을 검사하고, 허용된 경로(`media/<앱>/**` 이미지 → 스토리지 `site` 버킷, `data/overrides.json`·`content/<앱>.md` → 표 `site_content`)에만 쓴다. 사이트는 그걸 `api/content.js`와 `/media/*` 연결로 바로 읽는다. 게시 기록은 표 `publish_log`에 남는다.

관리 화면에서 할 수 있는 것:

| 칸 | 할 수 있는 것 |
|---|---|
| 02 올라가 있는 작품집 | 작품 순서 ▲▼ · **제목·소개·비율** 고치기 · **카드 편집**(작품 안 카드 순서 바꾸기·빼기·더하기) · 작품 지우기 → **변경 사항 게시**로 한 번에 커밋 |
| 03 새 작품 올리기 | 카드 이미지 여러 장 → 순서 맞추기 → 게시. 기본 비율은 **3:4(인스타 새 세로, 1080×1440)**. 4:5·1:1·9:16도 고를 수 있고, 표지·뷰어가 그 비율로 보인다 |
| 04 앱 소개 글 · 공개 설정 | 상세 화면의 **한 줄 소개**(제목 밑) · **속삭임**(노란 안내 상자, 비우면 사라짐) · **이 이야기의 시작**(마크다운 긴 글, `content/<앱>.md`) 편집 + **공개 설정** 스위치 3개(실행 허용 · 다운로드 허용 · 비공개) → 저장하고 게시 |
| 05 서가 순서 | 이야기를 **고정**(📌)하면 정한 순서로 맨 앞에, 나머지는 올린 날짜 최신순으로 자동. 고정한 것만 ▲▼. 기본값: 1 카드소설 제작소 · 2 나간 사람이 없다 고정 |

화면 위에 **빠른 이동 바**(01~05)가 붙어 있어 스크롤이 길어져도 칸 사이를 바로 오갈 수 있다.

**로그인 잠금**: 비밀번호(또는 구글 계정)를 **5번 틀리면 1시간 동안** 그 IP와 전체에서 로그인 시도가 막힌다(서버가 429로 거절, 화면에 남은 시간 표시). 잠금 상태는 서버 함수 인스턴스 메모리에 있어 오래 쉬면 풀릴 수 있는데, 확실히 기억시키려면 Vercel Marketplace에서 **Upstash Redis**를 연결하면 된다(환경변수 `KV_REST_API_URL`·`KV_REST_API_TOKEN`이 자동으로 들어오고, 함수가 있으면 알아서 쓴다). 본인이 잠겼을 때는 1시간 기다리거나, 다른 네트워크(폰 데이터)에서도 막히면 Vercel에서 Redeploy로 메모리를 비울 수 있다.

카드 순서만 바꾸면 파일 이름은 그대로 두고 `apps.json`의 순서만 바뀐다(파일 이름 번호가 순서와 달라도 괜찮다). 카드를 더하면 기존 번호 다음 번호로 저장된다.

### 처음 한 번: Vercel 환경변수

Vercel → 프로젝트 → 왼쪽 **Settings → Environments → Production** 안의 **Environment Variables** 칸에 아래를 넣고(예전 화면에서는 Settings → Environment Variables), 왼쪽 **Deployments → 맨 위 배포 → ⋯ → Redeploy** 한다. (환경변수는 다시 배포해야 반영된다.)

| 이름 | 값 | 필수 |
|---|---|---|
| `SUPABASE_SERVICE_KEY` | Supabase → Project Settings → API → `service_role`(secret) 키 | ✅ |
| `ADMIN_PASSWORD` | 관리자 비밀번호. **영문·숫자·기호만**(로그인 칸이 한글을 받지 않는다), 12자 이상, 다른 데서 안 쓰는 것 | 로그인 A |
| `GOOGLE_CLIENT_ID` | 구글 OAuth 클라이언트 ID (`…apps.googleusercontent.com`) | 로그인 B |
| `ADMIN_EMAIL` | 허용할 구글 계정 (여러 개면 쉼표) | 로그인 B |
| `SESSION_SECRET` | 로그인 세션 서명 키 (없으면 서비스 키에서 만든다) | 선택 |

A(비밀번호)만 넣어도 되고, B(구글)만 넣어도 되고, 둘 다 넣으면 로그인 화면에 둘 다 나온다. **비밀번호로 먼저 시작하고, 나중에 구글을 붙여도 된다.**

`SUPABASE_SERVICE_KEY`는 모든 표·저장소를 쓸 수 있는 열쇠다. 채팅·메모·코드 어디에도 적지 않는다. 노출됐다 싶으면 Supabase에서 키를 새로 만들어(rotate) Vercel 값을 바꾸고 Redeploy 한다. (빌드와 `api/content.js`가 쓰는 `sb_publishable_…` 키는 공개해도 되는 읽기용이라 코드에 적혀 있다.)

**구글 로그인 붙이기 (선택, 10분)**
1. [console.cloud.google.com](https://console.cloud.google.com) → 프로젝트 하나 만들기(이름 아무거나)
2. 왼쪽 메뉴 **API 및 서비스 → OAuth 동의 화면** → User Type **외부** → 앱 이름·지원 이메일만 채우고 저장. 범위는 건너뛰고, **테스트 사용자**에 자기 구글 계정 추가 (게시하지 않아도 테스트 사용자는 로그인된다)
3. **사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID** → 유형 **웹 애플리케이션** → **승인된 JavaScript 원본**에 `https://doguri-studio.vercel.app` 추가 (로컬 시험도 하려면 `http://localhost:3000`도) → 만들기 → **클라이언트 ID** 복사
4. Vercel 환경변수 `GOOGLE_CLIENT_ID`에 클라이언트 ID, `ADMIN_EMAIL`에 자기 구글 계정을 넣고 Redeploy

로그인하면 12시간짜리 세션이 그 브라우저에 남는다(`localStorage`의 `dgr-admin-session`). **나가기**를 누르면 지워진다. 비밀번호나 서비스 키(또는 `SESSION_SECRET`)를 바꾸면 기존 세션은 모두 무효가 된다.

## 배포 방식 — GitHub `main`에 푸시하면 끝

`main`에 푸시하면 Vercel이 저장소를 받아 `node build.mjs`(vercel.json의 `buildCommand`)를 돌리고 `public/`을 배포한다. 다른 브랜치에 푸시하면 미리보기 주소가 따로 생긴다. `build.mjs`가 하는 일:

1. **기준 파일** — 받아 온 저장소 파일 그대로(`api/`·`tools/`·`README.md`·`build.mjs`·`package.json`·`vercel.json`은 공개 파일에서 뺀다)
2. **Supabase 덮어쓰기** — 표 `site_files`의 파일을 그 위에 덮는다(예: `shots.html`, 새 앱 대표 이미지)
3. **Supabase 패치** — 표 `site_patches`의 **찾아 바꾸기**를 순서대로 적용한다. 1~57번(9~11월에 넣은 앱 카드·그림·사이트맵·서가 쪽수·전환 유령·관리 화면 문구)은 **2026-11-02에**, 58~63번(20~23번 카드와 그 그림 CSS·사이트맵)은 **2026-12-10에 이 저장소 코드에 합쳤다** — `build.mjs`가 그 번호는 표에서 켜져 있어도 건너뛴다(`FOLDED_THROUGH`). 앞으로는 새 앱도 `data/apps.json`에 직접 커밋하는 게 기본이다. 패치를 새로 넣으면 찾을 문자열이 정확히 한 번 있어야 붙고, 못 찾으면 그 패치만 건너뛰고 빌드 로그에 `patch #N skip`이 남는다
4. **이야기별 공유 페이지** — `/project/<slug>`(작품집이 있으면 `/project/<slug>/works`도)마다 그 앱의 제목·한 줄 소개·대표 이미지를 `<meta>`(og:*)에 넣은 `index.html` 사본을 만든다. 카카오톡·페이스북처럼 JS를 실행하지 않는 미리보기도 앱별로 보인다. 한 줄 소개·대표 이미지는 빌드할 때의 Supabase 값이라, 관리 화면에서 고친 소개는 다음 배포 때 미리보기에 반영된다(사이트 화면에는 곧바로)
5. `data/overrides.json`·`content/*.md`는 공개 파일에서 빼고 `api/content.js`가 Supabase(표 `site_content`)에서 내보낸다 — Vercel 앞단에 60초 보관하고 그 뒤에도 하루 동안은 먼저 보여 주며 뒤에서 새로 받는다(관리 화면 게시는 1분 안에 사이트에 보인다). 서버 함수는 서울(`icn1`)에서 돈다. `/media/*` 중 저장소에 없는 파일은 Supabase 저장소(`site` 버킷)로 연결된다
6. HTML이 부르는 `site.css`·`site.js`·`admin.js` 주소의 `?v=`를 **그 파일 내용의 지문**(sha1 앞 10자리)으로 찍는다. `?v=`가 붙은 CSS·JS는 브라우저가 1년 동안 다시 묻지 않고 쓰며(vercel.json), 내용이 바뀌면 주소가 바뀌어 곧바로 새 파일을 받는다 — 빌드 결과 요약은 `/_build.json`

**코드를 고칠 때 주의**: 표에 새 패치를 넣었다면 그 패치가 겨냥하는 줄을 바꿀 때 조심한다. 바꾼 뒤에는 미리보기 배포의 빌드 로그에서 `patches: N/N applied`를 확인한다. 패치 내용을 코드에 합쳤다면 표에서 `enabled=false`로 끄고 `build.mjs`의 `FOLDED_THROUGH`를 그 번호까지 올린다.

(2026-11-02까지는 배포 묶음 — `build.mjs`·`package.json`·`vercel.json`·`api/` — 을 CLI로 따로 올리고, 이 저장소의 고정 커밋을 내려받아 조립했다. 그 묶음을 이 저장소로 옮겨 하나로 합쳤다. 묶음만 CLI로 올리는 방식도 여전히 동작하며, 그때는 환경변수 `BASE_REF`(기본 `main`)의 커밋을 내려받는다.)

## 두 종류의 파일 — 새 버전을 올려도 올린 작품이 사라지지 않는 이유

| 누가 관리 | 파일 | 어디에 |
|---|---|---|
| 코드(GitHub에 커밋) | `index.html`, `assets/`, `api/`, `apps/`, `data/apps.json`(앱 기본값), `media/<앱>/`의 썸네일·스크린샷 | **이 저장소** — `main`에 푸시하면 배포 |
| 내용(관리 화면 `/admin`·`/shots`가 Supabase에 저장) | `data/overrides.json`(작품집·소개·속삭임·고정·공개 설정·스크린샷), `content/<앱>.md`(이야기 글), `media/<앱>/works/`·스크린샷(올린 이미지) | **Supabase** — 저장소 밖에 있어 코드를 고쳐도 그대로 남고, 배포 없이 반영 |

사이트는 `apps.json` 위에 `overrides.json`을 덮어서 보여 주고, 관리 화면은 `overrides.json`·`content/`·이미지만 쓴다. 이 저장소의 `data/overrides.json`은 예전 시드일 뿐 사이트에 쓰이지 않는다(빌드가 빼고, 실제 값은 Supabase). 그래서 코드를 통째로 바꿔도 관리 화면에서 한 일은 보존된다. 이야기 글(`content/<앱>.md`)은 `api/content.js`가 Supabase `site_content`에서 먼저 찾고, **표에 아직 없거나 Supabase가 응답하지 않으면 이 저장소의 같은 파일**을 내보낸다(`vercel.json`의 `functions.includeFiles`로 함수에 함께 실림). 그래서 새 앱의 첫 글은 저장소에 커밋하기만 하면 되고, 관리 화면 04에서 고쳐 저장하면 그 뒤로는 표의 글이 쓰인다.

## 빌드 스탬프 — 배포 때 자동

배포할 때마다 `build.mjs`가 CSS·JS 주소의 `?v=`를 파일 내용의 지문으로 찍으므로 따로 할 일은 없다(위 「배포 방식」 6). 로컬에서 볼 때 등 손으로 맞추고 싶으면:

```bash
python3 tools/stamp.py
```

`index.html`·`admin.html`이 부르는 `site.css?v=…`, `site.js?v=…`, `admin.js?v=…`의 `v=`를 지금 시각으로 바꾼다(site.js는 그 값을 `/data/apps.json?v=…`에도 붙인다). `index.html` 머리의 앱 목록 미리 받기(`<link rel="preload" href="/data/apps.json?v=…">`, overrides.json도)도 같은 값으로 맞춘다 — site.js가 요청하는 주소와 글자 하나까지 같아야 미리 받은 응답을 그대로 쓴다(다르면 한 번 더 받을 뿐 고장 나지는 않는다). HTML은 항상 새로 받아지므로, 폰·PC 어느 브라우저가 옛 CSS/JS를 캐시에 쥐고 있어도 **배포 즉시 새 파일**을 받는다. (PC와 모바일은 같은 파일 한 벌이다 — 따로 있는 모바일 페이지는 없다.)

## 로컬에서 보기

`index.html`을 파일로 직접 열면(`file://`) JSON·마크다운을 읽지 못한다. 저장소 폴더에서:

```bash
npx serve -s .
```

`-s`(single-page) 옵션이 있어야 `/project/<slug>` 주소가 index.html로 연결된다. 그런 다음 `http://localhost:3000` 열기.
간단히 볼 때는 `http://localhost:3000/?id=nooneleft` 처럼 `?id=` 로도 상세를 열 수 있다.
관리 화면(`/admin`)은 서버 함수(`api/admin.js`)가 있어야 해서 `serve`로는 로그인이 안 된다. 굳이 로컬에서 보려면 `npx vercel dev`(환경변수는 `.env.local`에) — 보통은 배포된 주소에서 쓰면 된다.
`serve`로 보는 화면은 저장소 파일 그대로라 Supabase에 있는 작품집·스크린샷·새 앱 대표 이미지가 빠져 있다(앱 카드 19개는 모두 보인다). 라이브와 같은 조립본은 `node build.mjs`로 `public/`에 만들 수 있다(Supabase에 접속할 수 있어야 한다).

## 배포 (처음 한 번)

1. GitHub에서 새 저장소를 만든다(비공개여도 됨). 이름 예: `doguri-studio`.
2. 이 폴더의 파일을 전부 올린다. (웹에서 "Add file → Upload files"로 끌어다 놓아도 됨. 폴더째 끌면 구조가 유지된다.)
3. vercel.com → Add New → Project → 방금 만든 저장소 Import → Framework Preset은 **Other**, 나머지는 기본값 → Deploy.
4. `이름.vercel.app` 주소가 생기면 `data/apps.json`의 `site.url`, `robots.txt`, `sitemap.xml`의 주소를 그 값으로 바꾼다.
5. 이후로는 GitHub에 파일을 고치기만 하면 자동으로 다시 배포된다. 다른 브랜치에 올리면 미리보기 주소가 따로 생긴다.

## 아직 비어 있는 자리

- 폰에서 올린 스크린샷 용량 — 아이폰 사파리는 브라우저에서 WebP로 저장하지 못해 `/shots`·관리 화면이 JPEG(품질 0.92·0.88)로 올린다. Supabase의 JPEG 53장이 14MB(평균 265KB)로, 폭주전설·폭주 구구단 상세는 사진만 3MB가 넘는다. 품질을 0.8 안팎으로 낮추고 기존 파일을 다시 압축하면 크게 준다
- 웹폰트 — 나눔명조·Noto Sans KR 파일이 첫 방문에 500KB 넘게 받아진다. 본문을 기기 글꼴로 바꾸거나 굵기를 줄이면 준다(디자인 결정)
- `media/card-novel/works/w20260909-066l/` — 어디에서도 쓰지 않는 폴더(「주파수 72.4」를 처음 올렸을 때의 사본으로 보임, 608KB). 방문자가 받는 일은 없으니 지워도 되고 그냥 둬도 된다
- `site.feedbackForm` — 구글 폼 주소 (비어 있으면 "준비 중" 안내)
- 탐정게임 — 지금은 `private: true`로 비공개(실행·다운로드 누르면 "비공개입니다"). 공개할 때 `apps/nooneleft/README.md` 참고
- 아침 책상 — 지금은 claude.ai 아티팩트로 연결(external). 공개 API로 갱신을 다시 만들면 `apps/morning-desk/`에 넣고 hosted로 전환
- 스크린샷은 사이트 안 앱을 그대로 찍은 것. 더 좋은 장면이 있으면 `media/<slug>/`의 파일만 바꾸면 됨
- 약속네컷은 파일을 이 저장소에 두지 않는다. 실행은 브라우저 버전 주소, 다운로드는 배포 저장소의 파일 링크라 새 버전을 올려도 사이트는 손댈 게 없다(사이트 화면에는 저장소 이름·링크를 표시하지 않기로 함, 2026-09-08). 스크린샷은 학교 이름을 가린 연출 캡처(`media/yaksok-necut/`)
- 삼국피구(`apps/samguk-dodgeball/`)는 게임 HTML(10.7.3)과 설명서(`manual.md`)를 그대로 둔 것. 새 버전이 나오면 `index.html`만 바꾸고 `data/apps.json`의 downloads 라벨·용량과 `content/samguk-dodgeball.md`의 버전 언급을 맞추면 된다

## 인트로·효과에 대해

- 봉인 편지 인트로는 브라우저에 `dgr-intro-seen`을 남겨 **처음 한 번만** 나온다. 다시 보려면 개발자 도구에서 localStorage를 지우거나 시크릿 창으로 연다.
- 움직임은 **기본 켜짐**이고, OS의 「움직임 줄이기」(윈도우 "애니메이션 효과 끄기" 등)를 자동으로 따르지 않는다 — 그 설정이 켜진 PC에서 사이트가 통째로 밋밋해지던 문제(2026-09-08). 대신 헤더의 **✦ 효과** 버튼으로 끄고 켤 수 있고(localStorage `dgr-motion`, `html.reduce` 클래스), OS 설정이 감지되면 처음 한 번 안내 토스트를 띄운다.
- 공개 페이지(`body.site`)는 글자 선택·복사·길게 눌러 뜨는 메뉴를 막는다(`user-select:none`, copy/selectstart/Ctrl+A 차단) — 오터치에 글자가 잡히지 않게. 관리 화면은 해당 없음(2026-09-08).
- 히어로(`.hero`)는 `overflow-x:clip; overflow-y:visible`이다 — 세로까지 hidden이면 바닥의 안개 빛무리가 섹션 경계에서 잘려 히어로와 서가의 배경 톤이 갈라져 보인다(2026-09-08 수정). 서가(`.board`)는 `z-index:2`로 그 빛무리 위에 글자가 온다.
- 달은 스크롤하면 헤더 밑으로 들어가기 전에 스르르 사라진다(`--sy`로 opacity) — 헤더 블러에 번져 갑자기 커 보이던 현상 방지. 헤더의 블러·배경도 0.4초로 부드럽게 들어온다.
- 먼지 캔버스는 처음부터 가장 큰 화면 높이(`screen.height`)로 잡고 폭이 바뀔 때만 다시 만든다 — 폰에서 주소창이 접히고 펴질 때 점들이 순간이동하던 현상 방지.
- 카드 뷰어는 넘길 때 요소를 새로 만들지 않고 클래스만 승격(next→cur)해 CSS transition으로 미끄러진다 — 다음 장이 한 번 "자리잡는" 점프 방지.
- 오버레이(상세·갤러리·뷰어·소개)가 열릴 때 `body`를 `overflow:hidden`으로 잠그는데, `html{scrollbar-gutter:stable}`로 스크롤바 자리를 항상 남겨 두어 화면 폭이 들썩이지 않는다(옛 브라우저는 JS가 `--sbw`를 재서 padding으로 보정).
- 카드 뷰어는 손가락(마우스)을 따라 카드가 움직이고, 폭의 22%(최대 90px)를 넘기거나 빠르게 튕기면 넘어가며, 못 미치면 제자리로 돌아온다. 오른쪽으로 끌면 이전 카드가 왼쪽에서 따라 들어온다. 탭은 오른쪽 60% = 다음, 왼쪽 40% = 이전.
- 효과 성능 원칙(2026-09-08 PC 끊김 보고 후): 화면 전체 레이어에 `mix-blend-mode`를 쓰지 않는다(grain·torch), 촛불은 1000px 원을 `transform`으로만 옮긴다, 포인터 처리는 rAF에 묶고 레이아웃 읽기(getBoundingClientRect)는 진입 시 한 번만, 먼지 캔버스는 DPR 1·30fps이고 오버레이(`body.lock`)가 덮이면 먼지·촛불·안개 애니메이션을 멈춘다(backdrop-filter가 매 프레임 다시 흐려지는 걸 막음), 월광경(.lens)은 left/top 대신 transform.
- 상단 헤더는 스크롤 중 **높이를 바꾸지 않는다**(compact는 배경·블러·브랜드 축소만). 높이를 바꾸면 문서 길이→scrollY→compact 토글이 서로 물고 흔들리는 버그가 생긴다(2026-09-08 수정). 전환 기준도 내려갈 때 64px·올라올 때 16px로 두었다.
- 서체는 Google Fonts(Nanum Myeongjo, Noto Sans KR, IBM Plex Mono — OFL)에서 불러온다. IBM Plex Mono는 영문·숫자 라벨(No. 01, SEALED, 날짜)에만 쓰고, 한글이 섞이는 글은 전부 Noto Sans KR(`--label`)이다.
- 웹폰트 CSS는 **화면 그리기를 막지 않게** 받는다(2026-11): `<link rel="preload" as="style" onload="this.rel='stylesheet'">` + JS가 꺼진 경우를 위한 `<noscript>`. 한글 폰트 파일이 40개 가까이(약 580KB) 되어, 예전처럼 막고 기다리면 폰에서 첫 화면이 수 초 늦었다. 그동안은 기기 글꼴로 먼저 보이고 도착하면 교체된다(display=swap). 글꼴이 늦게 도착할 때마다(`document.fonts`의 `loadingdone`) 별자리 선·속삭임 위치를 다시 잡는다.
- **레이아웃 밀림(CLS) 방지**(2026-11): 웹폰트가 기기 글꼴과 바뀔 때 줄바꿈이 달라지면 서가 전체가 밀린다. 그래서 히어로 제목 폭은 글꼴마다 달라지는 `ch` 대신 `em`(`max-width:9em`), 폰(≤480px)에서는 「촛불을 움직이면…」 안내를 늘 버튼 아랫줄에 둔다. 앱 목록이 오기 전에는 자리표시 카드(`.file.skel`)를 **첫 쪽 카드 수만큼**(PC 12장·폰 5장) 둔다 — 4장뿐일 때는 PC에서 서가가 한 줄→세 줄로 자라며 화면 아래 걸쳐 있던 안개(`.mist`)까지 끌고 내려가 CLS가 0.7까지 올랐다(2026-12).
- **CLS 2차**(2026-12, 측정: 느린 회선·CPU 2~4배 감속, 고치기 전 → 후): PC 0.33~0.73 → 0.02, 폰 0.12 → 0.016.
  - 빌드가 **집계 줄·태그 칩을 HTML에 미리 그려** 둔다(`build.mjs` `shelfHead`, site.js와 같은 순서·덮어쓰기). 비어 있던 집계 줄이 채워지며 폰에서 제목 아래로 내려가 서가를 40~60px 밀던 것.
  - PC에서는 서가(칩·집계·카드)를 **숨긴 채 그려 두고, 그 글자의 웹폰트 조각이 다 오면 보인다**(최대 2.5초, site.js `settleFonts`, `.board.font-wait`). 한글 웹폰트는 유니코드 구간별 조각 수십 개라 카드·칩을 그린 뒤 조각이 도착하면 칩이 다음 줄로 넘어가며 가로로 1,000px 넘게 튀었고, 그 한 칸의 이동 거리 때문에 점수가 0.7로 부풀었다. 숨긴 동안의 변화는 흔들림으로 치지 않는다. 폰은 칩이 한 줄 가로 스크롤이라 이 문제가 없고 첫 카드 사진이 늦어지면 안 되어 기다리지 않는다. 두 번째 방문부터는 글꼴이 캐시에 있어 곧바로 지나간다.
  - 폰(≤440px)에서 집계 줄은 두 줄 자리를 잡는다 — 글꼴에 따라 1~2줄이라 웹폰트가 늦게 오면 그만큼 들썩였다.
- **폰 LCP**(2026-12): 폰 첫 화면의 가장 큰 요소는 서가 첫 카드 사진인데 `loading="lazy"`였고 site.js가 카드를 그린 뒤에야 요청됐다. 이제 첫 카드 사진은 `fetchpriority="high"`(PC는 첫 줄 4장 `eager`), 빌드가 서가 첫 카드의 사진을 `<head>`에서 바로 받게 하고(`lcpPreload`, `media="(max-width:760px)"`), 공유 주소(`/project/<slug>`·`/works`)는 그 앱의 대표 이미지·작품 표지를 미리 받는다. 느린 4G·CPU 4배 감속에서 폰 LCP 3.3초 → 2.6초(재방문), 3.1초 → 1.6초(첫 방문). 첫 방문의 카드는 인트로(1.5초 뒤 자동으로 열림 + 1.25초)가 끝나야 등장 애니메이션을 시작한다 — 디자인이라 그대로 둔다.
- 태그 칩은 앱이 많은 태그부터(같으면 처음 나온 순) 놓는다. 폰·작은 태블릿(≤760px)에서는 칩을 한 줄로 두고 옆으로 밀어 본다 — 태그가 17개로 늘어 칩이 다섯 줄을 차지하며 서가를 밀어내던 것(2026-11). 집계 줄은 「숫자+단위」 마디 안에서 줄을 바꾸지 않는다.
- 앱 목록(`apps.json`·`overrides.json`)은 `index.html`이 CSS·JS와 함께 미리 받는다(preload) — site.js가 실행된 뒤에 요청을 시작하던 한 번의 왕복을 줄여 카드가 더 빨리 뜬다.
- 서가 카드의 **제목이 진짜 링크**(`<a class="case-link" href="/project/<slug>">`)다(2026-11). 예전엔 카드 전체가 `role="button"`이었는데 그 안에 실행·다운로드 버튼이 또 있어 접근성 규칙 위반이었고, 검색엔진이 따라갈 이야기 주소 링크도 없었다. 카드 어디를 눌러도 열리는 건 그대로이고, 제목을 Ctrl/⌘·가운데 버튼으로 누르면 새 탭에서 열린다. 키보드는 Tab으로 제목에 와서 Enter.
- 겹(상세·작품집·뷰어·라이트박스·소개)이 열리면 맨 위 겹만 조작되도록 나머지(헤더·본문·푸터·아래 겹)에 `inert`를 건다 — Tab이 뒤 화면으로 새지 않는다. 위 겹이 닫히면 아래 겹에서 머물던 곳으로, 다 닫히면 열기 전 자리로 포커스가 돌아온다(site.js `syncInert`, `hidden` 속성 변화만 지켜본다). 인트로는 Enter·Space·Esc로도 건너뛴다.
- 상세에서 **← →** 키로 이전·다음 이야기, 「장면들」 라이트박스는 ← → 키·양옆 버튼(PC)·옆으로 밀기(폰)로 넘기고 `02 / 05`처럼 몇 번째인지 보인다. 상세 아래 **링크 복사**(폰은 **공유하기** — 기기 공유 시트)로 이야기 주소를 보낼 수 있다.
- 화면이 바뀔 때마다 `title`·`description`·`og:title/description/url`·`canonical`을 그 화면(이야기·작품집·소개)에 맞춘다(site.js `setPage`). `canonical`은 일부러 HTML에 적지 않았다 — `/project/<slug>`도 같은 index.html이라 고정해 두면 모든 이야기 주소가 홈의 사본으로 취급된다. 서가 목록은 구조화 데이터(JSON-LD `ItemList`)로, 사이트 정보는 `WebSite`로 넣는다. 링크 미리보기 이미지(`og:image`)는 카카오톡·페이스북이 읽을 수 있게 **전체 주소**로 적는다.
- 효과 성능(2026-11 추가): 별자리 선은 한 프레임에 여러 번 요청돼도 한 번만 그리고 점 개수가 같으면 좌표만 고친다(그리던 애니메이션이 끊기지 않게), 커서 링은 포인터를 따라잡으면 rAF를 쉰다, 먼지 개수는 화면 넓이에 비례(폰 40 ~ 큰 화면 90), 스크롤 처리는 프레임당 한 번, 속삭임을 셋 다 들으면 거리 계산을 멈춘다. 카드 뷰어 높이는 폰 주소창을 뺀 실제 높이(`100dvh`)로 잡아 카드 아래가 툴바에 가리지 않는다.
- 카드 썸네일(800px)은 카드에 비해 크지만 일부러 그대로 둔다 — PC에서 사진 위에 올리는 월광경(.lens)이 2.1배로 확대해 보여 주기 때문이다.
- `assets/`·`data/`는 브라우저가 매번 서버에 새 버전을 묻도록(`max-age=0, must-revalidate`) 해 두었다. 배포 뒤에도 옛 화면이 보이면 한 번만 강력 새로고침(Ctrl+F5 / 모바일은 탭 닫고 다시 열기)하면 된다.
