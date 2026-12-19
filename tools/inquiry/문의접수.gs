/**
 * 도구리 작업실 「편지 보내기」 — 구글 시트에 한 줄 쌓고, 내 gmail 로 알림 보내기
 * (워크숍 「문의연결 예제」의 문의접수.gs 를 이 사이트에 맞춘 것: 관련 이야기 칸, 보낸 페이지, 답장 주소, 비밀열쇠)
 *
 * 쓰는 법 (자세한 순서는 저장소 README 「편지 보내기」)
 *  1) 개인 gmail 로 구글 시트를 새로 만든다(sheets.new) → 이름 '도구리작업실_편지' → 확장 프로그램 > Apps Script
 *  2) 편집기의 글을 모두 지우고 이 코드를 통째로 붙여 넣고 저장한다
 *  3) 함수 목록에서 '연결확인'을 골라 [실행] → 권한 허용 → 시트에 시험 한 줄, 메일함에 시험 메일
 *  4) 배포 > 새 배포 > 유형: 웹 앱 > 실행: 나 / 액세스: 모든 사용자 > [배포]
 *  5) 나온 웹 앱 주소(…/exec)를 Vercel 환경 변수 INQUIRY_URL 에 넣고 사이트를 다시 배포한다
 *
 * 사이트는 브라우저에서 바로 이 주소로 보내지 않고, 사이트의 /api/inquiry 함수가 대신 보낸다.
 * 그래서 웹 앱 주소는 사이트 코드에 드러나지 않는다.
 */

// 알림을 받을 주소. 비워 두면 이 시트 주인(나)의 gmail 로 보낸다.
const 알림받을주소 = '';

// (선택) 비밀열쇠. 여기에 아무 글자나 적고, 같은 글자를 Vercel 환경 변수 INQUIRY_SECRET 에도 넣으면
// 웹 앱 주소가 새어 나가도 사이트를 거치지 않고 들어온 글은 버린다. 비워 두면 검사하지 않는다.
const 비밀열쇠 = '';

// 보통은 비워 둔다. 시트 메뉴(확장 프로그램 > Apps Script)로 열리지 않아
// script.google.com 에서 새 프로젝트로 만들었을 때만, 내 시트 주소를 통째로 붙여 넣는다.
const 내시트주소 = '';

// 시트 첫 줄(머리글)
const 머리글 = ['받은 시각', '이름', '연락처', '관련 이야기', '문의 내용', '보낸 페이지'];

/** 사이트에서 편지를 보내면 구글이 이 함수를 실행한다 */
function doPost(e) {
  try {
    const p = (e && e.parameter) || {};

    // 사람 눈에 안 보이는 칸(website)이 채워져 있으면 자동 프로그램이므로 조용히 버린다
    if (p.website) return 응답({ ok: true });
    if (비밀열쇠 && p.key !== 비밀열쇠) return 응답({ ok: false, error: '허락되지 않은 곳에서 보낸 글입니다.' });

    const 이름 = 다듬기(p.name, 50);
    const 연락처 = 다듬기(p.contact, 100);
    const 이야기 = 다듬기(p.app, 80);
    const 내용 = 다듬기(p.body || p.message, 2000);   // body: 사이트가 보낸 원문, message: 원본 예제와 같은 칸
    const 페이지 = 다듬기(p.page, 200);
    if (!이름 || !내용) return 응답({ ok: false, error: '이름과 문의 내용은 꼭 적어야 합니다.' });

    기록하기(이름, 연락처, 이야기, 내용, 페이지);
    알림보내기(이름, 연락처, 이야기, 내용, 페이지);
    return 응답({ ok: true });
  } catch (err) {
    console.error(err);
    return 응답({ ok: false, error: '저장하지 못했습니다.' });
  }
}

/** 웹 앱 주소를 브라우저로 열었을 때 보이는 글 (연결이 살아 있는지 확인용) */
function doGet() {
  return ContentService.createTextOutput('도구리 작업실 편지함 웹 앱이 켜져 있습니다.');
}

/** 처음 한 번 직접 실행: 권한을 허용하고 시트·메일이 되는지 확인한다 */
function 연결확인() {
  기록하기('시험', 'test@example.com', '사이트 전체', '연결 확인용 시험 편지입니다. 지워도 됩니다.', '/');
  알림보내기('시험', 'test@example.com', '사이트 전체', '연결 확인용 시험 편지입니다. 지워도 됩니다.', '/');
  console.log('연결 성공: 시트에 한 줄이 생기고 ' + 받는주소() + ' 로 메일을 보냈습니다.');
}

function 기록하기(이름, 연락처, 이야기, 내용, 페이지) {
  const 시트 = 내시트().getSheets()[0];
  if (시트.getLastRow() === 0) { 시트.appendRow(머리글); 시트.setFrozenRows(1); }
  시트.appendRow([new Date(), 수식막기(이름), 수식막기(연락처), 수식막기(이야기), 수식막기(내용), 수식막기(페이지)]);
}

function 알림보내기(이름, 연락처, 이야기, 내용, 페이지) {
  const 시트주소 = 내시트().getUrl();
  const 메일 = {
    to: 받는주소(),
    subject: '[도구리 작업실 편지] ' + 이름 + (이야기 ? ' · ' + 이야기 : ''),
    body: '이름: ' + 이름 + '\n연락처: ' + (연락처 || '(안 적음)') + '\n관련 이야기: ' + (이야기 || '사이트 전체 · 기타') +
          '\n보낸 페이지: ' + (페이지 || '/') + '\n\n' + 내용 + '\n\n모아 보기: ' + 시트주소,
  };
  // 연락처가 메일 주소면 알림 메일에서 [답장]을 누르면 그 사람에게 바로 간다
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(연락처)) 메일.replyTo = 연락처;
  MailApp.sendEmail(메일);
}

function 내시트() {
  return 내시트주소 ? SpreadsheetApp.openByUrl(내시트주소) : SpreadsheetApp.getActiveSpreadsheet();
}

function 받는주소() {
  return 알림받을주소 || Session.getEffectiveUser().getEmail();
}

/** 앞뒤 빈칸을 지우고 너무 긴 글은 자른다 */
function 다듬기(값, 최대) {
  return String(값 == null ? '' : 값).trim().slice(0, 최대);
}

/** = + - @ 로 시작하는 글이 시트에서 수식으로 실행되지 않게 앞에 ' 를 붙인다 */
function 수식막기(글) {
  return /^[=+\-@]/.test(글) ? "'" + 글 : 글;
}

function 응답(내용) {
  return ContentService.createTextOutput(JSON.stringify(내용))
    .setMimeType(ContentService.MimeType.JSON);
}
