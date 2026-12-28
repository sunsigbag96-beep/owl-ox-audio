/* 주택관리사보 2차 주관식 기출카드 (jutaek_2cha) — 바닐라 JS 단일 파일 앱 */
(function () {
  'use strict';
  var LS_KEY = 'jutaek2cha.state.v1';
  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');

  var D = null;          // { meta, cards }
  var byId = {};
  var queue = [];        // 현재 학습 동선 (카드 id 배열)
  var ui = {
    view: 'home',        // home | list | review | info | study
    prevView: 'home',
    idx: 0,
    tab: 1,
    hideKey: true,
    revealed: {},
    listLimit: 60
  };
  var P = {
    done: {},
    review: {},
    lastId: null,
    filters: { subject: 'all', round: 'all', star: 'all', flag: 'all', status: 'all' }
  };

  /* ───────────── 저장 ───────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && o.done) P.done = o.done;
      if (o && o.review) P.review = o.review;
      if (o && typeof o.lastId === 'string') P.lastId = o.lastId;
      if (o && o.filters) {
        ['subject', 'round', 'star', 'flag', 'status'].forEach(function (k) {
          if (o.filters[k] != null) P.filters[k] = o.filters[k];
        });
      }
    } catch (e) { /* ignore */ }
  }
  function saveState() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(P)); } catch (e) { /* ignore */ }
  }

  /* ───────────── 유틸 ───────────── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function stars(n) { return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); }
  function starText(c) {
    if (c.star === 3) return '★★★ ' + c.repeatRounds + '개 회차 반복';
    if (c.star === 2) return '★★ ' + c.repeatRounds + '개 회차 반복';
    return c.repeatRounds > 1 ? '★ ' + c.repeatRounds + '개 회차' : '★ 단독 출제';
  }
  function subjCls(s) { return s === '주택관리관계법규' ? 'blue' : 'teal'; }
  function scoreOf(c) {
    var m = /([\d.]+)\s*점/.exec((c.req && c.req.score) || '');
    return m ? m[1] + '점' : '';
  }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }
  function flagChips(c) {
    var out = '';
    if (c.flags.indexOf('changed') >= 0) out += '<span class="chip amber">⚠ 개정·삭제 주의</span>';
    if (c.flags.indexOf('unverified') >= 0) out += '<span class="chip violet">원문 미확보</span>';
    if (c.flags.indexOf('note') >= 0) out += '<span class="chip">확인 메모</span>';
    return out;
  }
  function statusMark(c) {
    if (P.done[c.id]) return '<span class="mark done" title="암기 완료">✓</span>';
    if (P.review[c.id]) return '<span class="mark review" title="다시 볼 것">!</span>';
    return '<span class="mark">·</span>';
  }

  /* ───────────── 필터 ───────────── */
  function filtered() {
    var f = P.filters;
    return D.cards.filter(function (c) {
      if (f.subject !== 'all' && c.subject !== f.subject) return false;
      if (f.round !== 'all' && String(c.round) !== String(f.round)) return false;
      if (f.star !== 'all' && String(c.star) !== String(f.star)) return false;
      if (f.flag === 'changed' && c.flags.indexOf('changed') < 0) return false;
      if (f.flag === 'unverified' && c.flags.indexOf('unverified') < 0) return false;
      if (f.flag === 'note' && c.flags.indexOf('note') < 0) return false;
      if (f.status === 'review' && !P.review[c.id]) return false;
      if (f.status === 'done' && !P.done[c.id]) return false;
      if (f.status === 'todo' && (P.done[c.id] || P.review[c.id])) return false;
      return true;
    });
  }
  function filterCountText() {
    var n = filtered().length;
    return '이 범위 <b>' + n + '</b> / ' + D.meta.count + '문항';
  }

  function filterHtml() {
    var f = P.filters, m = D.meta;
    function pills(key, opts) {
      return '<div class="pills">' + opts.map(function (o) {
        return '<button class="pill ' + (o.cls || '') + (String(f[key]) === String(o.v) ? ' on' : '') +
          '" data-act="filter" data-f="' + key + '" data-v="' + esc(o.v) + '">' + o.t +
          (o.n != null ? ' <em>' + o.n + '</em>' : '') + '</button>';
      }).join('') + '</div>';
    }
    var subj = [{ v: 'all', t: '전체', n: m.count }].concat(m.subjects.map(function (s) {
      return { v: s, t: s === '주택관리관계법규' ? '주택관리관계법규' : '공동주택관리실무', n: m.subjectDist[s] };
    }));
    var rounds = [{ v: 'all', t: '전체', n: m.count }].concat(m.rounds.map(function (r) {
      return { v: r, t: r + '회', n: m.roundDist[String(r)] };
    }));
    var starOpts = [
      { v: 'all', t: '전체', n: m.count },
      { v: '3', t: '★★★', n: m.starDist['3'] },
      { v: '2', t: '★★', n: m.starDist['2'] },
      { v: '1', t: '★', n: m.starDist['1'] }
    ];
    var flagOpts = [
      { v: 'all', t: '전체' },
      { v: 'changed', t: '⚠ 개정·삭제', n: m.stats.changed, cls: 'amber' },
      { v: 'unverified', t: '원문 미확보', n: m.stats.unverified },
      { v: 'note', t: '확인 메모', n: m.stats.noteOnly }
    ];
    var statusOpts = [
      { v: 'all', t: '전체' },
      { v: 'todo', t: '안 본 카드' },
      { v: 'review', t: '다시 볼 것', n: Object.keys(P.review).length },
      { v: 'done', t: '암기 완료', n: Object.keys(P.done).length, cls: 'mint' }
    ];
    return '' +
      '<div class="fg"><div class="fg-label">과목</div>' + pills('subject', subj) + '</div>' +
      '<div class="fg"><div class="fg-label">회차 (제23~29회 · 2020~2026)</div>' + pills('round', rounds) + '</div>' +
      '<div class="fg"><div class="fg-label">기출 빈출도 (반복 출제 회차)</div>' + pills('star', starOpts) + '</div>' +
      '<div class="fg"><div class="fg-label">주의 카드</div>' + pills('flag', flagOpts) + '</div>' +
      '<div class="fg"><div class="fg-label">학습 상태</div>' + pills('status', statusOpts) + '</div>';
  }

  /* ───────────── 공통 상단/하단 ───────────── */
  function appbarHtml() {
    return '<header class="appbar">' +
      '<div class="brand"><img src="icons/icon-192.png" alt="부엉이 에듀">' +
      '<div><b>주택관리사보 2차 주관식</b><span>부엉이 에듀 · 기출카드 224</span></div></div>' +
      '<span class="ver">v1 · ' + esc(D.meta.buildHash || '') + '</span>' +
      '</header>';
  }
  function tabbarHtml() {
    var active = ui.view === 'list' ? 'list' : (ui.view === 'review' ? 'review' : (ui.view === 'info' ? 'info' : 'home'));
    var rc = Object.keys(P.review).length;
    function tb(k, label, svg, badge) {
      return '<button class="' + (active === k ? 'on' : '') + '" data-act="nav" data-v="' + k + '" aria-label="' + label + '">' +
        svg + '<span>' + label + '</span>' + (badge ? '<span class="nbadge">' + badge + '</span>' : '') + '</button>';
    }
    var icHome = '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>';
    var icCards = '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="15" rx="2.5"/><path d="M7 3h11a2.5 2.5 0 0 1 2.5 2.5V18"/><path d="M6.5 11h7M6.5 14.5h7M6.5 18h4"/></svg>';
    var icReview = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/><path d="M12 8v4.5l3 1.8"/></svg>';
    var icInfo = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/></svg>';
    return '<nav class="tabbar" aria-label="주요 메뉴">' +
      tb('home', '홈', icHome) +
      tb('list', '카드목록', icCards) +
      tb('review', '다시 볼 것', icReview, rc ? rc : 0) +
      tb('info', '안내', icInfo) +
      '</nav>';
  }

  /* ───────────── 홈 ───────────── */
  function homeHtml() {
    var m = D.meta, total = m.count;
    var doneN = Object.keys(P.done).length;
    var reviewN = Object.keys(P.review).length;
    var pct = Math.round(doneN / total * 100);
    var fN = filtered().length;

    var last = P.lastId && byId[P.lastId] ? byId[P.lastId] : null;
    var startLabel = last ? '이어서 학습' : '학습 시작';
    var startSub = last
      ? ('지난 카드 · 제' + last.round + '회 ' + last.qno + '번')
      : '제23회 49번부터 · 카드 3장씩 암기';

    return appbarHtml() +
      '<div class="page">' +
      '<section class="hero">' +
        '<div class="hero-top"><div class="hero-owl"><img src="icons/icon-192.png" alt="부엉이"></div>' +
          '<div><div class="hero-kicker">부엉이 에듀 · 주택관리사보 2차</div><div class="hero-title">주관식·논술 기출 학습 카드</div></div></div>' +
        '<h1>문제 → 쟁점·조문 →<br>답안 뼈대 3종 카드</h1>' +
        '<div class="sub">제23~29회 주관식 기출 <b>' + total + '문항 전수</b>를 카드 3장으로 정리했습니다. 빈칸 키워드를 가리고 직접 답을 써 본 뒤 펼쳐 보세요.</div>' +
        '<div class="chips">' +
          '<span class="chip gold">카드 ' + total + ' / ' + total + '</span>' +
          '<span class="chip">제23~29회 · 7회차</span>' +
          '<span class="chip">2과목 · 각 112문항</span>' +
          '<span class="chip ' + (m.stats.changed ? 'amber' : '') + '">개정·삭제 ' + m.stats.changed + '건</span>' +
          '<span class="chip">법령 ' + esc(m.lawVerifiedAt) + ' 기준</span>' +
        '</div>' +
        '<div class="progress-box">' +
          '<div class="ring" style="--p:' + pct + '"><b>' + pct + '<small>%</small></b><span>암기 완료</span></div>' +
          '<div class="progress-info">' +
            '<div class="t"><span>암기 완료</span><span><b>' + doneN + '</b> / ' + total + '</span></div>' +
            '<div class="pbar"><i style="width:' + pct + '%"></i></div>' +
            '<div class="s"><span>다시 볼 것 <b>' + reviewN + '</b></span><span>남은 카드 <b>' + (total - doneN) + '</b></span></div>' +
          '</div>' +
        '</div>' +
        '<button class="cta" data-act="start">' +
          '<span class="play">▶</span>' +
          '<span class="cta-t"><b>' + startLabel + '</b><span>' + esc(startSub) + '</span></span>' +
          '<span class="arr">→</span>' +
        '</button>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>학습 범위 고르기</h2><small>' + filterCountText() + '</small></div>' +
        filterHtml() +
        '<button class="cta" style="margin-top:14px" data-act="start-filtered">' +
          '<span class="play">▶</span>' +
          '<span class="cta-t"><b>이 범위로 학습 시작</b><span>' + fN + '문항 · 카드 3장씩 넘기며 암기</span></span>' +
          '<span class="arr">→</span>' +
        '</button>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>한눈에 보기</h2><small>Q-Net 공개 기출 · law.go.kr 대조</small></div>' +
        '<div class="statgrid">' +
          '<button class="stat" data-act="nav" data-v="list"><b>' + total + '<small>장</small></b><span>기출 카드 전수 (제23~29회)</span></button>' +
          '<button class="stat" data-act="filter-go" data-f="flag" data-v="changed"><b>' + m.stats.changed + '<small>건</small></b><span>개정·삭제 주의 — 시험 시점 법령 재확인</span></button>' +
          '<button class="stat" data-act="filter-go" data-f="star" data-v="3"><b>' + m.starDist['3'] + '<small>장</small></b><span>★★★ 5개 회차 반복 핵심 논점</span></button>' +
          '<button class="stat" data-act="nav" data-v="info"><b>' + m.stats.lawQuotes + '<small>/224</small></b><span>law.go.kr 원문 직결 카드</span></button>' +
        '</div>' +
        '<p class="notice-line">출처: ' + esc(m.source) + ' · 법령 대조일 ' + esc(m.lawVerifiedAt) + ' (law.go.kr 현행 원문). 기출 당시 공식 정답을 그대로 보존하되, 현행 조문이 바뀐 카드는 배지로 표시했습니다.</p>' +
      '</section>' +
      '</div>' + tabbarHtml();
  }

  /* ───────────── 목록 ───────────── */
  function rowHtml(c) {
    var sub = c.subject === '주택관리관계법규' ? '관계법규' : '관리실무';
    return '<button class="row" data-act="open" data-id="' + esc(c.id) + '">' +
      '<div class="row-main">' +
        '<div class="row-meta">' +
          '<span class="chip">' + c.round + '회 ' + c.qno + '번</span>' +
          '<span class="chip ' + subjCls(c.subject) + '">' + sub + '</span>' +
          '<span class="chip gold">' + stars(c.star) + '</span>' +
          flagChips(c) +
        '</div>' +
        '<div class="rt">' + esc(c.title) + '</div>' +
      '</div>' +
      '<div class="row-mark">' + statusMark(c) + '</div>' +
    '</button>';
  }
  function listHtml() {
    var list = filtered();
    var shown = list.slice(0, ui.listLimit);
    var body = shown.map(rowHtml).join('');
    var more = list.length > shown.length
      ? '<button class="row" style="justify-content:center" data-act="more"><div class="rt">더 보기 (' + (list.length - shown.length) + '장 남음)</div></button>'
      : '';
    return appbarHtml() +
      '<div class="page">' +
      '<div class="listbar"><div class="cnt">' + filterCountText() + '</div>' +
        '<button class="pill" data-act="reset-filter">필터 초기화</button></div>' +
      '<div class="fg" style="margin-top:0">' + filterHtml() + '</div>' +
      '<div class="listbar" style="margin-top:10px"><div class="cnt"><b>' + list.length + '</b>장</div>' +
        '<button class="pill" data-act="start-filtered">이 범위 학습 ▶</button></div>' +
      (list.length ? body + more :
        '<div class="empty"><div class="e-ico">🦉</div><b>조건에 맞는 카드가 없습니다</b><p>필터를 초기화하거나 다른 범위를 골라 보세요.</p>' +
        '<button class="cta" data-act="reset-filter"><span class="cta-t"><b>필터 초기화</b></span></button></div>') +
      '</div>' + tabbarHtml();
  }

  /* ───────────── 다시 볼 것 ───────────── */
  function reviewHtml() {
    var list = D.cards.filter(function (c) { return P.review[c.id]; });
    var body = list.map(rowHtml).join('');
    return appbarHtml() +
      '<div class="page">' +
      '<div class="listbar"><div class="cnt">다시 볼 것 <b>' + list.length + '</b>장</div>' +
        (list.length ? '<button class="pill" data-act="start-review">다시 볼 것 전체 학습 ▶</button>' : '') + '</div>' +
      (list.length ? body :
        '<div class="empty"><div class="e-ico">🔁</div><b>다시 볼 것으로 표시한 카드가 없습니다</b>' +
        '<p>학습 화면 아래 <b>다시 볼 것</b> 버튼을 누르면 여기에 모입니다.<br>기록은 이 기기에만 저장됩니다.</p>' +
        '<button class="cta" data-act="nav" data-v="home"><span class="cta-t"><b>홈으로 가기</b></span></button></div>') +
      '</div>' + tabbarHtml();
  }

  /* ───────────── 안내 ───────────── */
  function infoRow(c, sub) {
    return '<button class="idrow" data-act="open-all" data-id="' + esc(c.id) + '">' +
      '<span class="ir-l"><span class="ir-t">' + esc(c.title) + '</span>' +
      '<span class="ir-s">' + esc(sub) + '</span></span><span class="go">카드 보기 ›</span></button>';
  }
  function infoHtml() {
    var m = D.meta;
    var changed = m.changedIds.map(function (id) { return byId[id]; }).filter(Boolean);
    var unv = m.unverifiedIds.map(function (id) { return byId[id]; }).filter(Boolean);
    var note = m.noteOnlyIds.map(function (id) { return byId[id]; }).filter(Boolean);
    var v = m.validation || {};
    return appbarHtml() +
      '<div class="page">' +
      '<section class="section" style="margin-top:6px">' +
        '<div class="sec-title"><h2><i>◆</i>출처와 사용법</h2><small>v1 · ' + esc(m.buildHash || '') + '</small></div>' +
        '<div class="infocard"><h3>📚 기출 출처</h3>' +
          '<p>' + esc(m.source) + '</p>' +
          '<p style="margin-top:6px">제23~29회(2020~2026) 주관식 <b>224문항 전수</b> — 주택관리관계법규 112 · 공동주택관리실무 112.</p></div>' +
        '<div class="infocard"><h3>🃏 카드 3종 구성</h3>' +
          '<ul><li><b>카드 1</b> 문제 원문 · 회차 · 과목 · 배점 · 기출 빈출도(★~★★★) · 반복 출제 이력</li>' +
          '<li><b>카드 2</b> 핵심 쟁점 · 비교 포인트 · 근거 조문 law.go.kr 원문 직결 · 개정/삭제 주의 배지</li>' +
          '<li><b>카드 3</b> 모범 답안 뼈대(핵심 키워드 가리기/보기) · 채점 체크포인트 · 함정</li></ul></div>' +
        '<div class="infocard"><h3>⚖️ 법령 대조</h3>' +
          '<p>기준일 <b>' + esc(m.lawVerifiedAt) + '</b> · 국가법령정보센터(law.go.kr) 현행 원문(본문·별표 PDF 포함).</p>' +
          '<ul><li>근거 조문 원문 직결: <b>' + m.stats.lawQuotes + ' / ' + m.count + '</b> 카드 (원문 미확보 ' + m.stats.noQuote + '카드는 공식 정답만 확인)</li>' +
          '<li>개정·삭제·이동 주의: <b>' + m.stats.changed + '건</b> — 기출 당시 정답은 보존, 현행 조문과 다름을 카드에 표시</li>' +
          '<li>원문 미확보·고시 위임: <b>' + m.stats.unverified + '건</b> · 확인 메모: <b>' + m.stats.noteOnly + '건</b></li></ul>' +
          '<p style="margin-top:8px;color:#ffcf9a">⚠ 기출 당시 공식 정답을 그대로 담았습니다. 시험 시점의 현행 법령·교재로 바뀐 조문을 반드시 재확인하세요.</p></div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>⚠ 개정·삭제 주의 ' + changed.length + '건</h2><small>누르면 카드로 이동</small></div>' +
        '<div class="idlist">' + changed.map(function (c) { return infoRow(c, '제' + c.round + '회 ' + c.qno + '번 · ' + c.subject); }).join('') + '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>원문 미확보 ' + unv.length + '건</h2><small>공식 정답만 대조</small></div>' +
        '<div class="idlist">' + unv.map(function (c) { return infoRow(c, '제' + c.round + '회 ' + c.qno + '번 · ' + c.subject + ' · 조문 원문 대조 불가'); }).join('') + '</div>' +
        '<div class="sec-title" style="margin-top:14px"><h2><i>◆</i>확인 메모 ' + note.length + '건</h2><small>참고 사항</small></div>' +
        '<div class="idlist">' + note.map(function (c) { return infoRow(c, '제' + c.round + '회 ' + c.qno + '번 · ' + c.subject); }).join('') + '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>검증 수치</h2><small>2026-12-28 자동 검증</small></div>' +
        '<div class="infocard"><ul>' +
          '<li>문제 원문 ↔ Q-Net 문제지 PDF: <b>' + esc(v.questionMatch || '-') + '</b> (표 4문항은 구조에 맞춰 수동 정리, 숫자·문구 동일)</li>' +
          '<li>공식 최종정답 원문 보존: <b>' + esc(v.answerRawMatch || '-') + '</b></li>' +
          '<li>답안 뼈대에 모든 빈칸 정답 포함: <b>' + esc(v.answerSentenceContainsAll || '-') + '</b></li>' +
          '<li>카드 구조(논점≥3 · 비교≥1 · 채점≥2 · 함정≥1): <b>' + esc(v.structureOk || '-') + '</b></li>' +
          '<li>근거 조문 원문에 공식 정답 용어·숫자 포함: <b>' + esc(v.primaryQuoteContainsAnswer || '-') + '</b></li>' +
        '</ul></div>' +
        '<div class="infocard"><h3>💾 학습 기록 저장</h3>' +
          '<p><b>암기 완료</b>·<b>다시 볼 것</b>과 마지막으로 본 카드가 이 브라우저(localStorage)에만 저장됩니다. 서버로 보내지 않으며, 브라우저 저장소를 지우면 함께 지워집니다.</p></div>' +
        '<div class="infocard"><h3>🦉 부엉이 에듀</h3>' +
          '<p>주택관리사보 1차 OX 문제집과 같은 계열의 로열 블루 테마입니다. 이 앱은 2차 주관식 전용 학습 카드로, 인터넷 연결이 없어도 한 번 연 뒤에는 오프라인으로도 열립니다.</p></div>' +
      '</section>' +
      '</div>' + tabbarHtml();
  }

  /* ───────────── 학습(카드 3종) ───────────── */
  function currentCard() { return queue[ui.idx] ? byId[queue[ui.idx]] : null; }

  function card1Html(c) {
    var b = c.req.blanks.map(function (x) {
      return '<div class="blankitem"><span class="bk">빈칸 ' + esc(x.blank) + '</span><span class="ask">' + esc(x.ask) + '</span>' +
        '<span class="note">' + esc(x.note || '') + '</span></div>';
    }).join('');
    var rh = c.repeatHistory.map(function (h) {
      var cur = (h.round === c.round && h.qno === c.qno);
      return '<li class="' + (cur ? 'cur' : '') + '"><span class="rr">' + h.round + '회 ' + h.qno + '번</span>' +
        '<span class="ra">' + esc(h.answer) + '</span><span class="rs">' + (cur ? '이 카드' : esc((h.subject || '').replace('주택관리관계법규', '관계법규').replace('공동주택관리실무', '실무'))) + '</span></li>';
    }).join('');
    return '<div class="seclabel">카드 1 · 문제 원문</div>' +
      '<div class="qorig">' + esc(c.question) + '</div>' +
      '<div class="reqblock">' +
        '<div class="reqrow"><span class="k">근거 법령</span><span class="v">' + esc(c.req.statute || c.issueKey) + '</span></div>' +
        '<div class="reqrow"><span class="k">발문</span><span class="v">' + esc(c.req.askLine) + '</span></div>' +
        '<div class="reqrow"><span class="k">배점</span><span class="v">' + esc(c.req.score) + '</span></div>' +
        '<div class="blanklist">' + b + '</div>' +
      '</div>' +
      '<div class="repeatbox">' +
        '<div class="rb-t">기출 빈출도 <b>' + esc(starText(c)) + '</b> · <b>' + c.repeatItems + '문항</b> 출제</div>' +
        '<ul class="rep">' + rh + '</ul>' +
      '</div>';
  }

  function compareHtml(c) {
    if (!c.c2.compare || !c.c2.compare.length) return '';
    return '<h4 class="h4 blue">⇄ 비교 포인트 <small>헷갈리는 짝 비교</small></h4>' +
      c.c2.compare.map(function (x) {
        return '<div class="cmp"><div class="cmp-head">' +
          '<div class="cmp-cell"><div class="who">A</div><div class="nm">' + esc(x.A) + '</div><div class="src">' + esc(x.A_src) + '</div>' +
          '<div class="ex">' + esc(x.A_ex) + '</div></div>' +
          '<div class="cmp-cell"><div class="who">B</div><div class="nm">' + esc(x.B) + '</div><div class="src">' + esc(x.B_src) + '</div>' +
          '<div class="ex">' + esc(x.B_ex) + '</div></div>' +
          '</div></div>';
      }).join('');
  }

  function card2Html(c) {
    var flags = c.flags || [];
    var alert = '';
    if (flags.indexOf('changed') >= 0) {
      alert = '<div class="alert amber"><b>⚠ 개정·삭제 주의 — 현행 조문과 다름</b><p>' + esc(c.verification) + '</p></div>';
    } else if (flags.indexOf('unverified') >= 0) {
      alert = '<div class="alert violet"><b>❔ 원문 미확보 — 공식 정답만 확인</b><p>' + esc(c.verification) + '</p></div>';
    } else if (flags.indexOf('note') >= 0) {
      alert = '<div class="alert soft"><b>ℹ 확인 메모</b><p>' + esc(c.verification) + '</p></div>';
    }

    var issues = c.c2.issues.map(function (it) {
      return '<li><span class="n">' + esc(it.rank) + '</span><div><p>' + esc(it.point) + '</p>' +
        (it.law ? '<span class="lawchip">' + esc(it.law) + '</span>' : '') + '</div></li>';
    }).join('');

    var quotes = c.quotes.length ? c.quotes.map(function (q) {
      return '<div class="quote"><div class="qhead"><b>' + esc(q.src) + '</b>' +
        (q.url ? '<a class="qlink" href="' + esc(q.url) + '" target="_blank" rel="noopener">law.go.kr 원문 ↗</a>' : '') +
        '</div><div class="qtext">' + esc(q.text) + '</div>' +
        (q.checked ? '<div class="qchecked">' + esc(q.checked) + '</div>' : '') + '</div>';
    }).join('') : '<div class="noquote">이 카드는 근거 조문 원문을 확보하지 못했습니다. 조문 인용 없이 공식 최종정답과 개념만 담았습니다.</div>';

    var verify = alert ? '' : '<div class="verify"><b>검증</b> · ' + esc(c.verification) + '</div>';

    return '<div class="seclabel">카드 2 · 핵심 쟁점 · 근거 조문</div>' +
      alert +
      '<ol class="issues">' + issues + '</ol>' +
      compareHtml(c) +
      '<h4 class="h4 gold">§ 근거 조문 원문 <small>law.go.kr ' + esc(D.meta.lawVerifiedAt) + ' 현행</small></h4>' +
      quotes +
      verify;
  }

  function sentenceHtml(c) {
    var raw = (c.c3.sentence || '');
    var parts = raw.split(/\*\*(.+?)\*\*/g);
    var out = '';
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 === 1) {
        var key = 'kw' + i;
        if (!ui.hideKey || ui.revealed[key]) out += '<b class="kw">' + esc(parts[i]) + '</b>';
        else out += '<button class="kw" data-act="reveal" data-kw="' + key + '" aria-label="가려진 키워드 보기">???</button>';
      } else {
        out += esc(parts[i]);
      }
    }
    return out;
  }

  function card3Html(c) {
    var keys = Object.keys(c.c3.answer || {});
    var chips = keys.map(function (k) {
      return '<span class="kc"><i>' + esc(k) + '</i>' + esc(c.c3.answer[k]) + '</span>';
    }).join('');

    var head = '<div class="anshead"><div class="anstitle">공식 최종정답 · 모범 답안 뼈대</div>' +
      '<button class="togglebtn" data-act="toggleKey">' + (ui.hideKey ? '키워드 보기' : '키워드 가리기') + '</button></div>';

    var keyBlock = ui.hideKey
      ? '<button class="revealbox" data-act="toggleKey">정답·키워드 모두 보기<small>먼저 답을 떠올린 뒤 눌러 확인하세요 · ??? 키워드는 하나씩 눌러도 열립니다</small></button>'
      : '<div class="keychips">' + chips + '</div>';

    var raw = (!ui.hideKey && c.answerRaw)
      ? '<div class="rawline">Q-Net 공식 정답 표기: <b>' + esc(c.answerRaw) + '</b></div>' : '';

    var scoring = c.c3.scoring.map(function (s) {
      return '<li><span class="b">✓</span><p>' + esc(s) + '</p></li>';
    }).join('');
    var traps = c.c3.traps.map(function (s) {
      return '<li><span class="b">!</span><p>' + esc(s) + '</p></li>';
    }).join('');

    return '<div class="seclabel">카드 3 · 모범 답안 뼈대 · 채점 포인트</div>' +
      head + keyBlock +
      '<div class="ansbox"><div class="ansline">' + sentenceHtml(c) + '</div>' + raw + '</div>' +
      '<h4 class="h4 mint">✓ 채점 체크포인트 <small>' + c.c3.scoring.length + '개</small></h4>' +
      '<ul class="pts scoring">' + scoring + '</ul>' +
      '<h4 class="h4 amber">! 함정 주의 <small>' + c.c3.traps.length + '개</small></h4>' +
      '<ul class="pts traps">' + traps + '</ul>';
  }

  function studyHtml() {
    var c = currentCard();
    if (!c) return '';
    var n = queue.length, pos = ui.idx + 1;
    var pct = Math.round(pos / n * 100);
    var isDone = !!P.done[c.id], isRev = !!P.review[c.id];
    var sc = scoreOf(c);
    var body = ui.tab === 1 ? card1Html(c) : (ui.tab === 2 ? card2Html(c) : card3Html(c));
    var tabBtn = function (t, label) {
      return '<button class="' + (ui.tab === t ? 'on' : '') + '" data-act="tab" data-t="' + t + '"><i>' + t + '</i>' + label + '</button>';
    };
    return '<div class="study-head">' +
        '<div class="sh-row">' +
          '<button class="iconbtn" data-act="back" aria-label="뒤로">←</button>' +
          '<div class="sh-title">' +
            '<span class="chip gold">제' + c.round + '회</span>' +
            '<span class="chip ' + subjCls(c.subject) + '">' + esc(c.subject) + '</span>' +
          '</div>' +
          '<div class="sh-count"><b>' + pos + '</b> / ' + n + '</div>' +
        '</div>' +
        '<div class="headbar"><i style="width:' + pct + '%"></i></div>' +
      '</div>' +
      '<div class="study-body">' +
        '<div class="meta-row">' +
          '<span class="chip">' + c.qno + '번</span>' +
          (sc ? '<span class="chip">배점 ' + sc + '</span>' : '') +
          '<span class="chip gold">' + stars(c.star) + ' ' + esc(c.repeatRounds > 1 ? c.repeatRounds + '개 회차 반복' : '단독 출제') + '</span>' +
          flagChips(c) +
        '</div>' +
        '<div class="issue-label">' + esc(c.titleKey) + '</div>' +
        '<div class="stepper" role="tablist">' + tabBtn(1, '문제') + tabBtn(2, '쟁점·조문') + tabBtn(3, '답안') + '</div>' +
        '<section class="panel" role="tabpanel">' + body + '</section>' +
      '</div>' +
      '<div class="actionbar">' +
        '<button class="act nav" data-act="prev" ' + (ui.idx <= 0 ? 'disabled' : '') + ' aria-label="이전 카드">◀</button>' +
        '<button class="act review ' + (isRev ? 'on' : '') + '" data-act="review">' + (isRev ? '! 다시 볼 것 ✓' : '다시 볼 것') + '</button>' +
        '<button class="act done ' + (isDone ? 'on' : '') + '" data-act="done">' + (isDone ? '✓ 암기 완료' : '암기 완료') + '</button>' +
        '<button class="act nav" data-act="next" ' + (ui.idx >= n - 1 ? 'disabled' : '') + ' aria-label="다음 카드">▶</button>' +
      '</div>';
  }

  /* ───────────── 렌더 ───────────── */
  function render() {
    if (!D) return;
    var html;
    if (ui.view === 'study') { app.classList.add('study-mode'); html = studyHtml(); }
    else {
      app.classList.remove('study-mode');
      if (ui.view === 'home') html = homeHtml();
      else if (ui.view === 'list') html = listHtml();
      else if (ui.view === 'review') html = reviewHtml();
      else html = infoHtml();
    }
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }
  function renderKeepScroll() {
    var y = window.scrollY;
    var html = ui.view === 'study' ? studyHtml() : (ui.view === 'home' ? homeHtml() : (ui.view === 'list' ? listHtml() : (ui.view === 'review' ? reviewHtml() : infoHtml())));
    app.innerHTML = html;
    window.scrollTo(0, y);
    settleStudyScroll();
  }

  /* ───────────── 상단 칩 줄 잘림 방지 (2026-12-29) ─────────────
     고정(sticky) 헤더 .study-head 아래로 메타 칩 줄(.meta-row)이 반쯤 들어가 멈추는 상태를 막는다.
     - 메타 줄이 헤더에 조금이라도 겹친 위치(0 < scrollY < 메타 줄 하단 문서좌표)에서 스크롤이 멈추면 맨 위(0)로 되돌려 칩 줄 전체를 보여 준다.
     - 그보다 더 내려가면(opaque 헤더 밑으로 완전히 지나가면) 평소처럼 자유롭게 읽는다. */
  function studyTopZone() {
    var head = document.querySelector('.study-head');
    var meta = document.querySelector('.meta-row');
    if (!head || !meta) return 0;
    var mr = meta.getBoundingClientRect();
    return mr.bottom + window.scrollY + 6;
  }
  function settleStudyScroll() {
    if (ui.view !== 'study') return;
    var y = window.scrollY;
    if (y > 0 && y < studyTopZone()) window.scrollTo(0, 0);
  }
  var _settleT = null;
  window.addEventListener('scroll', function () {
    if (ui.view !== 'study') return;
    clearTimeout(_settleT);
    _settleT = setTimeout(settleStudyScroll, 140);
  }, { passive: true });

  /* ───────────── 동선 ───────────── */
  function openStudy(id, fromAll) {
    var list = fromAll ? D.cards.slice() : filtered();
    var i = -1;
    for (var k = 0; k < list.length; k++) if (list[k].id === id) { i = k; break; }
    if (i < 0) { list = D.cards.slice(); for (var k2 = 0; k2 < list.length; k2++) if (list[k2].id === id) { i = k2; break; } }
    if (i < 0) return;
    queue = list.map(function (c) { return c.id; });
    ui.idx = i;
    ui.prevView = (ui.view === 'study') ? ui.prevView : ui.view;
    ui.view = 'study';
    ui.tab = 1;
    ui.hideKey = true;
    ui.revealed = {};
    P.lastId = id;
    saveState();
    render();
  }
  function startFiltered() {
    var list = filtered();
    if (!list.length) { toast('이 범위에는 카드가 없습니다'); return; }
    var startId = list[0].id;
    if (P.lastId) {
      for (var k = 0; k < list.length; k++) if (list[k].id === P.lastId) { startId = list[k].id; break; }
    }
    openStudy(startId);
  }
  function goBack() {
    ui.view = ui.prevView || 'home';
    render();
  }
  function move(d) {
    var ni = ui.idx + d;
    if (ni < 0 || ni >= queue.length) return;
    ui.idx = ni;
    ui.tab = 1;
    ui.revealed = {};
    P.lastId = queue[ni];
    saveState();
    render();
  }

  /* ───────────── 이벤트 ───────────── */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act === 'nav') {
      ui.view = t.getAttribute('data-v');
      render();
    } else if (act === 'filter') {
      var f = t.getAttribute('data-f'), v = t.getAttribute('data-v');
      if (f === 'subject' || f === 'round') P.filters[f] = v === 'all' ? 'all' : (f === 'round' ? Number(v) : v);
      else P.filters[f] = v;
      ui.listLimit = 60;
      saveState();
      renderKeepScroll();
    } else if (act === 'reset-filter') {
      P.filters = { subject: 'all', round: 'all', star: 'all', flag: 'all', status: 'all' };
      ui.listLimit = 60;
      saveState();
      renderKeepScroll();
    } else if (act === 'filter-go') {
      var ff = t.getAttribute('data-f'), vv = t.getAttribute('data-v');
      P.filters = { subject: 'all', round: 'all', star: 'all', flag: 'all', status: 'all' };
      P.filters[ff] = vv;
      ui.listLimit = 60;
      saveState();
      ui.view = 'list';
      render();
    } else if (act === 'start') {
      if (filtered().length === 0) { toast('이 범위에는 카드가 없습니다'); return; }
      var sid = P.lastId && byId[P.lastId] && filtered().some(function (x) { return x.id === P.lastId; }) ? P.lastId : filtered()[0].id;
      openStudy(sid);
    } else if (act === 'start-filtered') {
      startFiltered();
    } else if (act === 'start-review') {
      var rl = D.cards.filter(function (c) { return P.review[c.id]; });
      if (!rl.length) return;
      queue = rl.map(function (c) { return c.id; });
      ui.idx = 0; ui.tab = 1; ui.prevView = 'review'; ui.view = 'study'; ui.hideKey = true; ui.revealed = {};
      P.lastId = queue[0]; saveState(); render();
    } else if (act === 'open') {
      openStudy(t.getAttribute('data-id'));
    } else if (act === 'open-all') {
      openStudy(t.getAttribute('data-id'), true);
    } else if (act === 'more') {
      ui.listLimit += 60;
      renderKeepScroll();
    } else if (act === 'back') {
      goBack();
    } else if (act === 'tab') {
      // 탭 전환은 새 탭의 맨 위(메타 칩·탭 제목)부터 보여 준다 — 이전 탭의 스크롤을 이어받으면 상단 칩 줄이 헤더에 잘린 채 시작된다.
      ui.tab = Number(t.getAttribute('data-t'));
      render();
    } else if (act === 'toggleKey') {
      ui.hideKey = !ui.hideKey;
      ui.revealed = {};
      renderKeepScroll();
    } else if (act === 'reveal') {
      ui.revealed[t.getAttribute('data-kw')] = true;
      renderKeepScroll();
    } else if (act === 'prev') {
      move(-1);
    } else if (act === 'next') {
      move(1);
    } else if (act === 'done') {
      var c1 = currentCard(); if (!c1) return;
      if (P.done[c1.id]) { delete P.done[c1.id]; toast('암기 완료를 해제했습니다'); }
      else { P.done[c1.id] = true; delete P.review[c1.id]; toast('✓ 제' + c1.round + '회 ' + c1.qno + '번 — 암기 완료'); }
      saveState();
      renderKeepScroll();
    } else if (act === 'review') {
      var c2 = currentCard(); if (!c2) return;
      if (P.review[c2.id]) { delete P.review[c2.id]; toast('다시 볼 것에서 뺐습니다'); }
      else { P.review[c2.id] = true; delete P.done[c2.id]; toast('! 제' + c2.round + '회 ' + c2.qno + '번 — 다시 볼 것'); }
      saveState();
      renderKeepScroll();
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ui.view !== 'study') return;
    if (ev.key === 'ArrowLeft') move(-1);
    else if (ev.key === 'ArrowRight') move(1);
    else if (ev.key === '1' || ev.key === '2' || ev.key === '3') { ui.tab = Number(ev.key); render(); }
  });

  /* ───────────── 시작 ───────────── */
  function boot() {
    fetch('data/cards.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) {
        D = d;
        D.cards.forEach(function (c) { byId[c.id] = c; });
        loadState();
        render();
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.register('sw.js').catch(function () {});
        }
      })
      .catch(function (err) {
        app.innerHTML = '<div class="page"><div class="empty"><div class="e-ico">🦉</div><b>카드 데이터를 불러오지 못했습니다</b><p>' + esc(err && err.message) + '<br>인터넷 연결을 확인한 뒤 새로고침해 주세요.</p></div></div>';
      });
  }
  boot();
})();
