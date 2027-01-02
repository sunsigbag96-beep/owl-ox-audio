/* 🏗️ 부엉이 학습 앱 공통 프레임 — app.js (시험 무관 · 설정은 data/exam.json)
 * - 시험 이름·날짜·과목·문항 수·질문 태그는 전부 data/exam.json(config/exams/{examId}.json 에서 빌드)
 * - 저장 키 네임스페이스: owl_frame_{examId}_progress / _settings / _questions  (시험끼리 절대 안 섞임)
 * - 해시 라우터 + 앱 내부 히스토리 스택 + 논리적 상위 페이지 fallback (홈 제외 모든 화면 좌상단 ←)
 * - 아나운서 녹음(.m4a)만 재생 — 웹 음성 합성(기계음 낭독) 미사용. 미보유 문항은 "음성 준비 중"
 * - 2026-12-23 벤치마킹 업그레이드: 스트릭 · 자투리 퀵 스타트 3종 · 하단 고정 액션 바 · 유료화 플러그 슬롯
 * - 2026-12-23 2차 업그레이드: 망각곡선 자동 복습(Anki식 SRS · owl_frame_{examId}_srs · #/review) · 합격 준비도 점수(Pocket Prep식 Readiness)
 */
(function () {
  'use strict';

  var LS_PREFIX = 'owl_frame_';
  var DEMO_LS_PREFIX = 'owl_frame_demo_';
  var DEMO_SESSION_KEY = 'owl_demo_customer';
  var _demoActive = false;
  var _demoEntry = '';
  var LS = { progress: '', settings: '', questions: '', auth: '', feedback: '', trial: '', srs: '', welcome: '', essence: '', order: '', mastery: '', ach: '' };

  // ───────────────────────────────────────────────────── 신규 고객 체험 모드 (?demo=customer)
  // 실제 출시와 같은 완제품 동선(대문 → 무료 5문제 → 결제 → 전체 이용)을 그대로 체험하는 임시 모드.
  // · 일반 주소(?demo=customer 없음)에서는 절대 켜지지 않고, 저장소도 owl_frame_demo_* 로 완전히 분리돼
  //   기존 사용자의 진도·설정(owl_frame_*)을 한 바이트도 건드리지 않는다.
  // · 켜지는 조건: URL 의 ?demo=customer · sessionStorage(owl_demo_customer=1) · window.__OWL_CUSTOMER_DEMO === true
  function queryDemoCustomer() {
    try { return /(?:^|[?&])demo=customer(?:&|$)/.test(String(location.search || '')); } catch (e) { return false; }
  }
  function demoMode() { return _demoActive || window.__OWL_CUSTOMER_DEMO === true; }
  function demoStateText() {
    if (!demoMode()) return '';
    if (hasPlan()) { var pl = planOf(S.settings.plan); return (pl ? pl.name : S.settings.plan) + ' 이용 중'; }
    return '무료 ' + todayCount() + '/' + paywallLimit();
  }

  // ───────────────────────────────────────────────────── 기본 유틸
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function fmt(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  // 화면에 보이면 안 되는 내부 메모(뮤즈·피클·검수·합본 등) 거르기 · 법령 기준일은 실제 날짜만
  var HIDDEN_WORD = /뮤즈|Muse|피클|Pickle|2차\s*검수\s*완료|2차\s*검수|자체\s*검수\s*완료|자체\s*검수/i;
  var HIDDEN_WORD_G = /뮤즈\s*AI|뮤즈|Muse|피클|Pickle|2차\s*검수\s*완료|2차\s*검수|자체\s*검수\s*완료|자체\s*검수/gi;
  function cleanUI(s) {
    var t = String(s == null ? '' : s);
    if (!HIDDEN_WORD.test(t)) return t;
    t = t.replace(/\([^()]*\)/g, function (m) { return HIDDEN_WORD.test(m) ? '' : m; });
    t = t.replace(HIDDEN_WORD_G, '');
    return t.replace(/\s{2,}/g, ' ').replace(/\s+([.,·)])/g, '$1').replace(/^[\s·,/:\\-]+|[\s·,/:\\-]+$/g, '').trim();
  }
  function lawLabel(law) {
    var t = String(law == null ? '' : law).trim();
    if (!t || /미확인|기준일\s*없음|^없음$/.test(t)) return '';
    var m = t.match(/(20\d{2})[-.]\s?(\d{1,2})[-.]\s?(\d{1,2})/);
    if (m) return '법령 ' + m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]) + ' 기준';
    var c = cleanUI(t).replace(/^법령\s*기준일?\s*[:：]?\s*/, '');
    return c ? '법령 ' + c : '';
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ':' + pad2(sec % 60);
  }
  function todayKST() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) {
      var d = new Date();
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
  }
  function addDaysYMD(dateStr, delta) {
    var t = Date.parse(dateStr + 'T00:00:00Z');
    var d = new Date(t + delta * 86400000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function daysUntil(dateStr) {
    if (!dateStr) return null;
    var a = Date.parse(todayKST() + 'T00:00:00Z');
    var b = Date.parse(dateStr + 'T00:00:00Z');
    if (!isFinite(a) || !isFinite(b)) return null;
    return Math.round((b - a) / 86400000);
  }
  function ddayText(dateStr) {
    var n = daysUntil(dateStr);
    if (n == null) return '';
    if (n > 0) return 'D-' + n;
    if (n === 0) return 'D-DAY';
    return 'D+' + Math.abs(n);
  }
  function dateLabel(dateStr) { return String(dateStr || '').replace(/-/g, '.'); }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // ───────────────────────────────────────────────────── 상태
  var S = {
    meta: null,
    audio: null,
    audioBase: '',
    subjects: {},
    subjectPromise: {},
    progress: null,
    settings: null,
    questions: [],
    route: { name: 'home', params: {}, hash: '#/' },
    nav: { stack: [], internalHash: null },
    subjectsRound: null,
    session: null,
    listen: null,
    lecture: null,
    sheet: null,
    playingKind: null,
    explainPanelOpen: false,   // 채점 후 컴팩트 오디오 미니 바의 '⚙ 상세' 펼침 상태 (다음 문제로 넘어가면 자동 접힘)
    studySheetOpen: false,     // 학습 화면 ⚙️ 음성·화면 설정 바텀시트 열림 상태
    subjectSheetOpen: false,   // 과목 상세 ⚙️ 학습 범위·유형 설정 바텀시트 열림 상태
    voiceMsg: '',
    renderToken: 0,
    lastFeedback: null,
    auth: null,
    feedback: [],
    trial: null,
    srs: {},
    mastery: {},     // 🎯 마스터 모드 — conceptId 단위 { streak: 0|1|2, status: 'learning'|'mastered', nextDueAt, wrongCount, lastQid }
    ach: null,       // 📊 학업성취도 — conceptId 단위 { score, streak, date, base, lastQid } (별도 LS 키 owl_frame_{examId}_ach)
    achIdx: null,    // 📊 학업성취도 — 과목 데이터 로드 뒤 만드는 개념 가중치 인덱스 (메모리 전용)
    neighbors: null,
    authUi: { tab: 'login', agreeTerms: false, marketing: false, email: '', pw: '', err: '', errField: '', focusId: null },
    checkout: null,
    fbUi: { stars: 0, cat: '', text: '', submitted: false },
    essence: { ready: false, loading: null, failed: false, total: 0, unitsTotal: 0, unitsCovered: 0, minPerUnit: 0, bySubject: {}, byId: {},
      byMode: { essence: { bySubject: {}, byId: {} }, master: { bySubject: {}, byId: {} } } },
    myox: [],          // ✏️ 나만의 OX (직접 쓴 O/X 문제) — localStorage owl_my_ox_v1 (examId 로 구분)
    hidden: {},        // 👁 숨긴 문항 ID 맵 — localStorage owl_hidden_ids_v1
    hiddenOpen: false, // ⚙️ 설정 › 숨긴 문제 보기 펼침 상태
    myoxPlay: null,    // ✏️ 나만의 OX 풀기 화면 상태
    lastHidden: null,  // 👁 숨기기 되돌리기용 직전 항목
  };

  function feats() { return (S.meta && S.meta.features) || {}; }
  function featInt(k, d) { var v = feats()[k]; return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function goalOptions() { var g = feats().goalOptions; return Array.isArray(g) && g.length ? g : [20, 50, 80, 100, 120]; }
  function goalMin() { var n = Number(feats().goalMin); return isFinite(n) && n >= 1 ? n : 5; }
  function goalMax() { var n = Number(feats().goalMax); return isFinite(n) && n >= 1 ? n : 500; }
  function clampGoal(v) { var n = Math.round(Number(v) || 0); return clamp(n, goalMin(), goalMax()); }
  function rateOptions() { var r = feats().rates; return Array.isArray(r) && r.length ? r : [1.0, 1.2, 1.5]; }
  function roundNames() { return ((S.meta && S.meta.rounds) || []).map(function (r) { return r.name; }); }
  function roundIndex(name) {
    var rs = (S.meta && S.meta.rounds) || [];
    for (var i = 0; i < rs.length; i++) if (rs[i].name === name) return i;
    return 0;
  }
  function roundTone(name) { var i = roundIndex(name); return i === 0 ? 'navy' : i === 1 ? 'emerald' : 'gold'; }
  function roundPillCls(name) { var i = roundIndex(name); return i === 0 ? '' : i === 1 ? ' r2' : ' r3'; }
  function roundPassCls(name) { var i = roundIndex(name); return i === 0 ? '' : i === 1 ? ' r2' : ' r3'; }
  function sessionOf(round) { return ((S.meta && S.meta.schedule && S.meta.schedule.sessions) || {})[round] || null; }
  function sessHasDate(sess) { return !!(sess && sess.examDate); }
  function audioDisplay(g) {
    var d = ((S.meta && S.meta.audio && S.meta.audio.display) || {})[g] || {};
    return {
      name: d.name || (g === 'male' ? '남성' : '여성'),
      label: d.label || d.name || g,
      short: d.short || (g === 'male' ? '남' : '여'),
    };
  }
  // 앱 테마 — 시험별 3종 (S.settings.studyTheme · localStorage 저장 · 설정 탭 + 학습 화면 ⚙️ 시트 3단 칩)
  //   · 1호 주택관리사보: 'shorts' 로열 블루(기본) · 'royal' 딥 머스타드 · 'light' 밝은 블루
  //   · 2호 공인중개사:   'shorts' 딥 에메랄드(기본) · 'royal' 더스티 로즈 · 'light' 밝은 그린
  //   2026-12-25 사용자 확정: 학습 화면뿐 아니라 앱 전체(홈·과목·오답노트·내 학습·설정·탭 바·헤더·카드·시트)에 즉시 반영.
  //   'light'만 기존 라이트 화면, 나머지(theme-dark)는 쇼츠형 다크 레이아웃을 공유한다.
  function studyThemeOptions() {
    // 2026-12-27 사장님 지시 — 3색 옵션이 1·2가 거의 같다 → 서로 완전히 다른 딥 톤 3계열(이종 원칙 · FAMILY-COLOR-SYSTEM.md §3)로 교체.
    //   · ① 딥 톤(기본 shorts) · ② 확 다른 딥 톤(royal) · ③ 기존 밝은 라이트 그대로(light).
    if (S.meta && S.meta.examId === 'junggae') return [
      { id: 'shorts', label: '딥 에메랄드', name: '딥 에메랄드' },
      { id: 'royal', label: '딥 히스 바이올렛', name: '딥 히스 바이올렛' },
      { id: 'light', label: '라이트', name: '라이트' },
    ];
    // 3호 전기기사(보류) — 기존 그대로: 코발트 인디고 · 딥 사파이어 · 밝은 인디고
    if (S.meta && S.meta.examId === 'jeongigisa') return [
      { id: 'shorts', label: '딥 사파이어', name: '딥 사파이어' },
      { id: 'royal', label: '로열 올리브', name: '로열 올리브' },
      { id: 'light', label: '밝은 인디고', name: '밝은 인디고' },
    ];
    if (S.meta && S.meta.examId === 'jutaek') return [
      { id: 'shorts', label: '로열 블루', name: '로열 블루' },
      { id: 'royal', label: '모스 올리브', name: '모스 올리브' },
      { id: 'light', label: '라이트', name: '라이트' },
    ];
    // jeongcheogi — 딥 멀베리(기본) · 딥 웜 스톤 그레이(② 이종 딥 톤) · 라이트 (2026-12-27 공유 core 동기화)
    if (S.meta && S.meta.examId === 'jeongcheogi') return [
      { id: 'shorts', label: '딥 플럼 퍼플', name: '딥 플럼 퍼플' },
      { id: 'royal', label: '딥 라군 틸', name: '딥 라군 틸' },
      { id: 'light', label: '라이트', name: '라이트' },
    ];
    return [
      { id: 'shorts', label: '로열 블루', name: '로열 블루' },
      { id: 'royal', label: '세이지 그린', name: '세이지 그린' },
      { id: 'light', label: '밝은 블루', name: '밝은 블루' },
    ];
  }
  function studyThemeOption(id) {
    var list = studyThemeOptions();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function studyTheme() {
    var v = S.settings && S.settings.studyTheme;
    return studyThemeOption(v) ? v : 'shorts';
  }
  function isStudyDarkTheme(th) { return (th || studyTheme()) !== 'light'; }
  function studyThemeLabel(id) { var o = studyThemeOption(id || studyTheme()); return o ? o.label : ''; }
  // 앱 전체 테마 동기화(2026-12-25) — S.settings.studyTheme 를 html·body 클래스로 즉시 반영
  //   · body.app-theme-shorts / app-theme-royal / app-theme-emerald / app-theme-light (+ app-theme-dark)
  //   · 설정 탭에서 탭하는 순간 홈·설정·탭 바·헤더·카드 색이 한 번에 바뀐다(core/styles.css 테마 레이어가 이 클래스를 읽는다)
  var APP_THEME_CLASSES = ['app-theme-shorts', 'app-theme-royal', 'app-theme-emerald', 'app-theme-light', 'app-theme-dark'];
  function applyAppTheme(th) {
    var id = th || studyTheme();
    if (!studyThemeOption(id)) id = 'shorts';
    var dark = id !== 'light';
    [document.documentElement, document.body].forEach(function (el) {
      if (!el || !el.classList) return;
      for (var i = 0; i < APP_THEME_CLASSES.length; i++) el.classList.remove(APP_THEME_CLASSES[i]);
      el.classList.add('app-theme-' + id);
      if (dark) el.classList.add('app-theme-dark');
      el.setAttribute('data-app-theme', id);
    });
  }
  // 화면에 작게 보여 주는 현재 설정 요약 (예: 남 · 1.2x · 자동) — 상세 설정은 ⚙️ 바텀시트 안에만
  function studySettingsSummary() {
    var st = S.settings || {};
    var flags = [audioDisplay(st.gender === 'male' ? 'male' : 'female').short, Number(st.rate || 1).toFixed(1) + 'x'];
    if (st.autoRead) flags.push('자동');
    if (st.autoNext) flags.push('넘김');
    return flags.join(' · ');
  }

  // ───────────────────────────────────────────────────── 출제 순서 (S.settings.orderMode · localStorage 저장)
  //  · 'random'(기본): 소분류(단원)에 들어갈 때마다 그 단원 안 문항만 Fisher-Yates 로 새로 섞어 출제.
  //                   과목 상세의 [바로 풀기 →](#/study/subject/{si})는 과목 전체 문항(단원 경계 포함)을 섞어 출제.
  //  · 'seq': 단원 안 문항을 원래 순서(1번→끝)대로 · 과목은 단원 1→2→3… 순서 그대로 출제.
  //  · 단원 순서 자체(1→2→3…)는 절대 섞지 않는다 — 단원을 완주하면 완료 화면의 [다음 단원: ○○○ →] 로 다음 소분류로.
  //  · 세션을 이어 풀기(resume)할 때는 섞지 않고 저장해 둔 순서/위치를 그대로 유지한다(진도 안 꼬임).
  function orderMode() { return (S.settings && S.settings.orderMode === 'seq') ? 'seq' : 'random'; }
  function orderModeOptions() {
    return [{ id: 'random', label: '랜덤' }, { id: 'seq', label: '순서대로' }];
  }
  function orderModeLabel(id) { return (id || orderMode()) === 'seq' ? '순서대로' : '랜덤'; }
  // orderMode 'random' 일 때만 Fisher-Yates 셔플. 이미 패스(연속 정답 목표)한 문항은 뒤 그룹으로 —
  //   미패스 문항을 앞에 섞고 패스 문항은 뒤에 섞어, 새로 들어갈 때마다 아직 안 외운 문제부터 만나게 한다.
  function orderShuffle(entries) {
    var list = (entries || []).slice();
    if (orderMode() !== 'random') return list;
    var goal = passStreakGoal();
    var front = [], back = [];
    list.forEach(function (e) {
      var c = (S.progress && S.progress.counts && S.progress.counts[e.it.id]) || 0;
      if (c >= goal) back.push(e); else front.push(e);
    });
    return shuffle(front).concat(shuffle(back));
  }
  // 이어 풀기(resume)용 — 랜덤 출제 세션의 문항 순서를 저장해 두어, 이어 풀 때 같은 순서·위치를 유지한다
  function saveOrderState(s) {
    if (!s || !s.queue || !s.queue.length) return;
    if (s.mode !== 'unit' && s.mode !== 'subject' && s.mode !== 'resume') return;
    try {
      localStorage.setItem(LS.order, JSON.stringify({
        si: s.si, ui: s.ui, mode: s.mode, order: orderMode(),
        ids: s.queue.map(function (e) { return e.it.id; }), at: Date.now(),
      }));
    } catch (e) { noteStoreFail(); }
  }
  function loadOrderState() {
    var o = loadStore(LS.order, null);
    return (o && Array.isArray(o.ids) && o.ids.length) ? o : null;
  }
  // 저장해 둔 세션 순서(ids)대로 entries 를 정렬한다 — 없는 문항은 뒤에 원래 순서대로 붙인다(유형·엑기스 필터 변경 대비)
  function applyStoredOrder(entries, si, ui) {
    var st = loadOrderState();
    if (!st || Number(st.si) !== Number(si)) return entries;
    if (st.ui != null && Number(st.ui) !== Number(ui)) return entries;
    var byId = {}, out = [], seen = {};
    entries.forEach(function (e) { byId[e.it.id] = e; });
    st.ids.forEach(function (id) {
      if (byId[id] && !seen[id]) { out.push(byId[id]); seen[id] = true; }
    });
    entries.forEach(function (e) { if (!seen[e.it.id]) out.push(e); });
    return out;
  }
  // 단원 완주 뒤 — 원래 단원 순서(1→2→3…)에서 바로 아래(다음) 단원. 현재 유형·엑기스 설정으로 풀 문항이 없는 단원은 건너뛴다.
  function nextUnitAfter(si, ui) {
    var su = S.meta && S.meta.subjects && S.meta.subjects[si];
    if (!su || !su.units) return null;
    for (var i = ui + 1; i < su.units.length; i++) {
      var u = su.units[i];
      if (!u || visibleUnitTotal(si, u) <= 0) continue;
      if (essenceOn() && S.essence && S.essence.ready) {
        var en = essenceUnitCount(si, i);
        if (en != null && en <= 0) continue;
      }
      return { si: si, ui: i, index: i, name: u.name, total: su.units.length };
    }
    return null;
  }

  // ───────────────────────────────────────────────────── 문제 유형(OX·계산·단답) 필터 + 단답형 노출 정책
  // · 실제 주관식(단답형)이 출제되는 과목(su.allowShort === true)에서만 단답형을 보여 준다.
  //   시험별 정책은 config/exams/{examId}.json 의 exam.allowShort → 빌드 메타 subjects[].allowShort 로 들어오고,
  //   값이 없으면 안전 기본값 false (주택관리사보 2차처럼 실제 주관식이 있는 회차만 true).
  // · 유형 칩 상태는 S.settings.types = { ox, calc, short } 에 저장한다(기본 모두 ON).
  var TYPE_KEYS = ['ox', 'calc', 'short'];
  var TYPE_LABEL = { ox: 'O/X', calc: '계산', short: '단답' };
  var TYPE_META_LABEL = { ox: 'OX', calc: '계산', short: '단답' };
  function subjectAllowsShort(si) {
    var su = S.meta && S.meta.subjects && S.meta.subjects[si];
    if (su && typeof su.allowShort === 'boolean') return su.allowShort;
    return false;
  }
  function typePrefs() {
    var t = (S.settings && S.settings.types) || null;
    return { ox: !t || t.ox !== false, calc: !t || t.calc !== false, short: !t || t.short !== false };
  }
  function typeOn(qt) { return typePrefs()[qt || 'ox'] !== false; }
  // 🎚️ 난이도 필터 — 설정 › 난이도 [전체(골고루) | 하 | 중 | 상] (2026-12-31 사장님 확정)
  //   · 문항 difficulty 실측값을 그대로 읽는다: easy = 하 · medium = 중 · hard = 상 (데이터 변경 0)
  //   · 기본 'all' = 전체(골고루) — 하·중·상 섞어 출제 · 하나를 고르면 일반 풀이·[🎬 강의] 풀 모두 그 난이도만 출제
  //   · 설정 창(설정 › 학습 화면 · 학습 ⚙️ 시트)의 1줄로만 고른다 — 플레이 화면에 버튼 추가 0
  var DIFF_KEYS = ['all', 'easy', 'medium', 'hard'];
  var DIFF_LABEL = { all: '전체(골고루)', easy: '하', medium: '중', hard: '상' };
  function diffKeyOf(v) { var d = String(v == null ? '' : v).trim().toLowerCase(); return (d === 'easy' || d === 'medium' || d === 'hard') ? d : ''; }
  function diffMode() { var d = S.settings && S.settings.difficulty; return DIFF_KEYS.indexOf(d) >= 0 ? d : 'all'; }
  function diffOn() { return diffMode() !== 'all'; }
  function diffVisible(it) { var m = diffMode(); return m === 'all' || diffKeyOf(it && it.difficulty) === m; }
  function diffLabel(k) { return DIFF_LABEL[k] || DIFF_LABEL.all; }
  function diffToastText(k) {
    return k === 'all' ? '난이도: 전체(골고루) — 하·중·상 골고루 섞어 출제해요.'
      : '난이도: ' + DIFF_LABEL[k] + ' — ' + DIFF_LABEL[k] + ' 난이도 문항만 출제해요.';
  }
  function diffSegHtml() {
    var cur = diffMode();
    return DIFF_KEYS.map(function (k) {
      var on = cur === k;
      var lbl = k === 'all' ? '전체(골고루)' : DIFF_LABEL[k];
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-act="set-difficulty" data-v="' + k + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + lbl + '</button>';
    }).join('');
  }
  function essenceInvalidate() {
    S.essence.byMode = { essence: { bySubject: {}, byId: {} }, master: { bySubject: {}, byId: {} } };
    S.essence.ready = false; S.essence.loading = null; S.essence.failed = false;
    try { if (LS.essence) localStorage.removeItem(LS.essence); } catch (e) {}
  }
  function setDifficultyMode(next, opts) {
    opts = opts || {};
    var k = DIFF_KEYS.indexOf(next) >= 0 ? next : 'all';
    if (diffMode() === k) return diffMode();
    if (studyLectureOnState()) studyLectureOff({ silent: true });   // 강의모드 중 변경 → 먼저 종료·설정 복원
    S.settings.difficulty = k;
    saveSettings();
    if (S.route.name === 'study') {
      stopAudio(); stopVoice(); resetExplainState();
      S.playingKind = null; S.voiceMsg = '';
      S.session = null;      // 다음 render → prepareStudy 가 새 난이도로 세션을 다시 만든다
    }
    if (essenceOn()) ensureEssenceReady();
    if (!opts.silent) toast(diffToastText(k));
    render();
    return diffMode();
  }
  // 홈 문제 유형 모드 3버튼 — 원터치 프리셋 [O/X·출퇴근] · [단답형] · [섞기]
  //   ox   = O/X만 (적는 문제 0건 · 출퇴근 귀로 풀기)
  //   short= 계산형 단답 + 주관식 단답 통합 (문제 화면 배지에서 🧮 계산형 / ✏️ 주관식으로 구분 표시)
  //   all  = 전체 유형 섞기 (기본값)
  var TYPE_MODE_PRESETS = {
    ox: { ox: true, calc: false, short: false },
    short: { ox: false, calc: true, short: true },
    all: { ox: true, calc: true, short: true },
  };
  // 지금 types 상태가 3모드 중 어디에 해당하는지 (시험에 실제 있는 유형만 따진다 — 단답 없는 시험은 계산만 켜도 '단답형')
  function examTypeMode() {
    var t = typePrefs(), av = availTypesForCounts(examCounts());
    var on = av.filter(function (k) { return t[k]; });
    if (!on.length) return '';
    if (on.length === av.length) return 'all';
    if (on.length === 1 && on[0] === 'ox') return 'ox';
    if (on.indexOf('ox') < 0) return 'short';
    return '';
  }
  function normCounts(c) {
    return { ox: Number(c && c.ox) || 0, calc: Number(c && c.calc) || 0, short: Number(c && c.short) || 0 };
  }
  function suCounts(su) {
    var c = normCounts(su && su.counts);
    if (!su || su.allowShort === false) c.short = 0; // 메타에 단답이 남아 있어도 정책상 숨김
    return c;
  }
  function unitCounts(si, u) {
    var c = normCounts(u && u.counts);
    if (!subjectAllowsShort(si)) c.short = 0;
    return c;
  }
  function availTypesForCounts(c) {
    var out = [];
    TYPE_KEYS.forEach(function (k) { if ((Number(c && c[k]) || 0) > 0) out.push(k); });
    return out;
  }
  function sumVisibleTypes(c, skipShort) {
    var t = typePrefs(), s = 0;
    TYPE_KEYS.forEach(function (k) {
      if (k === 'short' && skipShort) return;
      if (t[k] && (Number(c && c[k]) || 0) > 0) s += Number(c[k]);
    });
    return s;
  }
  function visibleSubjectTotal(su) { return sumVisibleTypes(suCounts(su)); }
  function visibleUnitTotal(si, u) { return sumVisibleTypes(unitCounts(si, u)); }
  // 현재 유형 필터로 보이는 문항 중 음성이 연결된 문항 수 — 유형별 음성 카운트(audioCounts)가 있으면 정확히 합산,
  // 없으면 표시 문항 수를 넘지 않게 보수적으로 맞춘다(문항 1,169 < 음성 1,281 같은 불일치 방지).
  function visibleAudioSubject(su) {
    if (su && su.audioCounts) {
      var a = normCounts(su.audioCounts);
      if (su.allowShort === false) a.short = 0;
      return sumVisibleTypes(a);
    }
    return Math.min(Number(su && su.withAudio) || 0, visibleSubjectTotal(su));
  }
  function visibleAudioUnit(si, u) {
    if (u && u.audioCounts) {
      var a = normCounts(u.audioCounts);
      if (!subjectAllowsShort(si)) a.short = 0;
      return sumVisibleTypes(a);
    }
    return Math.min(Number(u && u.withAudio) || 0, visibleUnitTotal(si, u));
  }
  function examCounts() {
    var c = { ox: 0, calc: 0, short: 0 };
    ((S.meta && S.meta.subjects) || []).forEach(function (su) { var sc = suCounts(su); c.ox += sc.ox; c.calc += sc.calc; c.short += sc.short; });
    return c;
  }
  function visibleTotal() { return sumVisibleTypes(examCounts()); }
  function typeCountText(c) {
    var bits = [];
    TYPE_KEYS.forEach(function (k) { if ((Number(c && c[k]) || 0) > 0) bits.push(TYPE_META_LABEL[k] + ' ' + fmt(c[k])); });
    return bits.join(' · ');
  }
  function typeHiddenIn(c) {
    var t = typePrefs();
    return TYPE_KEYS.some(function (k) { return !t[k] && (Number(c && c[k]) || 0) > 0; });
  }
  function qtVisible(qt, si) {
    return typeOn(qt) && !(qt === 'short' && !subjectAllowsShort(si));
  }
  function whereVisible(w) {
    if (!w) return false;
    if (w.length >= 3) return qtVisible(w[2], w[0]);
    return true;
  }
  function wrongVisible(w) {
    if (!w) return false;
    if (w.qt) return qtVisible(w.qt, w.si);
    return true;
  }

  // ───────────────────────────────────────────────────── 오답노트 · 망각곡선 복습 — 유형별 보기 필터 (전체 / O/X / 계산 / 단답)
  // · 홈의 학습 범위 유형 토글(S.settings.types)과 별개다 — 여기는 '보여 줄 오답·복습 문항'을 고르는 단일 선택 필터.
  //   S.settings.wrongType / S.settings.reviewType 에 저장(기본 'all') → 새로고침·탭 이동 후에도 유지.
  // · 시험이 허용하는 유형만 노출한다: availTypesForCounts(examCounts()) — allowShort=false 인 시험은 '단답' 칩이 자동으로 빠진다.
  var RV_TYPES = ['all', 'ox', 'calc', 'short'];
  var RV_LABEL = { all: '전체', ox: 'O/X', calc: '계산', short: '단답' };
  function rvNormType(k) { return RV_TYPES.indexOf(k) >= 0 ? k : 'all'; }
  function rvAvailTypes() { return availTypesForCounts(examCounts()); }
  function rvCountsTotal(c) { return (Number(c && c.ox) || 0) + (Number(c && c.calc) || 0) + (Number(c && c.short) || 0); }
  function rvClampSel(k) {
    var t = rvNormType(k);
    return (t === 'all' || rvAvailTypes().indexOf(t) >= 0) ? t : 'all';
  }
  function wrongTypeSel() { return rvClampSel(S.settings && S.settings.wrongType); }
  function reviewTypeSel() { return rvClampSel(S.settings && S.settings.reviewType); }
  // 유형별 필터 칩 한 줄 — 단일 선택(전체·O/X·계산·단답) + 건수 배지. 4개면 4등분·3개면 3등분 그리드로 균등 비율.
  function rvFilterBarHTML(kind, counts, selected) {
    var av = rvAvailTypes();
    if (!av.length) return '';
    var keys = ['all'].concat(av);
    var sel = (RV_TYPES.indexOf(selected) >= 0 && keys.indexOf(selected) >= 0) ? selected : 'all';
    var c = { ox: Number(counts && counts.ox) || 0, calc: Number(counts && counts.calc) || 0, short: Number(counts && counts.short) || 0 };
    var total = rvCountsTotal(c);
    var isWrong = kind === 'wrong';
    var title = isWrong ? '🎛️ 유형별로 보기' : '🎛️ 유형별로 복습';
    var note = isWrong
      ? (sel === 'all' ? '유형을 고르면 그 유형만 모아 보여요' : RV_LABEL[sel] + ' 오답만 모아 봐요')
      : (sel === 'all' ? '유형을 고르면 그 유형만 복습해요' : RV_LABEL[sel] + ' 문제만 복습해요');
    var act = isWrong ? 'wrong-type' : 'review-type';
    var idp = isWrong ? 'wrongType' : 'reviewType';
    var chips = keys.map(function (k) {
      var on = k === sel;
      var n = k === 'all' ? total : c[k];
      return '<button type="button" class="rv-chip' + (on ? ' on' : '') + '" id="' + idp + '_' + k + '" data-act="' + act + '" data-v="' + k + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" aria-label="' + RV_LABEL[k] + ' ' + fmt(n) + '문제' + (on ? ' 선택됨' : '') + '">' +
        '<span class="rv-label">' + RV_LABEL[k] + '</span><span class="rv-count">' + fmt(n) + '</span></button>';
    }).join('');
    return '<section class="type-filter rv-filter" id="' + (isWrong ? 'wrongTypeFilter' : 'reviewTypeFilter') + '" aria-label="' + (isWrong ? '오답 유형 필터' : '복습 유형 필터') + '">' +
      '<div class="type-filter-head"><span class="tf-title">' + title + '</span><span class="tf-note">' + esc(note) + '</span></div>' +
      '<div class="rv-chips n' + keys.length + '" role="tablist" aria-label="문제 유형 고르기">' + chips + '</div>' +
    '</section>';
  }
  // 오늘 복습 대기(dueDate <= 오늘) 문항을 유형별로 센다 — 복습 화면 필터 칩 건수
  function srsDueTypeCounts() {
    var c = { ox: 0, calc: 0, short: 0 };
    var av = rvAvailTypes();
    srsDueList(todayKST()).forEach(function (x) {
      var w = S.progress && S.progress.where ? S.progress.where[x.id] : null;
      if (!w) return;
      var qt = w[2] || 'ox';
      if (qt === 'short' && !subjectAllowsShort(w[0])) return;
      if (av.indexOf(qt) < 0) return;
      if (c[qt] != null) c[qt] += 1;
    });
    return c;
  }

  function defaultProgress() {
    return { v: 1, counts: {}, where: {}, wrong: {}, last: null, daily: {}, totalAnswered: 0, totalCorrect: 0, subj: {} };
  }
  function defaultSrs() { return {}; }
  function defaultSettings() {
    return {
      gender: 'female', rate: featInt('defaultRate', 1.0), goal: featInt('goalDefault', 20),
      voice: true, voiceUserOff: false, wake: true, autoRead: true, autoNext: true, explainReadMode: 'always', listenSi: null, listenUi: null, plan: 'free', lectureExplain: true, difficulty: 'all',
      alarmOn: false, alarmTime: '08:00', alarmLastDate: '', planCanceled: false, planStartedYMD: '', planExpiresAt: '',
      essenceMode: false,
      masterMode: true,
      studyTheme: 'shorts',
      orderMode: 'random',
      types: { ox: true, calc: true, short: true },
      wrongType: 'all', reviewType: 'all',
    };
  }
  function defaultAuth() {
    return { v: 1, mode: 'guest', email: '', provider: '', marketing: false, agreedTerms: false, agreedPrivacy: false, joinedAt: null };
  }
  function defaultTrial() { return { date: '', ids: [], done: false, score: 0 }; }
  function isMember() { return !!(S.auth && S.auth.mode === 'member'); }
  // 저장 실패(용량 초과·사생활 보호 모드 등)를 조용히 삼키지 않고 한 번만 알린다 (2026-12-26 크로스체크 P1)
  var storeFailWarned = false;
  function noteStoreFail() {
    if (storeFailWarned) return;
    storeFailWarned = true;
    try { toast('저장 공간이 부족해 학습 기록을 저장하지 못했어요. 브라우저 저장 공간을 비워 주세요.'); } catch (e) {}
  }
  function saveAuth() {
    try { localStorage.setItem(LS.auth, JSON.stringify(S.auth)); } catch (e) { noteStoreFail(); }
  }
  function saveFeedback() {
    try { localStorage.setItem(LS.feedback, JSON.stringify(S.feedback)); } catch (e) { noteStoreFail(); }
  }
  function legalCfg() { return (S.meta && S.meta.legal) || {}; }
  function lv(v) { var t = String(v == null ? '' : v).trim(); return t || '출시 전 입력 예정'; }
  function isPendingLegal(v) { return lv(v) === '출시 전 입력 예정'; }
  function loadStore(key, def) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return def;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return def;
      return o;
    } catch (e) { return def; }
  }
  function saveProgress() {
    try { localStorage.setItem(LS.progress, JSON.stringify(S.progress)); } catch (e) { noteStoreFail(); }
  }
  function saveSettings() {
    try { localStorage.setItem(LS.settings, JSON.stringify(S.settings)); } catch (e) { noteStoreFail(); }
  }
  function saveQuestions() {
    try { localStorage.setItem(LS.questions, JSON.stringify(S.questions)); } catch (e) { noteStoreFail(); }
  }
  function saveSrs() {
    try { localStorage.setItem(LS.srs, JSON.stringify(S.srs)); } catch (e) { noteStoreFail(); }
  }
  function saveMastery() {
    try { localStorage.setItem(LS.mastery, JSON.stringify(S.mastery)); } catch (e) { noteStoreFail(); }
  }

  // ───────────────────────────────────────────────────── ✏️ 나만의 OX (직접 쓰기) · 👁 문항 숨기기/복원  [MYOX-BEGIN]
  //   · 서버비 0원 — 이 기기 localStorage 전용. 기존 문제 DB·진도 키(owl_frame_*)는 1바이트도 건드리지 않는다.
  //   · owl_my_ox_v1      = 내가 쓴 O/X 문제 배열 [{ id, examId, si, subject, q, a, e, createdAt, updatedAt, tries, ok }]
  //   · owl_hidden_ids_v1 = 숨긴 문항 맵 { "<문항ID>": { id, si, ui, qt, q, subject, unit, at } }
  var MYOX_KEY = 'owl_my_ox_v1';
  var HIDDEN_KEY = 'owl_hidden_ids_v1';

  function loadMyoxStore() {
    var a = loadStore(MYOX_KEY, []);
    return Array.isArray(a) ? a.filter(function (x) { return x && x.id && x.q; }) : [];
  }
  function loadHiddenStore() {
    var o = loadStore(HIDDEN_KEY, {});
    return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
  }
  function saveMyox() { try { localStorage.setItem(MYOX_KEY, JSON.stringify(S.myox || [])); } catch (e) { noteStoreFail(); } }
  function saveHiddenStore() { try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(S.hidden || {})); } catch (e) { noteStoreFail(); } }

  function myoxExamId() { return String((S.meta && S.meta.examId) || ''); }
  function myoxExamItems() {
    var ex = myoxExamId();
    return (S.myox || []).filter(function (x) { return x && x.examId === ex; });
  }
  function myoxById(id) {
    var ex = myoxExamId();
    for (var i = 0; i < (S.myox || []).length; i++) if (S.myox[i] && S.myox[i].id === id && S.myox[i].examId === ex) return S.myox[i];
    return null;
  }
  function myoxSubjectName(si) {
    if (si == null || si === '') return '';
    var su = S.meta && S.meta.subjects && S.meta.subjects[si];
    return su ? su.name : '';
  }
  function myoxNewId() { return 'myox-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }

  function isHiddenId(id) { return !!(id && S.hidden && Object.prototype.hasOwnProperty.call(S.hidden, id)); }
  function hiddenCount() { return Object.keys(S.hidden || {}).length; }
  function hiddenCountIn(si, ui) {
    var n = 0;
    for (var id in (S.hidden || {})) {
      if (!Object.prototype.hasOwnProperty.call(S.hidden, id)) continue;
      var h = S.hidden[id] || {};
      if (Number(h.si) !== Number(si)) continue;
      if (ui != null && Number(h.ui) !== Number(ui)) continue;
      n += 1;
    }
    return n;
  }
  function hiddenAddFromEntry(it, e) {
    if (!it || !it.id) return null;
    var su = (e && e.si != null && S.meta.subjects[e.si]) ? S.meta.subjects[e.si] : null;
    var un = (su && e && e.ui != null && su.units[e.ui]) ? su.units[e.ui] : null;
    var rec = {
      id: it.id, si: e ? e.si : null, ui: e ? e.ui : null, qt: it.qt || 'ox',
      q: String(it.q || '').slice(0, 180),
      subject: su ? su.name : '', unit: un ? un.name : '',
      at: Date.now(),
    };
    S.hidden[it.id] = rec;
    saveHiddenStore();
    return rec;
  }
  function hiddenRemove(id) {
    if (!isHiddenId(id)) return false;
    delete S.hidden[id];
    saveHiddenStore();
    return true;
  }
  function hiddenClearAll() { S.hidden = {}; saveHiddenStore(); }
  function hiddenRestoreScope(si, ui) {
    var n = 0;
    for (var id in (S.hidden || {})) {
      if (!Object.prototype.hasOwnProperty.call(S.hidden, id)) continue;
      var h = S.hidden[id] || {};
      if (Number(h.si) !== Number(si)) continue;
      if (ui != null && Number(h.ui) !== Number(ui)) continue;
      delete S.hidden[id]; n += 1;
    }
    if (n) saveHiddenStore();
    return n;
  }
  // 과목 → 단원 → 소단원(개념) 선택 목록 — 단원은 meta.subjects[].units · 소단원(개념)은 ach-index 의 단원별 개념 목록
  function myoxUnitList(si) {
    var su = (si != null && si !== '' && S.meta && S.meta.subjects) ? S.meta.subjects[si] : null;
    return (su && Array.isArray(su.units)) ? su.units : [];
  }
  function myoxUnitName(si, ui) {
    if (si == null || si === '' || ui == null || ui === '') return '';
    var us = myoxUnitList(si);
    for (var i = 0; i < us.length; i++) if (Number(us[i].ui) === Number(ui)) return us[i].name || '';
    return '';
  }
  function myoxConceptList(si, ui) {
    var out = [];
    if (si == null || si === '' || ui == null || ui === '') return out;
    var idx = S.achIdx;
    var ids = (idx && idx.unitMap && idx.unitMap[String(si)] && idx.unitMap[String(si)][String(ui)]) || null;
    if (ids && ids.length) {
      for (var i = 0; i < ids.length; i++) { var c = idx.map[ids[i]]; if (c) out.push({ id: c.id, name: c.name }); }
      return out;
    }
    // ach-index 가 없으면(구버전 배포) 이미 불러온 과목 데이터에서 conceptId·conceptName 을 모아 만든다
    var pay = S.subjects && S.subjects[si];
    var u = pay && pay.units && pay.units[ui];
    if (u && u.items) {
      var seen = {};
      for (var k = 0; k < u.items.length; k++) {
        var it = u.items[k];
        if (!it || !it.conceptId || seen[it.conceptId]) continue;
        seen[it.conceptId] = 1; out.push({ id: it.conceptId, name: it.conceptName || it.concept || it.conceptId });
      }
    }
    return out;
  }
  function myoxConceptName(si, ui, cid) {
    if (!cid) return '';
    var cs = myoxConceptList(si, ui);
    for (var i = 0; i < cs.length; i++) if (String(cs[i].id) === String(cid)) return cs[i].name || '';
    return '';
  }
  function myoxPathText(x) {
    if (!x) return '';
    return [x.subject, x.unit, x.concept].filter(function (v) { return !!v; }).join(' › ');
  }
  // 시트 select 옵션 — 과목/단원/소단원 3단계 공용
  function myoxSelectOpts(list, cur, emptyLabel, valKey, labelKey) {
    var h = '<option value=""' + (cur == null || cur === '' ? ' selected' : '') + '>' + esc(emptyLabel) + '</option>';
    for (var i = 0; i < (list || []).length; i++) {
      var v = String(list[i][valKey]);
      h += '<option value="' + esc(v) + '"' + (cur != null && cur !== '' && String(cur) === v ? ' selected' : '') + '>' + esc(list[i][labelKey]) + '</option>';
    }
    return h;
  }
  // 나만의 OX 시트 — 과목이 바뀌면 단원·소단원 목록을, 단원이 바뀌면 소단원 목록을 그 자리에서 다시 채운다(입력 중인 문장 유지)
  function myoxSheetSync(id) {
    if (!S.sheet || S.sheet.kind !== 'myox-edit' || !S.sheet.data) return;
    var d = S.sheet.data;
    var qEl = document.getElementById('myoxQ'); if (qEl) d.q = qEl.value;
    var eEl = document.getElementById('myoxE'); if (eEl) d.e = eEl.value;
    var uEl = document.getElementById('myoxUnit'), cEl = document.getElementById('myoxConcept');
    if (id === 'myoxSubject') {
      var sEl = document.getElementById('myoxSubject');
      d.si = (sEl && sEl.value !== '') ? parseInt(sEl.value, 10) : null;
      d.subject = myoxSubjectName(d.si);
      d.ui = null; d.unit = ''; d.cid = ''; d.concept = '';
      if (uEl) uEl.innerHTML = myoxSelectOpts(myoxUnitList(d.si), '', '단원 선택', 'ui', 'name');
      if (cEl) cEl.innerHTML = myoxSelectOpts([], '', '소단원(개념) 선택', 'id', 'name');
    } else if (id === 'myoxUnit') {
      d.ui = (uEl && uEl.value !== '') ? parseInt(uEl.value, 10) : null;
      d.unit = myoxUnitName(d.si, d.ui);
      d.cid = ''; d.concept = '';
      if (cEl) cEl.innerHTML = myoxSelectOpts(myoxConceptList(d.si, d.ui), '', '소단원(개념) 선택', 'id', 'name');
    } else if (id === 'myoxConcept') {
      d.cid = (cEl && cEl.value) ? cEl.value : '';
      d.concept = d.cid ? myoxConceptName(d.si, d.ui, d.cid) : '';
    }
  }
  // [MYOX-END]

  // ───────────────────────────────────────────────────── 🎯 마스터 모드 (개념 단위 정복 · conceptId)
  //   · 문항에 conceptId·conceptName 이 있을 때만 동작한다(없는 과목·시험은 기존 동작 100% 그대로 — 하위 호환).
  //   · S.mastery[conceptId] = { streak: 0|1|2, status: 'learning'|'mastered', nextDueAt, wrongCount, lastQid }
  //   · 틀리거나 '모르겠어요' → streak 0 · learning · 같은 개념의 아직 안 나온 다른 기출을 2~3문항 뒤로 삽입(없으면 variant 간이 변형)
  //   · 연속 2회 정답 → mastered · nextDueAt = +7일 + "🎉 {conceptName} 마스터 완료!" (마스터 후 복습 정답이면 +30일)
  var MASTER_WIN_MS = 7 * 86400000, MASTER_REVIEW_MS = 30 * 86400000;
  function masterOn() { return !(S.settings && S.settings.masterMode === false); }
  function defaultMastery() { return {}; }
  function masteryOnItem(it) { return !!(masterOn() && it && it.conceptId); }
  function masteryRecord(cid) {
    return (S.mastery && S.mastery[cid] && typeof S.mastery[cid] === 'object') ? S.mastery[cid] : null;
  }
  function parseVariantOX(v) {
    var m = /^([\s\S]*?)\s*(?:→|->)\s*([OX])\s*$/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    var q = m[1].trim();
    return q ? { q: q, a: m[2] } : null;
  }
  function masterConceptEntries(cid) {
    var out = [];
    var sis = Object.keys(S.subjects || {});
    for (var a = 0; a < sis.length; a++) {
      var si = Number(sis[a]);
      var pay = S.subjects[sis[a]];
      if (!pay || !pay.units) continue;
      for (var ui = 0; ui < pay.units.length; ui++) {
        var items = (pay.units[ui] && pay.units[ui].items) || [];
        for (var k = 0; k < items.length; k++) {
          if (items[k] && items[k].conceptId === cid && !isHiddenId(items[k].id) && diffVisible(items[k])) out.push({ it: items[k], si: si, ui: ui });
        }
      }
    }
    return out;
  }
  // ───────────────────────────────────────────────────── 🎯 마스터 모드 2트랙 — difficulty(easy/medium/hard) 연동 · 2026-12-28
  //   · Tier 3(입문·단기·쉬운 시험) — 같은 핵심 개념을 시험 눈높이에 맞춰 '반복 회독' (난이도 승급 없음 · 기존 선택 그대로)
  //   · Tier 1·2(중·상급 시험) — 틀린 문항의 conceptId 안에서 easy → medium → hard 회전(3문항) · 아직 안 푼 난이도 우선
  //   · difficulty 필드가 없거나(레거시 앱) 유효값이 아니면 기존 선택 로직을 100% 그대로 탄다 (하위 호환)
  var MASTER_TIER3_EXAMS = {
    yoyangbohosa: 1,   // 9호 요양보호사
    unjeonmyeonheo: 1, // 10호 운전면허(1·2종 보통)
    fire2: 1,          // 11호 소방안전관리자 2급
    comhwal2: 1,       // 12호 컴퓨터활용능력 2급
    jeonggineung: 1,   // 5호 전기기능사
    jigyecha: 1,       // 16호 지게차운전기능사
    hansik: 1,         // 17호 한식조리기능사
    jeongcheo_func: 1  // 20호 프로그래밍기능사
  };
  var MASTER_DIFF_SEQ = ['easy', 'medium', 'hard'];   // 하 → 중 → 상
  function masterExamId() { return String((S.meta && S.meta.examId) || ''); }
  function masterTier3Exam() { return !!MASTER_TIER3_EXAMS[masterExamId()]; }
  function masterDiffNorm(v) {
    var d = String(v == null ? '' : v).trim().toLowerCase();
    return (d === 'easy' || d === 'medium' || d === 'hard') ? d : '';
  }
  // 틀린 난이도 다음 칸부터 회전 순서 — easy → medium → hard → easy
  function masterDiffNextOrder(d) {
    var k = MASTER_DIFF_SEQ.indexOf(d);
    if (k < 0) return null;
    return [MASTER_DIFF_SEQ[(k + 1) % 3], MASTER_DIFF_SEQ[(k + 2) % 3], MASTER_DIFF_SEQ[k]];
  }
  // 이번 세션에서 이미 푼(본) 같은 개념 문항의 난이도 집합 — '아직 안 푼 난이도 우선' 판정용
  function masterSeenDiffMap(s, cid) {
    var seen = {}, cands = masterConceptEntries(cid);
    for (var i = 0; i < cands.length; i++) {
      var it = cands[i].it;
      if (s && s.seen && s.seen[it.id]) {
        var d = masterDiffNorm(it && it.difficulty);
        if (d) seen[d] = true;
      }
    }
    return seen;
  }
  function masterFollowupQueued(s, cid) {
    if (!s) return false;
    var pm = s.pendingMaster || [];
    for (var i = 0; i < pm.length; i++) if (pm[i].entry && pm[i].entry.it && pm[i].entry.it.conceptId === cid) return true;
    for (var j = 0; j < s.queue.length; j++) if (s.queue[j]._isMasterFollowup && s.queue[j].it && s.queue[j].it.conceptId === cid) return true;
    return false;
  }
  // 같은 conceptId 의 '아직 이 세션에 나오지 않은' 다른 기출을 고른다 — 큐 뒤쪽에 있으면 그 자리로 당기고,
  // 큐에 없으면 다른 단원·과목에서 찾아 새로 넣는다. 없으면 현재 문항의 variant("… → O/X")로 간이 변형 표시.
  function scheduleMasterFollowup(s, e, cid, cname) {
    if (!s || !s.queue.length || s.mode === 'trial') return;
    if (!s.masterSkip) s.masterSkip = {};
    if (s.masterSkip[cid]) return;
    if (masterFollowupQueued(s, cid)) return;
    var off = 2 + Math.floor(Math.random() * 2);   // 2~3문항 뒤
    var i, qe;
    // 0) 🎯 2트랙 — Tier 1·2 + 문항 difficulty 가 있으면 같은 conceptId 안에서 easy → medium → hard 회전 선택
    //    · 아직 안 푼 난이도 우선 → 다음 난이도 우선 → 세션 큐 이동(총 문항 +0) 우선
    //    · Tier 3(쉬운 시험) · difficulty 없음 → 아래 기존 1~3) 로직 그대로 (반복 회독 fallback)
    var wrongDiff = masterDiffNorm(e && e.it && e.it.difficulty);
    if (wrongDiff && !masterTier3Exam()) {
      var nextOrder = masterDiffNextOrder(wrongDiff);
      var seenDiff = masterSeenDiffMap(s, cid);
      var pool = [];
      var qset0 = {};
      for (i = 1; i < s.queue.length; i++) {
        qe = s.queue[i];
        if (!qe || !qe.it) continue;
        qset0[qe.it.id] = true;
        if (qe._isMasterFollowup || qe.it.conceptId !== cid || qe.it.id === e.it.id) continue;
        if (s.seen && s.seen[qe.it.id]) continue;
        if (!qtVisible(qe.it.qt || 'ox', qe.si)) continue;
        var cdq = masterDiffNorm(qe.it.difficulty);
        if (!cdq) continue;
        pool.push({ cd: cdq, fromQueue: true, idx: i, entry: qe, ord: i });
      }
      var cands0 = masterConceptEntries(cid);
      for (var j0 = 0; j0 < cands0.length; j0++) {
        var c0 = cands0[j0];
        if (!c0.it || c0.it.id === e.it.id) continue;
        if ((s.seen && s.seen[c0.it.id]) || qset0[c0.it.id]) continue;
        if (!qtVisible(c0.it.qt || 'ox', c0.si)) continue;
        var cdc = masterDiffNorm(c0.it.difficulty);
        if (!cdc) continue;
        pool.push({ cd: cdc, fromQueue: false, entry: c0, ord: 1000000 + j0 });
      }
      if (pool.length) {
        pool.sort(function (a, b) {
          var ua = seenDiff[a.cd] ? 1 : 0, ub = seenDiff[b.cd] ? 1 : 0;      // 아직 안 푼 난이도 우선
          if (ua !== ub) return ua - ub;
          var sa = nextOrder.indexOf(a.cd), sb = nextOrder.indexOf(b.cd);     // 다음 난이도 우선
          if (sa !== sb) return sa - sb;
          if (a.fromQueue !== b.fromQueue) return a.fromQueue ? -1 : 1;       // 큐 이동 우선(세션 길이 +0)
          return a.ord - b.ord;
        });
        var pk = pool[0];
        if (pk.fromQueue) {
          s.queue.splice(pk.idx, 1);
          pk.entry._isMasterFollowup = true;
          pk.entry._followupReason = cname || cid;
          pk.entry._masterTrack = 'diff';
          var target0 = Math.min(1 + off, s.queue.length);
          s.queue.splice(target0, 0, pk.entry);
          if (!s.masterQueued) s.masterQueued = {};
          s.masterQueued[cid] = { qid: pk.entry.it.id, off: off, moved: true, diff: pk.cd, wrongDiff: wrongDiff, at: Date.now() };
        } else {
          if (!s.pendingMaster) s.pendingMaster = [];
          s.pendingMaster.push({
            entry: { it: pk.entry.it, si: pk.entry.si, ui: pk.entry.ui, _isMasterFollowup: true, _followupReason: cname || cid, _masterAdded: true, _masterTrack: 'diff' },
            off: off
          });
          if (!s.masterQueued) s.masterQueued = {};
          s.masterQueued[cid] = { qid: pk.entry.it.id, off: off, moved: false, diff: pk.cd, wrongDiff: wrongDiff, at: Date.now() };
        }
        return;
      }
    }
    // 1) 이번 세션 큐의 뒤쪽(아직 안 나온) 같은 conceptId 문항 — 2~3문항 뒤로 당긴다(중복 0 · 원래 순서에서 제거)
    for (i = 1; i < s.queue.length; i++) {
      qe = s.queue[i];
      if (!qe || !qe.it || qe._isMasterFollowup) continue;
      if (qe.it.conceptId !== cid || qe.it.id === e.it.id) continue;
      if (s.seen && s.seen[qe.it.id]) continue;
      if (!qtVisible(qe.it.qt || 'ox', qe.si)) continue;
      s.queue.splice(i, 1);
      qe._isMasterFollowup = true;
      qe._followupReason = cname || cid;
      var target = Math.min(1 + off, s.queue.length);   // 현재(queue[0]) 기준 off문항 뒤 → 다음 문제 후 index=off
      s.queue.splice(target, 0, qe);
      if (!s.masterQueued) s.masterQueued = {};
      s.masterQueued[cid] = { qid: qe.it.id, off: off, moved: true, at: Date.now() };
      return;
    }
    // 2) 큐 밖(다른 단원·과목)에 있는 아직 안 본 같은 conceptId 기출
    var cands = masterConceptEntries(cid);
    var qset = {};
    for (i = 0; i < s.queue.length; i++) qset[s.queue[i].it.id] = true;
    for (var j = 0; j < cands.length; j++) {
      var c = cands[j];
      if (c.it.id === e.it.id) continue;
      if ((s.seen && s.seen[c.it.id]) || qset[c.it.id]) continue;
      if (!qtVisible(c.it.qt || 'ox', c.si)) continue;
      if (!s.pendingMaster) s.pendingMaster = [];
      s.pendingMaster.push({ entry: { it: c.it, si: c.si, ui: c.ui, _isMasterFollowup: true, _followupReason: cname || cid, _masterAdded: true }, off: off });
      if (!s.masterQueued) s.masterQueued = {};
      s.masterQueued[cid] = { qid: c.it.id, off: off, moved: false, at: Date.now() };
      return;
    }
    // 3) 간이 변형 — 현재 문항의 variant("… → O/X")를 O/X 문항으로 표시(음성은 붙이지 않음)
    var vp = parseVariantOX(e.it.variant);
    if (vp) {
      var vit = {};
      for (var k in e.it) if (Object.prototype.hasOwnProperty.call(e.it, k)) vit[k] = e.it[k];
      vit.q = vp.q; vit.a = vp.a; vit._isVariant = true; vit._variantOf = e.it.id;
      delete vit.aud; delete vit.audId;
      if (!s.pendingMaster) s.pendingMaster = [];
      s.pendingMaster.push({ entry: { it: vit, si: e.si, ui: e.ui, _isMasterFollowup: true, _followupReason: cname || cid, _masterAdded: true }, off: off });
      if (!s.masterQueued) s.masterQueued = {};
      s.masterQueued[cid] = { qid: vit.id, off: off, moved: false, variant: true, at: Date.now() };
    }
  }
  function applyMasteryAnswer(s, e, ok, unsure) {
    var it = e.it;
    if (!masteryOnItem(it)) return;
    var cid = it.conceptId, cname = it.conceptName || '';
    var cur = masteryRecord(cid);
    var m = cur ? Object.assign({}, cur) : { streak: 0, status: 'learning', nextDueAt: 0, wrongCount: 0, lastQid: '' };
    if (!m.conceptName) m.conceptName = cname;
    var now = Date.now();
    if (!ok) {
      m.streak = 0;
      m.status = 'learning';
      m.wrongCount = (Number(m.wrongCount) || 0) + 1;
      m.lastQid = it.id;
      m.lastWrongAt = now;
      m.nextDueAt = 0;
      if (unsure) m.lastUnsureAt = now;
      S.mastery[cid] = m;
      saveMastery();
      scheduleMasterFollowup(s, e, cid, cname);
      return;
    }
    if (m.status === 'mastered') {
      m.streak = 2;
      m.nextDueAt = now + MASTER_REVIEW_MS;   // 마스터 후 복습 정답 → +30일
      m.lastQid = it.id;
      S.mastery[cid] = m;
      saveMastery();
      toast('🎉 ' + cname + ' 마스터 유지! 30일 뒤 다시 볼게요.');
      return;
    }
    m.streak = Math.min(2, (Number(m.streak) || 0) + 1);
    m.lastQid = it.id;
    if (m.streak >= 2) {
      m.status = 'mastered';
      m.nextDueAt = now + MASTER_WIN_MS;      // 첫 마스터 → +7일
      m.masteredAt = now;
      S.mastery[cid] = m;
      saveMastery();
      toast('🎉 ' + cname + ' 마스터 완료!');
    } else {
      m.status = 'learning';
      S.mastery[cid] = m;
      saveMastery();
    }
  }
  // ───────────────────────────────────────────────────── 🧠 마스터 기억 유지 복습 — 망각곡선 7일→30일 연동 (#/review)
  //   · status === 'mastered' 이고 nextDueAt(첫 마스터 +7일 · 기억 유지 정답 +30일) <= now 인 개념을 복습 큐에 자동 출제
  //   · 복습 정답 → nextDueAt = now + 30일(applyMasteryAnswer) · 오답 → status='learning' · streak=0 리셋 → 다시 집중 마스터
  function masteryDueList(nowMs) {
    var now = (nowMs == null) ? Date.now() : Number(nowMs);
    var out = [];
    var all = S.mastery || {};
    for (var cid in all) {
      var m = all[cid];
      if (!m || m.status !== 'mastered') continue;
      var due = Number(m.nextDueAt) || 0;
      if (!(due > 0) || due > now) continue;
      out.push({ cid: cid, m: m, conceptName: m.conceptName || '' });
    }
    out.sort(function (a, b) { return (Number(a.m.nextDueAt) || 0) - (Number(b.m.nextDueAt) || 0); });
    return out;
  }
  function masteryMasteredCount() {
    var n = 0, all = S.mastery || {};
    for (var cid in all) { var m = all[cid]; if (m && m.status === 'mastered') n += 1; }
    return n;
  }
  function masteryDueTypeCounts() {
    var c = { ox: 0, calc: 0, short: 0 };
    var av = rvAvailTypes();
    var srsIds = {};
    srsDueList(todayKST()).forEach(function (x) { srsIds[x.id] = true; });
    masteryDueList().forEach(function (x) {
      var lid = x.m.lastQid;
      if (lid && srsIds[lid]) return;               // 같은 문항이 SRS 복습 대기 중이면 중복 집계 안 함
      var w = (lid && S.progress && S.progress.where) ? S.progress.where[lid] : null;
      if (!w) return;
      var qt = w[2] || 'ox';
      if (qt === 'short' && !subjectAllowsShort(w[0])) return;
      if (av.indexOf(qt) < 0) return;
      if (c[qt] != null) c[qt] += 1;
    });
    return c;
  }
  // #/review 유형 필터 건수 = SRS 복습 대기 + 🧠 마스터 기억 유지 복습
  function reviewDueTypeCounts() {
    var a = srsDueTypeCounts();
    var b = masteryDueTypeCounts();
    return { ox: (a.ox || 0) + (b.ox || 0), calc: (a.calc || 0) + (b.calc || 0), short: (a.short || 0) + (b.short || 0) };
  }
  // #/review 상단(유형 필터 아래) 컴팩트 1줄 — '마스터 완료 N개 · 오늘 기억 유지 M개' (0개여도 깔끔하게 유지)
  function reviewMasterSummaryHTML() {
    var total = masteryMasteredCount();
    var due = masteryDueList().length;
    return '<div class="review-master-summary' + (total || due ? '' : ' zero') + '" id="reviewMasterSummary" role="status" aria-live="polite">' +
      '<span class="rms-ico" aria-hidden="true">🧠</span>' +
      '<span class="rms-txt" id="reviewMasterSummaryText">마스터 완료 ' + total + '개 · 오늘 기억 유지 ' + due + '개</span>' +
    '</div>';
  }
  // 대문(앱 소개 + 로그인) — 로그인·맛보기·홈 진입 기록이 없는 첫 방문 1회만 #/welcome 을 먼저 보여 준다
  function welcomeSeen() {
    try { if (localStorage.getItem(LS.welcome) === '1') return true; } catch (e) {}
    return !!(S.auth && S.auth.mode === 'member');
  }
  function markWelcomeSeen() {
    try { if (LS.welcome && localStorage.getItem(LS.welcome) !== '1') localStorage.setItem(LS.welcome, '1'); } catch (e) {}
  }

  // ───────────────────────────────────────────────────── 신규 고객 체험 모드 상단 배지 · [처음으로]
  // 아주 작은 반투명 바 하나만 둔다: 🧪 신규 고객 체험 모드 · 현재 상태 · [처음으로]
  function ensureDemoBar() {
    if (!demoMode()) return;
    var bar = document.getElementById('demoBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'demoBar';
      bar.className = 'demo-bar';
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', '신규 고객 체험 모드');
      bar.innerHTML =
        '<span class="demo-bar-tag"><span class="demo-bar-ico" aria-hidden="true">🧪</span>신규 고객 체험 모드</span>' +
        '<span class="demo-bar-state" id="demoBarState"></span>' +
        '<button type="button" class="demo-bar-reset" id="demoResetBtn" data-act="demo-reset" title="체험 상태를 처음 설치 상태로 되돌리고 대문으로 돌아가요">처음으로</button>';
      document.body.insertBefore(bar, document.body.firstChild);
      document.body.classList.add('demo-customer');
      syncDemoBarHeight();
      window.addEventListener('resize', syncDemoBarHeight);
    }
    updateDemoBar();
  }
  function syncDemoBarHeight() {
    var bar = document.getElementById('demoBar');
    if (!bar) return;
    try { document.documentElement.style.setProperty('--demo-bar-h', Math.round(bar.getBoundingClientRect().height) + 'px'); } catch (e) {}
  }
  function updateDemoBar() {
    if (!demoMode()) return;
    var st = document.getElementById('demoBarState');
    if (st) st.textContent = demoStateText();
    syncDemoBarHeight();
  }
  // [처음으로] — 체험 저장소(owl_frame_demo_*)만 지우고 첫 설치 상태(대문)로 되돌린다. 일반 진도(owl_frame_*)는 건드리지 않는다.
  function resetDemoState() {
    try {
      var rm = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(DEMO_LS_PREFIX) === 0) rm.push(k);
      }
      rm.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    } catch (e) {}
    try { sessionStorage.setItem(DEMO_SESSION_KEY, '1'); } catch (e) {}
    stopAudio(); stopVoice();
    resetExplainState();
    S.progress = defaultProgress();
    S.settings = defaultSettings();
    S.questions = [];
    S.auth = defaultAuth();
    S.feedback = [];
    S.trial = defaultTrial();
    S.srs = {};
    S.mastery = defaultMastery();
    try { if (LS.mastery) localStorage.removeItem(LS.mastery); } catch (e) {}
    S.ach = defaultAch(); S.achIdx = null;
    try { if (LS.ach) localStorage.removeItem(LS.ach); } catch (e) {}
    S.checkout = null;
    S.session = null;
    S.listen = null;
    S.sheet = null;
    var sr = document.getElementById('sheetRoot');
    if (sr) sr.innerHTML = '';
    S.authUi = { tab: 'login', agreeTerms: false, marketing: false, email: '', pw: '', err: '', errField: '', focusId: null };
    S.nav = { stack: [], internalHash: '#/welcome' };
    S.subjectsRound = ((S.meta && S.meta.rounds && S.meta.rounds[0]) || { name: '1차' }).name;
    autoReadState.key = null;
    autoReadState.blocked = false;
    ensureDemoBar();
    toast('처음 설치 상태로 되돌렸어요 — 신규 고객 체험을 다시 시작합니다.');
    if (location.hash === '#/welcome') onHashChange();
    else { S.nav.internalHash = '#/welcome'; location.hash = '#/welcome'; }
  }

  function passStreakGoal() { return Math.max(1, featInt('passStreak', 3)); }
  function passedCount() {
    var goal = passStreakGoal(), n = 0;
    for (var id in S.progress.counts) if ((S.progress.counts[id] || 0) >= goal) n++;
    return n;
  }
  function learningCount() {
    var goal = passStreakGoal(), n = 0;
    for (var id in S.progress.counts) { var c = S.progress.counts[id] || 0; if (c > 0 && c < goal) n++; }
    return n;
  }
  function wrongCount() { return Object.keys(S.progress.wrong || {}).filter(function (id) { return !isHiddenId(id); }).length; }
  function todayCount() { return S.progress.daily[todayKST()] || 0; }
  function passedInUnit(si, ui) {
    var goal = passStreakGoal(), n = 0;
    for (var id in S.progress.counts) {
      if ((S.progress.counts[id] || 0) >= goal) {
        var w = S.progress.where[id];
        if (w && w[0] === si && w[1] === ui && whereVisible(w)) n++;
      }
    }
    return n;
  }
  function passedInSubject(si) {
    var su = S.meta.subjects[si];
    if (!su) return 0;
    var n = 0;
    for (var i = 0; i < su.units.length; i++) n += passedInUnit(si, i);
    return n;
  }
  function wrongInUnit(si, ui) {
    var n = 0;
    for (var id in S.progress.wrong) {
      var w = S.progress.wrong[id];
      if (w && w.si === si && w.ui === ui) n++;
    }
    return n;
  }
  function subjectRoundOf(si) {
    var su = S.meta && S.meta.subjects[si];
    return su ? su.round : null;
  }
  // 연속 학습 스트릭 (🔥 N일) — 오늘 풀었으면 오늘부터, 아직이면 어제까지 이어진 날짜 수
  function streakDays() {
    var daily = S.progress.daily || {};
    var today = todayKST();
    var cur = daily[today] ? today : (daily[addDaysYMD(today, -1)] ? addDaysYMD(today, -1) : null);
    if (!cur) return 0;
    var n = 0, d = cur;
    while (daily[d]) { n++; d = addDaysYMD(d, -1); }
    return n;
  }
  // 취약 단원 (근거: 오답 수 + 아직 패스 못 한 학습 수) — 데이터가 없으면 null
  function weakUnit() {
    var buckets = {};
    function get(si, ui) { var k = si + ':' + ui; return buckets[k] || (buckets[k] = { si: si, ui: ui, wrong: 0, seen: 0, passed: 0 }); }
    for (var id in S.progress.counts) {
      var w = S.progress.where[id];
      if (!w || !whereVisible(w)) continue;
      var g = get(w[0], w[1]);
      g.seen += 1;
      if ((S.progress.counts[id] || 0) >= passStreakGoal()) g.passed += 1;
    }
    for (var id2 in S.progress.wrong) {
      var w2 = S.progress.wrong[id2];
      if (!w2 || !wrongVisible(w2)) continue;
      get(w2.si, w2.ui).wrong += 1;
    }
    var best = null;
    for (var k in buckets) {
      var u = buckets[k];
      var su = S.meta.subjects[u.si];
      if (!su || !su.units[u.ui]) continue;
      if (u.seen === 0 && u.wrong === 0) continue;
      u.score = u.wrong * 5 + Math.max(0, u.seen - u.passed);
      if (u.score > 0 && (!best || u.score > best.score)) best = u;
    }
    return best;
  }

  // ───────────────────────────────────────────────────── 라우터
  function mkRoute(name, params, hash) { return { name: name, params: params || {}, hash: hash }; }

  function parseHash(raw) {
    var h = String(raw || '').replace(/^#/, '');
    var parts = h.split('/').filter(Boolean);
    if (!parts.length) return mkRoute('home', {}, '#/');
    var si, ui;
    switch (parts[0]) {
      case 'welcome': return mkRoute('welcome', {}, '#/welcome');
      case 'subjects': return mkRoute('subjects', {}, '#/subjects');
      case 'subject':
        si = parseInt(parts[1], 10);
        if (!isNaN(si)) return mkRoute('subject', { si: si }, '#/subject/' + si);
        break;
      case 'wrong': return mkRoute('wrong', {}, '#/wrong');
      case 'review': return mkRoute('study', { mode: 'review' }, '#/review');
      case 'listen':
        if (parts[1] === 'weak') return mkRoute('listen', { weak: true }, '#/listen/weak');
        return mkRoute('listen', {}, '#/listen');
      case 'lecture': return mkRoute('lecture', {}, '#/lecture');
      case 'my': return mkRoute('my', {}, '#/my');
      case 'myox': {
        if (parts[1] === 'play' && parts[2]) {
          var mpid = String(parts[2] || '');
          try { mpid = decodeURIComponent(mpid); } catch (eMp) {}
          if (mpid) return mkRoute('myoxPlay', { pid: mpid }, '#/myox/play/' + encodeURIComponent(mpid));
        }
        return mkRoute('myox', {}, '#/myox');
      }
      case 'settings': return mkRoute('settings', {}, '#/settings');
      case 'plans': return mkRoute('plans', {}, '#/plans');
      case 'guide': return mkRoute('guide', {}, '#/guide');
      case 'exam-info': return mkRoute('examInfo', {}, '#/exam-info');
      case 'auth': return mkRoute('auth', {}, '#/auth');
      case 'feedback': return mkRoute('feedback', {}, '#/feedback');
      case 'legal': {
        var ltab = parts[1] || 'terms';
        if (['terms', 'privacy', 'refund', 'business'].indexOf(ltab) < 0) {
          return mkRoute('home', {}, '#/');
        }
        return mkRoute('legal', { tab: ltab }, parts[1] ? '#/legal/' + ltab : '#/legal');
      }
      case 'checkout': {
        var pid = parts[1] || null;
        return mkRoute('checkout', { planId: pid }, pid ? '#/checkout/' + pid : '#/checkout');
      }
      case 'trial': return mkRoute('study', { mode: 'trial' }, '#/trial');
      case 'study':
        if (parts[1] === 'quick') return mkRoute('study', { mode: 'quick' }, '#/study/quick');
        if (parts[1] === 'prescription') return mkRoute('study', { mode: 'prescription' }, '#/study/prescription');
        if (parts[1] === 'weak10') return mkRoute('study', { mode: 'weak10' }, '#/study/weak10');
        if (parts[1] === 'unit' && parts[2] != null && parts[3] != null) {
          si = parseInt(parts[2], 10); ui = parseInt(parts[3], 10);
          if (!isNaN(si) && !isNaN(ui)) return mkRoute('study', { mode: 'unit', si: si, ui: ui }, '#/study/unit/' + si + '/' + ui);
        }
        if (parts[1] === 'concept' && parts[2] != null && parts[3] != null) {
          // 🎯 conceptId 단독 집중 출제 — #/study/concept/{si}/{conceptId}
          si = parseInt(parts[2], 10);
          var cidRaw = String(parts[3] || '');
          try { cidRaw = decodeURIComponent(cidRaw); } catch (eCid) {}
          if (!isNaN(si) && cidRaw) return mkRoute('study', { mode: 'concept', si: si, cid: cidRaw }, '#/study/concept/' + si + '/' + encodeURIComponent(cidRaw));
        }
        if (parts[1] === 'subject' && parts[2] != null) {
          si = parseInt(parts[2], 10);
          if (!isNaN(si)) return mkRoute('study', { mode: 'subject', si: si }, '#/study/subject/' + si);
        }
        if (parts[1] === 'wrong') {
          if (parts[2] != null && parts[3] != null) {
            si = parseInt(parts[2], 10); ui = parseInt(parts[3], 10);
            if (!isNaN(si) && !isNaN(ui)) return mkRoute('study', { mode: 'wrong', si: si, ui: ui }, '#/study/wrong/' + si + '/' + ui);
          }
          return mkRoute('study', { mode: 'wrong' }, '#/study/wrong');
        }
        if (parts[1] === 'resume') return mkRoute('study', { mode: 'resume' }, '#/study/resume');
        break;
    }
    return mkRoute('home', {}, '#/');
  }

  function parentOf(route) {
    switch (route.name) {
      case 'welcome': return '#/';
      case 'subjects': return '#/';
      case 'subject': return '#/subjects';
      case 'wrong': return '#/';
      case 'listen': return '#/';
      case 'lecture': return '#/';
      case 'my': return '#/';
      case 'myox': return '#/';
      case 'myoxPlay': return '#/myox';
      case 'settings': return '#/';
      case 'plans': return '#/my';
      case 'guide': return '#/my';
      case 'examInfo': return '#/';
      case 'auth': return '#/my';
      case 'legal': return '#/my';
      case 'checkout': return '#/plans';
      case 'feedback': return '#/my';
      case 'study':
        if (route.params.mode === 'unit' || route.params.mode === 'subject' || route.params.mode === 'concept') return '#/subject/' + route.params.si;
        if (route.params.mode === 'wrong' || route.params.mode === 'weak10') return '#/wrong';
        if (route.params.mode === 'trial') return '#/';
        return '#/';
      default: return '#/';
    }
  }

  function navigate(hashStr, opts) {
    opts = opts || {};
    var target = parseHash(hashStr);
    if (target.hash === S.route.hash) return;
    if (opts.push !== false) S.nav.stack.push(S.route.hash);
    S.nav.internalHash = target.hash;
    if (location.hash === target.hash) onHashChange();
    else location.hash = target.hash;
  }

  // 전단계(←): 앱 내부 히스토리 스택 → 없으면 논리적 상위 페이지 fallback
  function goBack() {
    var cur = S.route.hash;
    var target = null;
    while (S.nav.stack.length) {
      var t = S.nav.stack.pop();
      if (t && t !== cur) { target = t; break; }
    }
    if (!target) target = parentOf(S.route);
    if (!target || target === cur) target = '#/';
    var parsed = parseHash(target);
    S.nav.internalHash = parsed.hash;
    if (location.hash === parsed.hash) onHashChange();
    else location.hash = parsed.hash;
  }

  function onHashChange() {
    var parsed = parseHash(location.hash || '#/');
    if (location.hash !== parsed.hash) {
      try { history.replaceState(null, '', parsed.hash); } catch (e) {}
    }
    if (S.nav.internalHash && S.nav.internalHash === parsed.hash) {
      S.nav.internalHash = null;
    } else {
      if (S.nav.stack.length && S.nav.stack[S.nav.stack.length - 1] === parsed.hash) S.nav.stack.pop();
      S.nav.internalHash = null;
    }
    var prevRouteName = (S.route && S.route.name) || '';
    var prevRouteHash = (S.route && S.route.hash) || '';
    S.route = parsed;
    if (studyLectureOnState() && parsed.hash !== prevRouteHash) studyLectureOff({ silent: true });   // 다른 화면·다른 범위로 이동 → 강의모드 종료·설정 복원
    autoReadState.key = null;
    autoReadState.blocked = false;
    if (parsed.name !== 'welcome') markWelcomeSeen();
    if (parsed.name !== 'study') S.session = null;
    if (parsed.name !== 'myoxPlay') S.myoxPlay = null;
    if (parsed.name === 'subject') {
      var r = subjectRoundOf(parsed.params.si);
      if (r) S.subjectsRound = r;
    }
    if (S.listen) S.listen.token += 1;
    listenAutoStart = (parsed.name === 'listen');
    if (prevRouteName === 'lecture' && parsed.name !== 'lecture') lectureLeave();
    resetExplainState();
    stopAudio();
    stopVoice();
    S.playingKind = null;
    S.voiceMsg = '';
    if (S.sheet) { S.sheet = null; renderSheet(); }
    S.studySheetOpen = false;
    S.subjectSheetOpen = false;
    window.scrollTo(0, 0);
    render();
  }

  // ───────────────────────────────────────────────────── 데이터 로딩
  function ensureSubject(si) {
    if (S.subjects[si]) return Promise.resolve(S.subjects[si]);
    if (S.subjectPromise[si]) return S.subjectPromise[si];
    S.subjectPromise[si] = fetch('data/questions/s' + si + '.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('과목 데이터를 불러오지 못했어요 (' + r.status + ')');
        return r.json();
      })
      .then(function (j) {
        // 단답형 노출 정책(allowShort=false) — 메모리에서만 단답형을 빼서 학습 큐·엑기스·자투리·맛보기에서 빠지게 한다. 원본 데이터 파일은 그대로.
        if (!subjectAllowsShort(si) && j && Array.isArray(j.units)) {
          j.units.forEach(function (u) {
            if (u && Array.isArray(u.items)) u.items = u.items.filter(function (it) { return it && it.qt !== 'short'; });
          });
        }
        S.subjects[si] = j; try { buildSubjectEssence(si, j); refreshEssenceDom(); refreshDiffDom(); } catch (e) {} return j;
      })
      .catch(function (err) { delete S.subjectPromise[si]; throw err; });
    return S.subjectPromise[si];
  }

  function unitEntries(pay, si, ui) {
    var out = [];
    var u = pay.units[ui];
    if (!u) return out;
    // 👁 숨긴 문항은 학습 큐에서 자동 제외 (원본 데이터는 그대로)
    u.items.forEach(function (it) { if (qtVisible(it.qt || 'ox', si) && !isHiddenId(it.id) && diffVisible(it)) out.push({ it: it, si: si, ui: ui }); });
    return out;
  }
  function subjectEntries(pay, si) {
    var out = [];
    pay.units.forEach(function (u, ui) {
      u.items.forEach(function (it) { if (qtVisible(it.qt || 'ox', si) && !isHiddenId(it.id) && diffVisible(it)) out.push({ it: it, si: si, ui: ui }); });
    });
    return out;
  }
  function itemIndexInUnit(pay, ui, id) {
    var u = pay.units[ui];
    if (!u) return 0;
    for (var i = 0; i < u.items.length; i++) if (u.items[i].id === id) return i;
    return 0;
  }

  // ───────────────────────────────────────────────────── 🔥 엑기스 핵심 (사장님 확정 기준 2026-12-25 · ESSENCE-RULES.md)
  // ① 개정사항·최신 법령 문항 최우선 포함 ② 최근 빈출 기출 우선(최근 연도 가중 · 오래된 단발 기출 감점)
  // ③ 전 단원 범위 커버 100% ④ 3단 해설 깊이·비교 해설·이웃 개념 판 가점 ⑤ 별점(기출 빈도) 기본
  // · 문항 데이터 파일(내용·음성·ID)은 건드리지 않고 클라이언트에서만 고른다.
  // · 단원마다 상위 30%(올림) 안에서 — 개정·신설 문항(최근 개정 문구/메타)은 전부 우선 포함하고,
  //   나머지는 ★★★ 이상 후보를 점수(별점 → 최근성 → 해설 깊이) 순으로 뽑는다.
  // · 후보가 최소 커버(3문항, 작은 단원은 단원 크기만큼)보다 적거나 0개면
  //   그 단원에서 점수 순으로 보강해 모든 단원이 최소 1~3문항은 반드시 포함되게 한다(커버리지 100%).
  var ESSENCE_DEFAULTS = { ratio: 0.30, minStars: 3, minCover: 3, version: 4 };
  var ESSENCE_CURRENT_YEAR = 2026; // 최근성 가중 기준 연도(최신 회차 2026)

  // ── 🎯 3단 학습 모드 (2026-12-30 사장님 확정) ────────────────────────────────
  //   all     = 전체 100% (기존 그대로)
  //   essence = 🔥 엑기스 — 개념방(conceptId)당 최상 1문항: 기출 우선 → 난이도 hard(상) → medium(중) → easy(하),
  //             같은 난이도 안에서는 ★★★ → 기출 회차 수 → 최신 회차(yr) → 명품해설(expLevel) → 완결 문장 · Q-length 적절
  //   master  = 🎓 마스터 — 개념방당 기출 우선 · hard·medium·easy 각 난이도 최상 대표 1문항씩(최대 3문항):
  //             각 난이도 안에서는 ★★★ → 기출 회차 수 → 최신 회차(yr) → 명품해설 → 음성 보유(aud) → 완결 문장 · Q-length 적절
  //   · 기출이 아예 0개인 보충 전용 방은 자체 창작 보충(reserve_2nd_team)에서 최상 1문항 선정.
  //   · 단순 랜덤 금지 — 모든 순위는 결정적이며 완전 동점이면 데이터 원래 순서를 지킨다.
  //   · 기존 저장값(settings.essenceMode 불리언)과 100% 호환: studyMode 가 없으면 essenceMode 로 판정한다.
  var STUDY_MODES = { all: 1, essence: 1, master: 1 };
  var STUDY_DIFF_ORDER = ['hard', 'medium', 'easy'];
  function studyMode() {
    var sm = S.settings && S.settings.studyMode;
    if (sm && STUDY_MODES[sm]) return sm;
    return (S.settings && S.settings.essenceMode) ? 'essence' : 'all';
  }
  function essenceModeKey() { return studyMode() === 'master' ? 'master' : 'essence'; }
  function studyModeTag() { return studyMode() === 'master' ? '🎓 마스터' : '🔥 엑기스'; }
  function studyModeTagShort() { return studyMode() === 'master' ? '마스터' : '엑기스'; }
  function essenceOn() { return studyMode() !== 'all'; }   // 압축 모드(엑기스 · 마스터) 켜짐
  function essenceRatio() { var v = Number(feats().essenceRatio); return (isFinite(v) && v > 0 && v <= 1) ? v : ESSENCE_DEFAULTS.ratio; }
  function essenceMinStars() { var v = Number(feats().essenceMinStars); return (isFinite(v) && v >= 1) ? Math.floor(v) : ESSENCE_DEFAULTS.minStars; }
  function essenceMinCover() { var v = Number(feats().essenceMinCover); return (isFinite(v) && v >= 1) ? Math.floor(v) : ESSENCE_DEFAULTS.minCover; }
  function essenceStarCount(it) { var m = String((it && it.stars) || '').match(/★/g); return m ? m.length : 0; }
  function essenceFreqN(it) { var x = examMetaOf(it); return (x && isFinite(Number(x.n))) ? Number(x.n) : 0; }
  // 출제 연도 배열 — freq(확정: 괄호 안 연도) 우선, 없으면 yr("2015·2019·2021") 파싱
  function essenceYears(it) {
    var x = examMetaOf(it), out = [], i, n;
    if (x && x.years && x.years.length) {
      for (i = 0; i < x.years.length; i++) { n = parseInt(x.years[i], 10); if (isFinite(n)) out.push(n); }
    }
    if (!out.length && it && it.yr && it.yr !== '미확인') {
      var m = String(it.yr).match(/(?:19|20)\d{2}/g) || [];
      for (i = 0; i < m.length; i++) { n = parseInt(m[i], 10); if (isFinite(n)) out.push(n); }
    }
    return out;
  }
  function essenceLatestYear(it) {
    if (it && typeof it._essY === 'number') return it._essY;
    var ys = essenceYears(it), y = 0;
    for (var i = 0; i < ys.length; i++) if (ys[i] > y) y = ys[i];
    if (it) it._essY = y;
    return y;
  }
  function essenceRecentYear(it) { return essenceLatestYear(it); }
  // 개정·신설 문항 판별 — 최근(2023~2027) 법령·기준 개정 문구가 문항·해설·메타에 있거나,
  //   q·concept·variant·trapType·e[0](근거)에 개정/신설이 직접 언급된 문항 (법률 용어 '점유개정'은 제외)
  function essenceRevHit(txt, meta) {
    var s = String(txt || '').replace(/점유개정/g, '');
    if (!s) return false;
    if (/(20(2[3-7])[^\n]{0,24}?(개정|신설))|((개정|신설)[^\n]{0,24}?20(2[3-7]))/.test(s)) return true;
    return !!(meta && /(개정|신설)/.test(s));
  }
  function essenceRevised(it) {
    if (!it) return false;
    if (it._essR !== undefined) return it._essR;
    var hit = essenceRevHit(it.q, true) || essenceRevHit(it.concept, true) || essenceRevHit(it.variant, true)
      || essenceRevHit(it.trapType, true) || essenceRevHit(it.src, false);
    if (!hit && Array.isArray(it.e)) {
      for (var i = 0; i < it.e.length && !hit; i++) hit = essenceRevHit(it.e[i], i === 0);
    }
    it._essR = hit;
    return hit;
  }
  // 최근성 가중 점수 — 최신 출제 연도가 가까울수록 가점, 오래전 단발 기출은 감점
  function essenceRecency(it) {
    if (it && typeof it._essRec === 'number') return it._essRec;
    var latest = essenceLatestYear(it), n = essenceFreqN(it), score = 0;
    if (latest > 0) {
      var age = ESSENCE_CURRENT_YEAR - latest;
      if (age <= 0) score += 160;
      else if (age === 1) score += 145;
      else if (age === 2) score += 125;
      else if (age === 3) score += 105;
      else if (age === 4) score += 85;
      else if (age <= 7) score += 50;
      else if (age <= 10) score += 20;
      else score -= 30;
    }
    if (n >= 2) score += Math.min(4, n - 1) * 18;                     // 여러 회차 반복 출제 가중
    if (n === 1 && latest > 0 && latest <= 2015) score -= 90;          // 오래전 단발 기출 감점
    if (it) it._essRec = score;
    return score;
  }
  // 해설 깊이 점수 — 3단 해설(e) 총 길이 + 3단 구조 + 비교 해설 카드 + 함정어 + 핵심 개념·변형 예시 행 + 주위(이웃) 개념 판 + 계산 단계
  function essenceDepth(it) {
    if (it && typeof it._essD === 'number') return it._essD;
    var e = (it && Array.isArray(it.e)) ? it.e : [];
    var len = 0;
    for (var i = 0; i < e.length; i++) len += String(e[i] == null ? '' : e[i]).length;
    var p = explainParts(it || {});
    var d = Math.min(600, len);                                     // 3단 해설 총 길이
    d += e.length * 30;                                             // 3단 구조 보너스
    if (p.compare) d += 90;                                         // A vs B 비교 해설 카드
    d += (p.trapWords ? p.trapWords.length : 0) * 25;               // 함정어 보충
    if (p.e1rows && p.e1rows.length) d += 40 + p.e1rows.length * 15; // 핵심 개념 · 변형 예시 · 근거 행
    if (it && it.concept) d += 30 + Math.min(40, String(it.concept).length);
    if (it && it.variant) d += 20;                                  // 변형 예시
    if (neighborFor(it)) d += 150;                                  // 주위(이웃) 개념 판
    if (it && it.qt === 'calc' && it.steps && it.steps.length) d += 30 + Math.min(60, it.steps.join(' ').length);
    if (it && it.qt === 'short' && it.acc && it.acc.length) d += Math.min(30, it.acc.join(' ').length);
    if (it && it.src) d += 5;
    if (it) it._essD = d;
    return d;
  }
  // 엑기스 점수 — 별점(기본) + 개정 가점 + 최근성 가중 + 3단 해설 깊이(최대 180)
  function essenceScore(it) {
    if (it && typeof it._essScore === 'number') return it._essScore;
    var s = essenceStarCount(it) * 1000;
    if (essenceRevised(it)) s += 450;                                // 개정·신설 문항 가점
    s += essenceRecency(it);                                         // 최근 빈출 가중 · 오래된 단발 감점
    s += Math.min(180, essenceDepth(it) / 6);                        // 해설 깊이(비교 해설 · 이웃 개념 판 포함)
    if (it && it.sl === '기출') s += 10;
    if (it) it._essScore = s;
    return s;
  }
  function essenceCmp(a, b) {
    var sa = essenceScore(a.it), sb = essenceScore(b.it);
    if (sa !== sb) return sb - sa;                                  // ① 종합 점수(별점 → 개정 → 최근성 → 해설 깊이)
    var da = essenceDepth(a.it), db = essenceDepth(b.it);
    if (da !== db) return db - da;                                  // ② 해설 깊은 순
    var fa = essenceFreqN(a.it), fb = essenceFreqN(b.it);
    if (fa !== fb) return fb - fa;                                  // ③ 기출 횟수 많은 순
    var ya = essenceLatestYear(a.it), yb = essenceLatestYear(b.it);
    if (ya !== yb) return yb - ya;                                  // ④ 최근 출제 우선
    return a.i - b.i;                                               // ⑤ 원래 순서(결정적)
  }
  // ── 🎯 3단 학습 모드 선정 (2026-12-30 사장님 확정) ─────────────────────────────
  //   · 난이도 서열: hard(상) > medium(중) > easy(하)
  //   · 문항 비교 순위(앞이 우선 · 높을수록 좋음) — 기출 우선이 최우선 1차 키:
  //       엑기스: 기출(isGichul) → 난이도(hard→medium→easy) → ★개수 → 기출 회차 수 → 최신 출제연도(yr) → 최신 회차번호 → 명품해설 → 완결 문장 → Q-length 적절
  //       마스터: 기출(isGichul) → (상·중·하 각 난이도별) → ★개수 → 기출 회차 수 → 최신 출제연도(yr) → 최신 회차번호 → 명품해설 → 음성 보유(aud) → 완결 문장 → Q-length 적절
  //   · 기출 = role === 'gichul_main' 또는 reserve_2nd_team 이 아닌 문항(1) · 자체 창작 보충 reserve_2nd_team = 0
  //   · 기출이 아예 0개인 보충 전용 방(c06.t01 등)은 자동으로 자체 창작 보충에서 최상 1문항 선정.
  //   · 완전 동점이면 데이터 원래 순서를 지킨다(결정적 · 랜덤 금지).
  function pickStarN(it) {
    var m = String((it && it.stars) || '').match(/★/g);
    if (m) return m.length;
    var s = Number(it && it.star);
    return isFinite(s) ? s : 0;
  }
  function pickRoundN(it) {
    var x = examMetaOf(it);
    var n = (x && isFinite(Number(x.n))) ? Number(x.n) : 0;
    if (!n && it && isFinite(Number(it.conceptRoundCount))) n = Number(it.conceptRoundCount);
    return n;
  }
  // 문항 자체의 출제연도(최신 회차) — freq 는 개념방 공통 회차 목록이라 쓰지 않고 문항 yr·roundName 에서 읽는다
  function pickLatestYear(it) {
    if (!it) return 0;
    var m = String(it.yr == null ? '' : it.yr).match(/(?:19|20)\d{2}/);
    if (m) return parseInt(m[0], 10);
    var m2 = String(it.roundName || '').match(/(?:19|20)\d{2}/);
    return m2 ? parseInt(m2[0], 10) : 0;
  }
  function pickRoundNo(it) {
    if (!it) return 0;
    var r = Number(it.round);
    if (isFinite(r) && r > 0) return r;
    var m = String(it.roundName || '').match(/제\s*(\d+)\s*차/);
    return m ? parseInt(m[1], 10) : 0;
  }
  function pickPremium(it) { return /명품/.test(String((it && it.expLevel) || '')) ? 1 : 0; }
  function pickHasAudio(it) { return (it && it.aud) ? 1 : 0; }
  // 완결 문장 — 발문·선지 잔재(?, ①②…) 없이 문장 종결 어미/마침표로 끝나는 1:1 OX 평서문인가
  function pickComplete(it) {
    var q = String((it && it.q) || '').trim();
    if (q.length < 8) return 0;
    if (/[?？]/.test(q) || /[①②③④⑤]/.test(q)) return 0;
    if (/[…·,]\s*(\([^)]*\))?$/.test(q)) return 0;
    if (!/(다|요|함|음|됨|임|이다|한다|아니다|[.)])\s*(\([^)]*\))?$/.test(q)) return 0;
    return 1;
  }
  // Q-length 적절 — 한 화면에 또렷하게 들어오는 12~140자를 최상, 141~200자 보통, 200자 초과·12자 미만 감점
  function pickLenFit(it) {
    var n = String((it && it.q) || '').length;
    if (n < 12) return 0;
    if (n <= 140) return 2;
    if (n <= 200) return 1;
    return 0;
  }
  // 기출 OX 중심 — role === 'gichul_main' 또는 reserve_2nd_team 이 아닌 기출 문항 = 1, 자체 창작 보충(reserve_2nd_team) = 0
  function pickIsGichul(it) { return (it && it.role === 'reserve_2nd_team') ? 0 : 1; }
  function pickRankVec(it, forMaster) {
    return [pickIsGichul(it), pickStarN(it), pickRoundN(it), pickLatestYear(it), pickRoundNo(it), pickPremium(it),
      forMaster ? pickHasAudio(it) : 0, pickComplete(it), pickLenFit(it)];
  }
  // a 가 b 보다 나은가 — true/false, 완전 동점이면 null(원래 순서 유지)
  function pickBetterThan(a, b, forMaster) {
    var ra = pickRankVec(a, forMaster), rb = pickRankVec(b, forMaster);
    for (var k = 0; k < ra.length; k++) if (ra[k] !== rb[k]) return ra[k] > rb[k];
    return null;
  }
  function pickBestInDiff(room, diff, forMaster) {
    var best = null;
    for (var i = 0; i < room.length; i++) {
      var it = room[i].it;
      if (!it || String(it.difficulty || '').toLowerCase() !== diff) continue;
      if (best == null) { best = room[i]; continue; }
      if (pickBetterThan(it, best.it, forMaster) === true) best = room[i];
    }
    return best;
  }
  function pickBestOverall(room, forMaster) {
    var best = null;
    for (var i = 0; i < room.length; i++) {
      var it = room[i].it;
      if (!it) continue;
      if (best == null) { best = room[i]; continue; }
      if (pickBetterThan(it, best.it, forMaster) === true) best = room[i];
    }
    return best;
  }
  // 방 안 기출(gichul_main) 문항만 — 기출이 0개인 보충 전용 방이면 빈 배열
  function pickGichulOnly(room) {
    var out = [];
    for (var i = 0; i < room.length; i++) { if (room[i].it && pickIsGichul(room[i].it)) out.push(room[i]); }
    return out;
  }
  // 🔥 엑기스 — 개념방당 딱 1문항: 기출 우선 → 방에 있는 가장 높은 난이도(hard → medium → easy) 안에서 최상 1문항
  function pickRoomEssence(room) {
    if (!room || !room.length) return [];
    var g = pickGichulOnly(room);
    var cand = g.length ? g : room;                  // 기출이 아예 0개인 보충 전용 방만 자체 창작 보충에서 선정
    for (var d = 0; d < STUDY_DIFF_ORDER.length; d++) {
      var p = pickBestInDiff(cand, STUDY_DIFF_ORDER[d], false);
      if (p) return [p];
    }
    var fb = pickBestOverall(cand, false);           // 난이도 값이 없는 레거시 문항만 있는 방
    return fb ? [fb] : [];
  }
  // 🎓 마스터 — 기출 우선 · 개념방당 hard·medium·easy 각 난이도 최상 대표 1문항씩(있는 난이도만 · 최대 3문항)
  //   · 기출이 아예 0개인 보충 전용 방은 자체 창작 보충에서 최상 1문항
  function pickRoomMaster(room) {
    if (!room || !room.length) return [];
    var g = pickGichulOnly(room);
    if (!g.length) { var fb0 = pickBestOverall(room, true); return fb0 ? [fb0] : []; }
    var out = [];
    for (var d = 0; d < STUDY_DIFF_ORDER.length; d++) {
      var p = pickBestInDiff(g, STUDY_DIFF_ORDER[d], true);
      if (p) out.push(p);
    }
    if (!out.length) { var fb = pickBestOverall(g, true); if (fb) out.push(fb); }
    return out;
  }
  function essenceRoomKey(it, ui, idx) { return (it && it.conceptId) ? String(it.conceptId) : ('__room_' + ui + '_' + idx); }
  // 과목 하나 — 개념방(conceptId)마다 엑기스(1문항) · 마스터(최대 3문항)를 한 번에 선정해 두 모드 세트를 모두 저장한다.
  function buildSubjectEssence(si, pay) {
    if (!pay || !pay.units) return null;
    var rooms = {}, roomIds = [], roomDiff = {};
    pay.units.forEach(function (u, ui) {
      (u.items || []).forEach(function (it, idx) {
        // 🎚️ 난이도 필터와 무관하게 전체 문항 기준으로 엑기스·마스터를 고른다(선정 세트 고정) — 난이도는 화면 숫자·출제 때 필터만 건다 (2026-12-31)
        if (!it) return;
        var cid = essenceRoomKey(it, ui, idx);
        if (!rooms[cid]) { rooms[cid] = []; roomIds.push(cid); }
        var dkc = String(it.difficulty || '').toLowerCase();
        if (dkc === 'easy' || dkc === 'medium' || dkc === 'hard') roomDiff[cid] = true;
        rooms[cid].push({ it: it, ui: ui, i: idx });
      });
    });
    var sel = { essence: {}, master: {} };     // mode → { 문항 id: 단원 ui }
    roomIds.forEach(function (cid) {
      var room = rooms[cid];
      pickRoomEssence(room).forEach(function (x) { sel.essence[x.it.id] = x.ui; });
      pickRoomMaster(room).forEach(function (x) { sel.master[x.it.id] = x.ui; });
    });
    var diffRooms = 0;
    roomIds.forEach(function (cid) { if (roomDiff[cid]) diffRooms += 1; });
    if (!S.essence.byMode) S.essence.byMode = { essence: { bySubject: {}, byId: {} }, master: { bySubject: {}, byId: {} } };
    ['essence', 'master'].forEach(function (mk) {
      var picked = sel[mk];
      var byId = {}, units = {}, total = 0, all = 0, ox = 0, calc = 0, short = 0;
      pay.units.forEach(function (u, ui) {
        var items = u.items || [];
        var um = { total: 0, all: items.length, ox: 0, calc: 0, short: 0, dx: {} };
        items.forEach(function (it) {
          if (!it || picked[it.id] !== ui) return;
          byId[it.id] = 1;
          um.total += 1;
          var tk = it.qt === 'calc' ? 'calc' : it.qt === 'short' ? 'short' : 'ox';
          um[tk] += 1;
          var dk = essDiffKey(it);
          if (dk) { var xd = um.dx[dk] || (um.dx[dk] = { ox: 0, calc: 0, short: 0 }); xd[tk] += 1; }
        });
        units[ui] = um;
        total += um.total; all += um.all; ox += um.ox; calc += um.calc; short += um.short;
      });
      var bm = S.essence.byMode[mk];
      if (!bm) { bm = S.essence.byMode[mk] = { bySubject: {}, byId: {} }; }
      var sdx = {};
      Object.keys(units).forEach(function (uk) {
        var ux = units[uk].dx || {};
        Object.keys(ux).forEach(function (dk) {
          var sd = sdx[dk] || (sdx[dk] = { ox: 0, calc: 0, short: 0 });
          sd.ox += ux[dk].ox; sd.calc += ux[dk].calc; sd.short += ux[dk].short;
        });
      });
      bm.bySubject[si] = { total: total, all: all, ox: ox, calc: calc, short: short, units: units, dx: sdx, diffRooms: diffRooms };
      bm.byId[si] = byId;
    });
    return S.essence.byMode.essence.bySubject[si];
  }
  function essenceSignature() {
    var meta = S.meta || {};
    var sig = ['v' + ESSENCE_DEFAULTS.version + 'm4', String(essenceRatio()), String(essenceMinStars()), String(essenceMinCover()), meta.examId || '', String(meta.total || 0)];
    (meta.subjects || []).forEach(function (su) {
      sig.push(su.si + ':' + (su.total || 0) + (su.allowShort ? 'S' : '-') + '[' + (su.units || []).map(function (u) { return u.total || 0; }).join(',') + ']');
    });
    return sig.join('|');
  }
  function loadEssenceCache() {
    try {
      if (!LS.essence) return false;
      var raw = localStorage.getItem(LS.essence);
      if (!raw) return false;
      var c = JSON.parse(raw);
      if (!c || c.sig !== essenceSignature() || !c.modes || !c.modes.essence || !c.modes.master) return false;
      S.essence.byMode = c.modes;
      finalizeEssenceSummary();
      return true;
    } catch (e) { return false; }
  }
  function saveEssenceCache() {
    try {
      if (!LS.essence || !S.essence.ready) return;
      localStorage.setItem(LS.essence, JSON.stringify({ sig: essenceSignature(), modes: S.essence.byMode }));
    } catch (e) { noteStoreFail(); }
  }
  function finalizeEssenceSummary() {
    ['essence', 'master'].forEach(function (mk) {
      var bm = S.essence.byMode[mk];
      if (!bm) return;
      var total = 0, covered = 0, unitsN = 0, minPer = null, diffRooms = 0;
      (S.meta.subjects || []).forEach(function (su) {
        var bs = bm.bySubject[su.si];
        if (!bs) return;
        total += bs.total;
        diffRooms += Number(bs.diffRooms) || 0;
        (su.units || []).forEach(function (u) {
          var um = bs.units && bs.units[u.ui];
          var cnt = um ? (Number(um.total) || 0) : 0;
          unitsN += 1;
          if (cnt >= 1) covered += 1;
          minPer = (minPer == null) ? cnt : Math.min(minPer, cnt);
        });
      });
      bm.total = total;
      bm.unitsTotal = unitsN;
      bm.unitsCovered = covered;
      bm.minPerUnit = (minPer == null) ? 0 : minPer;
      bm.diffRooms = diffRooms;
    });
    // 기존 필드 호환 — 현재 모드(엑기스/마스터)를 S.essence 최상위에도 비춘다
    var act = S.essence.byMode[essenceModeKey()];
    if (act) {
      S.essence.total = act.total || 0;
      S.essence.unitsTotal = act.unitsTotal || 0;
      S.essence.unitsCovered = act.unitsCovered || 0;
      S.essence.minPerUnit = act.minPerUnit != null ? act.minPerUnit : 0;
    }
    S.essence.ready = true;
  }
  function ensureEssenceReady() {
    if (S.essence.ready) return Promise.resolve(S.essence);
    if (S.essence.loading) return S.essence.loading;
    var sis = ((S.meta && S.meta.subjects) || []).filter(function (su) { return su.total > 0; }).map(function (su) { return su.si; });
    if (!sis.length) {
      S.essence.total = 0; S.essence.ready = true; S.essence.unitsTotal = 0; S.essence.unitsCovered = 0; S.essence.minPerUnit = 0;
      return Promise.resolve(S.essence);
    }
    S.essence.loading = Promise.all(sis.map(function (si) { return ensureSubject(si); })).then(function () {
      sis.forEach(function (si) {
        if (!S.subjects[si]) return;
        var bm = S.essence.byMode;
        if (!bm || !bm.essence.bySubject[si] || !bm.master.bySubject[si]) buildSubjectEssence(si, S.subjects[si]);
      });
      finalizeEssenceSummary();
      S.essence.loading = null;
      saveEssenceCache();
      refreshEssenceDom();
      return S.essence;
    }).catch(function () {
      S.essence.loading = null;
      S.essence.failed = true;
      return S.essence;
    });
    return S.essence.loading;
  }
  // 유형 필터(OX·계산·단답) 반영 — 선정은 그대로 두고, 화면에 세는 문항 수만 현재 켜 둔 유형으로 센다.
  function essenceCountsVisibleAll(b) {
    if (!b) return 0;
    var t = typePrefs();
    return (t.ox ? (Number(b.ox) || 0) : 0) + (t.calc ? (Number(b.calc) || 0) : 0) + (t.short ? (Number(b.short) || 0) : 0);
  }
  // 🎚️ 난이도 필터 반영 — 엑기스 선정 세트는 그대로, 지금 고른 난이도에 해당하는 문항만 센다 (2026-12-31)
  function essenceCountsVisible(b) {
    if (!b) return 0;
    var dm = diffMode();
    if (dm === 'all') return essenceCountsVisibleAll(b);
    return essenceCountsVisibleAll((b.dx && b.dx[dm]) ? b.dx[dm] : { ox: 0, calc: 0, short: 0 });
  }
  function essenceModeBucket(mk) {
    return (S.essence && S.essence.byMode && S.essence.byMode[mk]) || null;
  }
  function essenceSubjectCount(si) {
    var bm = essenceModeBucket(essenceModeKey());
    if (!bm || !bm.bySubject) return null;
    var b = bm.bySubject[si];
    return b ? essenceCountsVisible(b) : null;
  }
  function essenceVisibleTotal() {
    if (!S.essence || !S.essence.ready) return null;
    var bm = essenceModeBucket(essenceModeKey());
    if (!bm || !bm.bySubject) return null;
    var n = 0;
    ((S.meta && S.meta.subjects) || []).forEach(function (su) { var b = bm.bySubject[su.si]; if (b) n += essenceCountsVisible(b); });
    return n;
  }
  function essenceModeTotal(mk) {
    if (!S.essence || !S.essence.ready) return null;
    var bm = essenceModeBucket(mk);
    if (!bm || !bm.bySubject) return null;
    var n = 0;
    ((S.meta && S.meta.subjects) || []).forEach(function (su) { var b = bm.bySubject[su.si]; if (b) n += essenceCountsVisible(b); });
    return n;
  }
  function essenceUnitInfo(si, ui) {
    var bm = essenceModeBucket(essenceModeKey());
    var b = (bm && bm.bySubject) ? bm.bySubject[si] : null;
    if (!b || !b.units) return null;
    return b.units[ui] || null;
  }
  function essenceUnitCount(si, ui) { var um = essenceUnitInfo(si, ui); return um ? essenceCountsVisible(um) : null; }
  function essenceUnitCountAll(si, ui) { var um = essenceUnitInfo(si, ui); return um ? essenceCountsVisibleAll(um) : null; }
  function essenceSubjectCountAll(si) {
    var bm = essenceModeBucket(essenceModeKey());
    var b = (bm && bm.bySubject) ? bm.bySubject[si] : null;
    return b ? essenceCountsVisibleAll(b) : null;
  }
  function isEssenceItem(si, it) {
    var bm = essenceModeBucket(essenceModeKey());
    return !!(it && bm && bm.byId && bm.byId[si] && bm.byId[si][it.id]);
  }
  function filterEssenceEntries(entries) {
    return (entries || []).filter(function (e) { return isEssenceItem(e.si, e.it) && qtVisible(e.it.qt || 'ox', e.si); });
  }
  function essenceSubjectModeCount(si, mk) {
    // (2027-01-01) 지정한 모드(essence|master)의 그 과목 문항 수 — 과목 설정 시트의 엑기스·마스터 숫자용
    var bm = essenceModeBucket(mk);
    if (!bm || !bm.bySubject) return null;
    var b = bm.bySubject[si];
    return b ? essenceCountsVisible(b) : null;
  }
  function essenceNumValue(kind, si, ui) {
    // (2027-01-01) 과목 설정 시트는 si 를 함께 넘긴다 — 'all'·'essTotal'·'masterTotal' 을 그 과목 기준으로 센다. si 가 없으면(홈·과목 목록) 앱 전체 값.
    var subj = (si != null && S.meta && S.meta.subjects) ? S.meta.subjects[si] : null;
    if (kind === 'all') { if (subj) return diffOn() ? diffSubjPoolN(si, visibleSubjectTotal(subj)) : visibleSubjectTotal(subj); return diffOn() ? diffExamPoolN(visibleTotal()) : visibleTotal(); }
    if (kind === 'total') return !S.essence.ready ? null : (subj ? essenceSubjectCount(si) : essenceVisibleTotal());
    if (kind === 'essTotal') return subj ? essenceSubjectModeCount(si, 'essence') : essenceModeTotal('essence');
    if (kind === 'masterTotal') return subj ? essenceSubjectModeCount(si, 'master') : essenceModeTotal('master');
    if (kind === 'subj') return essenceSubjectCount(si);
    if (kind === 'unit') return essenceUnitCount(si, ui);
    return null;
  }
  function essenceNumHTML(kind, si, ui) {
    var n = essenceNumValue(kind, si, ui);
    return '<span class="ess-num" data-ess="' + kind + '"' + (si != null ? ' data-si="' + si + '"' : '') + (ui != null ? ' data-ui="' + ui + '"' : '') + '>' +
      (n == null ? (S.essence.failed ? '–' : '…') : fmt(n)) + '</span>';
  }
  // 🧾 정직 안내 — 엑기스와 마스터 숫자가 같을 때 그 이유를 카드에 그대로 적는다 (2027-01-02 사장님 지시)
  //   · 한 개념방에 난이도가 1종뿐(1회차 수록) → 마스터 = 엑기스 (같은 문항을 두 번 세지 않는다 · 중복 제거)
  //   · 난이도 필드가 아직 없는 앱 → '난이도 구분 전'
  function essenceHonestNote() {
    if (!S.essence || !S.essence.ready || !S.essence.byMode) return '';
    var en = essenceModeTotal('essence'), mn = essenceModeTotal('master');
    if (en == null || mn == null || !en || mn !== en) return '';
    var bm = essenceModeBucket('master');
    var dr = bm ? (Number(bm.diffRooms) || 0) : 0;
    return '🎓 마스터 ' + fmt(mn) + (dr ? ' = 1회차 수록 기준 · 한 개념당 난이도 1종' : ' = 난이도 구분 전 · 1회차 수록 기준') + '이라 엑기스와 같은 수예요';
  }
  function refreshEssenceDom() {
    $all('[data-ess]').forEach(function (el) {
      var kind = el.getAttribute('data-ess');
      if (kind === 'honest') { var ht = essenceHonestNote(); el.textContent = ht; el.style.display = ht ? '' : 'none'; return; }
      var si = parseInt(el.getAttribute('data-si'), 10), ui = parseInt(el.getAttribute('data-ui'), 10);
      var n = essenceNumValue(kind, si, ui);
      if (n == null) return;
      el.textContent = fmt(n);
    });
  }
  // ───────────────────────────────────────────────────── 🎚️ 난이도 필터 × 문항 수 (2026-12-31)
  //   · 단원·과목 카드·과목 상단 배너 숫자가 지금 난이도에서 실제로 풀 수 있는 수와 100% 맞도록 실제 문항 데이터에서 센다.
  //   · 데이터가 아직 없으면 null → 화면은 '…' 로 두고, 도착하는 즉시 refreshDiffDom() 이 채운다.
  function essDiffKey(it) { var d = diffKeyOf(it && it.difficulty); return d || ''; }
  function diffPoolCounts(si) {
    var pay = S.subjects && S.subjects[si];
    if (!pay || !pay.units) return null;
    var t = typePrefs();
    var sig = diffMode() + '|' + (t.ox ? 1 : 0) + (t.calc ? 1 : 0) + (t.short ? 1 : 0) + '|' + ((S.settings && S.settings.gender === 'male') ? 'm' : 'f');
    if (pay._dpc && pay._dpc.sig === sig) return pay._dpc;
    var out = { sig: sig, total: 0, diff: 0, audioDiff: 0, typesDiff: { ox: 0, calc: 0, short: 0 }, units: {} };
    (pay.units || []).forEach(function (u, ui) {
      var all = 0, d = 0, ad = 0, td = { ox: 0, calc: 0, short: 0 };
      (u.items || []).forEach(function (it) {
        if (!it || !qtVisible(it.qt || 'ox', si)) return;
        all += 1;
        if (!diffVisible(it)) return;
        var tk = it.qt === 'calc' ? 'calc' : it.qt === 'short' ? 'short' : 'ox';
        d += 1; td[tk] += 1;
        if (audioInfo(it)) ad += 1;   // 🎧 음성 연결 문항 — 난이도 필터 반영
      });
      out.units[ui] = { all: all, diff: d, audioDiff: ad, typesDiff: td };
      out.total += all; out.diff += d; out.audioDiff += ad;
      out.typesDiff.ox += td.ox; out.typesDiff.calc += td.calc; out.typesDiff.short += td.short;
    });
    pay._dpc = out;
    return out;
  }
  function diffSubjPoolN(si, fallback) {
    var c = diffPoolCounts(si);
    if (!c) return fallback;
    return diffMode() !== 'all' ? c.diff : c.total;
  }
  function diffUnitPoolN(si, ui, fallback) {
    var c = diffPoolCounts(si);
    if (!c || !c.units[ui]) return fallback;
    return diffMode() !== 'all' ? c.units[ui].diff : c.units[ui].all;
  }
  function diffPartPoolN(si, uis, fallback) {
    var c = diffPoolCounts(si);
    if (!c) return fallback;
    var n = 0, ok = true;
    (uis || []).forEach(function (ui) { if (!c.units[ui]) { ok = false; return; } n += diffMode() !== 'all' ? c.units[ui].diff : c.units[ui].all; });
    return ok ? n : fallback;
  }
  function diffExamPoolN(fallback) {
    var subs = (S.meta && S.meta.subjects) || [], n = 0, ok = true;
    subs.forEach(function (su) {
      if (!(su.total > 0)) return;
      var x = diffSubjPoolN(su.si, null);
      if (x == null) { ok = false; return; }
      n += x;
    });
    return ok ? n : fallback;
  }
  function diffExamTypeCounts(fallback) {
    var subs = (S.meta && S.meta.subjects) || [], out = { ox: 0, calc: 0, short: 0 }, ok = true;
    subs.forEach(function (su) {
      if (!(su.total > 0)) return;
      var c = diffPoolCounts(su.si);
      if (!c) { ok = false; return; }
      out.ox += c.typesDiff.ox; out.calc += c.typesDiff.calc; out.short += c.typesDiff.short;
    });
    return ok ? out : fallback;
  }
  function diffChipHTML() {
    return diffOn() ? '<span class="dcap" data-diff-chip>난이도 ' + esc(diffLabel(diffMode())) + '</span>' : '';
  }
  // 숫자 자리 — 데이터 도착 전에는 '…' → refreshDiffDom() 이 실제 값으로 채운다
  function diffNumSpan(kind, si, ui) {
    var n = null;
    if (kind === 'subj') n = diffSubjPoolN(si, null);
    else if (kind === 'unit') n = diffUnitPoolN(si, ui, null);
    else if (kind === 'part') n = diffPartPoolN(si, String(ui == null ? '' : ui).split(',').filter(function (x) { return x !== ''; }).map(Number), null);
    else if (kind === 'exam') n = diffExamPoolN(null);
    return '<span data-diff="' + kind + '" data-si="' + si + '"' + (ui != null ? ' data-ui="' + ui + '"' : '') + '>' + (n == null ? '…' : fmt(n)) + '</span>';
  }
  function refreshDiffDom() {
    $all('[data-diff]').forEach(function (el) {
      var kind = el.getAttribute('data-diff');
      var si = parseInt(el.getAttribute('data-si'), 10), ui = el.getAttribute('data-ui');
      var n = null;
      if (kind === 'subj') n = diffSubjPoolN(si, null);
      else if (kind === 'unit') n = diffUnitPoolN(si, parseInt(ui, 10), null);
      else if (kind === 'part') n = diffPartPoolN(si, String(ui || '').split(',').filter(function (x) { return x !== ''; }).map(Number), null);
      else if (kind === 'exam') n = diffExamPoolN(null);
      if (n == null) return;
      el.textContent = fmt(n);
    });
    if (!diffOn()) return;
    var et = diffExamTypeCounts(null);
    if (!et) return;
    $all('[data-difftype]').forEach(function (el) {
      var k = el.getAttribute('data-difftype');
      var n = k === 'ox' ? et.ox : k === 'short' ? (et.calc + et.short) : (et.ox + et.calc + et.short);
      el.textContent = fmt(n);
    });
  }
  function ensureDiffDataLoaded() {
    if (!diffOn()) return Promise.resolve();
    var sis = ((S.meta && S.meta.subjects) || []).filter(function (su) { return su.total > 0 && !S.subjects[su.si]; }).map(function (su) { return su.si; });
    if (!sis.length) return Promise.resolve();
    return Promise.all(sis.map(function (si) { return ensureSubject(si).then(function () { refreshDiffDom(); refreshEssenceDom(); }, function () {}); }));
  }
  function essenceToggleHTML(compact, si) {
    var mode = studyMode();
    var on = mode !== 'all';
    return '<section class="essence-box' + (on ? ' on' : '') + (mode === 'master' ? ' master' : '') + (compact ? ' compact' : '') + '" id="essenceBox" aria-label="출제 범위 모드">' +
      '<div class="essence-toggle three" role="group" aria-label="전체 · 엑기스 · 마스터 3단 학습 모드 고르기">' +
        '<button type="button" class="ess-btn all' + (mode === 'all' ? ' on' : '') + '" id="essToggleAll" data-act="essence-mode" data-v="all" aria-pressed="' + (mode === 'all' ? 'true' : 'false') + '">전체 ' + essenceNumHTML('all', si) + '</button>' +
        '<button type="button" class="ess-btn core' + (mode === 'essence' ? ' on' : '') + '" id="essToggleCore" data-act="essence-mode" data-v="core" aria-pressed="' + (mode === 'essence' ? 'true' : 'false') + '">🔥 엑기스 ' + essenceNumHTML('essTotal', si) + '</button>' +
        '<button type="button" class="ess-btn master' + (mode === 'master' ? ' on' : '') + '" id="essToggleMaster" data-act="essence-mode" data-v="master" aria-pressed="' + (mode === 'master' ? 'true' : 'false') + '">🎓 마스터 ' + essenceNumHTML('masterTotal', si) + '</button>' +
      '</div>' +
      '<p class="essence-note" id="essenceNote"><span class="en-line">🔥 엑기스 = 한 개념당 핵심 1문항</span><span class="en-line">🎓 마스터 = 한 개념당 최대 3문항 (상·중·하 각 1, 없는 난이도 제외)</span><span class="en-line">📚 전체 = 100%</span><span class="en-line en-honest" id="essenceHonestNote" data-ess="honest"' + (essenceHonestNote() ? '' : ' style="display:none"') + '>' + esc(essenceHonestNote()) + '</span></p>' +
    '</section>';
  }

  // '단답형' 모드 버튼 이름 — 실제 주관식(단답)이 하나도 없고 계산형만 있으면 '계산형'으로 표기한다
  //   (실제 단답 0 · 계산 1,269 인 시험에서 '단답형 1,269' 라고 잘못 보이던 표기 수정 · 2026-12-26)
  function shortModeLabel() {
    var c = examCounts();
    var nCalc = Number(c.calc) || 0, nShort = Number(c.short) || 0;
    if (nShort === 0 && nCalc > 0) return '계산형';
    if (nCalc > 0 && nShort > 0) return '계산·단답';
    return '단답형';
  }
  function shortModeToast() {
    var smLabel = shortModeLabel();
    return smLabel === '계산형' ? '계산형 모드 — 계산형 단답만 골라요.'
      : smLabel === '계산·단답' ? '계산·단답 모드 — 계산형 단답과 주관식 단답만 골라요.'
      : '단답형 모드 — 주관식 단답만 골라요.';
  }
  // 🎛️ 홈 문제 유형 모드 3버튼 — [O/X·출퇴근] · [단답형/계산형] · [섞기] 균등 1줄 그리드 (전체 범위: 홈·과목 목록)
  function homeModeHTML() {
    var c = diffOn() ? diffExamTypeCounts(examCounts()) : examCounts();   // 🎚️ 난이도 필터 반영
    var nOx = Number(c.ox) || 0, nCalc = Number(c.calc) || 0, nShortOnly = Number(c.short) || 0;
    var nShort = nCalc + nShortOnly, nAll = nOx + nShort;
    if (!nAll) return '';
    var cur = examTypeMode();
    var smLabel = shortModeLabel();
    var defs = [
      { k: 'ox', label: 'O/X·출퇴근', n: nOx, aria: 'O/X·출퇴근 모드 — O/X 문제만' },
      { k: 'short', label: smLabel, n: nShort, aria: smLabel + ' 모드 — ' + (smLabel === '계산형' ? '계산형 단답만' : '계산형·주관식 단답만') },
      { k: 'all', label: '섞기', n: nAll, aria: '섞기 모드 — 모든 유형 섞어서' },
    ].filter(function (b) { return b.k === 'all' || b.n > 0; });
    var btns = defs.map(function (b) {
      var on = cur === b.k;
      return '<button type="button" class="mode-chip' + (on ? ' on' : '') + '" id="modeChip_' + b.k + '" data-act="types-preset" data-v="' + b.k + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(b.aria) + ' ' + fmt(b.n) + '문제' + (on ? ' 선택됨' : '') + '">' +
        '<span class="mc-label">' + b.label + '</span><span class="mc-count"' + (diffOn() ? ' data-difftype="' + b.k + '"' : '') + '>' + fmt(b.n) + '</span></button>';
    }).join('');
    return '<section class="type-filter mode-filter" id="typeFilter" aria-label="문제 유형 모드 선택">' +
      '<div class="type-filter-head"><span class="tf-title">🎛️ 문제 유형</span><span class="tf-note">한 번 누르면 그 모드로 바로 전환</span></div>' +
      '<div class="mode-chips' + (defs.length < 3 ? ' n2' : '') + '" role="group" aria-label="문제 유형 모드 고르기">' + btns + '</div>' +
    '</section>';
  }
  // 문제 유형 선택 칩 (O/X · 계산 · 단답) — 과목 상세(과목 범위)에 배치. 실제로 있는 유형만 보인다.
  // 전체 범위(null)는 홈 3버튼 모드(homeModeHTML)를 쓴다.
  function typeFilterHTML(si) {
    if (si == null) return homeModeHTML();
    var siN = (si == null) ? null : Number(si);
    var c = siN == null ? examCounts() : suCounts(S.meta.subjects[siN]);
    if (siN != null && diffOn() && diffPoolCounts(siN)) c = diffPoolCounts(siN).typesDiff;   // 🎚️ 난이도 필터 반영
    var av = availTypesForCounts(c);
    if (!av.length) return '';
    var t = typePrefs();
    var chips = av.map(function (k) {
      var on = !!t[k];
      var scope = siN != null ? ' data-si="' + siN + '"' : '';
      return '<button type="button" class="type-chip' + (on ? ' on' : '') + '" data-act="toggle-type" data-v="' + k + '"' + scope + ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + TYPE_LABEL[k] + ' 문항 ' + (on ? '켜짐' : '꺼짐') + '">' +
        '<span class="tc-check" aria-hidden="true">' + (on ? '✓' : '') + '</span><span class="tc-label">' + TYPE_LABEL[k] + '</span><span class="tc-count">' + fmt(c[k]) + '</span></button>';
    }).join('');
    return '<section class="type-filter" id="typeFilter" aria-label="문제 유형 선택">' +
      '<div class="type-filter-head"><span class="tf-title">🎛️ 문제 유형</span><span class="tf-note">끄면 문항 수·학습 범위에 바로 반영</span></div>' +
      '<div class="type-chips" role="group" aria-label="문제 유형 고르기">' + chips + '</div>' +
    '</section>';
  }
  function typeBadgesHTML(c) {
    var t = typePrefs();
    var out = [];
    TYPE_KEYS.forEach(function (k) {
      if (!t[k] || !(Number(c && c[k]) > 0)) return;
      var cls = k === 'ox' ? 'navy' : k === 'calc' ? 'gold' : 'emerald';
      out.push('<span class="badge ' + cls + '">' + TYPE_LABEL[k] + ' ' + fmt(c[k]) + '</span>');
    });
    return out.join('');
  }

  // ───────────────────────────────────────────────────── 오디오 엔진 (아나운서 .m4a 스프라이트만)
  var A = { el: null, cur: null, resolve: null, token: 0, endTimer: null, paused: false };   // paused: 해설 일시정지(⏸ 멈춤 · ▶ 계속)
  // 자동 낭독(문제 화면 진입·다음 문제 이동 시 아나운서 음성을 자동 재생) 상태
  var autoReadState = { key: null, blocked: false, unlocked: false };
  // ⏭ 문제 자동 넘김 ↔ 🔁 문제 반복 재생 상태 — S.settings.autoNext 하나로 2상태(기존 저장값 100% 호환)
  //   autoNext=true  → ⏭ 문제 자동 넘김 : 해설이 끝나면 1.6초(생략 1.0초) 뒤 다음 문제로 이동 + 다음 문제 낭독
  //   autoNext=false → 🔁 문제 반복 재생 : 해설이 끝나면 1.6초(생략 1.2초) 뒤 다음 문제로 가지 않고 현재 문제를 처음부터 다시 낭독(계속 반복)
  var autoNextState = { timer: null, dueAt: 0, explainDone: false, skipped: false, repeat: false, holdSkipped: false };
  var explainHold = null;   // ⏸ 멈춤으로 보류해 둔 자동 넘김/반복 타이머 ('timer')
  var AUTO_NEXT_DELAY = 1600;
  var AUTO_NEXT_SKIP_DELAY = 1000;
  var AUTO_REPEAT_SKIP_DELAY = 1200;
  // 해설 듣기 — 데이터 모델(S.settings.explainReadMode)은 3단 그대로: always(전체 해설·기본) · wrong(틀린 것만) · skip(해설 끄기)
  // 화면에는 3단 라디오 칩 하나로 보여준다 — [전체 해설] [틀린 것만] [끄기] · 켜짐(선택)=골드, 꺼짐=차분한 회청색(색으로만 구분 · ON/OFF 글자 없음)
  var EXPLAIN_MODE_LABEL = { always: '전체 해설', wrong: '틀린 것만', skip: '해설 끄기' };
  function explainReadMode() {
    var m = S.settings && S.settings.explainReadMode;
    return (m === 'wrong' || m === 'skip') ? m : 'always';
  }
  // 🎧 강의모드 해설 분기 기준 (2027-01-02 사장님 확정) — 오답 기록 = 오답노트(S.progress.wrong)에 아직 남아 있는 문항
  //   · 이전 풀이에서 틀렸고 아직 회복되지 않은 문항(연속 정답 목표 달성·오답노트 다시 풀기 정답으로 지워지기 전)만 '오답 기록 있음'
  //   · 답을 기록하기 전 상태로 판정한다 — 안 풀었던 문제가 이번에 틀려도 이번 바퀴는 '질문·답만'(뛰어넘기와 동일), 다음 바퀴부터 해설
  function isWrongHistory(it) {
    return !!(it && it.id && S.progress && S.progress.wrong && S.progress.wrong[it.id]);
  }
  // always(전체 해설)=모든 문항 · wrong(틀린 것만)=오답 기록이 있는 문항만 · skip(질문·답만)=해설 없음
  function listenExplainWanted(mode, it, wrongHist) {
    if (mode === 'always') return true;
    if (mode === 'wrong') return (wrongHist !== undefined && wrongHist !== null) ? !!wrongHist : isWrongHistory(it);
    return false;
  }
  function listenItemExplainOn(it, wrongHist) {
    var inf = audioInfo(it);
    return listenExplainWanted(explainReadMode(), it, wrongHist) && !!(inf && inf.e);
  }
  // 토글 2개의 현재 상태·라벨·다음 전환값을 한 곳에서 계산 (오디오 바·설정 행 공용)
  function explainToggleInfo(mode) {
    var m = (mode === 'wrong' || mode === 'skip') ? mode : 'always';
    var allOn = m === 'always', wrongOn = m === 'wrong';
    return {
      mode: m,
      all: {
        on: allOn,
        label: '전체 해설',
        next: allOn ? 'skip' : 'always',
        title: '전체 해설 — 모든 문제의 해설 음성을 자동으로 들려줘요'
      },
      wrong: {
        on: wrongOn,
        label: '틀린 것만',
        next: wrongOn ? 'always' : 'wrong',
        title: '틀린 것만 — 맞힌 문제는 건너뛰고 틀린 문제의 해설만 들려줘요'
      },
      skip: {
        on: m === 'skip',
        label: '끄기',
        title: '해설 끄기 — 해설 음성을 자동으로 재생하지 않아요(화면 해설 카드는 그대로 보여요)'
      }
    };
  }
  // 3단 라디오 칩 HTML — prefix '' = 학습 ⚙️ 시트(#btnAllExplain · #btnWrongExplain · #btnSkipExplain), 'set' = 설정 행(#setBtn…) · data-act="set-explain-mode" data-v="always|wrong|skip"
  function explainToggleHTML(prefix) {
    var t = explainToggleInfo(explainReadMode());
    var idPre = prefix ? (prefix + 'Btn') : 'btn';
    var opts = [
      { m: 'always', cls: 'ex-all', id: 'All', o: t.all },
      { m: 'wrong', cls: 'ex-wrong', id: 'Wrong', o: t.wrong },
      { m: 'skip', cls: 'ex-skip', id: 'Skip', o: t.skip }
    ];
    return opts.map(function (x) {
      return '<button type="button" class="ex-toggle ' + x.cls + (x.o.on ? ' on' : '') + '" id="' + idPre + x.id + 'Explain" data-act="set-explain-mode" data-v="' + x.m + '" aria-pressed="' + (x.o.on ? 'true' : 'false') + '" title="' + esc(x.o.title) + '">' + esc(x.o.label) + '</button>';
    }).join('');
  }
  // 해설 듣기 모드 전환 — 즉시 저장 + 짧은 토스트 + 해설 재생 중 '끄기'로 바꾸면 즉시 정지
  function applyExplainMode(em) {
    if (!EXPLAIN_MODE_LABEL[em]) return false;
    if (explainReadMode() === em) return false;
    S.settings.explainReadMode = em;
    saveSettings();
    var s = S.session;
    var stopped = false;
    if (S.route.name === 'study' && s && s.answered && S.playingKind === 'e' && (em === 'skip' || (em === 'wrong' && s.ok))) {
      stopAudio(); S.playingKind = null; resetExplainState(); stopped = true;
    }
    if (S.route.name === 'listen' && S.listen && S.listen.answered && S.listen.playing && S.listen.phase === 'e'
        && !listenExplainWanted(em, S.listen.items[S.listen.idx] && S.listen.items[S.listen.idx].it, S.listen.wrongHist)) {
      stopAudio(); stopVoice(); S.listen.playing = false; listenAfterExplain(S.listen, S.listen.token); stopped = true;
    }
    toast('해설 듣기 — ' + EXPLAIN_MODE_LABEL[em] + (stopped ? ' · 재생 중이던 해설을 멈췄어요' : ''));
    render();
    return true;
  }

  function clearAutoNext() {
    if (autoNextState.timer) { clearTimeout(autoNextState.timer); autoNextState.timer = null; }
    autoNextState.dueAt = 0;
    autoNextState.skipped = false;
    autoNextState.repeat = false;
  }
  function resetExplainState() { clearAutoNext(); autoNextState.explainDone = false; autoNextState.skipped = false; explainHold = null; }
  // 자동 흐름은 '자동 낭독 ON'(autoRead)일 때만 돈다 — autoRead OFF(자동 낭독 정지)면 무한 반복이 돌지 않게 아무것도 예약하지 않는다(안전 가드)
  function autoFlowOn() { return !!S.settings.autoRead; }
  function autoNextOn() { return !!S.settings.autoRead && !!S.settings.autoNext; }      // ⏭ 문제 자동 넘김
  function autoRepeatOn() { return !!S.settings.autoRead && !S.settings.autoNext; }   // 🔁 문제 반복 재생
  // 자동 흐름 예약 — 해설이 끝났을 때(1600ms) 또는 해설을 생략했을 때(자동 넘김 1000ms · 반복 1200ms)
  //   autoNext=true  → 다음 문제로 이동(nextQuestion) + 다음 문제 q 자동 재생
  //   autoNext=false → 다음 문제로 가지 않고 현재 문제(q)를 처음부터 다시 낭독(studyPlay('q')) — 채점 상태·기록은 그대로
  function scheduleAutoNext(s, delay, skipped) {
    if (!autoFlowOn() || !s || S.session !== s || S.route.name !== 'study' || !s.answered) return false;
    var repeat = !S.settings.autoNext;
    clearAutoNext();
    autoNextState.skipped = !!skipped;
    autoNextState.repeat = repeat;
    autoNextState.dueAt = Date.now() + delay;
    autoNextState.timer = setTimeout(function () {
      autoNextState.timer = null;
      autoNextState.dueAt = 0;
      autoNextState.skipped = false;
      autoNextState.repeat = false;
      if (S.session !== s || S.route.name !== 'study') return;
      if (!autoFlowOn() || !s.answered) { render(); return; }
      if (!S.settings.autoNext) { repeatCurrentQuestion(s); return; }
      nextQuestion();
    }, delay);
    return true;
  }
  // 🔁 문제 반복 재생 — 현재 문제를 처음부터 다시 낭독한다. 채점 상태(s.answered·ok)와 정답/오답 기록은 건드리지 않는다(중복 집계 0).
  function repeatCurrentQuestion(s) {
    if (S.session !== s || S.route.name !== 'study' || !s || !s.queue || !s.queue.length) return false;
    if (!autoRepeatOn() || !s.answered) return false;
    var it = s.queue[0].it;
    if (!audioInfo(it)) { render(); return false; }
    stopVoice(); stopAudio();
    S.voiceMsg = '';
    S.playingKind = null;
    studyPlay('q');
    return true;
  }
  // 반복 재생 한 바퀴 — 다시 읽은 문제(q)가 끝나면 해설을 다시 읽고(생략 모드면 곧바로 다음 반복 예약), 그 끝에서 또 반복한다
  function continueRepeatLoop(s) {
    if (S.session !== s || S.route.name !== 'study' || !s || !s.answered || !s.queue || !s.queue.length) return false;
    if (!autoRepeatOn()) return false;
    var it = s.queue[0].it;
    var mode = explainReadMode();
    var skipExplain = (mode === 'skip') || (mode === 'wrong' && s.ok);
    var infR = audioInfo(it);
    if (!skipExplain && infR && infR.e) { autoPlayExplain(s, it); return true; }
    S.playingKind = null;
    if (!scheduleAutoNext(s, AUTO_REPEAT_SKIP_DELAY, true)) {
      autoNextState.explainDone = true;
      autoNextState.skipped = true;
    }
    render();
    return true;
  }

  function autoReadHintText(on) {
    if (!on) return '자동 낭독이 정지 상태예요 — 다시 누르면 문제 화면에서 자동으로 읽어 드려요';
    if (autoReadState.blocked) return '브라우저가 자동 재생을 막았어요 — 화면을 한 번 탭하면 다음 문제부터 자동으로 읽어 드려요';
    return '첫 1회 탭 후부터 연속 자동 재생돼요';
  }
  function autoReadQuestionKey(s) {
    if (!s || !s.queue || !s.queue.length) return '';
    return s.key + '|' + s.stats.done + '|' + s.queue[0].it.id;
  }
  // 렌더 뒤 문제 화면이면 자동 낭독 시도 — 같은 문제는 한 번만, 브라우저가 막으면(blocked) 안내만 남긴다
  function maybeAutoRead() {
    if (S.route.name !== 'study') return;
    if (studyLectureOnState()) return;   // 🎬 플레이 화면 강의모드가 자동 진행을 맡는다 (이중 재생 0)
    var s = S.session;
    if (!s || s.finished || !s.queue.length || s.answered) return;
    if (!S.settings.autoRead) return;
    if (S.playingKind || A.cur) return;
    var it = s.queue[0].it;
    if (!audioInfo(it)) return;
    var key = autoReadQuestionKey(s);
    if (!key || autoReadState.key === key) return;
    autoReadState.key = key;
    autoPlayQuestion(s, it, key);
  }
  function autoPlayQuestion(s, it, key) {
    S.voiceMsg = '';
    stopVoice();
    resetExplainState();
    S.playingKind = 'q';
    render();
    playSegment(it, 'q').then(function (res) {
      if (S.route.name !== 'study' || S.session !== s) return;
      if (S.playingKind === 'q') S.playingKind = null;
      if (res === 'blocked') {
        autoReadState.blocked = true;
        render();
        return;
      }
      if (res === 'done' && S.settings.voice && !s.answered && autoReadState.key === key && srAvailable()) {
        render();
        startStudyVoice();
        return;
      }
      render();
    });
  }

  function initAudio() {
    if (A.el) return;
    A.el = new window.Audio();
    A.el.preload = 'auto';
    try { A.el.setAttribute('controlsList', 'nodownload'); A.el.controlsList = 'nodownload'; } catch (e) {}
    try { A.el.disablePictureInPicture = true; } catch (e) {}
    A.el.addEventListener('timeupdate', onAudioTime);
    A.el.addEventListener('ended', function () { if (A.cur) finishAudio('done'); });
    A.el.addEventListener('error', function () { if (A.cur) finishAudio('error'); });
    A.el.addEventListener('ratechange', function () { armEndTimer(); });
    A.el.addEventListener('seeked', function () { armEndTimer(); syncAudioProgress(); });
    A.el.addEventListener('playing', function () { armEndTimer(); });
  }
  // 진행 바·시각을 '지금 듣는 구간(문제 또는 해설) 기준 상대 시각'으로 갱신 (0:00 / 0:05)
  function syncAudioProgress() {
    var c = A.cur;
    if (!c || !A.el) return;
    var len = Math.max(0.05, c.end - c.start);
    var rel = clamp(A.el.currentTime - c.start, 0, len);
    var prog = clamp(rel / len, 0, 1);
    var bar = document.getElementById('audbar');
    if (bar) bar.style.width = (prog * 100).toFixed(1) + '%';
    var lbar = document.getElementById('lProgBar');
    if (lbar) lbar.style.width = (prog * 100).toFixed(1) + '%';
    var tm = document.getElementById('audtime');
    if (tm) tm.textContent = fmtTime(rel) + ' / ' + fmtTime(len);
  }
  // 구간 끝 정밀 정지 — timeupdate(모바일·백그라운드에서 250ms~1s 간격)에만 기대지 않고
  // 구간 끝 시각에 맞춘 setTimeout을 재장전한다. 일찍 깨면 남은 시간으로 다시 걸고, 늦게 깨면 그 자리에서 멈춘다.
  function armEndTimer() {
    if (A.endTimer) { clearTimeout(A.endTimer); A.endTimer = null; }
    var c = A.cur;
    if (!c || !A.el || A.el.paused) return;
    var rate = Math.max(0.25, Number(A.el.playbackRate) || 1);
    var remain = (c.end - A.el.currentTime) / rate;
    var ms = Math.max(12, Math.round(remain * 1000) - 12);
    A.endTimer = setTimeout(function () {
      A.endTimer = null;
      var cc = A.cur;
      if (!cc || !A.el) return;
      if (A.el.ended || A.el.currentTime >= cc.end - 0.025) {
        try { A.el.pause(); } catch (e) {}
        finishAudio('done');
        return;
      }
      armEndTimer();
    }, ms);
  }
  function onAudioTime() {
    var c = A.cur;
    if (!c) return;
    if (A.el.currentTime >= c.end - 0.005) {
      try { A.el.pause(); } catch (e) {}
      finishAudio('done');
      return;
    }
    syncAudioProgress();
    armEndTimer();
  }
  function finishAudio(res) {
    if (A.endTimer) { clearTimeout(A.endTimer); A.endTimer = null; }
    if (!A.cur) return;
    var r = A.resolve;
    A.cur = null; A.resolve = null;
    if (r) r(res);
  }
  function stopAudio() {
    initAudio();
    A.token++; // 로딩 중이던 playSegment 예약을 무효화 — 정지·이동 뒤 뒤늦게 재생이 시작되던 문제 방지 (2026-12-26 크로스체크 P1)
    try { A.el.pause(); } catch (e) {}
    if (A.cur) finishAudio('stopped');
    A.paused = false;
  }
  function audioInfo(it) {
    if (!it || !it.aud || !S.audio) return null;
    var idx = S.audio[it.aud];
    if (!idx || !idx.items) return null;
    var ent = idx.items[it.audId || it.id];
    if (!ent) return null;
    var g = S.settings.gender === 'male' ? 'male' : 'female';
    var files = idx.files && idx.files[g];
    if (!files || !files[ent.s]) return null;
    var seg = g === 'male' ? { q: ent.qm, e: ent.em } : { q: ent.q, e: ent.e };
    if (!seg.q) return null;   // Q_ONLY 팩(e/em 없음 — 문제 낭독만)은 q 만으로 재생한다. e 가 있는 기존 q+e 문항은 그대로 q+e.
    return { code: it.aud, file: files[ent.s], q: seg.q, e: seg.e || null, gender: g };
  }

  function playSegment(it, kind) {
    initAudio();
    stopVoice(); // 아나운서 소리가 마이크 인식에 섞이지 않게 — 재생을 시작하면 듣기를 끊는다
    var info = audioInfo(it);
    if (!info) return Promise.resolve('noaudio');
    var seg = kind === 'e' ? info.e : info.q;
    if (!seg) return Promise.resolve('noexplain');   // 해설 음성이 없는 문항(Q_ONLY) — 호출부가 해설 생략으로 처리한다
    var url = S.audioBase + info.code + '/' + encodeURIComponent(info.file);
    var myToken = ++A.token;
    try { A.el.pause(); } catch (e) {}
    if (A.resolve) { var old = A.resolve; A.cur = null; A.resolve = null; old('stopped'); }
    return new Promise(function (resolve) {
      A.cur = { start: seg[0], end: seg[1], kind: kind, url: url };
      A.paused = false;
      A.resolve = resolve;
      var ensure = Promise.resolve();
      if (A.el.dataset.src !== url) {
        ensure = new Promise(function (res) {
          var done = false;
          function fin() { if (done) return; done = true; res(); }
          function onMeta() { A.el.removeEventListener('loadedmetadata', onMeta); fin(); }
          A.el.addEventListener('loadedmetadata', onMeta);
          A.el.dataset.src = url;
          A.el.src = url;
          try { A.el.load(); } catch (e) {}
          setTimeout(fin, 8000);
        });
      }
      ensure.then(function () {
        if (myToken !== A.token) return;
        try { A.el.playbackRate = Number(S.settings.rate) || 1; } catch (e) {}
        try { A.el.currentTime = seg[0]; } catch (e) {}
        syncAudioProgress();
        var p = null;
        try { p = A.el.play(); } catch (e) { finishAudio('error'); return; }
        if (p && p.then) p.then(function () { if (myToken === A.token && A.cur) armEndTimer(); }).catch(function () {});
        if (p && p.catch) {
          p.catch(function (err) {
            if (myToken !== A.token) return;
            var name = err && err.name;
            finishAudio(name === 'NotAllowedError' ? 'blocked' : 'error');
          });
        }
        armEndTimer();
      });
    });
  }

  // ───────────────────────────────────────────────────── 음성 답하기 (ko-KR SpeechRecognition — 기계음 낭독 없음)
  // Chrome 음성인식은 ① 첫 시작에 사용자 탭(제스처)이 필요할 수 있고 ② 무음·시간 초과로 스스로 끝나며
  // ③ 오류 코드를 돌려준다. 그래서 한 번 탭하면 armed 가 되어 끝나면 스스로 다시 듣고, 어떤 오류로도
  // 설정(settings.voice)을 끄지 않는다 — 끄면 버튼이 회색이 되고 다음부터는 아무 반응이 없어 보인다.
  var V = { recog: null, active: false, armed: false, gestureNeeded: false, retryTimer: null, retryCount: 0, retryMax: 30 };
  function srAvailable() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
  function clearVoiceRetry() { if (V.retryTimer) { clearTimeout(V.retryTimer); V.retryTimer = null; } }
  function abortRecog() {
    clearVoiceRetry();
    if (V.recog) {
      try { V.recog.onend = null; V.recog.onresult = null; V.recog.onerror = null; V.recog.onstart = null; if (V.recog.abort) V.recog.abort(); else V.recog.stop(); } catch (e) {}
      V.recog = null;
    }
    V.active = false;
    if (S.voiceMsg && S.voiceMsg.indexOf('🎤 듣는 중') === 0) S.voiceMsg = '';
  }
  function stopVoice() { abortRecog(); }
  function voiceTipText() {
    if (!srAvailable()) return '🎤 이 브라우저는 음성 인식을 지원하지 않아요 — O / X 버튼으로 답해 주세요';
    if (!S.settings.voice) return '🎤 음성답하기가 꺼져 있어요 — 버튼을 한 번 누르면 바로 켜져요';
    if (V.gestureNeeded) return '🎤 한 번 누르면 마이크 권한을 묻는 창이 떠요 — “허용”을 누르면 그다음부터는 자동으로 들어요';
    return '🎤 다시 듣기: “다시”·“한번 더” / 답변: “참”·“거짓” (또는 “맞다”·“틀리다”)';
  }
  function voiceErrText(err) {
    if (err === 'service-not-allowed') return '이 브라우저에서는 음성 인식 서비스를 쓸 수 없어요 — O / X 버튼으로 답해 주세요.';
    if (err === 'not-allowed') return '마이크 권한이 막혀 있어요 — 크롬 주소창 왼쪽 🔒(또는 ⓘ) → 권한 → 마이크 → 허용으로 바꾼 뒤 [🎤 음성답하기]를 다시 눌러 주세요.';
    if (err === 'audio-capture') return '마이크를 찾지 못했어요 — 다른 앱이 마이크를 쓰고 있는지 확인한 뒤 [🎤 음성답하기]를 다시 눌러 주세요.';
    if (err === 'network') return '음성 인식 서버에 연결하지 못했어요 — 인터넷 연결을 확인한 뒤 [🎤 음성답하기]를 다시 눌러 주세요.';
    if (err === 'language-not-supported') return '이 기기에서는 한국어 음성 인식을 지원하지 않아요 — O / X 버튼으로 답해 주세요.';
    return '음성 인식을 하지 못했어요(' + (err || '알 수 없음') + ') — [🎤 음성답하기]를 다시 눌러 주세요.';
  }
  function scheduleVoiceRestart(s, delay, msg) {
    clearVoiceRetry();
    if (msg != null) S.voiceMsg = msg;
    V.retryTimer = setTimeout(function () {
      V.retryTimer = null;
      if (S.route.name !== 'study' || S.session !== s || !s || s.answered) return;
      if (!S.settings.voice || !V.armed || !srAvailable()) return;
      if (S.playingKind || A.cur) return;
      startStudyVoice({ auto: true });
    }, delay);
  }

  var AGAIN_RE = /다시|한번만?더|또읽|문제다시|리플레이|못들었|뭐라고|잘안들렸/;
  var PAUSE_RE = /멈춰|멈춤|멈춰줘|멈춰주세요|정지|스톱|stop|중지|일시정지/;
  // 🎤 답 키워드 (2026-12-25 사용자: "오 한 번으로 잘 안 되고, 참·거짓이 한 번에 인식된다";
  //   2026-12-26 사용자: 경상도 사투리 "으"도 참(O)으로 받고, "오"는 한 번에 넘어가게 — 숫자 5("오")와 헷갈리지 않게)
  //   · "참"/"거짓" = 최우선·단독 판정 (다른 키워드에 묻히지 않게 먼저 본다)
  //   · X 단어를 긴 것부터 먼저 걷어낸 뒤 O를 본다 — "아니오"·"엑스오"·"틀렸어요" 속의 "오"가 O로 새지 않게
  //   · O(단어 안에 들어 있어도 인식): 맞습니다/맞아요/맞다/맞아/맞음 · 타당합니다/타당해요/타당하다/타당함 · 정답 · 그렇다/그렇소 · 그래요/그래 · 동그라미 · o/O · ok
  //   · X(단어 안에 들어 있어도 인식): 틀렸습니다/틀렸어요/틀렸어 · 틀립니다/틀리다/틀려요/틀려/틀림 · 아닙니다/아니에요/아니다/아니오/아니요/아뇨/아니/아냐 · 엑스오/엑스/액스 · 오답 · 크로스 · x/X
  //   · 한 음절 감탄사 O: 오 · 응 · 어 · 으 · 예 · 네 · 영 · 타당 / X: 노 · 아뇨 — 공백·문장부호를 지운 뒤 '그 말만' 있을 때만(정확 일치).
  //     "오 분"(숫자 5)·"어떻게"·"영어"·"노동"처럼 다른 말 속에 우연히 들어간 음절·단어는 O/X로 받지 않는다.
  //     "오오"·"으으"처럼 같은 감탄사를 되풀이한 것도 인정한다.
  var VOICE_XW = ['틀렸습니다', '틀렸어요', '틀렸어', '틀립니다', '틀리다', '틀려요', '틀려', '틀림',
                  '아닙니다', '아니에요', '아니다', '아니오', '아니요', '아뇨', '아니', '아냐',
                  '엑스오', '엑스', '액스', '오답', '크로스'];
  var VOICE_OW = ['타당합니다', '타당해요', '타당하다', '타당함',
                  '맞습니다', '맞아요', '맞다', '맞아', '맞음', '그렇다', '그렇소', '그래요', '그래', '정답', '동그라미'];
  var VOICE_OEX = ['오', '응', '어', '으', '예', '네', '영', '타당'];
  var VOICE_XEX = ['노', '아뇨'];
  function parseVoice(raw) {
    var said = String(raw == null ? '' : raw).trim();
    // 공백·문장부호를 지우고 소문자로 — "오."·"O"·"오, 오"도 같은 말로 본다
    var c = said.replace(/[\s.,!?~…·'"“”‘’`^_/\\():;]+/g, '').toLowerCase();
    if (!c) return { cmd: '?', action: 'unknown' };
    if (AGAIN_RE.test(c)) return { cmd: 'again', action: 'repeat', heard: said };
    // 2026-12-27 — 해설 중 “멈춰” → pause (다시·한 번 더는 위 AGAIN_RE 가 again 으로 받는다)
    if (PAUSE_RE.test(c)) return { cmd: 'pause', action: 'pause', heard: said };
    var strongO = c.indexOf('참') >= 0, strongX = c.indexOf('거짓') >= 0;
    if (strongO && !strongX) return { cmd: 'O', action: 'answer', heard: said };
    if (strongX && !strongO) return { cmd: 'X', action: 'answer', heard: said };
    var t = c, x = false, o = false;
    for (var i = 0; i < VOICE_XW.length; i++) if (t.indexOf(VOICE_XW[i]) >= 0) { x = true; t = t.split(VOICE_XW[i]).join(' '); }
    if (/(^|[^a-z])x([^a-z]|$)/i.test(t)) x = true;
    for (var j = 0; j < VOICE_OW.length; j++) if (t.indexOf(VOICE_OW[j]) >= 0) { o = true; break; }
    if (/(^|[^a-z])o([^a-z]|$)/i.test(t)) o = true;
    if (/(^|[^a-z])ok([^a-z]|$)/i.test(t)) o = true;
    // 한 음절 감탄사는 정확 일치만 — 같은 말을 되풀이한 형태("오오", "으으")도 인정
    for (var k = 0; k < VOICE_OEX.length; k++) {
      var oe = VOICE_OEX[k];
      if (c === oe || new RegExp('^(?:' + oe + '){2,8}$').test(c)) { o = true; break; }
    }
    // 숫자 5는 "오"를 STT가 숫자로 적은 것 — 단독(또는 "55"처럼 되풀이)일 때만 O.
    // "5분"·"5개"·"50"처럼 다른 말에 붙어 있으면 받지 않는다.
    if (/^5{1,8}$/.test(c)) o = true;
    for (var m = 0; m < VOICE_XEX.length; m++) {
      var xe = VOICE_XEX[m];
      if (c === xe || new RegExp('^(?:' + xe + '){2,8}$').test(c)) { x = true; break; }
    }
    if (x && !o) return { cmd: 'X', action: 'answer', heard: said };
    if (o && !x) return { cmd: 'O', action: 'answer', heard: said };
    return { cmd: '?', action: 'unknown', heard: said };
  }

  // maxAlternatives(5) 후보 중 가장 먼저 나오는 확정 답(O/X/다시)을 채택 — 1순위가 애매('?')여도 2순위 이하에서 살린다
  function pickVoiceAlt(ev) {
    var alts = [];
    try {
      var r = ev.results[0];
      for (var i = 0; i < r.length; i++) {
        var t = String(r[i].transcript || '').trim();
        if (t) alts.push(t);
      }
    } catch (e) {}
    if (!alts.length) alts = [''];
    var first = { said: alts[0], p: parseVoice(alts[0]), alts: alts };
    if (first.p.cmd === 'O' || first.p.cmd === 'X' || first.p.cmd === 'again' || first.p.cmd === 'pause') return first;
    for (var k = 1; k < alts.length; k++) {
      var p = parseVoice(alts[k]);
      if (p.cmd === 'O' || p.cmd === 'X' || p.cmd === 'again' || p.cmd === 'pause') return { said: alts[k], p: p, alts: alts };
    }
    return first;
  }

  function startStudyVoice(opts) {
    opts = opts || {};
    var gesture = !!opts.gesture;
    var s = S.session;
    if (!s || !s.queue.length) return;
    if (s.answered) {
      // 2026-12-27 — 답한 뒤(해설 화면)에는 🎤 버튼이 '해설 명령 듣기'("멈춰" · "한 번 더")로 바뀐다
      if (gesture) { clearVoiceRetry(); startExplainVoice(s, true); }
      return;
    }
    var it = s.queue[0].it;
    if (it.qt !== 'ox') { S.voiceMsg = '음성 답하기는 O/X 문제에서만 써요. 입력해서 답해 주세요.'; render(); return; }
    if (!srAvailable()) { S.voiceMsg = '이 기기에서는 음성 답하기를 지원하지 않아요 — O/X 버튼으로 답해 주세요.'; render(); return; }
    if (gesture) {
      // 버튼 탭 = 사용자 제스처: 꺼져 있던 음성답하기도 이 자리에서 켜고 바로 마이크 권한을 묻는다
      if (!S.settings.voice) { S.settings.voice = true; S.settings.voiceUserOff = false; saveSettings(); }
      V.armed = true; V.gestureNeeded = false; V.retryCount = 0;
      clearVoiceRetry();
    }
    if (!S.settings.voice) {
      S.voiceMsg = '🎤 음성답하기가 꺼져 있어요 — [🎤 음성답하기]를 누르면 바로 켜져요.';
      render(); return;
    }
    if (V.active) {
      if (gesture) { S.voiceMsg = '🎤 듣고 있어요 — “참” 또는 “거짓”이라고 말해 주세요.'; render(); }
      return;
    }
    if (gesture && (A.cur || S.playingKind)) { // 마이크가 아나운서 소리를 듣지 않도록 재생을 먼저 멈춘다
      stopAudio(); S.playingKind = null; resetExplainState();
    }
    clearVoiceRetry();
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = null;
    try { rec = new SR(); } catch (e) { rec = null; }
    if (!rec) { S.voiceMsg = '음성 인식을 시작하지 못했어요 — O/X 버튼으로 답해 주세요.'; render(); return; }
    V.recog = rec; V.active = true;
    rec.lang = 'ko-KR'; rec.interimResults = false; rec.continuous = true; rec.maxAlternatives = 5;
    var failed = false, gotResult = false;
    S.voiceMsg = '🎤 듣는 중… “참” 또는 “거짓”이라고 말해 주세요.';
    if (gesture) toast('🎤 음성으로 답하기를 시작했어요 — “참” 또는 “거짓”이라고 말해 주세요.');
    render();
    rec.onstart = function () {
      if (V.recog !== rec) return;
      V.armed = true; V.gestureNeeded = false;
    };
    rec.onresult = function (ev) {
      if (V.recog !== rec) return;
      gotResult = true;
      var pick = pickVoiceAlt(ev);
      var said = pick.said, p = pick.p;
      abortRecog();
      if (p.cmd === 'pause') {
        var hadPlay = !!(S.playingKind || A.cur);
        if (hadPlay) { stopAudio(); S.playingKind = null; }
        S.voiceMsg = '“' + said + '” — ' + (hadPlay ? '멈췄어요.' : '멈췄어요. [▶ 문제 듣기]로 다시 들을 수 있어요.');
        render();
        if (S.settings.voice && S.session === s && !s.answered && V.armed) scheduleVoiceRestart(s, 800, null);
        return;
      }
      if (p.cmd === 'again') {
        S.voiceMsg = '“' + said + '” — 문제를 다시 읽어 드려요.';
        render();
        if (S.session && !S.session.answered) {
          resetExplainState();
          S.playingKind = 'q';
          render();
          playSegment(it, 'q').then(function (res) {
            if (S.playingKind === 'q') S.playingKind = null;
            if (S.session === s && !S.session.answered && res === 'done' && S.settings.voice && srAvailable()) {
              render();
              startStudyVoice({ auto: true });
              return;
            }
            render();
          });
        }
        return;
      }
      if (p.cmd === 'O' || p.cmd === 'X') {
        V.retryCount = 0;
        S.voiceMsg = '“' + said + '” → ' + p.cmd;
        answerOX(p.cmd);
        return;
      }
      S.voiceMsg = '“' + said + '” — 애매해요. “참” 또는 “거짓” 중 하나만 말해 주세요.';
      render();
      if (S.settings.voice && S.session === s && !s.answered && V.armed) {
        V.retryCount += 1;
        if (V.retryCount <= V.retryMax) scheduleVoiceRestart(s, 1200, null);
      }
    };
    rec.onerror = function (ev) {
      if (V.recog !== rec) return;
      failed = true;
      V.active = false; V.recog = null;
      var err = (ev && ev.error) || '';
      var resumable = false;
      if (err === 'no-speech') {
        S.voiceMsg = '🎤 “참” 또는 “거짓”이 들리지 않았어요 — 다시 말해 주세요.';
        resumable = true;
      } else if (err === 'aborted') {
        S.voiceMsg = '🎤 듣기가 끊겼어요 — 다시 말해 주세요.';
        resumable = true;
      } else if (err === 'not-allowed' && !gesture) {
        // 자동 시작(제스처 없음)이 Chrome 정책에 막힌 경우 — 설정을 끄지 않고, 버튼 한 번으로 깨우게 안내
        V.gestureNeeded = true;
        S.voiceMsg = '🎤 한 번만 눌러 주세요 — 그다음부터는 자동으로 들을게요.';
      } else {
        if (err === 'not-allowed') V.gestureNeeded = true;
        S.voiceMsg = voiceErrText(err);
      }
      if (resumable && S.settings.voice && V.armed && !V.gestureNeeded && !s.answered) {
        V.retryCount += 1;
        if (V.retryCount <= V.retryMax) scheduleVoiceRestart(s, 500, null);
      }
      if (S.route.name === 'study') render();
    };
    rec.onend = function () {
      if (V.recog === rec) { V.active = false; V.recog = null; }
      if (S.route.name !== 'study' || S.session !== s) return;
      if (failed || gotResult || s.answered) return;
      if (S.settings.voice && V.armed && !V.gestureNeeded) {
        V.retryCount += 1;
        if (V.retryCount <= V.retryMax) {
          scheduleVoiceRestart(s, 450, '🎤 “참” 또는 “거짓”이 들리지 않았어요 — 다시 말해 주세요.');
          render();
          return;
        }
      }
      S.voiceMsg = '🎤 “참” 또는 “거짓”이 들리지 않았어요 — 다시 [🎤 음성답하기]를 누르거나 O / X 버튼을 눌러 주세요.';
      if (S.route.name === 'study') render();
    };
    try { rec.start(); } catch (e) { V.active = false; V.recog = null; S.voiceMsg = '음성 인식을 시작하지 못했어요 — O/X 버튼으로 답해 주세요.'; render(); }
  }

  function startListenVoice(opts) {
    opts = opts || {};
    var gesture = !!opts.gesture;
    var L = S.listen;
    if (!L || !L.items.length || L.answered) return;
    if (gesture) {
      if (!S.settings.voice) { S.settings.voice = true; S.settings.voiceUserOff = false; saveSettings(); }
      V.armed = true; V.gestureNeeded = false; V.retryCount = 0;
      clearVoiceRetry();
    }
    if (!S.settings.voice || !srAvailable() || V.active) return;
    if (gesture && (A.cur || L.playing)) { stopAudio(); L.playing = false; }
    clearVoiceRetry();
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = null;
    try { rec = new SR(); } catch (e) { rec = null; }
    if (!rec) return;
    V.recog = rec; V.active = true;
    rec.lang = 'ko-KR'; rec.interimResults = false; rec.continuous = true; rec.maxAlternatives = 5;
    var failed = false, gotResult = false;
    rec.onstart = function () { if (V.recog === rec) { V.armed = true; V.gestureNeeded = false; } };
    rec.onresult = function (ev) {
      if (V.recog !== rec) return;
      gotResult = true;
      var pick = pickVoiceAlt(ev);
      var said = pick.said, p = pick.p;
      abortRecog();
      if (!S.listen || S.listen !== L) return;
      if (p.cmd === 'O' || p.cmd === 'X') { V.retryCount = 0; listenAnswer(p.cmd); }
      else if (p.cmd === 'again') listenStart(L.idx);
      else if (p.cmd === 'pause') { stopAudio(); L.playing = false; toast('“' + said + '” — 멈췄어요.'); render(); }
      else { toast('“' + said + '” — “참” 또는 “거짓”이라고 말해 주세요.'); startListenVoice({ auto: true }); }
    };
    rec.onerror = function (ev) {
      if (V.recog !== rec) return;
      failed = true;
      V.active = false; V.recog = null;
      var err = (ev && ev.error) || '';
      if (err === 'not-allowed') V.gestureNeeded = true;
      if (err === 'no-speech' || err === 'aborted') {
        if (S.settings.voice && V.armed && !V.gestureNeeded && L.phase === 'wait' && !L.answered) {
          V.retryCount += 1;
          if (V.retryCount <= V.retryMax) {
            clearVoiceRetry();
            V.retryTimer = setTimeout(function () {
              V.retryTimer = null;
              if (S.route.name === 'listen' && S.listen === L && L.phase === 'wait' && !L.answered) startListenVoice({ auto: true });
            }, 500);
          }
        }
      }
      if (S.route.name === 'listen') render();
    };
    rec.onend = function () {
      if (V.recog === rec) { V.active = false; V.recog = null; }
      if (failed || gotResult) return;
      if (S.route.name === 'listen' && S.listen === L && L.phase === 'wait' && !L.answered && S.settings.voice && V.armed && !V.gestureNeeded) {
        V.retryCount += 1;
        if (V.retryCount <= V.retryMax) {
          clearVoiceRetry();
          V.retryTimer = setTimeout(function () {
            V.retryTimer = null;
            if (S.route.name === 'listen' && S.listen === L && L.phase === 'wait' && !L.answered) startListenVoice({ auto: true });
          }, 450);
        }
      }
    };
    try { rec.start(); } catch (e) { V.active = false; V.recog = null; }
  }

  // ───────────────────────────────────────────────────── 채점 파서 (한글 수사·단위)
  var KO_D = { '영': 0, '공': 0, '일': 1, '이': 2, '삼': 3, '사': 4, '오': 5, '육': 6, '칠': 7, '팔': 8, '구': 9 };
  var KO_U = { '십': 10, '백': 100, '천': 1000 };
  var KO_RUN = /[영공일이삼사오육칠팔구십백천만억]+/g;
  var COUNTER_AFTER = /[주년월시간분명개회층세대호원배점]/;
  function koRun(run) {
    var result = 0, cur = 0, digit = null, any = false;
    for (var i = 0; i < run.length; i++) {
      var ch = run[i];
      if (ch in KO_D) { digit = KO_D[ch]; any = true; }
      else if (ch in KO_U) { cur += (digit == null ? 1 : digit) * KO_U[ch]; digit = null; any = true; }
      else if (ch === '만') { cur += (digit == null ? 0 : digit); if (cur === 0 && !any) cur = 1; result += cur * 10000; cur = 0; digit = null; any = true; }
      else if (ch === '억') { cur += (digit == null ? 0 : digit); if (cur === 0 && !any) cur = 1; result += cur * 100000000; cur = 0; digit = null; any = true; }
    }
    cur += (digit == null ? 0 : digit);
    result += cur;
    return any ? result : null;
  }
  function replaceKoNums(s) {
    return String(s).replace(KO_RUN, function (run, offset, whole) {
      if (run.length === 1) {
        var ch = run[0];
        var next = whole[offset + 1] || '';
        if (ch === '일') return (next && COUNTER_AFTER.test(next)) ? '1' : ch;
        if (ch === '만' || ch === '억' || ch === '십' || ch === '백' || ch === '천') return ch;
        if (ch === '이' || ch === '오') return (next && COUNTER_AFTER.test(next)) ? String(KO_D[ch]) : ch;
        return (!next || COUNTER_AFTER.test(next)) ? String(KO_D[ch]) : ch;
      }
      if (run.charAt(run.length - 1) === '일' && !/[십백천만억]$/.test(run.slice(0, -1))) {
        var pre = run.slice(0, -1);
        var pv = koRun(pre);
        if (pv != null) return pv + '일';
      }
      var v = koRun(run);
      return v == null ? run : String(v);
    });
  }
  function normShort(raw) {
    var t = String(raw == null ? '' : raw).trim().toLowerCase();
    t = t.replace(/퍼센트|프로/g, '%');
    t = t.replace(/[\s,·"'“”‘’()\[\]]/g, '');
    t = replaceKoNums(t);
    return t;
  }
  function parseNumber(raw) {
    var t = String(raw == null ? '' : raw).trim().toLowerCase();
    if (!t) return null;
    t = t.replace(/퍼센트|프로/g, '%').replace(/[,\u00a0\s]/g, '');
    t = replaceKoNums(t);
    t = t.replace(/(\d+(?:\.\d+)?)억/g, function (m, n) { return String(parseFloat(n) * 100000000); });
    t = t.replace(/(\d+(?:\.\d+)?)만/g, function (m, n) { return String(Math.round(parseFloat(n) * 10000)); });
    t = t.replace(/(개월|시간|원|명|년|월|일|분|초|개|회|층|세대|호|%|배|점)$/g, '');
    var m = t.match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    var v = parseFloat(m[0]);
    return isFinite(v) ? v : null;
  }
  function answerDisplay(it) {
    if (it.qt === 'ox') return it.a;
    if (it.qt === 'calc') return fmt(it.ans) + (it.au ? ' ' + it.au : '');
    return String(it.ans);
  }
  function evalInput(it, raw) {
    var txt = String(raw == null ? '' : raw).trim();
    if (it.qt === 'calc') {
      var v = parseNumber(txt);
      var tol = Math.abs(Number(it.tol) || 0) + 1e-9;
      return { ok: v != null && it.ans != null && Math.abs(v - Number(it.ans)) <= tol, parsed: v };
    }
    if (it.qt === 'short') {
      var norm = normShort(txt);
      var pool = [it.ans].concat(it.acc || []).map(normShort);
      return { ok: !!norm && pool.indexOf(norm) >= 0, parsed: norm };
    }
    return { ok: txt.toUpperCase() === it.a };
  }

  // ───────────────────────────────────────────────────── 유료화 플러그인 슬롯 (기본 enabled:false → 막힘 없음)
  function paywallCfg() { return (S.meta && S.meta.paywall) || {}; }
  function paywallEnabled() { return demoMode() ? true : !!paywallCfg().enabled; }
  function paywallLimit() { var n = Number(paywallCfg().freeDailyLimit); return isFinite(n) ? n : 5; }
  function addMonthsYMD(dateStr, n) {
    var p = String(dateStr || todayKST()).split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    m += n;
    while (m > 12) { m -= 12; y += 1; }
    var dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d > dim) d = dim;
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  function addYearsYMD(dateStr, n) {
    var p = String(dateStr || todayKST()).split('-');
    var y = parseInt(p[0], 10) + n, m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    var dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d > dim) d = dim;
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  // 합격까지 이용권 만료일 = 마지막 회차(2차) 시험일
  function passExamEndDate() {
    var names = roundNames(), ss = (S.meta && S.meta.schedule && S.meta.schedule.sessions) || {};
    for (var i = names.length - 1; i >= 0; i--) {
      var s = ss[names[i]];
      if (s && s.examDate) return s.examDate;
    }
    return '';
  }
  function planExpiryFor(planId, fromYMD) {
    var day = fromYMD || todayKST();
    if (planId === 'monthly') return addMonthsYMD(day, 1);
    if (planId === 'yearly') return addYearsYMD(day, 1);
    if (planId === 'exam-pass') return passExamEndDate() || addMonthsYMD(day, 10);
    return '';
  }
  function planExpired() {
    var exp = S.settings && S.settings.planExpiresAt;
    if (!exp) return false;
    return String(exp) < todayKST();
  }
  function hasPlan() { return !!(S.settings && S.settings.plan && S.settings.plan !== 'free') && !planExpired(); }
  function planOf(id) {
    var plans = paywallCfg().plans || [];
    for (var i = 0; i < plans.length; i++) if (plans[i].id === id) return plans[i];
    return null;
  }
  function planStartedYMD() {
    if (S.settings && S.settings.planStartedYMD) return S.settings.planStartedYMD;
    if (S.settings && S.settings.planStartedAt) {
      try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(S.settings.planStartedAt)); } catch (e) {}
    }
    return '';
  }
  function applyPlan(planId) {
    var pl = planOf(planId);
    if (!pl) return false;
    S.settings.plan = planId;
    S.settings.planStartedAt = Date.now();
    S.settings.planStartedYMD = todayKST();
    S.settings.planExpiresAt = planExpiryFor(planId);
    S.settings.planCanceled = false;
    saveSettings();
    return true;
  }
  function paywallBlocked() {
    return paywallEnabled() && !hasPlan() && todayCount() >= paywallLimit();
  }
  // 하루 무료 5문제 — 매일 자정(00:00 KST) 리셋
  function kstNow() {
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return { y: +o.year, m: +o.month, d: +o.day, hh: +o.hour, mm: +o.minute, ss: +o.second };
    } catch (e) {
      var d = new Date();
      return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), hh: d.getHours(), mm: d.getMinutes(), ss: d.getSeconds() };
    }
  }
  function freeRemainText() {
    var k = kstNow();
    var ms = Math.max(0, ((24 - k.hh) * 3600 - k.mm * 60 - k.ss) * 1000);
    var hh = Math.floor(ms / 3600000), mm = Math.floor((ms % 3600000) / 60000);
    return '오늘 ' + todayCount() + ' / ' + paywallLimit() + '문제 사용 · 자정(00:00)까지 ' + pad2(hh) + '시간 ' + pad2(mm) + '분 남음';
  }
  // 하루 목표 → 시험일까지 회독 계산 한 줄
  function goalPaceText(raw) {
    var goal = parseInt(raw, 10);
    if (!isFinite(goal) || goal < goalMin() || goal > goalMax()) return '하루 목표를 ' + goalMin() + '~' + goalMax() + ' 문제 사이로 입력하면 회독을 계산해 드려요.';
    var total = visibleTotal();
    if (!total) return '';
    var parts = [];
    roundNames().forEach(function (rn) {
      var sess = sessionOf(rn);
      if (!sessHasDate(sess)) return;
      var d = daysUntil(sess.examDate);
      if (d == null || d < 0) return;
      var rounds = Math.floor((goal * d / total) * 100) / 100;
      parts.push(rn + ' 시험일(' + ddayText(sess.examDate) + ')까지 약 ' + rounds.toFixed(1) + '회독');
    });
    if (!parts.length) return '';
    return '이 속도면 ' + parts.join(' · ') + '!';
  }

  // ───────────────────────────────────────────────────── 망각곡선 자동 복습 (Anki식 간격 반복 SRS)
  // 저장: owl_frame_{examId}_srs = { [itemId]: { intervalDays, ease, reps, dueDate, lapses, updatedAt } }
  // 규칙: 오답 → reps 0 · intervalDays 0 (오늘 바로) / 정답 1회 → 1일 / 2회 연속 → 3일 /
  //       3회 연속 → 7일 / 4회+ → round(이전 간격 × 2), 최대 60일 (14 → 28 → 56 → 60)
  // ease 는 SM-2식 난이도 계수(기본 2.5 · 정답 +0.05 · 오답 −0.2 · 1.3~3.0)로 기록만 하고 현재 간격 계산에는 쓰지 않는다.
  var SRS_EASE_START = 2.5, SRS_INTERVAL_STEPS = [1, 3, 7], SRS_MAX_DAYS = 60;
  function srsNext(prev, ok, today) {
    var day = today || todayKST();
    var cur = prev && typeof prev === 'object' ? prev : null;
    var ease = cur && isFinite(Number(cur.ease)) ? Number(cur.ease) : SRS_EASE_START;
    var reps = cur && isFinite(Number(cur.reps)) ? Math.max(0, Number(cur.reps)) : 0;
    var lapses = cur && isFinite(Number(cur.lapses)) ? Math.max(0, Number(cur.lapses)) : 0;
    var prevInterval = cur && isFinite(Number(cur.intervalDays)) ? Math.max(0, Number(cur.intervalDays)) : 0;
    var intervalDays;
    if (!ok) {
      reps = 0; intervalDays = 0; lapses += 1;
      ease = Math.max(1.3, ease - 0.2);
    } else {
      reps += 1;
      if (reps <= 3) intervalDays = SRS_INTERVAL_STEPS[reps - 1];
      else intervalDays = Math.min(SRS_MAX_DAYS, Math.max(1, Math.round(prevInterval * 2)));
      ease = Math.min(3.0, ease + 0.05);
    }
    return {
      intervalDays: intervalDays,
      ease: Math.round(ease * 100) / 100,
      reps: reps,
      dueDate: addDaysYMD(day, intervalDays),
      lapses: lapses,
      updatedAt: Date.now(),
    };
  }
  // 해설 카드의 복습 일정 칩 문구
  function srsChipText(m) {
    if (!m) return '';
    var d = Math.max(0, Number(m.intervalDays) || 0);
    if (d <= 0) return '🔄 오늘 바로 다시 복습';
    if (d === 1) return '🔄 내일 다시 복습';
    if (d < 7) return '🔄 ' + d + '일 뒤 자동 복습';
    return '🔄 ' + d + '일 뒤 복습';
  }
  function srsAll() { return (S.srs && typeof S.srs === 'object') ? S.srs : {}; }
  function srsDueList(today) {
    var day = today || todayKST();
    var out = [];
    var all = srsAll();
    for (var id in all) {
      var m = all[id];
      if (isHiddenId(id)) continue;   // 👁 숨긴 문항은 망각곡선 복습에서도 제외
      if (m && m.dueDate && m.dueDate <= day) out.push({ id: id, m: m });
    }
    out.sort(function (a, b) {
      if (a.m.dueDate !== b.m.dueDate) return a.m.dueDate < b.m.dueDate ? -1 : 1;
      return (Number(b.m.lapses) || 0) - (Number(a.m.lapses) || 0);
    });
    return out;
  }
  // 복습 요약: 오늘(= dueDate <= 오늘) / 내일(= dueDate = 내일) / 장기 기억(간격 14일 이상 = 정답 4회 연속 이상)
  function srsCounts() {
    var today = todayKST(), tomorrow = addDaysYMD(today, 1);
    var o = { today: 0, tomorrow: 0, longTerm: 0, total: 0 };
    var all = srsAll();
    for (var id in all) {
      var m = all[id];
      if (!m || !m.dueDate) continue;
      o.total += 1;
      if (m.dueDate <= today) o.today += 1;
      else if (m.dueDate === tomorrow) o.tomorrow += 1;
      if ((Number(m.intervalDays) || 0) >= 14) o.longTerm += 1;
    }
    return o;
  }

  // ───────────────────────────────────────────────────── 합격 준비도 (Pocket Prep식 Readiness Score)
  // 공식(투명): 과목별 정답률(최근 가중 지수평활 α=0.2) 70% + 커버율(푼 문항 / 전체 문항) 30% → 문항 수 가중 평균.
  // 실제로 푼 문항이 0이면 점수를 만들지 않는다(null → 화면에 "풀기 시작하면 계산돼요").
  // 과락 위험: 절대평가 회차(1차) 과목의 최근 정답률이 40% 미만이고 푼 기록이 있을 때만 표시.
  var READINESS_ACC_W = 0.7, READINESS_COV_W = 0.3, READINESS_RISK = 0.4, READINESS_EMA_ALPHA = 0.2;
  function subjectStat(si) {
    var st = (S.progress && S.progress.subj) ? S.progress.subj[String(si)] : null;
    if (!st || !(Number(st.n) > 0)) return null;
    return { n: Number(st.n) || 0, acc: clamp(Number(st.acc) || 0, 0, 1) };
  }
  function practicedInSubject(si) {
    var n = 0, where = S.progress.where || {};
    for (var id in where) { var w = where[id]; if (w && w[0] === si && whereVisible(w)) n++; }
    return n;
  }
  function readinessInfo() {
    var meta = S.meta || {};
    var pcRounds = (meta.passCriteria && meta.passCriteria.rounds) || {};
    var noFailCut = achNoFailCut(achPcOf());   // 과목별 과락 없는 시험(전기기능사 등)은 ⚠ 과락 위험을 만들지 않는다
    var subs = [];
    var totalQ = 0, practicedAll = 0, accNum = 0, accDen = 0, weighted = 0;
    (meta.subjects || []).forEach(function (su) {
      var vtot = visibleSubjectTotal(su);
      if (!vtot) return;
      totalQ += vtot;
      var practiced = practicedInSubject(su.si);
      var st = subjectStat(su.si);
      var acc = st ? st.acc : null;
      var cov = vtot ? Math.min(1, practiced / vtot) : 0;
      var frac = READINESS_ACC_W * (acc == null ? 0 : acc) + READINESS_COV_W * cov;
      var pr = pcRounds[su.round] || {};
      var absolute = /절대/.test(String(pr.type || ''));
      subs.push({
        si: su.si, name: su.name, round: su.round, total: vtot, practiced: practiced,
        coverage: cov, accuracy: acc, answers: st ? st.n : 0,
        readiness: Math.round(100 * frac), risk: !!(acc != null && acc < READINESS_RISK && absolute && !noFailCut),
        absolute: absolute,
      });
      practicedAll += practiced;
      weighted += vtot * frac;
      if (st) { accNum += st.acc * st.n; accDen += st.n; }
    });
    var answered = Number(S.progress.totalAnswered) || 0;
    var hasData = answered > 0 && accDen > 0;
    return {
      hasData: hasData,
      score: hasData && totalQ ? Math.round(100 * weighted / totalQ) : null,
      answered: answered,
      totalCorrect: Number(S.progress.totalCorrect) || 0,
      accuracy: accDen ? accNum / accDen : null,
      coverage: totalQ ? practicedAll / totalQ : 0,
      total: totalQ,
      practiced: practicedAll,
      riskCount: subs.filter(function (x) { return x.risk; }).length,
      noFailCut: noFailCut,
      subs: subs,
      formula: '빈출도와 최근 학습 기록을 종합한 참고 지표예요. 실제 시험 점수를 보장하지 않아요.',
    };
  }

  // ───────────────────────────────────────────────────── 학습 기록(진행)
  function recordAnswer(e, ok, isWrongMode, isReview) {
    var id = e.it.id;
    S.progress.totalAnswered = (S.progress.totalAnswered || 0) + 1;
    if (ok) S.progress.totalCorrect = (S.progress.totalCorrect || 0) + 1;
    S.progress.where[id] = [e.si, e.ui, e.it.qt || 'ox'];
    var today = todayKST();
    S.progress.daily[today] = (S.progress.daily[today] || 0) + 1;
    // 과목별 최근 풀이 가중 정답률 (지수평활 α=0.2) — 합격 준비도 계산용
    if (!S.progress.subj) S.progress.subj = {};
    var sk = String(e.si);
    var sst = S.progress.subj[sk] || (S.progress.subj[sk] = { n: 0, acc: 0 });
    var hit = ok ? 1 : 0;
    sst.acc = (Number(sst.n) > 0) ? (Number(sst.acc) * (1 - READINESS_EMA_ALPHA) + hit * READINESS_EMA_ALPHA) : hit;
    sst.n = (Number(sst.n) || 0) + 1;
    // 망각곡선 자동 복습 — 모든 풀이 결과(일반·오답노트·귀로만·맛보기)를 SRS에 반영
    S.srs[id] = srsNext(S.srs[id], !!ok, today);
    saveSrs();
    // 📊 학업성취도 상태 갱신 — 개념(conceptId) 단위 · 망각곡선 복습(isReview) 오답은 한 단계 강등
    try { applyAchievementAnswer(e, !!ok, !!isReview); } catch (errAch) {}
    var goal = passStreakGoal();
    var msg = '';
    if (ok) {
      var c = Math.min(goal, (Number(S.progress.counts[id]) || 0) + 1);
      S.progress.counts[id] = c;
      if (isWrongMode) {
        if (S.progress.wrong[id]) { delete S.progress.wrong[id]; msg = '오답노트에서 지웠어요'; }
        else msg = '정답이에요';
      } else if (c >= goal) {
        if (S.progress.wrong[id]) delete S.progress.wrong[id];
        msg = goal + '번 연속 정답 — 패스!';
      } else {
        msg = c + '번 연속 정답 (' + c + '/' + goal + ')';
      }
    } else {
      S.progress.counts[id] = 0;
      var w = S.progress.wrong[id] || { id: id, si: e.si, ui: e.ui, addedAt: Date.now(), wrongCount: 0 };
      w.si = e.si; w.ui = e.ui; w.qt = e.it.qt || 'ox'; w.wrongCount = (w.wrongCount || 0) + 1; w.lastAt = Date.now();
      S.progress.wrong[id] = w;
      msg = isWrongMode ? '아직 오답노트에 남아 있어요' : '오답노트에 담았어요';
    }
    saveProgress();
    return msg;
  }

  // ───────────────────────────────────────────────────── 세션(문제 풀이)
  function saveLastFromSession(s) {
    if (!s || !s.queue.length) return;
    if (s.mode === 'wrong' || s.mode === 'weak10' || s.mode === 'quick' || s.mode === 'trial' || s.mode === 'review') return; // 오답 풀기·약점 10문제·랜덤 퀵·맛보기·망각곡선 복습은 '이어 풀기' 위치를 덮지 않음
    var e = s.queue[0];
    var idx = 0;
    if (s.mode === 'unit' || s.mode === 'resume') idx = s.stats.done;
    else {
      var pay = S.subjects[e.si];
      idx = pay ? itemIndexInUnit(pay, e.ui, e.it.id) : 0;
    }
    S.progress.last = { si: e.si, ui: e.ui, id: e.it.id, idx: idx, at: Date.now() };
    saveProgress();
  }

  function newSession(base) {
    return Object.assign({
      key: '', mode: 'unit', si: 0, ui: null, title: '', sub: '',
      queue: [], total: 0, stats: { done: 0, correct: 0, wrong: 0 },
      requeued: {}, answered: false, ok: null, msg: '', given: '', draft: '',
      hints: {}, finished: false, isWrongMode: false, pendingRequeue: null,
      seen: {}, pendingMaster: [], masterSkip: {}, masterQueued: {},   // 🎯 마스터 모드 — 이 세션에 나온 문항 · 삽입 대기 보강 · 건너뛴 개념 · 보강 예약 기록
    }, base);
  }

  // 맛보기 체험 — 매일 무료 5문제 (날짜별 시드 · 하루 5문제 완료 후 자정까지 잠금)
  function trialState() {
    var t = S.trial || {};
    if (!t.date || t.date !== todayKST()) return { date: todayKST(), ids: [], done: false, score: 0 };
    return t;
  }
  function trialDoneToday() {
    var t = trialState();
    return !!(t.done && t.ids && t.ids.length);
  }
  function saveTrial() {
    try { localStorage.setItem(LS.trial, JSON.stringify(S.trial)); } catch (e) { noteStoreFail(); }
  }
  function finalizeTrialDone(s) {
    S.trial = { date: todayKST(), ids: (s.trialIds || []).slice(), done: true, score: s.stats.correct };
    saveTrial();
  }
  function hashSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function seededRnd(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seededShuffle(arr, rnd) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function pickTrialEntries() {
    var sis = S.meta.subjects.filter(function (su) { return su.total > 0; }).map(function (su) { return su.si; });
    if (!sis.length) return Promise.resolve([]);
    return Promise.all(sis.map(function (si) { return ensureSubject(si); })).then(function () {
      var pools = { oxAudio: [], ox: [], calc: [], short: [] };
      sis.forEach(function (si) {
        var pay = S.subjects[si];
        var su = S.meta.subjects[si];
        pay.units.forEach(function (u, ui) {
          u.items.forEach(function (it) {
            if (!qtVisible(it.qt || 'ox', si)) return; // 현재 꺼 둔 유형은 맛보기에서도 빠진다
            if (isHiddenId(it.id)) return;               // 👁 숨긴 문항은 맛보기에서도 빠진다
            var e = { it: it, si: si, ui: ui, subject: su.name, unit: u.name };
            if (it.qt === 'ox') { if (audioInfo(it)) pools.oxAudio.push(e); else pools.ox.push(e); }
            else if (it.qt === 'calc') pools.calc.push(e);
            else if (it.qt === 'short') pools.short.push(e);
          });
        });
      });
      var rnd = seededRnd(hashSeed(trialState().date + '|' + S.meta.examId));
      var want = 5;
      function takeSpread(pool, n) {
        var out = [];
        if (!pool.length || n <= 0) return out;
        var copy = seededShuffle(pool.slice(), rnd);
        var used = {};
        for (var i = 0; i < copy.length && out.length < n; i++) {
          if (!used[copy[i].si]) { used[copy[i].si] = true; out.push(copy[i]); }
        }
        for (var j = 0; j < copy.length && out.length < n; j++) {
          if (out.indexOf(copy[j]) < 0) out.push(copy[j]);
        }
        return out;
      }
      var picked = [];
      function addUnique(list) {
        list.forEach(function (e) { if (picked.length < want && picked.indexOf(e) < 0) picked.push(e); });
      }
      addUnique(takeSpread(pools.oxAudio.length >= 3 ? pools.oxAudio : pools.oxAudio.concat(pools.ox), 3));
      addUnique(takeSpread(pools.calc, 1));
      addUnique(takeSpread(pools.short, 1));
      if (picked.length < want) {
        addUnique(takeSpread(pools.oxAudio.concat(pools.ox), want - picked.length));
        addUnique(takeSpread(pools.calc.concat(pools.short), want - picked.length));
      }
      picked = picked.slice(0, want);
      var order = { ox: 0, calc: 1, short: 2 };
      picked.sort(function (a, b) { return (order[a.it.qt] - order[b.it.qt]) || (a.si - b.si); });
      return picked;
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 📊 학업성취도 (빈출·개념이해 종합) — 과학적 가중치 엔진 + 시간 감쇠(Overdue Decay) + 1차/2차 차수별 [부엉이 에듀 패밀리 공통 기본 스펙 · 영구 표준 · 2026-12-27]
  //   공유 core(work/owl-app-frame/core/)에 고정 — 1·2·4·6·8호는 물론 이후 빌드되는 모든 신규 앱
  //   (3·5·7·9·10·11호 · 단기 자격증 · 중·고등 · 부엉이 에듀 통합 앱)에도 추가 수정 없이 자동 적용된다.
  //   · 개념(conceptId) 단위 가중치 = 빈출도 tier(★★★=3 · ★★=2 · ★=1 · 미표기=1, ★4 이상은 3) × 계산형 보정(×1.5 — 계산형 문항을 포함한 개념)
  //   · 상태 점수: 미풀이 0.0 · 1회 정답 0.5 · 같은 날 같은 문항만 2연속 0.7 · 다른 날(복습 간격) 또는 다른 문항(변형)으로 2연속 이상 1.0
  //   · 망각곡선 복습 오답 감점: 1.0/0.7 → 0.5, 0.5 → 0.0 (최저 0.0) · 다시 맞히면 회복
  //   · 예상 성취도(%) = (∑ 가중치×상태점수 ÷ ∑ 가중치) × 100 × CALIBRATION_FACTOR (0~100)
  //   · ⏳ 시간 감쇠(Overdue Decay): 복습 예정일(nextDueAt) 지난 개념만 하루 −0.03 (하한 0.50/0.25, 오늘 푼 개념·예정일 전은 0, 다시 맞히면 즉시 회복)
  //   · 1차/2차 시험이면 rounds[] 차수별 성취도 · 빌드 산출 data/ach-index.json 경량 인덱스로 홈에서 즉시 계산
  //   · 과목별 성취도 % · 최저 과목 40% 미만이면 과락 주의(부드러운 앰버 톤 — 진한 원색 빨강 0%) · 합격선(기본 60%, config passCriteria.passLine) 점선 기준선
  //   · 저장: owl_frame_{examId}_ach = { v:1, c:{ [conceptId]: { score, streak, date, base, lastQid } } } — 기존 mastery·srs·progress 와 별도 키(충돌 0)
  //   · 🔥 오늘의 처방 15문제 · 🎧 내 약점 10분 오디오북 도 같은 블록 아래에 둔다.
  //   ※ [ACH-ENGINE-BEGIN] ~ [ACH-ENGINE-END] 는 DOM·저장소 의존 없는 순수 함수만 담는다 —
  //     scripts/test_achievement_math.py 가 그대로 추출해 수치 검증한다.
  // ══════════════════════════════════════════════════════════════════════════
  // [ACH-ENGINE-BEGIN]
  // 보정 계수 CALIBRATION_FACTOR — 지금은 1.0(보정 없음).
  //   산출: 예상 성취도(%) = (∑ 가중치×상태점수 ÷ ∑ 가중치) × 100 × CALIBRATION_FACTOR  → 0~100 클램프
  //   조정: 4·5지선다 모의고사 실측 점수·실제 합격자 후기 평균이 이 엔진보다 +k%p 높으면 1 + k/100, 낮으면 1 − k/100.
  //         (예: 엔진이 58%일 때 모의고사 평균이 64%면 CALIBRATION_FACTOR = 1.10)
  var CALIBRATION_FACTOR = 1.0;
  var ACH_TIER_MIN = 1, ACH_TIER_MAX = 3, ACH_CALC_BONUS = 1.5;
  var ACH_SCORE_NONE = 0, ACH_SCORE_ONE = 0.5, ACH_SCORE_SAME_DAY = 0.7, ACH_SCORE_MASTER = 1.0;
  var ACH_PASS_DEFAULT = 60, ACH_FAIL_DEFAULT = 40;
  // ⏳ 황금 규칙 시간 감쇠(Overdue Decay) — 복습 예정일이 지난 개념만 아주 완만하게(하루 −0.03) 깎는다.
  //   · 유예: 오늘 푼 개념(state.date === today) 또는 복습 예정일 전(nowMs <= nextDueAt) → 감쇠 0
  //   · 하한: 원래 score ≥ 0.7(마스터·2연속)은 최저 0.50, 0.5(1회 정답)는 최저 0.25 — 0점 초기화 금지
  //   · 회복: 다시 풀어 정답 처리되면 achApply 정상 규칙으로 즉시 회복 (감쇠는 저장하지 않고 계산 시점에만 적용)
  var ACH_DAY_MS = 86400000;
  var ACH_DECAY_PER_DAY = 0.03;
  var ACH_DECAY_FLOOR_HIGH = 0.50;
  var ACH_DECAY_FLOOR_LOW = 0.25;

  // 빈출도 별점(★★★) → tier 1~3 (미표기 1 · ★4 이상은 3으로 상한)
  function achTierFromStars(stars) {
    var m = String(stars == null ? '' : stars).match(/★/g);
    var n = m ? m.length : 0;
    if (n <= 1) return 1;
    if (n === 2) return 2;
    return 3;
  }
  // 개념 기본 가중치 = 빈출도 tier × (계산형 포함 개념 ×1.5)
  function achWeightOf(tier, isCalc) {
    var t = Math.max(ACH_TIER_MIN, Math.min(ACH_TIER_MAX, Number(tier) || 1));
    return t * (isCalc ? ACH_CALC_BONUS : 1);
  }
  function achBlankState() { return { score: 0, streak: 0, date: '', base: '', lastQid: '' }; }
  function achNormState(s) {
    if (!s || typeof s !== 'object') return achBlankState();
    var sc = Number(s.score); if (!isFinite(sc) || sc < 0) sc = 0; if (sc > 1) sc = 1;
    return { score: sc, streak: Math.max(0, Number(s.streak) || 0), date: String(s.date || ''), base: String(s.base || ''), lastQid: String(s.lastQid || '') };
  }
  function achScoreOf(s) { return achNormState(s).score; }
  // KST 날짜 문자열('YYYY-MM-DD') — epoch ms → 한국 시간 기준 하루
  function achKstDayOf(ms) {
    var t = Number(ms); if (!isFinite(t)) t = 0;
    return new Date(t + 9 * 3600000).toISOString().slice(0, 10);
  }
  // 'YYYY-MM-DD' → 정수 일 번호 (두 날짜의 차이 = 일수)
  function achDayNum(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    if (!m) return NaN;
    return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / ACH_DAY_MS);
  }
  // 시간 감쇠 계산 — state(개념 상태) · masteryRec(mastery[cid]: { nextDueAt }) · nowMs · today('YYYY-MM-DD')
  //   반환 { overdueDays, score(감쇠 반영 상태 점수), decay(깎인 양) }
  function achDecayInfo(state, masteryRec, nowMs, today) {
    var st = achNormState(state);
    var orig = st.score;
    var out = { overdueDays: 0, score: orig, decay: 0 };
    if (!(orig > 0)) return out;                                   // 미풀이·0점은 깎을 것 없음
    var now = Number(nowMs); if (!isFinite(now)) now = Date.now();
    var day = today ? String(today) : achKstDayOf(now);
    if (st.date && st.date === day) return out;                    // 오늘 푼 개념 → 유예(감쇠 0)
    var m = masteryRec && typeof masteryRec === 'object' ? masteryRec : null;
    var due = m ? (Number(m.nextDueAt) || 0) : 0;
    var od = 0;
    if (due > 0) {
      if (now <= due) return out;                                  // 복습 예정일 전 → 유예(감쇠 0)
      od = Math.floor((now - due) / ACH_DAY_MS);
      if (od < 1) od = 1;                                          // 예정일이 지났으면 최소 1일
    } else if (st.date) {                                          // nextDueAt 없는 개념은 마지막 풀이일(date) 기준
      var dn = achDayNum(day), sn = achDayNum(st.date);
      if (!isFinite(dn) || !isFinite(sn)) return out;
      od = dn - sn;
      if (od < 1) return out;                                      // 오늘·미래 날짜 → 감쇠 0
    } else {
      return out;
    }
    var floor = orig >= ACH_SCORE_SAME_DAY ? ACH_DECAY_FLOOR_HIGH : ACH_DECAY_FLOOR_LOW;
    var sc = Math.max(floor, orig - od * ACH_DECAY_PER_DAY);
    sc = Math.round(sc * 10000) / 10000;
    out.overdueDays = od;
    out.score = sc;
    out.decay = Math.round((orig - sc) * 10000) / 10000;
    return out;
  }
  // 🛡️ 완전 마스터 단원 보호(#35334) — 단원(ui)의 모든 개념이 score 1.0(마스터)이면 그 개념들은 시간 경과 감쇠 면제
  //   unitMap: { si: { ui: [cid…] } } · stateMap → { cid: true } (여러 단원에 걸친 개념은 하나라도 100% 단원에 속하면 보호)
  function achProtectIds(unitMap, stateMap) {
    var out = {};
    if (!unitMap || typeof unitMap !== 'object') return out;
    var sm = stateMap || {};
    for (var si in unitMap) {
      if (!Object.prototype.hasOwnProperty.call(unitMap, si)) continue;
      var uo = unitMap[si]; if (!uo || typeof uo !== 'object') continue;
      for (var ui in uo) {
        if (!Object.prototype.hasOwnProperty.call(uo, ui)) continue;
        var ids = uo[ui]; if (!Array.isArray(ids) || !ids.length) continue;
        var full = true;
        for (var i = 0; i < ids.length; i++) { if (achNormState(sm[ids[i]]).score < ACH_SCORE_MASTER) { full = false; break; } }
        if (full) for (var k = 0; k < ids.length; k++) out[String(ids[k])] = true;
      }
    }
    return out;
  }
  // 상태 전이 — ok 정답 여부 · qid 문항 id · baseQid 변형 원문항 id(it._variantOf || it.id) · today 'YYYY-MM-DD' · isReview 망각곡선 복습 화면 여부
  //   정답: streak 0 → 0.5 · 이미 1.0 → 유지 · 다른 날(복습 간격) 또는 다른 문항(변형) → 1.0 · 같은 날 같은 문항만 2연속 → 0.7
  //   오답: 망각곡선 복습 → 1.0/0.7 → 0.5, 0.5 → 0.0 (한 단계 강등 · streak 1/0) · 일반 오답 → 0.0 (연속 초기화)
  function achApply(state, ok, qid, baseQid, today, isReview) {
    var st = achNormState(state);
    var score = st.score, streak = st.streak, date = st.date, base = st.base, lastQid = st.lastQid;
    var bq = String(baseQid || qid || '');
    var day = String(today || '');
    if (ok) {
      if (streak <= 0) { streak = 1; score = ACH_SCORE_ONE; }
      else if (score >= ACH_SCORE_MASTER) { streak += 1; score = ACH_SCORE_MASTER; }
      else if (day !== date || bq !== base) { streak += 1; score = ACH_SCORE_MASTER; }
      else { streak += 1; score = ACH_SCORE_SAME_DAY; }
      date = day; base = bq; lastQid = String(qid || '');
    } else if (isReview) {
      if (score >= ACH_SCORE_SAME_DAY) { score = ACH_SCORE_ONE; streak = 1; }
      else if (score >= ACH_SCORE_ONE) { score = ACH_SCORE_NONE; streak = 0; }
      else { score = ACH_SCORE_NONE; streak = 0; }
      date = day; base = bq;   // 같은 날 같은 문항으로 바로 되돌리면 0.7 상한 — 다른 날·다른 문항 정답이면 1.0 회복
    } else {
      score = ACH_SCORE_NONE; streak = 0; date = day; base = bq;
    }
    return { score: score, streak: streak, date: date, base: base, lastQid: lastQid };
  }
  // 합격선(%) — config passCriteria.passLine 우선, 없으면 '평균 N점' 문구에서, 없으면 60 (70점 시험은 70)
  function achPassLineFrom(pc) {
    var o = pc && typeof pc === 'object' ? pc : {};
    if (isFinite(Number(o.passLine)) && Number(o.passLine) > 0) return Number(o.passLine);
    var txt = '';
    try { txt = JSON.stringify(o.rounds || {}); } catch (e) { txt = ''; }
    var m = /(?:평균|총점)[^0-9]{0,8}(\d{2})\s*점/.exec(txt) || /전\s*과목[^0-9]{0,8}(\d{2})\s*점/.exec(txt);
    return m ? Number(m[1]) : ACH_PASS_DEFAULT;
  }
  // 과목별 과락 없음 여부 — config passCriteria.noFailCut · passRule.noFailCut · passRule.perSubjectMin(0/null) · subjectFailLine 0
  //   예: 전기기능사 필기는 1과목 통합 60점 이상 합격(과목별 과락 없음) → 과락선·과락 주의를 표시하지 않는다.
  function achNoFailCut(pc) {
    var o = pc && typeof pc === 'object' ? pc : {};
    function ruleNoFail(pr) {
      if (!pr || typeof pr !== 'object') return false;
      if (pr.noFailCut === true) return true;
      if (pr.perSubjectMin === null) return true;
      if (pr.perSubjectMin !== undefined && pr.perSubjectMin !== '' && Number(pr.perSubjectMin) === 0) return true;
      if (pr.subjectFailLine !== undefined && pr.subjectFailLine !== null && Number(pr.subjectFailLine) === 0) return true;
      return false;
    }
    return o.noFailCut === true || ruleNoFail(o.passRule) || ruleNoFail(o);
  }
  // 과락선(%) — 과락 없음 옵션이면 0(과락선 없음) · config passCriteria.subjectFailLine 우선, 없으면 '매 과목 N점' 문구에서, 없으면 40
  function achFailLineFrom(pc) {
    var o = pc && typeof pc === 'object' ? pc : {};
    if (achNoFailCut(o)) return 0;
    if (isFinite(Number(o.subjectFailLine)) && Number(o.subjectFailLine) > 0) return Number(o.subjectFailLine);
    var txt = '';
    try { txt = JSON.stringify(o.rounds || {}); } catch (e) { txt = ''; }
    var m = /매\s*과목[^0-9]{0,8}(\d{2})\s*점/.exec(txt) || /과목당[^0-9]{0,12}(\d{2})\s*점/.exec(txt);
    return m ? Number(m[1]) : ACH_FAIL_DEFAULT;
  }
  // 집계 — concepts: [{ id, si, subName, name, round?, weight }] · stateMap · calibration · passLine · failLine
  //   opts(선택): { nowMs, today, mastery } — 기한 지난 개념에만 완만 시간 감쇠(Overdue Decay) 반영. 생략하면 감쇠 0(하위 호환).
  //   반환에는 과목별(subjects) · 차수별(rounds: 1차/2차 등) 성취도와 감쇠 집계(decayCount · decayLossPct · decayed[])가 함께 들어간다.
  function achCompute(concepts, stateMap, calibration, passLine, failLine, opts) {
    var cal = (isFinite(Number(calibration)) && Number(calibration) > 0) ? Number(calibration) : 1.0;
    var pl = (isFinite(Number(passLine)) && Number(passLine) > 0) ? Number(passLine) : ACH_PASS_DEFAULT;
    // failLine 0 = 과락 없음(noFailCut) — undefined/null/빈값/음수만 기본 40 으로 폴백
    var flNum = Number(failLine);
    var fl = (failLine !== undefined && failLine !== null && failLine !== '' && isFinite(flNum) && flNum >= 0) ? flNum : ACH_FAIL_DEFAULT;
    var list = concepts || [];
    var sm = stateMap || {};
    var o = (opts && typeof opts === 'object') ? opts : {};
    var nowMs = (o.nowMs != null && isFinite(Number(o.nowMs))) ? Number(o.nowMs) : Date.now();
    var today = o.today ? String(o.today) : achKstDayOf(nowMs);
    var mastery = (o.mastery && typeof o.mastery === 'object') ? o.mastery : null;
    var prot = achProtectIds(o.unitMap, sm);          // 🛡️ 100% 마스터 단원 개념 → 시간 감쇠 면제 (#35334)
    var protHit = 0;
    var totalW = 0, earned = 0, earnedBefore = 0, bySub = {}, subOrder = [], byRound = {}, roundOrder = [];
    var decayCount = 0, decayLoss = 0, decayed = [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i]; if (!c) continue;
      var w = Number(c.weight) || 0;
      var st = achNormState(sm[c.id]);
      var scBefore = st.score;
      var isProt = !!prot[c.id];
      if (isProt && scBefore >= ACH_SCORE_MASTER) protHit += 1;
      var dinfo = (mastery && !isProt) ? achDecayInfo(st, mastery[c.id], nowMs, today) : { overdueDays: 0, score: scBefore, decay: 0 };
      var sc = dinfo.score;
      if (dinfo.decay > 0) {
        decayCount += 1; decayLoss += w * dinfo.decay;
        decayed.push({ id: String(c.id), si: c.si, overdueDays: dinfo.overdueDays, original: scBefore, score: sc, decay: dinfo.decay });
      }
      totalW += w; earned += w * sc; earnedBefore += w * scBefore;
      var key = String(c.si);
      var b = bySub[key];
      if (!b) { b = bySub[key] = { si: c.si, name: c.subName || c.name || '', weight: 0, earned: 0, earnedBefore: 0 }; subOrder.push(key); }
      b.weight += w; b.earned += w * sc; b.earnedBefore += w * scBefore;
      var rk = c.round ? String(c.round) : '';
      if (rk) {
        var rb = byRound[rk];
        if (!rb) { rb = byRound[rk] = { name: rk, weight: 0, earned: 0 }; roundOrder.push(rk); }
        rb.weight += w; rb.earned += w * sc;
      }
    }
    function pctOf(e, w) { return w > 0 ? Math.max(0, Math.min(100, e / w * 100 * cal)) : 0; }
    var pct = pctOf(earned, totalW);
    var subs = subOrder.map(function (k) {
      var b = bySub[k];
      var p = pctOf(b.earned, b.weight);
      return { si: b.si, name: b.name, weight: b.weight, earned: b.earned, pct: p, belowFail: fl > 0 && p < fl, started: b.earnedBefore > 0 };
    });
    subs.sort(function (a, b2) { return a.si - b2.si; });
    var minSub = null;
    for (var j = 0; j < subs.length; j++) if (!minSub || subs[j].pct < minSub.pct) minSub = subs[j];
    var rounds = roundOrder.map(function (k) {
      var b = byRound[k];
      var p = pctOf(b.earned, b.weight);
      return { name: b.name, weight: b.weight, earned: b.earned, pct: p, belowFail: fl > 0 && p < fl };
    });
    return {
      pct: pct, rawPct: totalW > 0 ? earned / totalW * 100 : 0, calibration: cal,
      passLine: pl, failLine: fl, remaining: Math.max(0, pl - pct), reached: pct >= pl,
      totalWeight: totalW, earned: earned, subjects: subs, minSubject: minSub,
      failCount: subs.filter(function (x) { return x.belowFail; }).length,
      rounds: rounds,
      pctBeforeDecay: pctOf(earnedBefore, totalW),
      decayCount: decayCount,
      decayLoss: decayLoss,
      decayLossPct: totalW > 0 ? (decayLoss / totalW) * 100 * cal : 0,
      decayed: decayed,
      protectedMastered: protHit
    };
  }
  // [ACH-ENGINE-END]

  // ───── 📊 학업성취도 — 앱 상태 연결 (개념 인덱스 · LS 저장 · 시딩 · 표시) ─────
  function defaultAch() { return { v: 1, c: {} }; }
  function achStore() {
    if (!S.ach || typeof S.ach !== 'object') S.ach = defaultAch();
    if (!S.ach.c || typeof S.ach.c !== 'object' || Array.isArray(S.ach.c)) S.ach.c = {};
    return S.ach.c;
  }
  function saveAch() { try { if (LS.ach) localStorage.setItem(LS.ach, JSON.stringify(S.ach)); } catch (e) {} }
  // 기존 마스터 기록(S.mastery) 시딩 — 2026-12-27 이전 기록은 날짜 구분이 없어 보수적으로 mastered → 0.7 · learning(1회 정답) → 0.5
  function achSeedFromMastery() {
    if (!S.mastery || typeof S.mastery !== 'object') return;
    var c = achStore(), changed = false;
    for (var cid in S.mastery) {
      var m = S.mastery[cid]; if (!m || c[cid]) continue;
      if (m.status === 'mastered') { c[cid] = { score: ACH_SCORE_SAME_DAY, streak: 2, date: '', base: '', lastQid: String(m.lastQid || '') }; changed = true; }
      else if (Number(m.streak) >= 1) { c[cid] = { score: ACH_SCORE_ONE, streak: 1, date: '', base: '', lastQid: String(m.lastQid || '') }; changed = true; }
    }
    if (changed) saveAch();
  }
  // 개념 가중치 인덱스 — 과목 데이터(S.subjects)가 모두 로드됐을 때만 만든다 (아직이면 null)
  function achBuildIndex() {
    if (S.achIdx) return S.achIdx;
    var meta = S.meta || {}, subs = meta.subjects || [];
    if (!subs.length) return null;
    for (var a = 0; a < subs.length; a++) if (!S.subjects[subs[a].si]) return null;
    var map = {}, list = [], unitMap = {};
    for (var s = 0; s < subs.length; s++) {
      var su = subs[s], pay = S.subjects[su.si]; if (!pay || !pay.units) continue;
      var uo = unitMap[String(su.si)] = {};
      for (var ui = 0; ui < pay.units.length; ui++) {
        var items = (pay.units[ui] && pay.units[ui].items) || [];
        var uids = [], useen = {};
        for (var k = 0; k < items.length; k++) {
          var it = items[k]; if (!it || !it.conceptId) continue;
          if (!useen[it.conceptId]) { useen[it.conceptId] = true; uids.push(String(it.conceptId)); }
          var c = map[it.conceptId];
          if (!c) { c = map[it.conceptId] = { id: it.conceptId, si: su.si, subName: su.name || '', name: it.conceptName || it.concept || it.conceptId, round: su.round || '', tier: 0, calc: false }; list.push(c); }
          var t = achTierFromStars(it.stars); if (t > c.tier) c.tier = t;
          if (it.qt === 'calc') c.calc = true;
        }
        if (uids.length) uo[String(ui)] = uids;
      }
    }
    for (var m = 0; m < list.length; m++) list[m].weight = achWeightOf(list[m].tier, list[m].calc);
    var idx = { list: list, map: map, unitMap: unitMap };
    S.achIdx = idx;
    achSeedFromProgress();
    return idx;
  }
  // 빌드 산출 data/ach-index.json  // 빌드 산출 data/ach-index.json(경량 개념 가중치 인덱스 · 15~40KB) → S.achIdx 즉시 구성
  //   문항 원문(12~19MB)을 내려받지 않고도 홈 학업성취도·과목별 성취도를 바로 계산한다 ('계산 중…' 멈춤 방지)
  function achIdxFromDoc(doc) {
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.concepts)) return null;
    var ex = (S.meta && S.meta.examId) || '';
    if (doc.examId && ex && String(doc.examId) !== String(ex)) return null;
    var list = [], map = {}, unitMap = {};
    for (var i = 0; i < doc.concepts.length; i++) {
      var x = doc.concepts[i]; if (!x || !x.id) continue;
      var c = { id: String(x.id), si: Number(x.si) || 0, subName: String(x.subName || ''), name: String(x.name || x.id), round: String(x.round || ''), tier: Math.max(ACH_TIER_MIN, Math.min(ACH_TIER_MAX, Number(x.tier) || 1)), calc: !!x.calc };
      c.weight = achWeightOf(c.tier, c.calc);
      map[c.id] = c; list.push(c);
    }
    if (!list.length) return null;
    // 소단원별 conceptId 목록 (빌드 산출 units) — 소단원 카드 '성취도 XX%' 바 계산용
    if (doc.units && typeof doc.units === 'object') {
      for (var us in doc.units) {
        if (!Object.prototype.hasOwnProperty.call(doc.units, us)) continue;
        var uo = doc.units[us]; if (!uo || typeof uo !== 'object') continue;
        var dst = unitMap[String(us)] = {};
        for (var uk in uo) { if (!Object.prototype.hasOwnProperty.call(uo, uk)) continue; var arr = uo[uk]; if (Array.isArray(arr) && arr.length) dst[String(uk)] = arr.slice(); }
      }
    }
    return { list: list, map: map, unitMap: unitMap, doc: true };
  }
  // 성취도 인덱스 보장 — ach-index.json 이 없거나  // 성취도 인덱스 보장 — ach-index.json 이 없거나(구버전 배포) 비면 과목 데이터를 직접 불러와 인덱스를 만든다 (폴백)
  function ensureAchReady() {
    var idx = achBuildIndex();
    if (idx && idx.list.length) { achSeedFromProgress(); return Promise.resolve(idx); }
    if (S.achLoading) return S.achLoading;
    var subs = (S.meta && S.meta.subjects) || [];
    if (!subs.length) return Promise.resolve(null);
    S.achLoading = Promise.all(subs.map(function (su) {
      if (S.subjects[su.si]) return Promise.resolve(S.subjects[su.si]);
      return ensureSubject(su.si).then(function (x) { return x; }, function () { return null; });
    })).then(function () {
      S.achLoading = null;
      S.achIdx = null;
      return achBuildIndex();
    }, function () { S.achLoading = null; return null; });
    return S.achLoading;
  }
  // 문항별 연속 정답 기록(progress.counts) 시딩 — 개념 기록이 아직 없을 때만: counts≥2 → 0.7 · counts=1 → 0.5
  function achSeedFromProgress() {
    var c = achStore(), counts = (S.progress && S.progress.counts) || {};
    var best = {}, subs = (S.meta && S.meta.subjects) || [];
    for (var s = 0; s < subs.length; s++) {
      var pay = S.subjects[subs[s].si]; if (!pay || !pay.units) continue;
      for (var ui = 0; ui < pay.units.length; ui++) {
        var items = (pay.units[ui] && pay.units[ui].items) || [];
        for (var k = 0; k < items.length; k++) {
          var it = items[k]; if (!it || !it.conceptId) continue;
          var n = Number(counts[it.id]) || 0; if (n <= 0) continue;
          if (!best[it.conceptId] || n > best[it.conceptId].n) best[it.conceptId] = { n: n, id: it.id };
        }
      }
    }
    var changed = false;
    for (var cid in best) {
      if (c[cid]) continue;
      var b = best[cid];
      c[cid] = b.n >= 2 ? { score: ACH_SCORE_SAME_DAY, streak: b.n, date: '', base: '', lastQid: b.id }
                        : { score: ACH_SCORE_ONE, streak: 1, date: '', base: '', lastQid: b.id };
      changed = true;
    }
    if (changed) saveAch();
  }
  // 풀이 1건마다 호출(recordAnswer) — 개념 상태 전이 후 LS 저장. isReview=망각곡선 복습이면 오답 한 단계 강등
  function applyAchievementAnswer(e, ok, isReview) {
    var it = e && e.it; if (!it) return;
    var cid = it.conceptId; if (!cid) return;
    var c = achStore();
    // 같은 문항 판정 키 — 변형(it._isVariant)은 원문항과 다른 문항으로 본다('원id#v') → 다른 날/변형 정답이면 1.0(진짜 마스터)
    var qkey = it._isVariant ? (String(it._variantOf || it.id) + '#v') : String(it.id);
    c[cid] = achApply(c[cid], !!ok, qkey, qkey, todayKST(), !!isReview);
    saveAch();
  }
  // 시험 기준 객체 — passCriteria + (선택) meta.passRule → 과락 없음 옵션(noFailCut · passRule.perSubjectMin 0/null)을 두 위치 모두에서 읽는다
  function achPcOf() {
    var base = (S.meta && S.meta.passCriteria) || {};
    var pc = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) pc[k] = base[k];
    var pr = S.meta && S.meta.passRule;
    if (pr && typeof pr === 'object' && !pc.passRule) pc.passRule = pr;
    return pc;
  }
  function achInfo() {
    var pc = achPcOf();
    var passLine = achPassLineFrom(pc), failLine = achFailLineFrom(pc);
    var idx = achBuildIndex();
    if (!idx || !idx.list.length) {
      return { ready: false, pct: 0, rawPct: 0, calibration: CALIBRATION_FACTOR, passLine: passLine, failLine: failLine, remaining: passLine, reached: false, totalWeight: 0, earned: 0, subjects: [], minSubject: null, failCount: 0, indexed: 0, rounds: [], pctBeforeDecay: 0, decayCount: 0, decayLoss: 0, decayLossPct: 0, decayed: [] };
    }
    var r = achCompute(idx.list, achStore(), CALIBRATION_FACTOR, passLine, failLine, { nowMs: Date.now(), today: todayKST(), mastery: S.mastery || {}, unitMap: idx.unitMap });
    r.ready = true;
    r.indexed = idx.list.length;
    return r;
  }
  function achPct1(p) { return (Math.round(Number(p || 0) * 10) / 10).toFixed(1); }
  function achPassPos(passLine) { return Math.max(4, Math.min(96, Number(passLine) || ACH_PASS_DEFAULT)); }
  // 🎚 과락선 눈금 위치(%) — 과락 기준이 있는 시험(failLine > 0)만 · 없으면 null (2026-12-27 사장님 확정 #35726)
  function achFailPos(failLine) {
    var fl = Number(failLine);
    if (!isFinite(fl) || fl <= 0) return null;
    return Math.max(2, Math.min(98, fl));
  }
  // 과락선 점선 눈금 HTML — cls: am-fail / subj-fail / ach-sum-fail / ach-gauge-fail / ach-sub-fail
  //   labelText 가 있으면 눈금에 라벨(<em class="cls-txt">과락선 40%</em>)을 함께 단다(긴 바용)
  function achFailTickHTML(failLine, cls, labelText) {
    var fl = achFailPos(failLine);
    if (fl == null) return '';
    var lab = labelText || ('과락선 ' + Number(failLine) + '%');
    return '<span class="' + cls + '" style="left:' + fl + '%" aria-hidden="true" title="' + esc(lab) + '">' +
      (labelText ? '<em class="' + cls + '-txt">' + esc(lab) + '</em>' : '') + '</span>';
  }
  // 감쇠 손실 % 문구 — 0.05 미만은 소수 둘째 자리로 정직하게(−0.04% 등), 그 외 한 자리(−1.8%)
  function achDecayLossTxt(p) { var v = Number(p) || 0; if (v <= 0) return '0.0'; if (v < 0.05) return v.toFixed(2); return achPct1(v); }
  // ⏳ 기한 지난 개념이 1개 이상일 때만 보이는 차분한 안내 (감쇠 0개면 빈 문자열 → 표시하지 않음)
  function achDecayNoticeHTML(a) {
    if (!a || !a.ready || !(a.decayCount > 0)) return '';
    return '복습 지연 ' + a.decayCount + '개 · 오늘 복습하면 바로 회복!';   // #36574 — 내부 감소량 숫자(−0.0x%) 비노출
  }
  // 1차/2차 시험이면 차수별 성취도 한 줄 (단일 차수 시험은 빈 문자열 → 표시하지 않음)
  function achRoundLineHTML(a, cls) {
    if (!a || !a.ready || !a.rounds || a.rounds.length < 2) return '';
    var parts = a.rounds.map(function (r) { return '<span class="ach-rnd"><b>' + esc(r.name) + '</b> ' + achPct1(r.pct) + '%</span>'; });
    return '<span class="ach-rounds' + (cls ? ' ' + cls : '') + '" id="' + (cls === 'ha' ? 'homeAchRounds' : 'achRounds') + '">' + parts.join('<span class="ach-rnd-sep" aria-hidden="true">·</span>') + '</span>';
  }
  // 화면에 그린 성취도 값 시그니처 — refreshAchDom 이 다시 그릴 필요가 있을 때만 render() 하도록 비교용
  function achSigOf(a) {
    if (!a || !a.ready) return '';
    var parts = [achPct1(a.pct), String(a.decayCount), achDecayLossTxt(a.decayLossPct)];
    (a.rounds || []).forEach(function (r) { parts.push(r.name + ':' + achPct1(r.pct)); });
    (a.subjects || []).forEach(function (s) { parts.push(s.si + ':' + achPct1(s.pct)); });
    return parts.join('|');
  }

  // 아주 짧은 정수 % ('72%') — 카드 배지·미니 카드용 (상세 화면은 소수 한 자리)
  function achPctRound(p) { var v = Number(p) || 0; return String(Math.round(v)); }
  // 소단원(unit) 가중치 학업성취도 — ach-index.json 의 단원별 conceptId 목록 × 개념 가중치 × 현재 상태(시간 감쇠 반영)
  function achUnitInfo(si, ui) {
    var idx = achBuildIndex();
    if (!idx || !idx.unitMap) return null;
    var uo = idx.unitMap[String(si)]; if (!uo) return null;
    var ids = uo[String(ui)]; if (!ids || !ids.length) return null;
    var list = [];
    for (var i = 0; i < ids.length; i++) { var c = idx.map[ids[i]]; if (c) list.push(c); }
    if (!list.length) return null;
    var pc = achPcOf();
    var passLine = achPassLineFrom(pc), failLine = achFailLineFrom(pc);
    var um = {}; um[String(si)] = {}; um[String(si)][String(ui)] = ids;   // 이 단원 자체가 100% 마스터면 감쇠 면제 (#35334)
    var r = achCompute(list, achStore(), CALIBRATION_FACTOR, passLine, failLine, { nowMs: Date.now(), today: todayKST(), mastery: S.mastery || {}, unitMap: um });
    return { pct: r.pct, earned: r.earned, weight: r.totalWeight, concepts: list.length, belowFail: failLine > 0 && r.pct < failLine, started: r.earned > 0, protectedIds: Object.keys(achProtectIds(um, achStore())).length };
  }
  // 홈 상단 우측 — 기존 알람 카드 자리: 1·2차 분리 시험은 '1차 성취도 X.X%' · '2차 성취도 Y.Y%' 미니 카드 2장,
  //   단일 시험은 '성취도 X.X%' 미니 카드 1장 (미니 바 + 합격선 60% 점선 · 탭하면 내 학습) — 2026-12-27 사장님 확정(#35220)
  function homeAchMiniInnerHTML(a) {
    var pl = achPassPos(a.passLine);
    var multi = !!(a.rounds && a.rounds.length >= 2);
    function card(o, i) {
      var pctTxt = a.ready ? achPctRound(o.pct) : '…';
      var w = a.ready ? Math.max(0, Math.min(100, o.pct)) : 0;
      var rname = o.round ? String(o.round) : '';
      var aria = (rname ? rname + ' ' : '') + '학업성취도 ' + (a.ready ? pctTxt + '%' : '계산 중') + ' · 합격선 ' + a.passLine + '%' + (achFailPos(a.failLine) != null ? ' · 과락선 ' + a.failLine + '%' : '') + ' — 눌러서 부족한 과목 진단 보기';
      return '<button type="button" role="button" tabindex="0" class="ach-mini' + (rname ? ' rnd' : ' single') + '" id="homeAchMini-' + i + '"' + (rname ? ' data-round="' + esc(rname) + '"' : '') +
        ' data-act="open-ach-diag" data-ach="' + (a.ready ? 'ready' : 'loading') + '" aria-label="' + esc(aria) + '">' +
        '<span class="am-head"><span class="am-name">' + (rname ? '<b class="am-rnd">' + esc(rname) + '</b> ' : '') + '성취도</span><span class="am-val">' + esc(a.ready ? pctTxt + '%' : '계산 중…') + '</span></span>' +
        '<span class="am-track"><i class="am-fill" style="width:' + w.toFixed(1) + '%"></i><span class="am-mark" style="left:' + pl + '%" aria-hidden="true"></span>' + achFailTickHTML(a.failLine, 'am-fail') + '</span>' +
      '</button>';
    }
    if (multi) return a.rounds.map(function (r, i) { return card({ round: r.name, pct: r.pct }, i); }).join('');
    return card({ round: '', pct: a.pct }, 0);
  }
  function homeAchMiniHTML() {
    var a = achInfo();
    var multi = !!(a.rounds && a.rounds.length >= 2);
    return '<div class="home-ach-mini' + (multi ? ' multi' : '') + '" id="homeAchMini">' + homeAchMiniInnerHTML(a) + '</div>';
  }
  // 홈 성취도 미니 카드 아래 한 줄 — '📊 학업성취도 (빈출·개념이해 종합) · 합격선 60%' + 기한 지난 개념 있을 때만 차분한 앰버 안내
  function homeAchFootInnerHTML(a) {
    var dec = achDecayNoticeHTML(a);
    return '<span class="haf-label" id="homeAchLabel">📊 학업성취도 <small>(빈출·개념이해 종합)</small> · <small>합격선 ' + a.passLine + '%</small></span>' +
      (dec ? '<span class="haf-decay" id="homeAchDecay" role="status">' + dec + '</span>' : '');
  }
  function homeAchFootHTML() {
    return '<div class="home-ach-foot" id="homeAchFoot">' + homeAchFootInnerHTML(achInfo()) + '</div>';
  }
  // 홈 — 🔥 오늘의 처방 15문제 · 🎧 내 약점 10분 오디오북 (1탭 실행)  // 홈 — 🔥 오늘의 처방 15문제 · 🎧 내 약점 10분 오디오북 (1탭 실행)
  function killerRowHTML() {
    return '<div class="killer-row" id="killerRow">' +
      '<button type="button" class="killer-btn rx" id="rxCard" data-act="go" data-href="#/study/prescription"><span class="kb-ico" aria-hidden="true">🔥</span><span class="kb-body"><b>오늘의 처방 15문제</b><span>복습 도래 + 빈출 미마스터</span></span></button>' +
      '<button type="button" class="killer-btn weakaudio" id="weakAudioCard" data-act="go" data-href="#/listen/weak"><span class="kb-ico" aria-hidden="true">🎧</span><span class="kb-body"><b>내 약점 10분 오디오북</b><span>자주 틀린·미마스터 연속 듣기</span></span></button>' +
    '</div>';
  }
  // 내 학습 상세 — 큰 학업성취도 % 카드 + 합격선까지 N.N% 남음! + 최저 과목(과락 주의) + 과목별 막대(약한 과목부터 바로 복습)
  function myAchCardHTML() {
    var a = achInfo();
    var pctTxt = a.ready ? achPct1(a.pct) : '0.0';
    var remTxt = a.ready ? achPct1(a.remaining) : achPct1(a.passLine);
    var pl = achPassPos(a.passLine);
    var w = a.ready ? Math.max(0, Math.min(100, a.pct)) : 0;
    var noFail = !(a.failLine > 0);   // 과목별 과락 없는 시험(전기기능사 등) — 과락선·과락 주의 대신 정직한 합격 기준
    var passLineHtml = noFail
      ? '평균 <b>' + a.passLine + '점</b> 이상 · 과목 과락 없음'
      : '합격선 <b>' + a.passLine + '%</b> · 과락선 <b>' + a.failLine + '%</b>(매 과목)';
    var low = '';
    if (a.ready && a.minSubject) {
      var ms = a.minSubject;
      low = '<div class="ach-low' + (ms.belowFail ? ' warn' : '') + '" id="achLow">최저 과목: <b>' + esc(ms.name) + '</b> ' + achPct1(ms.pct) + '%' + (noFail ? '' : (ms.belowFail ? ' · <span class="ach-fail-tag">⚠ 과락 주의</span>' : ' · 과락선(' + a.failLine + '%) 이상')) + '</div>';
    }
    var roundsHtml = '';
    if (a.ready && a.rounds && a.rounds.length >= 2) {
      roundsHtml = '<div class="ach-rounds-box" id="achRoundsBox">' + a.rounds.map(function (r) {
        return '<div class="ach-rnd-row" data-round="' + esc(r.name) + '"><span class="ach-rnd-name">' + esc(r.name) + '</span><span class="ach-rnd-bar"><i style="width:' + Math.max(0, Math.min(100, r.pct)).toFixed(1) + '%"></i></span><b class="ach-rnd-pct">' + achPct1(r.pct) + '%</b></div>';
      }).join('') + '</div>';
    }
    var decTxt = achDecayNoticeHTML(a);
    var decHtml = decTxt ? '<div class="ach-decay-note" id="myAchDecay" role="status">⏳ ' + decTxt + '</div>' : '';
    var subs = a.ready ? a.subjects.slice().sort(function (x, y) { return (x.pct - y.pct) || (x.si - y.si); }) : [];
    var rows = subs.map(function (x) {
      var p = achPct1(x.pct);
      return '<div class="ach-sub-row' + (x.belowFail ? ' warn' : '') + '" data-si="' + x.si + '" data-pct="' + p + '" data-fail="' + (x.belowFail ? '1' : '0') + '">' +
        '<div class="ach-sub-top"><span class="ach-sub-name">' + esc(x.name) + '</span>' +
          (x.belowFail ? '<span class="ach-fail-badge">과락 주의</span>' : '') +
          '<span class="ach-sub-pct">' + p + '%</span>' +
          '<button type="button" class="ach-review-btn" data-act="go" data-href="#/study/subject/' + x.si + '" aria-label="' + esc(x.name) + ' 바로 복습">바로 복습 ›</button></div>' +
        '<div class="ach-sub-bar' + (noFail ? '' : ' has-fail') + '"><i style="width:' + Math.max(0, Math.min(100, x.pct)).toFixed(1) + '%"></i>' + achFailTickHTML(a.failLine, 'ach-sub-fail') + '</div>' +
      '</div>';
    }).join('');
    return '<section class="card ach-card" id="myAchCard" data-ready="' + (a.ready ? '1' : '0') + '" data-fail-count="' + (a.ready ? a.failCount : 0) + '" data-decay-count="' + (a.ready ? a.decayCount : 0) + '">' +
      '<div class="ach-head"><b>📊 학업성취도</b><span class="ach-sub-label">(빈출·개념이해 종합)</span>' +
        '<span class="ach-info" id="achInfo" title="빈출도와 최근 학습 기록을 종합한 참고 지표예요. 실제 시험 점수를 보장하지 않아요.">ⓘ</span></div>' +
      '<div class="ach-score-row"><div class="ach-num" id="myAchPct">' + pctTxt + '%</div>' +
        '<div class="ach-side"><div class="ach-remain' + (a.ready && a.reached ? ' reached' : '') + '" id="achRemain">합격선까지 ' + remTxt + '% 남음!</div>' +
          '<div class="ach-passline" id="achPassLine">' + passLineHtml + '</div></div></div>' +
      '<div class="ach-gauge' + (noFail ? '' : ' has-fail') + '" role="img" aria-label="학업성취도 ' + pctTxt + '% · 합격선 ' + a.passLine + '%' + (noFail ? '' : ' · 과락선 ' + a.failLine + '%') + '"><i id="myAchFill" style="width:' + w.toFixed(1) + '%"></i><span class="ach-gauge-mark" style="left:' + pl + '%" aria-hidden="true"></span>' + achFailTickHTML(a.failLine, 'ach-gauge-fail', noFail ? '' : ('과락선 ' + a.failLine + '%')) + '</div>' +
      roundsHtml +
      decHtml +
      low +
      (rows ? '<div class="ach-subs" id="achSubs">' + rows + '</div>' : '<p class="ach-hint" id="achHint">과목 데이터를 불러오면 과목별 성취도가 표시돼요.</p>') +
      '<div class="ach-actions">' +
        '<button type="button" class="ach-act rx" id="myRxBtn" data-act="go" data-href="#/study/prescription"><b>🔥 오늘의 처방 15문제</b><span>복습 도래 + 빈출 미마스터 자동 조합</span></button>' +
        '<button type="button" class="ach-act weakaudio" id="myWeakAudioBtn" data-act="go" data-href="#/listen/weak"><b>🎧 내 약점 10분 오디오북</b><span>자주 틀린·미마스터 문항 연속 듣기</span></button>' +
      '</div>' +
      '<p class="ach-formula" id="achFormula">빈출도와 최근 학습 기록을 종합한 참고 지표예요. 실제 시험 점수를 보장하지 않아요.</p>' +
    '</section>';
  }
  // 과목 데이터 로드 완료 뒤 성취도 표시 갱신 (홈 성취도 바 · 내 학습 카드)
  function refreshAchDom() {
    var a = achInfo();
    var viewName = S.route ? S.route.name : '';
    var achView = (viewName === 'home' || viewName === 'my' || viewName === 'subject');
    if (!a.ready) { if (achView) S.achStale = true; return; }
    // 성취도 인덱스가 늦게 준비됐거나(폴백 로드·시딩) 화면에 그린 값과 지금 계산이 다르면 한 번 다시 그린다 (무한 루프 방지: 시그니처 비교)
    if (achView) {
      var sig = achSigOf(a);
      if (S.achStale || S.achRenderSig !== sig) { S.achStale = false; S.achRenderSig = sig; render(); return; }
      S.achRenderSig = sig;
    }
    var mini = document.getElementById('homeAchMini');
    if (mini) {
      mini.className = 'home-ach-mini' + ((a.rounds && a.rounds.length >= 2) ? ' multi' : '');
      mini.innerHTML = homeAchMiniInnerHTML(a);
    }
    var foot = document.getElementById('homeAchFoot');
    if (foot) foot.innerHTML = homeAchFootInnerHTML(a);
    var card = document.getElementById('myAchCard');
    if (card) card.outerHTML = myAchCardHTML();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 🩺 성취도 진단(차수/전체 과목별 1단계 → 과목 쪽집게 2단계) — 3단계 진행도 분기 (#36952)
  //   · 2026-12-27 사장님 확정: "대부분 공부가 안 되었다면 안 된 부분을 짚는 게 아니라 대체로 공부가 안 되었다 평가하고…
  //     공부가 된 상태에서 짚는다면 부족한 부분들을 짚어야 할 것이야"
  //   · 진행도 = 실제로 푼 문항이 있는 개념 수 ÷ 전체 개념 수
  //       - 초기(early): 푼 개념 0개 또는 20% 미만 → 특정 개념을 '부족·급하다'고 단정하지 않는다
  //       - 진행 중(mid): 20% 이상 ~ 60% 미만 → 실제로 틀렸거나 복습 지연된 개념만 '약점 보강 필요' · 안 푼 개념은 '아직 안 푼 핵심'
  //       - 후반(late): 60% 이상 → 본격 쪽집게 코치(남은 약점 개념 TOP 5)
  //   · 데이터: data/ach-index.json 경량 인덱스(conceptId·name·tier·calc·단원별 conceptId) + S.mastery.wrongCount + 과목 JSON(대표 소단원)
  //   · #36574 — 화면 문구에 내부 계산 공식·숫자(가중치·보정계수·감쇠 상수 등)는 절대 노출하지 않는다
  //   · [개념 카드] [이 개념 바로 풀기 →] → #/study/concept/{si}/{conceptId} (해당 conceptId 문항만 단독 집중 출제)
  //   ※ [DIAG-STAGE-BEGIN] ~ [DIAG-STAGE-END] 는 DOM·저장소 의존 없는 순수 함수만 담는다 —
  //     scripts/test_diag_stage_concept.py 가 그대로 추출해 검증한다.
  // ══════════════════════════════════════════════════════════════════════════
  // [DIAG-STAGE-BEGIN]
  var DIAG_EARLY_MAX = 0.20, DIAG_LATE_MIN = 0.60;
  // 실제로 푼 적이 있는 개념인지 — 학업성취도 상태(점수>0 또는 푼 날짜) · 마스터 기록(오답·연속정답·마스터)
  function diagConceptTouched(st, mrec) {
    if (st && typeof st === 'object') {
      if (Number(st.score) > 0) return true;
      if (String(st.date || '') !== '') return true;
    }
    if (mrec && typeof mrec === 'object') {
      if (Number(mrec.wrongCount) > 0) return true;
      if (Number(mrec.streak) >= 1) return true;
      if (mrec.status === 'mastered') return true;
    }
    return false;
  }
  // 3단계 분기 — 푼 개념 수(touched) ÷ 전체 개념 수(total) · 푼 개념 0개 또는 20% 미만 = early · 60% 미만 = mid · 60% 이상 = late
  function diagStageOf(touched, total) {
    var t = Math.max(0, Number(touched) || 0);
    var n = Math.max(0, Number(total) || 0);
    if (t <= 0 || n <= 0) return 'early';
    var ratio = t / n;
    if (ratio < DIAG_EARLY_MAX) return 'early';
    if (ratio < DIAG_LATE_MIN) return 'mid';
    return 'late';
  }
  function diagProgressOf(touched, total) {
    var t = Math.max(0, Number(touched) || 0), n = Math.max(0, Number(total) || 0);
    return { touched: t, total: n, ratio: n > 0 ? t / n : 0, stage: diagStageOf(t, n) };
  }
  // '약점 보강 필요' — 실제로 풀어서 틀렸거나(wrong>0) 복습 지연(overdueDays>0)된 개념만 (한 번도 안 푼 개념은 절대 약점 아님)
  function diagIsWeak(c) {
    if (!c || !c.touched) return false;
    return (Number(c.wrong) || 0) > 0 || (Number(c.overdueDays) || 0) > 0;
  }
  // 개념 카드 상태 태그 — 'weak'(약점 보강 필요) · 'todo'(아직 안 푼 핵심) · 'doing'(학습 중)
  function diagConceptTag(c) {
    if (!c) return '';
    if (diagIsWeak(c)) return 'weak';
    if (!c.touched) return 'todo';
    return 'doing';
  }
  // 개념 단독 집중 출제 라벨 — 예: "설비수치·적산 › 펌프 양정·동력 계산 · 집중 8문제"
  function conceptFocusLabel(unitName, conceptName, n) {
    var u = String(unitName || '').trim(), c = String(conceptName || '').trim();
    var path = u && c ? (u + ' › ' + c) : (c || u || '핵심 개념');
    return path + ' · 집중 ' + Math.max(0, Number(n) || 0) + '문제';
  }
  // 과목 데이터에서 개념(conceptId) 문항만 뽑는다 — [{ it, si, ui }]
  function conceptFocusEntries(units, si, cid) {
    var out = [], c = String(cid || '');
    if (!c || !units || !units.length) return out;
    for (var ui = 0; ui < units.length; ui++) {
      var items = (units[ui] && units[ui].items) || [];
      for (var k = 0; k < items.length; k++) {
        if (items[k] && items[k].conceptId === c && !isHiddenId(items[k].id)) out.push({ it: items[k], si: Number(si) || 0, ui: ui });
      }
    }
    return out;
  }
  // [DIAG-STAGE-END]

  function achDiagStars(tier) {
    var t = Math.max(1, Math.min(3, Number(tier) || 1));
    return '빈출 ' + (t >= 3 ? '★★★' : t === 2 ? '★★' : '★');
  }
  // 개념 제목 안전화 — 제목이 없거나 날것 영문 ID 뿐이면 사람이 읽기 쉬운 라벨로 바꾼다 (영문 conceptId만 노출 금지)
  function achConceptLabel(c) {
    var id = String((c && c.id) || '');
    var t = String((c && (c.name || c.conceptTitle || c.conceptName || c.title)) || '').trim();
    if (t && t !== id && !/^[a-z0-9._-]+$/i.test(t)) return t;
    var tail = String(t || id).split('.').pop() || id;
    var human = tail.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!human) return '핵심 개념';
    if (/^[a-z0-9 ]+$/i.test(human)) human = human.replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); });
    return human;
  }
  function achDiagTokens(s) {
    var out = {}, parts = String(s || '').split(/[^0-9A-Za-z가-힣]+/);
    for (var i = 0; i < parts.length; i++) if (parts[i] && parts[i].length >= 2) out[parts[i]] = true;
    return out;
  }
  // 과목 JSON(S.subjects[si])이 있으면 개념별 '문항이 가장 많은 소단원(ui)' 맵 — 대표(주) 소단원
  function achDiagItemUnitBest(si) {
    var pay = S.subjects ? S.subjects[si] : null;
    if (!pay || !pay.units || !pay.units.length) return null;
    var counts = {}, out = {}, cid;
    for (var ui = 0; ui < pay.units.length; ui++) {
      var items = (pay.units[ui] && pay.units[ui].items) || [];
      for (var k = 0; k < items.length; k++) {
        var it = items[k]; if (!it || !it.conceptId) continue;
        var c = counts[it.conceptId] || (counts[it.conceptId] = {});
        c[ui] = (c[ui] || 0) + 1;
      }
    }
    for (cid in counts) {
      var mm = counts[cid], bu = -1, bn = 0;
      for (var u in mm) { if (mm[u] > bn) { bn = mm[u]; bu = Number(u); } }
      if (bu >= 0) out[cid] = bu;
    }
    return out;
  }
  // 개념 → 대표 소단원(ui) — ① 과목 JSON 있으면 문항 최다 단원 ② 없으면 ach-index 단원 목록에서 확신 있을 때만(단일 단원 · 이름 토큰 겹침)
  function achDiagConceptUnit(si, c, idx, itemBest) {
    if (itemBest && itemBest[c.id] != null) return { ui: itemBest[c.id], confident: true };
    var um = (idx && idx.unitMap && idx.unitMap[String(si)]) || {};
    var cands = [], uk;
    for (uk in um) { if (!Object.prototype.hasOwnProperty.call(um, uk)) continue; var arr = um[uk]; if (arr && arr.indexOf(c.id) >= 0) cands.push(Number(uk)); }
    if (!cands.length) return { ui: null, confident: false };
    if (cands.length === 1) return { ui: cands[0], confident: true };
    var su = S.meta && S.meta.subjects ? S.meta.subjects[si] : null;
    var ct = achDiagTokens(achConceptLabel(c)), bestUi = null, bestOv = 0;
    for (var i = 0; i < cands.length; i++) {
      var un = (su && su.units && su.units[cands[i]] && su.units[cands[i]].name) || '';
      var ut = achDiagTokens(un), ov = 0;
      for (var tkn in ut) if (ct[tkn]) ov += 1;
      if (ov > bestOv) { bestOv = ov; bestUi = cands[i]; }
    }
    if (bestUi != null && bestOv > 0) return { ui: bestUi, confident: true };
    return { ui: cands[0], confident: false };
  }
  // 과목(들) 진행도 — 전체 개념 수 대비 실제로 푼 적이 있는 개념 수(초기/진행 중/후반 3단계 분기의 근거)
  function achDiagProgressForSis(sis) {
    var idx = achBuildIndex();
    if (!idx || !idx.list) return diagProgressOf(0, 0);
    var store = achStore(), mast = S.mastery || {};
    var set = {}, i;
    for (i = 0; i < (sis || []).length; i++) set[String(sis[i])] = true;
    var total = 0, touched = 0;
    for (i = 0; i < idx.list.length; i++) {
      var c = idx.list[i];
      if (!set[String(c.si)]) continue;
      total += 1;
      if (diagConceptTouched(store[c.id], mast[c.id])) touched += 1;
    }
    return diagProgressOf(touched, total);
  }
  // 과목의 부족 개념 목록(가장 부족한 순 — 부족도 = 개념 가중치 × (1 − 현재 상태) 내림차순 · 100% 마스터 개념 제외 · 감쇠로 내려온 개념 포함)
  //   · touched(실제로 푼 적 있음) · weak('약점 보강 필요') · tag('weak'|'todo'|'doing') 를 함께 붙인다
  function achDiagConcepts(si, aIn, limit) {
    var idx = achBuildIndex();
    if (!idx || !idx.list) return [];
    var a = aIn || achInfo();
    var store = achStore(), mastery = S.mastery || {};
    var su = S.meta && S.meta.subjects ? S.meta.subjects[si] : null;
    var itemBest = achDiagItemUnitBest(si);
    var decBy = {}, d;
    for (d = 0; d < (a.decayed || []).length; d++) decBy[String(a.decayed[d].id)] = a.decayed[d];
    var out = [];
    for (var k = 0; k < idx.list.length; k++) {
      var c = idx.list[k]; if (Number(c.si) !== Number(si)) continue;
      var st = achNormState(store[c.id]);
      var dd = decBy[String(c.id)] || null;
      var cur = dd ? Number(dd.score) : st.score;
      if (cur >= ACH_SCORE_MASTER) continue;
      var w = Number(c.weight) || 1;
      var label = achConceptLabel(c);
      var pu = achDiagConceptUnit(si, c, idx, itemBest);
      var uname = (pu.ui != null && su && su.units && su.units[pu.ui]) ? String(su.units[pu.ui].name || '') : '';
      var mrec = mastery[c.id] || null;
      out.push({
        id: c.id, label: label, si: Number(si), ui: pu.ui, uiName: uname, uiConfident: !!pu.confident,
        path: (pu.confident && uname) ? (uname + ' › ' + label) : label,
        tier: c.tier, calc: !!c.calc, score: cur, baseScore: st.score, weight: w,
        deficit: w * (1 - cur), decay: dd ? (Number(dd.decay) || 0) : 0, overdueDays: dd ? (Number(dd.overdueDays) || 0) : 0,
        wrong: Number(mrec && mrec.wrongCount) || 0, started: st.score > 0,
        touched: diagConceptTouched(store[c.id], mrec)
      });
    }
    out.forEach(function (c) { c.weak = diagIsWeak(c); c.tag = diagConceptTag(c); });
    out.sort(function (p, q) {
      if (Math.abs(q.deficit - p.deficit) > 1e-9) return q.deficit - p.deficit;
      if (q.tier !== p.tier) return q.tier - p.tier;
      if (p.calc !== q.calc) return p.calc ? -1 : 1;
      if (p.baseScore !== q.baseScore) return p.baseScore - q.baseScore;
      return String(p.id) < String(q.id) ? -1 : (String(p.id) > String(q.id) ? 1 : 0);
    });
    return (limit > 0) ? out.slice(0, limit) : out;
  }
  // 1단계 — 차수(1차/2차 · 단일 시험은 전체) 과목별 진단 (그 차수 과목만 · 진행도 3단계 분기 · 상태 칩 · 미리보기 1줄)
  function achDiagRoundData(round) {
    var a = achInfo();
    var meta = S.meta || {};
    var multi = !!(a.rounds && a.rounds.length >= 2);
    var rname = (multi && round) ? String(round) : '';
    var targetPct = a.pct, titleName = '전체';
    if (rname) {
      titleName = rname;
      for (var r = 0; r < a.rounds.length; r++) if (a.rounds[r].name === rname) { targetPct = a.rounds[r].pct; break; }
    }
    var decayBySi = {};
    (a.decayed || []).forEach(function (x) { var k = String(x.si); decayBySi[k] = (decayBySi[k] || 0) + 1; });
    var rows = [], sisInRound = [];
    (a.subjects || []).forEach(function (x) {
      var su = meta.subjects && meta.subjects[x.si];
      var roundOf = (su && su.round) || '';
      if (rname && roundOf !== rname) return;   // 🎯 1차 시트에는 1차 과목만 · 2차 시트에는 2차 과목만 (#36574)
      sisInRound.push(x.si);
      var sd = achDiagSubjectData(x.si);
      rows.push({
        si: x.si, name: x.name, pct: x.pct, belowFail: !!x.belowFail, started: !!x.started, decayN: decayBySi[String(x.si)] || 0, round: roundOf,
        stage: sd ? sd.stage : 'early', touched: sd ? sd.progTouched : 0, total: sd ? sd.progTotal : 0,
        weakN: sd ? sd.weakConcepts.length : 0, todoN: sd ? sd.todoConcepts.length : 0,
        hotConcept: (sd && sd.concepts.length) ? sd.concepts[0] : null,
        hotWeak: (sd && sd.weakConcepts.length) ? sd.weakConcepts[0] : null,
        hotTodo: (sd && sd.todoConcepts.length) ? sd.todoConcepts[0] : null
      });
    });
    var prog = achDiagProgressForSis(sisInRound);
    // 진행 중(mid)에는 실제로 약점이 있는 과목을 우선 상단 정렬 · 그 밖에는 성취도 낮은 순
    rows.sort(function (p, q) {
      if (prog.stage === 'mid') {
        var pw = p.weakN > 0 ? 0 : 1, qw = q.weakN > 0 ? 0 : 1;
        if (pw !== qw) return pw - qw;
      }
      return (p.pct - q.pct) || (p.si - q.si);
    });
    rows.forEach(function (row, i) {
      var chips = [], hot = '';
      if (row.stage === 'early') {
        // 초기: '가장 부족'·'급한 곳' 처럼 특정 과목·개념을 단정하지 않는다 (#36952)
        if (row.todoN > 0) chips.push({ k: 'todo', t: '아직 안 푼 핵심' });
        if (row.decayN > 0) chips.push({ k: 'decay', t: '복습 지연 ' + row.decayN + '개' });
        if (!chips.length) chips.push({ k: 'ok', t: '학습 중' });
      } else if (row.stage === 'mid') {
        if (row.weakN > 0) chips.push({ k: 'low', t: '약점 보강 필요' });
        if (row.belowFail && row.weakN > 0) chips.push({ k: 'fail', t: '과락 주의' });
        if (row.todoN > 0) chips.push({ k: 'todo', t: '아직 안 푼 핵심' });
        if (row.decayN > 0) chips.push({ k: 'decay', t: '복습 지연 ' + row.decayN + '개' });
        if (!chips.length) chips.push({ k: 'ok', t: '학습 중' });
        if (row.hotWeak) hot = '약점 보강: ' + row.hotWeak.path + ' (' + achDiagMetaBits(row.hotWeak) + ')';
        else if (row.hotTodo) hot = '아직 안 푼 핵심: ' + row.hotTodo.path;
      } else {
        if (i === 0 && row.pct < 100) chips.push({ k: 'low', t: '가장 부족' });
        if (row.belowFail) chips.push({ k: 'fail', t: '과락 주의' });
        if (row.decayN > 0) chips.push({ k: 'decay', t: '복습 지연 ' + row.decayN + '개' });
        if (!chips.length) chips.push({ k: 'ok', t: '양호' });
        if (row.hotConcept) hot = '급한 곳: ' + row.hotConcept.path;
      }
      row.chips = chips;
      row.hot = hot;
    });
    return { multi: multi, round: rname, titleName: titleName, pct: targetPct, rows: rows, failLine: a.failLine || 0, passLine: a.passLine || 0, ready: !!a.ready,
      touched: prog.touched, total: prog.total, progress: prog.ratio, stage: prog.stage };
  }
  // 2단계 — 과목 진단 데이터: 진행도 3단계 · 쪽집게/약점/안 푼 핵심 개념 · 소단원 TOP 5 · 핵심 포인트 요약
  function achDiagSubjectData(si) {
    var su = S.meta && S.meta.subjects ? S.meta.subjects[si] : null;
    if (!su) return null;
    var a = achInfo();
    var subj = null;
    if (a && a.ready) for (var i = 0; i < a.subjects.length; i++) if (Number(a.subjects[i].si) === Number(si)) { subj = a.subjects[i]; break; }
    var idx = achBuildIndex();
    var store = achStore();
    var starMiss = 0, calcMiss = 0, left = 0, total = 0, decayN = 0;
    if (idx && idx.list) {
      for (var k = 0; k < idx.list.length; k++) {
        var c = idx.list[k]; if (Number(c.si) !== Number(si)) continue;
        total += 1;
        if (achScoreOf(store[c.id]) < ACH_SCORE_MASTER) { left += 1; if (c.tier >= 3) starMiss += 1; if (c.calc) calcMiss += 1; }
      }
      for (var d = 0; d < (a.decayed || []).length; d++) if (Number(a.decayed[d].si) === Number(si)) decayN += 1;
    }
    var units = [];
    for (var ui = 0; ui < (su.units || []).length; ui++) {
      var u = su.units[ui]; if (!u) continue;
      var uach = achUnitInfo(si, ui); if (!uach) continue;
      var ids = (idx && idx.unitMap && idx.unitMap[String(si)] && idx.unitMap[String(si)][String(ui)]) || [];
      var uLeft = 0;
      for (var m = 0; m < ids.length; m++) if (achScoreOf(store[ids[m]]) < ACH_SCORE_MASTER) uLeft += 1;
      units.push({ ui: ui, name: u.name || ('단원 ' + (ui + 1)), pct: uach.pct, concepts: uach.concepts || ids.length, left: uLeft, belowFail: !!uach.belowFail, earned: uach.earned || 0 });
    }
    units.sort(function (p, q) { return (p.pct - q.pct) || (p.ui - q.ui); });
    var concepts = achDiagConcepts(si, a);
    // 약점 보강 필요 = 실제로 풀어서 틀렸거나(wrong>0) 복습 지연(overdueDays>0)된 개념만 — 오답 많은 순 → 지연 긴 순 → 부족도 순
    var weakConcepts = concepts.filter(function (c) { return diagIsWeak(c); });
    weakConcepts.sort(function (p, q) {
      return ((q.wrong || 0) - (p.wrong || 0)) || ((q.overdueDays || 0) - (p.overdueDays || 0)) || (q.deficit - p.deficit)
        || (q.tier - p.tier) || (p.calc !== q.calc ? (p.calc ? -1 : 1) : 0) || (String(p.id) < String(q.id) ? -1 : (String(p.id) > String(q.id) ? 1 : 0));
    });
    var todoConcepts = concepts.filter(function (c) { return !c.touched; });                    // 한 번도 안 푼 개념(빈출 가중치 순 그대로)
    var doingConcepts = concepts.filter(function (c) { return c.touched && !diagIsWeak(c); });  // 풀긴 했지만 아직 약점은 아닌 개념
    var prog = achDiagProgressForSis([Number(si)]);
    var allMaster = units.length > 0 && units.every(function (u2) { return u2.pct >= 100; });
    return { si: Number(si), name: su.name || '', pct: subj ? subj.pct : 0, belowFail: !!(subj && subj.belowFail), started: !!(subj && subj.started),
      units: units, concepts: concepts, weakConcepts: weakConcepts, todoConcepts: todoConcepts, doingConcepts: doingConcepts,
      starMiss: starMiss, calcMiss: calcMiss, decayN: decayN, left: left, total: total,
      progTouched: prog.touched, progTotal: prog.total, progress: prog.ratio, stage: prog.stage,
      failLine: a.failLine || 0, passLine: a.passLine || 0, allMaster: allMaster, ready: !!a.ready, loaded: !!(S.subjects && S.subjects[si]) };
  }
  // 과목 JSON을 백그라운드로 불러와 대표 소단원 경로를 정확히 다시 그린다 (이 개념 바로 풀기 목적지 = 주 소단원)
  function achDiagPrefetchSubject(si) {
    if (!S.meta || !S.meta.subjects || !S.meta.subjects[si]) return;
    if (S.subjects && S.subjects[si]) return;
    ensureSubject(si).then(function () {
      if (S.sheet && S.sheet.kind === 'achdiag' && S.sheet.level === 'subject' && Number(S.sheet.si) === Number(si)) renderSheet();
    }, function () {});
  }
  function achDiagMetaBits(c) {
    var bits = [achDiagStars(c.tier)];
    if (c.calc) bits.push('계산형');
    bits.push(Math.round(Math.max(0, Math.min(1, Number(c.score) || 0)) * 100) + '%');
    if (c.overdueDays > 0) bits.push('복습 지연 ' + c.overdueDays + '일');
    if (c.wrong > 0) bits.push('오답 ' + c.wrong + '회');
    else if (!c.started) bits.push('아직 안 풂');
    return bits.join(' · ');
  }
  // #36574 — 진단 시트 하단 한 줄(내부 공식·숫자 노출 0)
  function achDiagNoteHTML() {
    return '<p class="achdiag-note">빈출도와 최근 학습 기록을 종합한 참고 지표예요. 실제 시험 점수를 보장하지 않아요.</p>';
  }
  // 개념 카드 묶음 — 태그: weak('약점 보강 필요') · todo('아직 안 푼 핵심') · doing('학습 중') · ''(표시 없음)
  //   [이 개념 바로 풀기 →] → #/study/concept/{si}/{conceptId} (해당 conceptId 문항만 단독 집중 출제)
  function achDiagConceptCardsHTML(si, list, tagKind, isTopSection, startNo) {
    var no0 = Math.max(1, Number(startNo) || 1);
    return list.map(function (c, i) {
      var w = Math.max(0, Math.min(100, Number(c.score) * 100));
      var tagTxt = tagKind === 'weak' ? '약점 보강 필요' : tagKind === 'todo' ? '아직 안 푼 핵심' : tagKind === 'doing' ? '학습 중' : '';
      var topCls = (i === 0 && isTopSection) ? ' top' : '';
      var href = '#/study/concept/' + si + '/' + encodeURIComponent(c.id);
      return '<div class="achdiag-crow' + topCls + (tagKind === 'weak' ? ' weak' : '') + '" data-cid="' + esc(c.id) + '" data-ui="' + (c.ui != null ? c.ui : '') + '" data-tag="' + tagKind + '">' +
        '<div class="achdiag-crow-top"><span class="achdiag-cno">' + (no0 + i) + '</span><span class="achdiag-cname">' + esc(c.path) + '</span><span class="achdiag-pct">' + Math.round(w) + '%</span></div>' +
        (tagTxt ? '<div class="achdiag-ctagline"><span class="achdiag-ctag ' + tagKind + '">' + tagTxt + '</span></div>' : '') +
        '<div class="achdiag-bar thin"><i style="width:' + w.toFixed(1) + '%"></i></div>' +
        '<div class="achdiag-crow-foot"><span class="achdiag-cmeta">' + esc(achDiagMetaBits(c)) + '</span>' +
          '<button type="button" class="achdiag-go concept" data-act="go" data-href="' + esc(href) + '" data-cid="' + esc(c.id) + '" aria-label="' + esc(c.label + ' 이 개념 바로 풀기') + '">이 개념 바로 풀기 →</button>' +
        '</div></div>';
    }).join('');
  }
  // 1단계 시트 — 차수/전체 과목별 진단 (제목: '1차 성취도 진단 · 12.6%' / 단일: '전체 성취도 진단 · 12.6%')
  //   · 진행도 3단계 분기 — 초기: "아직 대부분 미학습 상태예요. 빈출 과목부터 첫 문제를 풀어 보세요." (특정 과목·개념 단정 금지)
  function achDiagRoundSheetHTML(round) {
    var d = achDiagRoundData(round);
    var title = (d.titleName === '전체' ? '전체 성취도 진단' : d.titleName + ' 성취도 진단') + ' · ' + (d.ready ? achPct1(d.pct) : '0.0') + '%';
    var crit = d.failLine > 0 ? ('합격선 ' + d.passLine + '% · 과락선 ' + d.failLine + '%') : ('합격선 ' + d.passLine + '% · 과락 없음');
    var subTxt = d.stage === 'early'
      ? ('아직 학습을 시작하기 전 단계예요. 과목을 누르면 빈출 ★★★ 핵심 개념부터 차례대로 안내해요. (' + crit + ')')
      : (d.stage === 'mid'
        ? ('공부가 진행 중이에요. 실제로 틀렸거나 복습이 밀린 과목부터 보강해 보세요. (' + crit + ')')
        : ('성취도 낮은 순 — 가장 부족한 과목이 맨 위예요. 과목을 누르면 부족한 단원·개념을 짚어 드려요. (' + crit + ')'));
    var coach = '';
    if (d.stage === 'early') {
      coach = '<div class="achdiag-coach stage-early" id="achDiagCoach" data-stage="early"><span class="adc-ico" aria-hidden="true">🌱</span><span class="adc-txt"><b>학습 코치</b> 아직 대부분 미학습 상태예요. 빈출 과목부터 첫 문제를 풀어 보세요.</span></div>';
    } else if (d.stage === 'mid') {
      coach = '<div class="achdiag-coach stage-mid" id="achDiagCoach" data-stage="mid"><span class="adc-ico" aria-hidden="true">💪</span><span class="adc-txt"><b>약점 코치</b> 실제로 풀다가 틀렸거나 복습이 밀린 과목은 약점 보강 필요, 아직 안 푼 과목은 아직 안 푼 핵심이에요.</span></div>';
    } else {
      coach = '<div class="achdiag-coach stage-late" id="achDiagCoach" data-stage="late"><span class="adc-ico" aria-hidden="true">🩺</span><span class="adc-txt"><b>쪽집게 코치</b> 학습이 많이 진행됐어요! 남은 약점 과목부터 정밀 타격해 보세요.</span></div>';
    }
    var rows = d.rows.map(function (r) {
      var pctTxt = achPct1(r.pct);
      var w = Math.max(0, Math.min(100, r.pct));
      var chips = r.chips.map(function (c) { return '<span class="achdiag-chip ' + c.k + '">' + esc(c.t) + '</span>'; }).join('');
      var hot = r.hot ? '<div class="achdiag-hot">' + esc(r.hot) + '</div>' : '';
      return '<div class="achdiag-row' + (r.belowFail && r.stage !== 'early' ? ' warn' : '') + '" data-stage="' + r.stage + '" role="button" tabindex="0" data-act="ach-diag-subject" data-si="' + r.si + '" data-round="' + esc(d.round) + '" aria-label="' + esc(r.name + ' 성취도 ' + pctTxt + '% — 눌러서 학습 진단 보기') + '">' +
        '<div class="achdiag-row-top"><span class="achdiag-name">' + esc(r.name) + '</span><span class="achdiag-pct">' + pctTxt + '%</span>' +
          '<button type="button" class="achdiag-go" data-act="go" data-href="#/study/subject/' + r.si + '" aria-label="' + esc(r.name + ' 바로 풀기') + '">바로 풀기 →</button></div>' +
        '<div class="achdiag-bar"><i style="width:' + w.toFixed(1) + '%"></i>' + achFailTickHTML(d.failLine, 'achdiag-fail') + '</div>' +
        '<div class="achdiag-chips">' + chips + '</div>' + hot +
      '</div>';
    }).join('');
    return '<div class="sheet-grip"></div>' +
      '<div class="achdiag-head"><div><h3 id="achDiagTitle">' + esc(title) + '</h3>' +
        '<p class="sheet-sub">' + esc(subTxt) + '</p></div>' +
        '<button type="button" class="achdiag-close" id="achDiagClose" data-act="close-sheet" aria-label="진단 닫기">✕</button></div>' +
      coach +
      (rows ? '<div class="achdiag-list" id="achDiagList">' + rows + '</div>' : '<p class="achdiag-empty">성취도를 계산하고 있어요… 잠시 뒤 다시 열어 주세요.</p>') +
      achDiagNoteHTML();
  }
  // 2단계 시트 — 과목 진단(진행도 3단계 분기: 초기 학습 시작 안내 · 진행 중 약점 보강/아직 안 푼 핵심 구분 · 후반 쪽집게 코치)
  function achDiagSubjectSheetHTML(si, fromRound) {
    var d = achDiagSubjectData(si);
    if (!d) return '<div class="sheet-grip"></div><h3>과목을 찾을 수 없어요</h3>';
    var pctTxt = d.ready ? achPct1(d.pct) : '0.0';
    var stage = d.stage;
    var title = stage === 'early' ? (d.name + ' 학습 진단 · ' + pctTxt + '%')
      : stage === 'mid' ? (d.name + ' 약점 진단 · ' + pctTxt + '%')
      : (d.name + ' 부족 부분 진단 · ' + pctTxt + '%');
    var failPos = d.failLine > 0 ? d.failLine : 0;
    var back = fromRound ? '<button type="button" class="achdiag-back" data-act="ach-diag-round" data-round="' + esc(fromRound) + '">← ' + esc(fromRound) + ' 과목별 진단</button>' : '';
    var subTxt = stage === 'early'
      ? (d.name + '은 아직 공부를 시작하기 전 단계예요. 빈출 ★★★ 핵심 개념부터 차례대로 열어 보세요.')
      : stage === 'mid'
        ? (d.name + '에서 실제로 틀렸거나 복습이 밀린 개념은 약점 보강 필요, 아직 한 번도 안 푼 개념은 아직 안 푼 핵심으로 구분했어요.')
        : (d.name + '에서 지금 가장 부족한 개념과 소단원을 짚어 드려요.');
    var head = '<div class="sheet-grip"></div>' +
      '<div class="achdiag-head"><div><h3 id="achDiagTitle">' + esc(title) + '</h3>' +
        '<p class="sheet-sub">' + esc(subTxt) + (d.loaded ? '' : ' <span id="achDiagLoading">소단원 경로 확인 중…</span>') + '</p></div>' +
        '<button type="button" class="achdiag-close" id="achDiagClose" data-act="close-sheet" aria-label="진단 닫기">✕</button></div>' + back;
    var coach = '';
    if (stage === 'early') {
      coach = '<div class="achdiag-coach stage-early" id="achDiagCoach" data-stage="early"><span class="adc-ico" aria-hidden="true">🌱</span><span class="adc-txt"><b>학습 코치</b> 대체로 아직 공부가 시작 전이에요! 빈출 ★★★ 핵심 개념부터 차례대로 열어 보세요.</span></div>';
    } else if (stage === 'mid') {
      var wTop = d.weakConcepts[0];
      if (wTop) {
        coach = '<div class="achdiag-coach stage-mid" id="achDiagCoach" data-stage="mid"><span class="adc-ico" aria-hidden="true">💪</span><span class="adc-txt"><b>약점 코치</b> 실제로 풀다가 틀렸거나 복습이 밀린 「' + esc(wTop.path) + '」부터 보강해 보세요! (' + esc(achDiagMetaBits(wTop)) + ')</span></div>';
      } else {
        coach = '<div class="achdiag-coach stage-mid" id="achDiagCoach" data-stage="mid"><span class="adc-ico" aria-hidden="true">💪</span><span class="adc-txt"><b>약점 코치</b> 아직 틀린 개념은 없어요. 아직 안 푼 핵심 개념부터 차례대로 열어 보세요.</span></div>';
      }
    } else {
      var hot = d.concepts.length ? d.concepts[0] : null;
      coach = hot
        ? '<div class="achdiag-coach stage-late" id="achDiagCoach" data-stage="late"><span class="adc-ico" aria-hidden="true">🩺</span><span class="adc-txt"><b>쪽집게 코치</b> 지금 가장 급한 건 「' + esc(hot.path) + '」이에요! (' + esc(achDiagStars(hot.tier) + (hot.calc ? ' · 계산형' : '')) + ')</span></div>'
        : '';
    }
    var conceptsHtml = '';
    if (d.allMaster) {
      conceptsHtml = '';
    } else if (stage === 'early') {
      var earlyList = d.todoConcepts.slice(0, 5);
      if (earlyList.length) {
        conceptsHtml = '<div class="achdiag-sec-title" id="achDiagConceptTitle">🎯 빈출 ★★★ 핵심 개념 TOP ' + earlyList.length + '</div>' +
          '<div class="achdiag-concepts" id="achDiagConcepts">' + achDiagConceptCardsHTML(si, earlyList, 'todo', true) + '</div>';
      } else {
        conceptsHtml = '<div class="achdiag-sec-title" id="achDiagConceptTitle">🎯 빈출 ★★★ 핵심 개념</div><p class="achdiag-empty" id="achDiagConcepts">아직 안 푼 핵심 개념이 없어요.</p>';
      }
    } else if (stage === 'mid') {
      var weakList = d.weakConcepts.slice(0, 5);
      var todoList = d.todoConcepts.slice(0, 5);
      var doingList = (!weakList.length && !todoList.length) ? d.doingConcepts.slice(0, 5) : [];
      var secs = [];
      if (weakList.length) secs.push({ kind: 'weak', head: '💪 약점 보강 필요 TOP ' + weakList.length, list: weakList, top: true });
      if (todoList.length) secs.push({ kind: 'todo', head: '🌱 아직 안 푼 핵심 개념 TOP ' + todoList.length, list: todoList, top: !secs.length });
      if (doingList.length) secs.push({ kind: 'doing', head: '📘 학습 중 개념 TOP ' + doingList.length, list: doingList, top: !secs.length });
      if (secs.length) {
        conceptsHtml = '<div class="achdiag-sec-title" id="achDiagConceptTitle">' + (weakList.length ? '🎯 지금 보강할 개념' : '🎯 빈출 ★★★ 핵심 개념') + '</div>' +
          '<div class="achdiag-concepts" id="achDiagConcepts">' + secs.map(function (sec) {
            return '<div class="achdiag-subhead" data-kind="' + sec.kind + '">' + esc(sec.head) + '</div>' + achDiagConceptCardsHTML(si, sec.list, sec.kind, sec.top);
          }).join('') + '</div>';
      } else {
        conceptsHtml = '<div class="achdiag-sec-title" id="achDiagConceptTitle">🎯 빈출 ★★★ 핵심 개념</div><p class="achdiag-empty" id="achDiagConcepts">지금은 보강할 개념이 없어요.</p>';
      }
    } else {
      var topN = d.concepts.slice(0, 5);
      if (topN.length) {
        conceptsHtml = '<div class="achdiag-sec-title" id="achDiagConceptTitle">🎯 쪽집게 부족 개념 TOP ' + topN.length + '</div>' +
          '<div class="achdiag-concepts" id="achDiagConcepts">' + topN.map(function (c, i) {
            return achDiagConceptCardsHTML(si, [c], c.tag || '', i === 0, i + 1);
          }).join('') + '</div>';
      } else {
        conceptsHtml = '<div class="achdiag-sec-title" id="achDiagConceptTitle">🎯 쪽집게 부족 개념 TOP 5</div><p class="achdiag-empty" id="achDiagConcepts">지금은 마스터하지 못한 개념이 없어요.</p>';
      }
    }
    var units = d.units.filter(function (u) { return u.pct < 100; }).slice(0, 5);
    var unitsHtml = '';
    if (d.allMaster) {
      unitsHtml = '<div class="achdiag-done" id="achDiagDone"><span class="ad-ico" aria-hidden="true">🎉</span><b>🎉 모든 단원을 마스터했어요! 복습만 가볍게 챙기세요!</b></div>';
    } else if (units.length) {
      var unitTitle = stage === 'early' ? '📚 남은 소단원 TOP ' : (stage === 'mid' ? '📚 보강할 소단원 TOP ' : '📚 부족한 소단원 TOP ');
      unitsHtml = '<div class="achdiag-sec-title" id="achDiagUnitTitle">' + unitTitle + units.length + '</div>' +
        '<div class="achdiag-units" id="achDiagUnits">' + units.map(function (u) {
          var w = Math.max(0, Math.min(100, u.pct));
          return '<div class="achdiag-unit' + (u.belowFail ? ' warn' : '') + '" data-ui="' + u.ui + '">' +
            '<div class="achdiag-unit-top"><span class="achdiag-unit-name">' + esc(u.name) + '</span><span class="achdiag-pct">' + achPct1(u.pct) + '%</span></div>' +
            '<div class="achdiag-bar thin"><i style="width:' + w.toFixed(1) + '%"></i>' + achFailTickHTML(failPos, 'achdiag-fail') + '</div>' +
            '<div class="achdiag-unit-foot"><span class="achdiag-left">남은 핵심 개념 ' + u.left + '개' + (u.concepts ? ' / ' + u.concepts + '개' : '') + '</span>' +
              '<button type="button" class="achdiag-go unit" data-act="go" data-href="#/study/unit/' + si + '/' + u.ui + '" aria-label="' + esc(u.name + ' 이 단원 바로 풀기') + '">이 단원 바로 풀기 →</button></div></div>';
        }).join('') + '</div>';
    }
    var pts = '';
    if (d.total > 0) {
      var ptTitle = stage === 'early' ? '🧩 남은 핵심 포인트' : (stage === 'mid' ? '🧩 보강할 핵심 포인트' : '🧩 부족한 핵심 포인트');
      pts = '<div class="achdiag-points" id="achDiagPoints"><div class="achdiag-pt-title">' + ptTitle + '</div>' +
        '<div class="achdiag-pt"><span>빈출(★★★) 미마스터</span><b>' + d.starMiss + '개</b></div>' +
        '<div class="achdiag-pt"><span>계산형 미마스터</span><b>' + d.calcMiss + '개</b></div>' +
        '<div class="achdiag-pt"><span>복습 지연</span><b>' + d.decayN + '개</b></div></div>';
    }
    return head + coach + (d.allMaster ? unitsHtml + pts : conceptsHtml + unitsHtml + pts) + achDiagNoteHTML();
  }

  // ───────────────────────────────────────────────────── 🔥 오늘의 처방 15문제 · 🎧 내 약점 10분 오디오북
  //   · 처방: ① 망각곡선 복습 도래(감점 위험 — SRS 복습 기한 + 🧠 마스터 기억 유지 도래) → ② 빈출(★★★) 미마스터 개념 → ③ 그 외 미마스터 개념 → ④ 남은 문항 보충
  //   · 약점 오디오북: 오답노트·미마스터(0.5·0.7) 개념의 황금 아나운서 음성 OX 문항만 — 약 10분(600초) 예산으로 연속 재생. 약점이 0개면 빈출(★★★) 미풀이로 안내 후 실행
  function buildPrescriptionEntries(limit) {
    var lim = Math.max(1, Number(limit) || 15);
    var idx = achBuildIndex();
    var store = achStore();
    var all = [], byId = {};
    (S.meta.subjects || []).forEach(function (su) {
      var pay = S.subjects[su.si]; if (!pay) return;
      subjectEntries(pay, su.si).forEach(function (en) { all.push(en); byId[en.it.id] = en; });
    });
    var picked = [], used = {};
    function addEntry(en, tag) {
      if (!en || used[en.it.id] || picked.length >= lim) return false;
      used[en.it.id] = true;
      picked.push({ it: en.it, si: en.si, ui: en.ui, _rx: tag });
      return true;
    }
    var dueN = 0, starN = 0, fillN = 0;
    // ① 망각곡선 복습 도래 — 틀리면 감점 위험
    var dueList = srsDueList(todayKST()).map(function (x) { return byId[x.id]; }).filter(Boolean);
    dueList.sort(function (a, b) { return (Number((S.srs[b.it.id] || {}).lapses) || 0) - (Number((S.srs[a.it.id] || {}).lapses) || 0); });
    dueList.forEach(function (en) { if (addEntry(en, 'due')) dueN += 1; });
    if (picked.length < lim) {
      masteryDueList(Date.now()).forEach(function (x) {
        if (picked.length >= lim) return;
        var cands = masterConceptEntries(x.cid), pick = null;
        for (var a = 0; a < cands.length; a++) {
          var id = cands[a].it.id;
          if (byId[id] && !used[id]) { pick = byId[id]; if (id === x.m.lastQid) break; }
        }
        if (pick && addEntry(pick, 'due')) dueN += 1;
      });
    }
    function conceptOrder(minTier) {
      if (!idx) return [];
      return idx.list.filter(function (c) { return c.tier >= minTier && achScoreOf(store[c.id]) < ACH_SCORE_MASTER; })
        .sort(function (x, y) {
          var sx = achScoreOf(store[x.id]), sy = achScoreOf(store[y.id]);
          if (sx !== sy) return sx - sy;
          if (x.tier !== y.tier) return y.tier - x.tier;
          return (y.weight - x.weight) || (x.si - y.si);
        });
    }
    function takeByConcept(minTier, tag) {
      conceptOrder(minTier).forEach(function (c) {
        if (picked.length >= lim) return;
        var en = null, pay = S.subjects[c.si];
        if (pay) {
          for (var ui = 0; ui < pay.units.length && !en; ui++) {
            var items = (pay.units[ui] && pay.units[ui].items) || [];
            for (var k = 0; k < items.length; k++) {
              var it = items[k];
              if (it && it.conceptId === c.id && byId[it.id] && !used[it.id]) { en = byId[it.id]; break; }
            }
          }
        }
        if (en && addEntry(en, tag)) { if (tag === 'star') starN += 1; else fillN += 1; }
      });
    }
    takeByConcept(3, 'star');              // ② 빈출 ★★★ 미마스터
    if (picked.length < lim) takeByConcept(1, 'weak');   // ③ 그 외 미마스터(0.0·0.5·0.7)
    if (picked.length < lim) {             // ④ 부족하면 풀 수 있는 만큼 안전하게 보충
      var rest = all.filter(function (en) { return !used[en.it.id]; });
      shuffle(rest);
      rest.forEach(function (en) { if (addEntry(en, 'fill')) fillN += 1; });
    }
    var parts = [];
    if (dueN) parts.push('복습 도래 ' + dueN);
    if (starN) parts.push('빈출 ★★★ ' + starN);
    if (fillN) parts.push('미마스터·보충 ' + fillN);
    var sub = (parts.length ? parts.join(' · ') + ' · ' : '') + picked.length + '문제';
    return { entries: picked, sub: sub, due: dueN, star: starN, fill: fillN };
  }

  function buildWeakAudioEntries() {
    var idx = achBuildIndex();
    var store = achStore();
    var wrong = (S.progress && S.progress.wrong) || {};
    var where = (S.progress && S.progress.where) || {};
    var mastery = S.mastery || {};
    var srsMap = S.srs || {};
    var weak = [], starPool = [];
    (S.meta.subjects || []).forEach(function (su) {
      var pay = S.subjects[su.si]; if (!pay || !pay.units) return;
      pay.units.forEach(function (u, ui) {
        (u.items || []).forEach(function (it) {
          if (!it || it.qt !== 'ox') return;
          var info = audioInfo(it); if (!info) return;
          var cid = it.conceptId || '';
          var st = cid ? achNormState(store[cid]) : achBlankState();
          var w = wrong[it.id];
          var m = cid ? mastery[cid] : null;
          var tier = achTierFromStars(it.stars);
          var secs = Math.max(5, Number(info.e ? info.e[1] : info.q[1]) - Number(info.q[0]));
          var wc = w ? (Number(w.wrongCount) || 1) : 0;
          var weakConcept = (cid && st.score > 0 && st.score < ACH_SCORE_MASTER) || (m && m.status !== 'mastered' && ((Number(m.wrongCount) || 0) > 0 || Number(m.streak) >= 1));
          var en = { it: it, si: su.si, ui: ui };
          if (w || weakConcept) {
            var sc = wc * 100 + (st.score > 0 && st.score < 1 ? (0.8 - st.score) * 60 : 0) + tier * 5 + ((Number((srsMap[it.id] || {}).lapses) || 0) * 8);
            weak.push({ en: en, score: sc, secs: secs });
          } else if (tier >= 3 && !where[it.id] && st.score === 0) {
            starPool.push({ en: en, score: tier * 10, secs: secs });
          }
        });
      });
    });
    var fallback = false, pool = weak;
    if (!pool.length) { fallback = true; pool = starPool; }
    pool.sort(function (a, b) { return b.score - a.score; });
    var picked = [], total = 0, CAP = 600, MAXN = 30;
    for (var i = 0; i < pool.length && picked.length < MAXN; i++) {
      if (picked.length && total + pool[i].secs > CAP) continue;
      picked.push(pool[i].en); total += pool[i].secs;
      if (total >= CAP) break;
    }
    return { items: picked, fallback: fallback, estSec: total };
  }

  function viewWeakListen(token) {
    if (S.listen && S.listen.weak) return Promise.resolve(renderListenHTML());
    var sis = ((S.meta && S.meta.subjects) || []).filter(function (su) { return su.total > 0; }).map(function (su) { return su.si; });
    return Promise.all(sis.map(function (si) { return ensureSubject(si); })).then(function () {
      if (token !== S.renderToken) return null;
      if (S.listen && S.listen.weak) return renderListenHTML();
      var b = buildWeakAudioEntries();
      S.listen = { weak: true, si: null, ui: null, items: b.items, idx: 0, phase: 'idle', answered: false, ok: null, playing: false, token: 0,
        repeatTimer: null, repeatDueAt: 0, repeatDelay: 0, weakFallback: !!b.fallback, estSec: b.estSec };
      return renderListenHTML();
    });
  }

  function prepareStudy(route, token) {
    var key = route.hash;
    // 같은 화면의 세션이 살아 있으면 그대로 이어 간다 — 단원·과목·이어 풀기 세션은 완주(finished)한 뒤에도 유지해 완료 화면(viewFinish)을 보여 준다.
    //   (완료 화면의 [다음 단원: ○○○ →]·[과목으로]·[홈으로] 버튼은 data-act="go" 가 S.session=null 후 이동 · 다시 들어오면 onHashChange 가 S.session 을 비워 새 세션)
    //   · 오답·자투리 등 나머지 모드는 예전처럼 완주 뒤 다시 만들어진다(오답노트 유형 0건 안내 등).
    if (S.session && S.session.key === key && !S.session.typeEmpty
        && (!S.session.finished || S.session.mode === 'unit' || S.session.mode === 'subject' || S.session.mode === 'resume' || S.session.mode === 'concept')) return Promise.resolve(S.session);
    var p = route.params;
    var mode = p.mode;
    var chain;
    if (mode === 'unit' || mode === 'resume') {
      var si, ui, startId = null;
      if (mode === 'resume') {
        var last = S.progress.last;
        if (last && S.meta.subjects[last.si]) { si = last.si; ui = last.ui; startId = last.id; }
        else { si = 0; ui = 0; }
      } else { si = p.si; ui = p.ui; }
      chain = ensureSubject(si).then(function (pay) {
        var su = S.meta.subjects[si];
        var u = pay.units[ui];
        if (!su || !u) throw new Error('단원을 찾을 수 없어요.');
        var allEntries = unitEntries(pay, si, ui);
        var ess = essenceOn();
        var entries = ess ? filterEssenceEntries(allEntries) : allEntries.slice();
        // 🔀 출제 순서 — 소분류(단원) 안 문항만 다룬다(단원 순서 1→2→3… 는 그대로).
        //   · 단원 새로 들어가기(mode 'unit'): orderMode 'random' 이면 단원 안 문항만 Fisher-Yates 로 새로 섞는다(들어갈 때마다 새 순서).
        //   · 이어 풀기(mode 'resume'): 섞지 않고 저장해 둔 세션 순서/위치 그대로 → 진도가 꼬이지 않는다.
        //     (orderMode 'seq' 로 바꾸면 원래 순서로 돌아가고, 그 위치의 문항부터 이어 간다)
        if (mode === 'resume') {
          if (orderMode() === 'random' && startId) entries = applyStoredOrder(entries, si, ui);
        } else {
          entries = orderShuffle(entries);
        }
        if (!entries.length && !allEntries.length && typeHiddenIn(unitCounts(si, su.units[ui]))) {
          // 현재 켜 둔 유형을 껴서 이 단원 문항이 0건 — 안내 + [모든 유형 켜기] 원클릭 복구
          return newSession({
            key: key, mode: 'unit', si: si, ui: ui, title: u.name, sub: su.name + ' · ' + su.round,
            queue: [], total: 0, typeEmpty: true, typeEmptyKind: 'unit',
          });
        }
        var hidU = hiddenCountIn(si, ui);
        if (!entries.length && !allEntries.length && hidU > 0) {
          // 👁 이 단원 문항을 전부 숨김 — '숨긴 문제만 남았어요 → 복원하기' 안내
          return newSession({
            key: key, mode: 'unit', si: si, ui: ui, title: u.name, sub: su.name + ' · ' + su.round,
            queue: [], total: 0, hiddenEmpty: true, hiddenEmptyKind: 'unit', hiddenN: hidU,
          });
        }
        var unitRawN = 0;
        (pay.units[ui].items || []).forEach(function (it0) { if (qtVisible(it0.qt || 'ox', si)) unitRawN += 1; });
        if (ess && !entries.length && diffOn() && allEntries.length > 0) {
          // 🎚️ 난이도 필터 안에는 문항이 있지만 그중 엑기스가 0문항 — 이유 안내 + [전체 난이도로 보기]
          return newSession({
            key: key, mode: 'unit', si: si, ui: ui, title: u.name, sub: su.name + ' · ' + su.round + ' · 난이도 ' + diffLabel(diffMode()),
            queue: [], total: allEntries.length, essenceEmpty: true, essenceDiffEmpty: true, diffKey: diffMode(),
            essenceAllTotal: essenceUnitCountAll(si, ui),
          });
        }
        if (!entries.length && diffOn() && allEntries.length === 0 && unitRawN > 0) {
          // 🎚️ 난이도 필터로 이 단원 문항이 0건 — 안내 + [전체(골고루)로 보기]
          return newSession({
            key: key, mode: 'unit', si: si, ui: ui, title: u.name, sub: su.name + ' · ' + su.round + ' · 난이도 ' + diffLabel(diffMode()),
            queue: [], total: unitRawN, diffEmpty: true, diffEmptyKind: 'unit',
          });
        }
        if (ess && !entries.length) {
          // 0문항 단원 폴백 — 이 단원에는 엑기스 핵심 문항이 없다
          return newSession({
            key: key, mode: 'unit', si: si, ui: ui, title: u.name, sub: su.name + ' · ' + su.round + ' · ' + studyModeTag() + ' 핵심',
            queue: [], total: allEntries.length, essenceEmpty: true,
          });
        }
        var startIdx = 0;
        if (startId) {
          for (var i = 0; i < entries.length; i++) if (entries[i].it.id === startId) { startIdx = i; break; }
        }
        var subTxt = su.name + ' · ' + su.round + (ess ? ' · ' + studyModeTag() + ' ' + entries.length + '문제' : '');
        var sess = newSession({
          key: key, mode: 'unit', si: si, ui: ui, title: u.name, sub: subTxt,
          queue: entries.slice(startIdx), total: entries.length,
          stats: { done: startIdx, correct: 0, wrong: 0 },
        });
        return sess;
      });
    } else if (mode === 'subject') {
      var si2 = p.si;
      chain = ensureSubject(si2).then(function (pay) {
        var su = S.meta.subjects[si2];
        if (!su) throw new Error('과목을 찾을 수 없어요.');
        var allEntries2 = subjectEntries(pay, si2);
        var ess2 = essenceOn();
        var entries2 = ess2 ? filterEssenceEntries(allEntries2) : allEntries2;
        if (!entries2.length && !allEntries2.length && typeHiddenIn(suCounts(su))) {
          return newSession({
            key: key, mode: 'subject', si: si2, ui: null, title: su.name, sub: su.round,
            queue: [], total: 0, typeEmpty: true, typeEmptyKind: 'subject',
          });
        }
        var hidS = hiddenCountIn(si2, null);
        if (!entries2.length && !allEntries2.length && hidS > 0) {
          // 👁 이 과목 문항을 전부 숨김 — '숨긴 문제만 남았어요 → 복원하기' 안내
          return newSession({
            key: key, mode: 'subject', si: si2, ui: null, title: su.name, sub: su.round,
            queue: [], total: 0, hiddenEmpty: true, hiddenEmptyKind: 'subject', hiddenN: hidS,
          });
        }
        var subjRawN = 0;
        (pay.units || []).forEach(function (u0) { (u0.items || []).forEach(function (it0) { if (qtVisible(it0.qt || 'ox', si2)) subjRawN += 1; }); });
        if (ess2 && !entries2.length && diffOn() && allEntries2.length > 0) {
          // 🎚️ 난이도 필터 안에는 문항이 있지만 그중 엑기스가 0문항 — 이유 안내 + [전체 난이도로 보기]
          return newSession({
            key: key, mode: 'subject', si: si2, ui: null, title: su.name + ' ' + studyModeTagShort() + ' 핵심', sub: su.round + ' · 난이도 ' + diffLabel(diffMode()),
            queue: [], total: allEntries2.length, essenceEmpty: true, essenceEmptySubject: true, essenceDiffEmpty: true, diffKey: diffMode(),
            essenceAllTotal: essenceSubjectCountAll(si2),
          });
        }
        if (!entries2.length && diffOn() && allEntries2.length === 0 && subjRawN > 0) {
          // 🎚️ 난이도 필터로 이 과목 문항이 0건 — 안내 + [전체(골고루)로 보기]
          return newSession({
            key: key, mode: 'subject', si: si2, ui: null, title: su.name, sub: su.round + ' · 난이도 ' + diffLabel(diffMode()),
            queue: [], total: subjRawN, diffEmpty: true, diffEmptyKind: 'subject',
          });
        }
        if (ess2 && !entries2.length) {
          return newSession({
            key: key, mode: 'subject', si: si2, ui: null, title: su.name + ' ' + studyModeTagShort() + ' 핵심', sub: su.round + ' · ' + studyModeTag() + ' 핵심',
            queue: [], total: allEntries2.length, essenceEmpty: true, essenceEmptySubject: true,
          });
        }
        // 🔀 출제 순서 — 과목 상세 [바로 풀기 →](#/study/subject/{si})
        //   · orderMode 'random'(기본): 과목 전체 문항(단원 경계 포함)을 Fisher-Yates 로 섞어 출제
        //   · orderMode 'seq': 단원 1→2→3… 원래 순서 그대로(과목 단원 목록 순서 · 단원 안 문항도 원래 순서)
        entries2 = orderShuffle(entries2);
        // 이어 풀기 지점(같은 과목에서 마지막으로 풀던 문항)이 있으면 그 문항부터 이어서 — 없으면 1번부터
        var rotIdx = 0;
        var lastP = S.progress.last;
        if (lastP && Number(lastP.si) === Number(si2) && lastP.id) {
          for (var lpi = 0; lpi < entries2.length; lpi++) if (entries2[lpi].it.id === lastP.id) { rotIdx = lpi; break; }
        }
        if (rotIdx > 0) entries2 = entries2.slice(rotIdx).concat(entries2.slice(0, rotIdx));
        return newSession({
          key: key, mode: 'subject', si: si2, ui: null,
          title: su.name + (ess2 ? ' ' + studyModeTagShort() + ' 핵심' : ' 전체'),
          sub: su.round + (ess2 ? ' · ' + studyModeTag() + ' 핵심 ' + entries2.length + '문제' : ' · 과목 전체 섞어 풀기'),
          queue: entries2, total: entries2.length,
          stats: { done: rotIdx, correct: 0, wrong: 0 },
        });
      });
    } else if (mode === 'concept') {
      // 🎯 conceptId 단독 집중 출제 — #/study/concept/{si}/{conceptId}
      //   · 해당 개념(conceptId)의 문항만 모아 집중 풀이 — 진행률·오답노트·망각곡선(SRS)·학업성취도·마스터 모드는 recordAnswer 공통 경로로 그대로 반영
      //   · 매핑 문항이 0개면(예외 방어) viewConceptEmpty — 친절 안내 + 해당 소단원(없으면 과목) 전체 풀기
      var siC = Number(p.si), cidC = String(p.cid || '');
      chain = ensureSubject(siC).then(function (pay) {
        var suC = S.meta.subjects[siC];
        if (!suC) throw new Error('과목을 찾을 수 없어요.');
        var cnameC = '', unitNameC = '', anyUi = null;
        var allC = conceptFocusEntries((pay && pay.units) || [], siC, cidC);
        var idxC = achBuildIndex();
        var cMeta = (idxC && idxC.map && idxC.map[cidC]) ? idxC.map[cidC] : null;
        if (cMeta) cnameC = achConceptLabel(cMeta);
        if (!cnameC && allC.length) cnameC = String(allC[0].it.conceptName || allC[0].it.concept || '').trim();
        // 대표 소단원: ① 과목 JSON 문항 최다 단원 ② ach-index 단원 매핑에서 찾은 단원 ③ 없으면 과목 전체
        if (allC.length) {
          var bestU = achDiagItemUnitBest(siC);
          anyUi = (bestU && bestU[cidC] != null) ? bestU[cidC] : allC[0].ui;
        } else {
          if (cMeta) {
            var puC = achDiagConceptUnit(siC, cMeta, idxC, null);
            if (puC && puC.confident && puC.ui != null) anyUi = puC.ui;
          }
          if (anyUi == null && idxC && idxC.unitMap && idxC.unitMap[String(siC)]) {
            var umC = idxC.unitMap[String(siC)], kk;
            for (kk in umC) { if (Object.prototype.hasOwnProperty.call(umC, kk) && umC[kk] && umC[kk].indexOf(cidC) >= 0) { anyUi = Number(kk); break; } }
          }
        }
        if (anyUi != null && suC.units && suC.units[anyUi]) unitNameC = String(suC.units[anyUi].name || '');
        var entriesC = allC.filter(function (en) { return qtVisible(en.it.qt || 'ox', en.si) && diffVisible(en.it); });
        if (!entriesC.length) {
          return newSession({
            key: key, mode: 'concept', si: siC, ui: anyUi, cid: cidC, title: cnameC || '개념 집중', unitName: unitNameC, focusN: 0,
            sub: suC.name + ' · 집중 0문제', queue: [], total: 0, conceptEmpty: true,
          });
        }
        // 🔀 출제 순서 — 랜덤(기본)이면 이 개념 문항만 새로 섞는다 · 순서대로(seq)면 원래 순서 그대로
        if (orderMode() !== 'seq') entriesC = orderShuffle(entriesC);
        return newSession({
          key: key, mode: 'concept', si: siC, ui: anyUi, cid: cidC,
          title: cnameC || '핵심 개념', unitName: unitNameC, focusN: entriesC.length,
          sub: suC.name + ' · 집중 ' + entriesC.length + '문제',
          queue: entriesC, total: entriesC.length,
        });
      });
    } else if (mode === 'quick') {
      // 자투리 N분 — 전 과목에서 랜덤 quickCount문제 (클래스카드·산타토익식 1탭 시작)
      var need = Math.max(1, featInt('quickCount', 10));
      var sis = S.meta.subjects.filter(function (su) { return su.total > 0; }).map(function (su) { return su.si; });
      chain = (function () {
        var picked = [];
        var order = shuffle(sis.slice());
        var pr = Promise.resolve();
        order.forEach(function (si3) {
          pr = pr.then(function () {
            if (picked.length >= need) return null;
            return ensureSubject(si3).then(function (pay) {
              var ents = subjectEntries(pay, si3);
              if (essenceOn()) ents = filterEssenceEntries(ents);
              ents = shuffle(ents).slice(0, need - picked.length);
              picked = picked.concat(ents);
            });
          });
        });
        return pr.then(function () {
          return newSession({
            key: key, mode: 'quick', si: null, ui: null,
            title: '자투리 ' + featInt('quickMinutes', 5) + '분',
            sub: (essenceOn() ? studyModeTag() + ' · ' : '') + '전 과목 랜덤 ' + picked.length + '문제',
            queue: picked, total: picked.length, typeEmpty: !picked.length && typeHiddenIn(examCounts()), typeEmptyKind: 'quick',
            diffEmpty: !picked.length && diffOn(), diffEmptyKind: 'quick',
          });
        });
      })();
    } else if (mode === 'prescription') {
      // 🔥 오늘의 처방 15문제 — 망각곡선 복습 도래(감점 위험) + 빈출(★★★) 미마스터 개념 자동 조합 1탭 세션
      var rxSis = (S.meta.subjects || []).filter(function (su) { return su.total > 0; }).map(function (su) { return su.si; });
      chain = Promise.all(rxSis.map(function (si5) { return ensureSubject(si5); })).then(function () {
        var rx = buildPrescriptionEntries(15);
        return newSession({
          key: key, mode: 'prescription', si: null, ui: null,
          title: '오늘의 처방 15문제',
          sub: rx.sub,
          queue: rx.entries, total: rx.entries.length,
          typeEmpty: !rx.entries.length && typeHiddenIn(examCounts()), typeEmptyKind: 'prescription',
        });
      });
    } else if (mode === 'trial') {
      chain = pickTrialEntries().then(function (picked) {
        var st = trialState();
        if (st.ids && st.ids.length) {
          var byId = {};
          picked.forEach(function (e) { byId[e.it.id] = e; });
          var ordered = [];
          st.ids.forEach(function (id) { if (byId[id]) ordered.push(byId[id]); });
          if (ordered.length === st.ids.length) picked = ordered;
        }
        return newSession({
          key: key, mode: 'trial', si: null, ui: null,
          title: '맛보기 체험', sub: '매일 무료 ' + picked.length + '문제 · ' + (S.meta ? S.meta.name : ''),
          queue: picked, total: picked.length, typeEmpty: !picked.length, typeEmptyKind: 'trial',
          trialIds: picked.map(function (e) { return e.it.id; }),
          trialItems: picked.map(function (e) { return { id: e.it.id, qt: e.it.qt, subject: e.subject, unit: e.unit }; }),
        });
      });
    } else if (mode === 'review') {
      // 망각곡선 자동 복습 — dueDate <= 오늘인 문항만 모아 복습 대기 큐를 만든다 (오래 묵은 것·오답 이력 우선)
      // 선택한 유형(reviewType)이 있으면 그 유형만 큐에 담는다 · 유형이 0건이면 viewReviewTypeEmpty 로 안내.
      // 🧠 마스터 기억 유지 복습 — mastered 개념 중 nextDueAt(7일→30일) 도래분은 같은 개념 문항 1개를 자동 출제한다.
      var due = srsDueList(todayKST());
      var rvT = reviewTypeSel();
      var dueCounts = reviewDueTypeCounts();
      var mdue = masteryDueList(Date.now());
      var sisR = [];
      due.forEach(function (x) {
        if (isHiddenId(x.id)) return;
        var w = S.progress.where[x.id];
        if (w && sisR.indexOf(w[0]) < 0) sisR.push(w[0]);
      });
      if (mdue.length) {
        (S.meta.subjects || []).forEach(function (su) { if (sisR.indexOf(su.si) < 0) sisR.push(su.si); });
      }
      chain = Promise.all(sisR.map(function (si6) { return ensureSubject(si6); })).then(function () {
        var entries = [];
        var usedIds = {};
        due.forEach(function (x) {
          if (isHiddenId(x.id)) return;
          var w = S.progress.where[x.id];
          if (!w) return;
          var pay = S.subjects[w[0]];
          if (!pay) return;
          var u = pay.units[w[1]];
          if (!u) return;
          var it = null;
          for (var i = 0; i < u.items.length; i++) if (u.items[i].id === x.id) { it = u.items[i]; break; }
          if (!it) return;
          var qtv = it.qt || w[2] || 'ox';
          if (qtv === 'short' && !subjectAllowsShort(w[0])) return;
          if (rvT !== 'all' && qtv !== rvT) return;
          entries.push({ it: it, si: w[0], ui: w[1] });
          usedIds[it.id] = true;
        });
        // 🧠 마스터 기억 유지 복습 — 개념마다 1문항(마지막으로 본 문항 우선, 없으면 같은 개념의 보이는 문항)
        mdue.forEach(function (x) {
          var cands = masterConceptEntries(x.cid);
          function pickable(c) {
            if (!c || !c.it || usedIds[c.it.id] || isHiddenId(c.it.id)) return false;
            if (!qtVisible(c.it.qt || 'ox', c.si)) return false;
            if (rvT !== 'all' && (c.it.qt || 'ox') !== rvT) return false;
            return true;
          }
          var pick = null;
          for (var a = 0; a < cands.length; a++) {
            if (cands[a].it.id === x.m.lastQid) { if (pickable(cands[a])) pick = cands[a]; break; }
          }
          if (!pick) {
            for (var b = 0; b < cands.length; b++) { if (pickable(cands[b])) { pick = cands[b]; break; } }
          }
          if (!pick) return;
          usedIds[pick.it.id] = true;
          entries.push({ it: pick.it, si: pick.si, ui: pick.ui, _isMasteryReview: true, _masteryReviewName: x.conceptName || pick.it.conceptName || '' });
        });
        var mCnt = 0;
        entries.forEach(function (en) { if (en && en._isMasteryReview) mCnt += 1; });
        return newSession({
          key: key, mode: 'review', si: null, ui: null,
          title: '오늘의 망각곡선 복습',
          sub: (rvT === 'all' ? '' : RV_LABEL[rvT] + '만 · ') + '복습 대기 ' + entries.length + '문제' + (mCnt ? ' (🧠 기억 유지 ' + mCnt + ')' : '') + ' · 맞히면 다음 복습일이 뒤로 밀려요',
          queue: entries, total: entries.length,
          reviewTypeEmpty: !entries.length && rvT !== 'all' && rvCountsTotal(dueCounts) > 0,
        });
      });
    } else if (mode === 'weak10') {
      // 🧭 오답노트 + 약점 코치 — [약점 10문제만 바로 잡기 →] 1탭 세션
      //   보강 개념 TOP 3의 오답 → 같은 개념의 다른 문항(안 본 문항 우선) → 나머지 오답 순으로 최대 10문제 · 맞히면 오답노트에서 지워져요(isWrongMode)
      var wkSis = [];
      Object.keys(S.progress.wrong || {}).forEach(function (id) {
        var w = S.progress.wrong[id]; if (w && wkSis.indexOf(w.si) < 0) wkSis.push(w.si);
      });
      chain = Promise.all(wkSis.map(function (si7) { return ensureSubject(si7); })).then(function () {
        var wk = buildWeak10Entries(10);
        var wkTop = (wk.diag && wk.diag.topConcepts) ? wk.diag.topConcepts.length : 0;
        return newSession({
          key: key, mode: 'weak10', si: null, ui: null,
          title: '약점 10문제 바로 잡기',
          sub: wk.entries.length
            ? ('보강 개념 TOP ' + Math.min(3, wkTop) + ' · ' + wk.entries.length + '문제 — 맞히면 오답노트에서 지워져요')
            : '지금은 모을 약점 문항이 없어요',
          queue: wk.entries, total: wk.entries.length, isWrongMode: true,
          wrongEmpty: !wk.entries.length,
        });
      });
    } else if (mode === 'wrong') {
      var wrongs = Object.keys(S.progress.wrong).map(function (id) { return S.progress.wrong[id]; });
      var wt = wrongTypeSel();
      var filtered = wrongs.filter(function (w) {
        if (isHiddenId(w.id)) return false;
        if (p.si == null) return true;
        return w.si === p.si && (p.ui == null || w.ui === p.ui);
      });
      filtered.sort(function (a, b) { return (a.addedAt || 0) - (b.addedAt || 0); });
      var sis2 = [];
      filtered.forEach(function (w) { if (sis2.indexOf(w.si) < 0) sis2.push(w.si); });
      chain = Promise.all(sis2.map(function (si4) { return ensureSubject(si4); })).then(function () {
        var entries = [];
        filtered.forEach(function (w) {
          var pay = S.subjects[w.si];
          if (!pay) return;
          var u = pay.units[w.ui];
          if (!u) return;
          var it = null;
          for (var i = 0; i < u.items.length; i++) if (u.items[i].id === w.id) { it = u.items[i]; break; }
          if (!it) return;
          var qtw = it.qt || w.qt || 'ox';
          if (qtw === 'short' && !subjectAllowsShort(w.si)) return;
          if (wt !== 'all' && qtw !== wt) return; // 선택한 유형의 오답만 큐에 담는다
          entries.push({ it: it, si: w.si, ui: w.ui });
        });
        var wtTag = wt === 'all' ? '' : RV_LABEL[wt] + ' ';
        var title = wt === 'all' ? '오답 전체 다시 풀기' : RV_LABEL[wt] + ' 오답만 다시 풀기';
        var sub = (wt === 'all' ? '틀린 문제만 모았어요' : RV_LABEL[wt] + ' 오답만 모았어요') + ' — 맞히면 오답노트에서 지워져요';
        if (p.si != null && p.ui != null) {
          var su = S.meta.subjects[p.si];
          var un = su && su.units[p.ui];
          if (su && un) { title = un.name + ' 오답 풀기'; sub = su.name + ' · ' + wtTag + entries.length + '문제'; }
        }
        return newSession({
          key: key, mode: 'wrong', si: p.si != null ? p.si : null, ui: p.ui != null ? p.ui : null,
          title: title, sub: sub, queue: entries, total: entries.length, isWrongMode: true,
          wrongEmpty: !entries.length,
        });
      });
    } else {
      return Promise.reject(new Error('학습 경로를 알 수 없어요.'));
    }
    return chain.then(function (sess) {
      if (token != null && token !== S.renderToken) return null;
      S.session = sess;
      if (sess.queue.length) { saveLastFromSession(sess); saveOrderState(sess); }
      return sess;
    });
  }

  function gradeCurrent(ok, opts) {
    var s = S.session;
    if (!s || s.answered || !s.queue.length) return;
    if (studyLectureOnState()) return;   // 🎬 강의모드 — 순수 듣기 전용: 채점·진행·오답노트·학업성취도·SRS 기록 금지
    if (paywallBlocked() && s.mode !== 'trial') { toast('매일 무료 5문제를 다 썼어요 — 플랜을 보면 계속 풀 수 있어요.'); render(); return; }
    var e = s.queue[0];
    if (A.cur) stopAudio();
    S.playingKind = null;
    S.explainPanelOpen = false;   // 채점 직후에는 항상 슬림 미니 바로 접어 두고, 원하면 ⚙ 상세로 펼친다
    resetExplainState();
    stopVoice();
    if (S.voiceMsg && S.voiceMsg.charAt(0) === '🎤') S.voiceMsg = '';
    s.answered = true;
    s.ok = !!ok;
    s.stats.done += 1;
    if (ok) s.stats.correct += 1; else s.stats.wrong += 1;
    s.msg = recordAnswer(e, ok, s.isWrongMode, s.mode === 'review');
    if (!ok && !s.requeued[e.it.id] && s.mode !== 'trial') {
      s.requeued[e.it.id] = true;
      var rmin = featInt('requeueMin', 3), rmax = Math.max(rmin, featInt('requeueMax', 5));
      s.pendingRequeue = { entry: e, off: rmin + Math.floor(Math.random() * (rmax - rmin + 1)) };
    }
    // 🎯 마스터 모드 — 이 세션에 나온 문항 표시 + 개념 상태 갱신(오답·모르겠어요 → 보강 예약 / 정답 → streak·마스터)
    if (s.mode !== 'trial') {
      if (!s.seen) s.seen = {};
      s.seen[e.it.id] = true;
      applyMasteryAnswer(s, e, !!ok, !!(opts && opts.unsure));
    }
    S.lastFeedback = { ok: !!ok, at: Date.now() };
    saveProgress();
    if (s.mode === 'trial' && s.stats.done >= s.total) finalizeTrialDone(s);
  }

  function answerOX(v) {
    var s = S.session;
    if (!s || s.answered || !s.queue.length) return;
    if (studyLectureOnState()) return;
    if (s.queue[0].it.qt !== 'ox') return;
    gradeCurrent(v === s.queue[0].it.a);
    afterAnswer(s);
  }
  // 정답 공개 직후 — autoRead ON 이면 해설(e)을 자동 재생하고, 해설이 끝나면(자동 다음 ON) 다음 문제로 자동 이동
  // explainReadMode 가 'wrong'(틀린 것만)이면 맞혔을 때, 'skip'(해설 끄기)이면 맞든 틀리든 해설 음성을 건너뛴다.
  function afterAnswer(s) {
    if (!s || !s.answered || S.session !== s || !s.queue.length) { render(); return; }
    var it = s.queue[0].it;
    var mode = explainReadMode();
    var infA = audioInfo(it);
    var hasE = !!(infA && infA.e);   // Q_ONLY(문제 낭독만)처럼 해설 음성이 없으면 해설 재생을 건너뛴다
    var skipExplain = (mode === 'skip') || (mode === 'wrong' && s.ok) || !hasE;
    if (S.route.name === 'study' && S.settings.autoRead && infA && !S.playingKind) {
      if (!skipExplain) { autoPlayExplain(s, it); return; }
      S.voiceMsg = '';
      S.playingKind = null;
      // 해설을 생략했을 때 — 자동 넘김이면 1.0초 뒤 다음 문제, 반복 재생이면 1.2초 뒤 이 문제를 다시 읽는다
      if (!scheduleAutoNext(s, S.settings.autoNext ? AUTO_NEXT_SKIP_DELAY : AUTO_REPEAT_SKIP_DELAY, true)) {
        autoNextState.explainDone = true;
        autoNextState.skipped = true;
      }
      toast(!hasE ? (s.ok ? '정답! — 이 문항은 문제 낭독만 있어요' : '오답 — 이 문항은 문제 낭독만 있어요') : (s.ok ? '정답! 해설 생략' : '해설 생략'));
      render();
      return;
    }
    render();
  }
  function autoPlayExplain(s, it) {
    if (S.route.name !== 'study' || S.session !== s || !s.answered) return;
    var infE = audioInfo(it);
    if (!S.settings.autoRead || !infE || !infE.e) return;
    clearAutoNext();
    autoNextState.explainDone = false;
    S.voiceMsg = '';
    S.playingKind = 'e';
    render();
    playSegment(it, 'e').then(function (res) {
      if (S.route.name !== 'study' || S.session !== s) return;
      if (S.playingKind === 'e') S.playingKind = null;
      if (res === 'done' && s.answered) { onExplainEnd(s); return; }
      render();
    });
  }
  function onExplainEnd(s) {
    autoNextState.explainDone = true;
    if (S.voiceMsg && S.voiceMsg.indexOf('이미 답했어요') === 0) S.voiceMsg = '';
    if (autoFlowOn() && S.session === s && S.route.name === 'study' && s.answered) {
      // autoNext=true → 1.6초 뒤 다음 문제 / autoNext=false → 1.6초 뒤 이 문제를 처음부터 다시 낭독
      scheduleAutoNext(s, AUTO_NEXT_DELAY, false);
      render();
      return;
    }
    render();
  }

  function submitInput() {
    var s = S.session;
    if (!s || s.answered || !s.queue.length) return;
    var it = s.queue[0].it;
    var input = document.getElementById('ansInput');
    var raw = input ? input.value : (s.draft || '');
    if (!String(raw).trim()) { toast('답을 입력해 주세요.'); if (input) input.focus(); return; }
    s.draft = raw;
    var r = evalInput(it, raw);
    gradeCurrent(r.ok);
    afterAnswer(s);
  }

  function nextQuestion() {
    var s = S.session;
    if (!s) return;
    if (SLEC.on) { SLEC.token++; studyLectureClearTimer(); SLEC.phase = 'idle'; }
    S.explainPanelOpen = false;
    S.studySheetOpen = false;
    resetExplainState();
    stopVoice(); stopAudio();
    S.playingKind = null; S.voiceMsg = '';
    if (s.queue.length) s.queue.shift();
    // 🎯 마스터 모드 — 오답 뒤 같은 개념 보강 문항을 2~3문항 뒤에 삽입 (큐 밖에서 새로 넣은 경우만 total +1)
    //   재출제(pendingRequeue)보다 먼저 넣어 보강 문항이 정확히 index 2 또는 3 자리를 지키게 한다.
    if (s.pendingMaster && s.pendingMaster.length) {
      var pm = s.pendingMaster.shift();
      var at2 = Math.min(Math.max(1, pm.off), s.queue.length);
      s.queue.splice(at2, 0, pm.entry);
      s.total += 1;
    }
    if (s.pendingRequeue) {
      var pr = s.pendingRequeue;
      s.pendingRequeue = null;
      var at = Math.min(pr.off, s.queue.length);
      // 보강 문항(앞 3칸 안의 _isMasterFollowup)의 자리를 밀지 않게 — 필요하면 한 칸 뒤로(그래도 3~5 범위)
      for (var fi = 1; fi <= 3 && fi < s.queue.length; fi++) {
        if (s.queue[fi] && s.queue[fi]._isMasterFollowup && at <= fi) at = fi + 1;
      }
      at = Math.min(at, s.queue.length);
      s.queue.splice(at, 0, pr.entry);
      s.total += 1;
    }
    s.answered = false; s.ok = null; s.msg = ''; s.given = ''; s.draft = ''; s.hints = {};
    if (!s.queue.length) s.finished = true;
    else if (!SLEC.on) saveLastFromSession(s);   // 🎬 강의모드 — '이어 풀기' 위치·진행 localStorage 기록 금지(순수 듣기)
    window.scrollTo(0, 0);
    render();
  }

  // ───────────────────────────────────────────────────── ⏸ 멈춤 · ▶ 계속 · ↺ 한 번 더 (해설 재생 제어 · 2026-12-27)
  //   · 멈춤: 해설 오디오를 그 자리에서 일시정지하고, 자동 넘김/반복 타이머도 함께 멈춰 세운다 → 비교표를 천천히 읽는다
  //   · 계속: 멈춘 자리에서 이어 듣기(또는 보류된 자동 넘김 타이머 재개)
  //   · 한 번 더: 0:00부터 즉시 재재생 + 자동 넘김 상태(explainDone·타이머) 리셋
  function pauseExplainPlayback() {
    var s = S.session;
    if (!s || !s.queue.length || !s.answered) return false;
    if (S.playingKind === 'e' && A.cur && !A.paused) {
      if (A.endTimer) { clearTimeout(A.endTimer); A.endTimer = null; }
      try { A.el.pause(); } catch (e) {}
      A.paused = true;
      render();
      return true;
    }
    if (autoNextState.dueAt || autoNextState.timer) {
      autoNextState.holdSkipped = !!autoNextState.skipped;
      clearAutoNext();
      explainHold = 'timer';
      render();
      return true;
    }
    return false;
  }
  function resumeExplainPlayback() {
    var s = S.session;
    if (!s || !s.queue.length || !s.answered) return false;
    if (S.playingKind === 'e' && A.paused && A.cur && A.el) {
      A.paused = false;
      S.voiceMsg = '';
      try { A.el.playbackRate = Number(S.settings.rate) || 1; } catch (e) {}
      try { var p = A.el.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      armEndTimer();
      render();
      return true;
    }
    if (explainHold === 'timer') {
      explainHold = null;
      var skip = !!autoNextState.holdSkipped;
      var delay = skip ? (S.settings.autoNext ? AUTO_NEXT_SKIP_DELAY : AUTO_REPEAT_SKIP_DELAY) : AUTO_NEXT_DELAY;
      scheduleAutoNext(s, delay, skip);
      render();
      return true;
    }
    return false;
  }
  function explainToggleAct() {
    var s = S.session;
    if (!s || !s.queue.length || !s.answered) return;
    var it = s.queue[0].it;
    if (!audioInfo(it)) { toast('이 문항은 아나운서 음성이 아직 준비 중이에요.'); return; }
    if (!audioInfo(it).e) { toast('이 문항은 해설 음성이 아직 준비 중이에요 — 문제 낭독만 들을 수 있어요.'); return; }
    // 재생 중이거나 자동 넘김 대기 중 → 멈춤
    if ((S.playingKind === 'e' && A.cur && !A.paused) || (autoNextState.dueAt && explainHold !== 'timer')) { pauseExplainPlayback(); return; }
    // 일시정지 중 → 계속
    if ((S.playingKind === 'e' && A.paused) || explainHold === 'timer') { resumeExplainPlayback(); return; }
    // 멈춰 있던 흐름이 없으면 처음부터 해설 재생
    explainHold = null;
    studyPlay('e');
  }
  function explainAgainAct() {
    var s = S.session;
    if (!s || !s.queue.length || !s.answered) return;
    var it = s.queue[0].it;
    if (!audioInfo(it)) { toast('이 문항은 아나운서 음성이 아직 준비 중이에요.'); return; }
    if (!audioInfo(it).e) { toast('이 문항은 해설 음성이 아직 준비 중이에요 — 문제 낭독만 들을 수 있어요.'); return; }
    explainHold = null;
    S.voiceMsg = '';
    stopVoice();
    resetExplainState();          // 자동 넘김 타이머·explainDone 리셋
    A.paused = false;
    S.playingKind = 'e';
    render();
    playSegment(it, 'e').then(function (res) {
      if (S.route.name !== 'study' || S.session !== s) return;
      if (S.playingKind === 'e') S.playingKind = null;
      if (res === 'done' && s.answered) { onExplainEnd(s); return; }
      render();
    });
  }
  // 🎤 해설 명령 듣기 — 답한 뒤(해설 화면)에도 "멈춰" · "다시"/"한 번 더"를 음성으로 인식 (2026-12-27)
  function scheduleExplainVoiceRestart(s, delay) {
    clearVoiceRetry();
    V.retryTimer = setTimeout(function () {
      V.retryTimer = null;
      if (S.route.name !== 'study' || S.session !== s || !s || !s.answered) return;
      if (!S.settings.voice || V.active || !V.armed || V.gestureNeeded) return;
      if (S.playingKind === 'e' && A.cur && !A.paused) return;   // 해설 재생 중에는 마이크를 듣지 않는다(아나운서 목소리 혼입 방지)
      startExplainVoice(s, false);
    }, delay);
  }
  function startExplainVoice(s, gesture) {
    if (!s || !s.answered) return;
    if (!srAvailable()) {
      if (gesture) { S.voiceMsg = '이 기기에서는 음성 명령을 지원하지 않아요 — [↺ 한 번 더] 버튼을 눌러 주세요.'; render(); }
      return;
    }
    if (gesture) {
      if (!S.settings.voice) { S.settings.voice = true; S.settings.voiceUserOff = false; saveSettings(); }
      V.armed = true; V.gestureNeeded = false; V.retryCount = 0;
      clearVoiceRetry();
      // 아나운서 소리가 마이크에 섞이지 않게 해설을 잠시 멈춰 둔다(멈춤 상태 → [▶ 계속]·[↺ 한 번 더]로 이어 듣기)
      if ((S.playingKind === 'e' && A.cur && !A.paused) || (autoNextState.dueAt && explainHold !== 'timer')) pauseExplainPlayback();
    }
    if (!S.settings.voice) { if (gesture) { S.voiceMsg = '🎤 음성 명령이 꺼져 있어요 — 🎤 버튼을 한 번 누르면 켜져요.'; render(); } return; }
    if (V.active) { if (gesture) { S.voiceMsg = '🎤 해설 명령을 듣고 있어요 — “멈춰” 또는 “한 번 더”라고 말해 주세요.'; render(); } return; }
    clearVoiceRetry();
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = null;
    try { rec = new SR(); } catch (e) { rec = null; }
    if (!rec) return;
    V.recog = rec; V.active = true;
    rec.lang = 'ko-KR'; rec.interimResults = false; rec.continuous = true; rec.maxAlternatives = 5;
    S.voiceMsg = '🎤 해설 명령 듣는 중… “멈춰” · “한 번 더”라고 말해 주세요.';
    if (gesture) toast('🎤 해설 명령을 들을게요 — “멈춰” · “한 번 더”');
    render();
    rec.onstart = function () { if (V.recog === rec) { V.armed = true; V.gestureNeeded = false; } };
    rec.onresult = function (ev) {
      if (V.recog !== rec) return;
      var pick = pickVoiceAlt(ev);
      var said = pick.said, p = pick.p;
      abortRecog();
      if (S.route.name !== 'study' || S.session !== s || !s.answered) return;
      if (p.cmd === 'pause') {
        var did = pauseExplainPlayback();
        S.voiceMsg = '“' + said + '” — ' + (did ? '멈췄어요. [▶ 계속]·[↺ 한 번 더]로 이어 들으세요.' : '멈출 해설이 없어요 — [▶ 해설 듣기]를 눌러 주세요.');
        render();
        scheduleExplainVoiceRestart(s, 900);
        return;
      }
      if (p.cmd === 'again') { explainAgainAct(); return; }
      S.voiceMsg = '“' + said + '” — 해설 중에는 “멈춰” 또는 “한 번 더”라고 말해 주세요.';
      render();
      scheduleExplainVoiceRestart(s, 900);
    };
    rec.onerror = function (ev) {
      if (V.recog !== rec) return;
      V.active = false; V.recog = null;
      var err = (ev && ev.error) || '';
      if (err === 'not-allowed') V.gestureNeeded = true;
      if (err === 'no-speech' || err === 'aborted') {
        if (S.route.name === 'study' && S.session === s && s.answered && S.settings.voice && V.armed && !V.gestureNeeded) scheduleExplainVoiceRestart(s, 600);
      }
      if (S.route.name === 'study') render();
    };
    rec.onend = function () {
      if (V.recog === rec) { V.active = false; V.recog = null; }
      if (S.route.name !== 'study' || S.session !== s || !s.answered) return;
      if (!S.settings.voice || !V.armed || V.gestureNeeded) return;
      if (S.playingKind === 'e' && A.cur && !A.paused) return;
      scheduleExplainVoiceRestart(s, 600);
    };
    try { rec.start(); } catch (e) { V.active = false; V.recog = null; }
  }

  function studyPlay(kind) {
    var s = S.session;
    if (!s || !s.queue.length) return;
    var it = s.queue[0].it;
    if (!audioInfo(it)) { toast('이 문항은 아나운서 음성이 아직 준비 중이에요.'); return; }
    if (kind === 'e' && !audioInfo(it).e) { toast('이 문항은 해설 음성이 아직 준비 중이에요 — 문제 낭독만 들을 수 있어요.'); return; }
    if (A.cur && A.cur.kind === kind) { stopAudio(); S.playingKind = null; render(); return; }
    S.voiceMsg = '';
    stopVoice();
    resetExplainState();
    S.playingKind = kind;
    render();
    playSegment(it, kind).then(function (res) {
      if (S.route.name !== 'study' || S.session !== s) return;
      if (S.playingKind === kind) S.playingKind = null;
      if (res === 'blocked') toast('브라우저가 재생을 막았어요 — 버튼을 한 번 더 눌러 주세요.');
      if (res === 'done' && kind === 'q' && S.settings.voice && !s.answered && srAvailable()) { render(); startStudyVoice(); return; }
      if (res === 'done' && kind === 'e' && s.answered) { onExplainEnd(s); return; }
      // 🔁 문제 반복 재생 — 다시 읽은 문제(q)가 끝나면 해설 → 다시 반복으로 이어진다(채점 상태 유지)
      if (res === 'done' && kind === 'q' && s.answered && autoRepeatOn()) { continueRepeatLoop(s); return; }
      render();
    });
  }

  // ───────────────────────────────────────────────────── 귀로만 모드
  // 🎧 출퇴근 귀로만 모드 큐 순서 (2027-01-01 사장님 지시 #66610)
  //   — 개념방(conceptId) 안에서는 ★(중요도·빈출도) 가중 랜덤, 개념방끼리는 골고루 돌아가며(라운드 로빈) 뽑는다.
  //   — 원문 데이터 순서(회차·개념 묶음)대로라 한 개념방 문항이 몰려 나오던 것을 방마다 고르게 섞는다.
  function listenStarWeightedShuffle(list) {
    // ★ 가중치 = 1 + ★개수 → ★가 많을수록 앞에 올 확률이 높다 (뽑을 때마다 남은 것들의 가중치 비례로 무작위 선택)
    var pool = (list || []).slice(), out = [];
    while (pool.length) {
      var tot = 0, ws = [], i;
      for (i = 0; i < pool.length; i++) { var w = 1 + essenceStarCount(pool[i] && pool[i].it); ws.push(w); tot += w; }
      var r = Math.random() * tot, j = 0;
      for (; j < pool.length - 1; j++) { r -= ws[j]; if (r < 0) break; }
      out.push(pool.splice(j, 1)[0]);
    }
    return out;
  }
  function listenRoomOrder(entries) {
    // 개념방(conceptId)별로 모아 방 안은 ★ 가중 랜덤으로 섞고, 방 순서는 무작위로 정해 한 방씩 번갈아(라운드 로빈) 뽑는다.
    var rooms = {}, keys = [], seq = 0;
    (entries || []).forEach(function (e) {
      var it = e && e.it;
      var key = (it && it.conceptId) ? String(it.conceptId) : ('__room_' + (seq++));
      if (!rooms[key]) { rooms[key] = []; keys.push(key); }
      rooms[key].push(e);
    });
    if (keys.length < 2) return listenStarWeightedShuffle(entries || []);
    var roomOrder = shuffle(keys.slice());
    var queues = {}, pos = {};
    keys.forEach(function (k) { queues[k] = listenStarWeightedShuffle(rooms[k]); pos[k] = 0; });
    var out = [], left = true;
    while (left) {
      left = false;
      for (var i = 0; i < roomOrder.length; i++) {
        var k = roomOrder[i];
        if (pos[k] < queues[k].length) { out.push(queues[k][pos[k]]); pos[k] += 1; left = true; }
      }
    }
    return out;
  }
  function buildListen(pay, si, ui) {
    var items = [];
    var u = pay.units[ui];
    if (u) {
      var raw = [];
      u.items.forEach(function (it) { if (it.qt === 'ox' && audioInfo(it)) raw.push({ it: it, si: si, ui: ui }); });
      items = listenRoomOrder(raw);
    }
    return { si: si, ui: ui, items: items, idx: 0, phase: 'idle', answered: false, ok: null, playing: false, token: 0, repeatTimer: null, repeatDueAt: 0, repeatDelay: 0 };
  }

  function defaultListenUnit() {
    var subs = (S.meta && S.meta.subjects) || [];
    for (var i = 0; i < subs.length; i++) {
      var su = subs[i];
      for (var j = 0; j < su.units.length; j++) {
        if (su.units[j].oxWithAudio > 0) return { si: su.si, ui: su.units[j].ui };
      }
    }
    return null;
  }

  function clearListenRepeat(L) {
    if (!L) return;
    if (L.repeatTimer) { clearTimeout(L.repeatTimer); L.repeatTimer = null; }
    L.repeatDueAt = 0; L.repeatDelay = 0;
  }

  function listenStart(idx) {
    var L = S.listen;
    if (!L || !L.items.length) return;
    var entry = L.items[idx];
    if (!entry) return;
    clearListenRepeat(L);
    var my = ++L.token;
    stopVoice(); stopAudio();
    L.idx = idx; L.answered = false; L.ok = null; L.phase = 'q'; L.playing = true;
    render();
    playSegment(entry.it, 'q').then(function (res) {
      if (S.listen !== L || my !== L.token) return;
      L.playing = false;
      if (res === 'done') {
        L.phase = 'wait';
        render();
        if (S.settings.voice) startListenVoice();
      } else if (res === 'blocked') {
        L.phase = 'idle'; render();
        toast('브라우저가 재생을 막았어요 — ▶ 를 한 번 더 눌러 주세요.');
      } else if (res === 'error' || res === 'noaudio') {
        L.phase = 'idle'; render();
        toast('음성을 재생하지 못했어요. 다음 문제로 넘어가요.');
        if (L.idx + 1 < L.items.length) listenStart(L.idx + 1);
      } else {
        render();
      }
    });
  }

  function listenPlayToggle() {
    var L = S.listen;
    if (!L || !L.items.length) return;
    if (A.cur && L.playing) { stopAudio(); stopVoice(); L.playing = false; render(); return; }
    if (L.repeatDueAt) { clearListenRepeat(L); render(); return; }   // 반복 대기 중 ▶ → 예약 취소(멈춤)
    if (L.answered && L.phase === 'rq') { listenRepeatQuestion(L); return; }   // 반복 재생 중 일시정지 → 이어서 다시
    if (L.phase === 'e' && L.answered) {
      var it = L.items[L.idx].it;
      var my = ++L.token;
      if (!listenItemExplainOn(it, L.wrongHist)) { listenAfterExplain(L, my); return; }
      L.playing = true; render();
      playSegment(it, 'e').then(function (res) {
        if (S.listen !== L || my !== L.token) return;
        L.playing = false;
        if (res === 'done' || res === 'noexplain') { listenAfterExplain(L, my); return; }
        render();
      });
      return;
    }
    listenStart(L.idx);
  }

  function listenMove(delta) {
    var L = S.listen;
    if (!L || !L.items.length) return;
    var n = clamp(L.idx + delta, 0, L.items.length - 1);
    listenStart(n);
  }

  function listenAnswer(v) {
    var L = S.listen;
    if (!L || !L.items.length || L.answered) return;
    if (L.phase === 'idle') return;
    if (paywallBlocked()) { toast('매일 무료 5문제를 다 썼어요 — 플랜을 보면 계속 들을 수 있어요.'); render(); return; }
    var e = L.items[L.idx];
    var it = e.it;
    var ok = v === it.a;
    var my = ++L.token;
    stopVoice(); stopAudio();
    L.answered = true; L.ok = ok; L.phase = 'e';
    var wasWrong = isWrongHistory(it);   // 이번 답을 기록하기 전 오답 기록 — 방금 틀린 문제는 다음 바퀴부터 해설
    L.wrongHist = wasWrong;
    recordAnswer(e, ok, false, false);
    // 🎧 강의모드 해설 분기 (2027-01-02 사장님 확정) — always(전체 해설)=모든 문항 · wrong(틀린 것만)=오답 기록이 있는 문항만 명품해설(e)을 읽고 자동 다음 질문,
    //   skip(질문·답만)이거나 해설 음성이 없으면 정답 안내 음원만 짧게 듣고 해설 없이 자동 다음 질문으로 넘어간다.
    var infA = audioInfo(it);
    var explOn = listenExplainWanted(explainReadMode(), it, wasWrong) && !!(infA && infA.e);
    L.playing = true;
    render();
    if (explOn) {
      playSegment(it, 'e').then(function (res) {
        if (S.listen !== L || my !== L.token) return;
        L.playing = false;
        if (res === 'done' || res === 'noexplain') { listenAfterExplain(L, my); return; }
        render();
      });
      return;
    }
    playCommonAnswer(it).then(function (res) {
      if (S.listen !== L || my !== L.token) return;
      L.playing = false;
      if (res === 'stopped' || res === 'blocked') { render(); return; }
      listenAfterExplain(L, my);
    });
  }

  // 해설이 끝난 뒤 — ⏭ 문제 자동 넘김이면 다음 문제로, 🔁 문제 반복 재생이면 1.6초 뒤 현재 문제를 처음부터 다시 읽는다
  function listenAfterExplain(L, my) {
    if (S.listen !== L || my !== L.token) return;
    if (S.settings.autoNext) {
      if (L.idx + 1 < L.items.length) listenStart(L.idx + 1);
      else { L.phase = 'idle'; render(); toast(L.weak ? '약점 오디오북을 다 들었어요! 🎉' : '이 단원을 다 들었어요! 🎉'); }
      return;
    }
    // 반복 재생 — 채점 상태(L.answered·ok)와 정답/오답 기록은 유지하고 음성만 다시 재생한다(중복 집계 0)
    L.playing = false;
    L.phase = 'e';
    scheduleListenRepeat(L, AUTO_NEXT_DELAY);
  }
  function scheduleListenRepeat(L, delay) {
    if (S.listen !== L || S.route.name !== 'listen' || !L.answered) return false;
    clearListenRepeat(L);
    L.repeatDueAt = Date.now() + delay;
    L.repeatDelay = delay;
    var tk = L.token;
    L.repeatTimer = setTimeout(function () {
      L.repeatTimer = null; L.repeatDueAt = 0;
      if (S.listen !== L || tk !== L.token || S.route.name !== 'listen' || !L.answered) return;
      listenRepeatQuestion(L);
    }, delay);
    render();
    return true;
  }
  // 🔁 문제 반복 재생 — 현재 문제(q)를 처음부터 다시 읽고, 이어서 해설(e) → 다시 반복으로 이어진다
  function listenRepeatQuestion(L) {
    var entry = L.items[L.idx];
    if (!entry) return;
    clearListenRepeat(L);
    var my = ++L.token;
    stopVoice(); stopAudio();
    L.phase = 'rq'; L.playing = true;
    render();
    playSegment(entry.it, 'q').then(function (res) {
      if (S.listen !== L || my !== L.token) return;
      L.playing = false;
      if (res === 'done') { listenRepeatExplain(L, my); return; }
      if (res === 'blocked') { L.phase = 'e'; toast('브라우저가 재생을 막았어요 — ▶ 를 한 번 더 눌러 주세요.'); }
      render();
    });
  }
  function listenRepeatExplain(L, my) {
    var entry = L.items[L.idx];
    if (!entry) return;
    var infR = audioInfo(entry.it);
    if (!listenExplainWanted(explainReadMode(), entry.it, L.wrongHist) || !(infR && infR.e)) {
      // 🎧 강의모드 해설 없음(질문·답만, 또는 틀린 것만인데 오답 기록이 없는 문항) — 해설 없이 다음 반복/다음 문제로
      L.playing = false;
      listenAfterExplain(L, my);
      return;
    }
    L.phase = 'e'; L.playing = true;
    render();
    playSegment(entry.it, 'e').then(function (res) {
      if (S.listen !== L || my !== L.token) return;
      L.playing = false;
      if (res === 'done' || res === 'noexplain') { listenAfterExplain(L, my); return; }
      render();
    });
  }

  // ───────────────────────────────────────────────────── 🎬 강의모드 (자동 재생 · 해설 ON/OFF · 2026-12-30 사장님 확정)
  //   · 버튼은 ▶ 시작/⏸ 일시정지 · ⏭ 다음 · 해설 ON/OFF 토글 하나만 — 쓸데없는 옵션 없음.
  //   · 흐름: 문제 낭독(q) → 2초 침묵 → 정답 표시·안내 → 해설 낭독(e, 해설 ON일 때만) → 다음 문제 자동
  //       - 해설 ON  = 강의모드     : 문제 → 2초 침묵 → 정답 → 해설 → 다음 문제
  //       - 해설 OFF = 벼락치기모드 : 문제 → 2초 침묵 → 정답 → 다음 문제
  //   · 추가 녹음 0번 — 기존 _q / _a(앱에서는 audioInfo(it).q / .e) 슬롯만 그대로 재생한다.
  //   · 정답 안내 소리:
  //       ① 해설 e 를 재생할 때는 e 앞머리("정답은 O입니다…" — 12-30 MASTER 음성)가 정답 안내를 겸한다 → 따로 읽지 않음(중복 0)
  //       ② e 를 재생하지 않을 때(해설 OFF · e 가 없는 Q_ONLY 문항) → 공통 정답 아나운서 음원 common/common_answer_{o|x}_{f|m}.m4a 실재생
  //          (2026-12-30 업로드 · 여 선희 −5Hz _f · 남 현수 −2Hz _m · Web Speech 기계음 0% — 음원을 못 읽을 때만 정답 배지만 유지하고 다음)
  //   · 문제 풀 = 현재 3단 학습모드(전체 / 🔥 엑기스 / 🎓 마스터) 기준 · 전 과목 O/X · 문제 낭독 음성이 있는 문항 · 랜덤 순서
  var LECTURE_SILENCE_MS = 2000;        // 문제를 읽은 뒤 생각할 시간 (사장님 확정 2초)
  var LECTURE_ANSWER_HOLD_MS = 1400;    // 정답 안내 비트 (공통 정답 음원을 못 읽었을 때만 쓰는 정답 배지 유지 시간)
  var LECTURE_ANSWER_PRE_E_MS = 800;    // 해설 e 재생 직전 정답 배지 보여 주는 시간 (e 앞머리가 정답을 말하므로 중복 낭독 없음)

  function lectureBlank() {
    return { items: [], idx: 0, phase: 'idle', playing: false, paused: false, blocked: false, loading: false,
      mode: '', token: 0, timer: null, timerDueAt: 0, waitFn: null, say: '', sayVia: '', explainNote: '' };
  }
  function lectureExplainOn() { return S.settings.lectureExplain !== false; }
  function lectureModeTag() { var m = studyMode(); return m === 'master' ? '🎓 마스터' : m === 'essence' ? '🔥 엑기스' : '전체'; }
  function lectureCur() { var L = S.lecture; return (L && L.items.length && L.idx >= 0 && L.idx < L.items.length) ? L.items[L.idx] : null; }

  function lectureLoadPool() {
    var sis = ((S.meta && S.meta.subjects) || []).filter(function (su) { return su.total > 0; }).map(function (su) { return su.si; });
    return Promise.all(sis.map(function (si) { return ensureSubject(si); })).then(function () {
      var entries = [];
      sis.forEach(function (si) {
        var pay = S.subjects[si];
        if (!pay) return;
        var ents = [];
        (pay.units || []).forEach(function (u, ui) {
          (u.items || []).forEach(function (it) {
            if (!it || (it.qt || 'ox') !== 'ox') return;      // 강의모드는 O/X 문항만 — 정답이 O/X 로 안내된다
            if (!diffVisible(it)) return;                      // 🎚️ 난이도 필터 — 지금 고른 난이도 문항만
            if (S.hidden && S.hidden[it.id]) return;
            if (!audioInfo(it)) return;                        // 문제 낭독 음성이 있는 문항만
            ents.push({ it: it, si: si, ui: ui });
          });
        });
        if (essenceOn()) ents = filterEssenceEntries(ents);
        entries = entries.concat(ents);
      });
      // (2027-01-01 #66610) 전역 균등 셔플 → 개념방 골고루 라운드 로빈 + 방 안 ★ 가중 랜덤 (buildListen 과 같은 정렬)
      return listenRoomOrder(shuffle(entries));
    });
  }

  function lectureStop() {
    var L = S.lecture;
    if (!L) return;
    L.token++;
    if (L.timer) { clearTimeout(L.timer); L.timer = null; }
    L.waitFn = null; L.timerDueAt = 0;
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    stopAudio();
    L.playing = false;
  }

  function lectureWait(L, ms, fn) {
    if (L.timer) { clearTimeout(L.timer); L.timer = null; }
    L.waitFn = fn;
    L.timerDueAt = Date.now() + ms;
    L.timer = setTimeout(function () {
      L.timer = null; L.timerDueAt = 0; L.waitFn = null;
      fn();
    }, ms);
  }

  function lectureLeave() {
    var L = S.lecture;
    if (!L) return;
    lectureStop();
    L.playing = false; L.paused = false;
    L.waitFn = null; L.timerDueAt = 0;
    if (L.phase !== 'done') L.phase = 'idle';
  }

  function lectureBegin() {
    var L = S.lecture || (S.lecture = lectureBlank());
    if (L.loading) return;
    lectureStop();
    L.loading = true; L.phase = 'loading'; L.playing = false; L.paused = false; L.blocked = false;
    render();
    lectureLoadPool().then(function (items) {
      L.loading = false;
      L.items = items; L.idx = 0; L.mode = studyMode();
      if (!items.length) {
        L.phase = 'idle'; render();
        toast('강의모드로 들을 O/X 문항이 없어요 — 문제 낭독 음성이 있는 문항이 있어야 해요.');
        return;
      }
      lectureStart(0);
    }).catch(function () {
      L.loading = false; L.phase = 'idle'; render();
      toast('강의모드 문제를 불러오지 못했어요.');
    });
  }

  function lectureStart(idx) {
    var L = S.lecture;
    if (!L || !L.items.length) return;
    if (idx < 0) idx = 0;
    if (idx >= L.items.length) { lectureFinish(); return; }
    lectureStop();
    L.idx = idx; L.phase = 'q'; L.playing = true; L.paused = false; L.blocked = false;
    L.say = ''; L.sayVia = ''; L.explainNote = '';
    var my = ++L.token;
    render();
    playSegment(L.items[idx].it, 'q').then(function (res) {
      if (S.lecture !== L || my !== L.token || S.route.name !== 'lecture') return;
      if (res === 'blocked') { L.playing = false; L.blocked = true; L.phase = 'idle'; render(); toast('브라우저가 재생을 막았어요 — ▶ 를 한 번 눌러 주세요.'); return; }
      if (res !== 'done') { L.playing = false; L.phase = 'idle'; render(); return; }
      L.phase = 'silence'; L.playing = true; L.paused = false;
      render();
      lectureWait(L, LECTURE_SILENCE_MS, function () {
        if (S.lecture !== L || my !== L.token || S.route.name !== 'lecture') return;
        lectureAnswer(L, my);
      });
    });
  }

  // 🎧 공통 정답 안내 아나운서 음원 (2026-12-30 · 전 앱 공용 · Web Speech 기계음 0%)
  //   · owl-ox-audio main `common/common_answer_{o|x}_{f|m}.m4a` — "정답은 오입니다." / "정답은 엑스입니다."
  //   · 지금 설정된 성우(gender) 그대로 — 여성 선희 −5Hz = _f · 남성 현수 −2Hz = _m
  function lectureCommonAnswerUrl(it) {
    var g = S.settings.gender === 'male' ? 'm' : 'f';
    var v = (it && it.a === 'X') ? 'x' : 'o';
    return S.audioBase + 'common/common_answer_' + v + '_' + g + '.m4a';
  }
  // 공통 정답 음원 1개를 끝까지 재생 — Promise<'done'|'blocked'|'error'|'stopped'> (playSegment 와 같은 Audio 엘리먼트 A.el)
  function playCommonAnswer(it) {
    initAudio();
    stopVoice();
    var url = lectureCommonAnswerUrl(it);
    var myToken = ++A.token;
    try { A.el.pause(); } catch (e) {}
    if (A.resolve) { var old = A.resolve; A.cur = null; A.resolve = null; old('stopped'); }
    return new Promise(function (resolve) {
      A.cur = { start: 0, end: 3600, kind: 'answer', url: url };
      A.paused = false;
      A.resolve = resolve;
      var ensure = Promise.resolve();
      if (A.el.dataset.src !== url) {
        ensure = new Promise(function (res) {
          var done = false;
          function fin() { if (done) return; done = true; res(); }
          function onMeta() {
            A.el.removeEventListener('loadedmetadata', onMeta);
            if (A.cur && A.cur.url === url) { var d = Number(A.el.duration); if (isFinite(d) && d > 0.1) A.cur.end = d; }
            fin();
          }
          A.el.addEventListener('loadedmetadata', onMeta);
          A.el.dataset.src = url;
          A.el.src = url;
          try { A.el.load(); } catch (e) {}
          setTimeout(fin, 8000);
        });
      } else {
        var d0 = Number(A.el.duration);
        if (isFinite(d0) && d0 > 0.1) A.cur.end = d0;
      }
      ensure.then(function () {
        if (myToken !== A.token) return;
        try { A.el.currentTime = 0; } catch (e) {}
        try { A.el.playbackRate = Number(S.settings.rate) || 1; } catch (e) {}
        syncAudioProgress();
        var p = null;
        try { p = A.el.play(); } catch (e) { finishAudio('error'); return; }
        if (p && p.then) p.then(function () { if (myToken === A.token && A.cur) armEndTimer(); }).catch(function () {});
        if (p && p.catch) {
          p.catch(function (err) {
            if (myToken !== A.token) return;
            var name = err && err.name;
            finishAudio(name === 'NotAllowedError' ? 'blocked' : 'error');
          });
        }
        armEndTimer();
      });
    });
  }

  function lectureAnswer(L, my) {
    if (S.lecture !== L || my !== L.token) return;
    var e = L.items[L.idx]; if (!e) return;
    var it = e.it;
    var info = audioInfo(it);
    var hasE = !!(info && info.e);
    var exOn = lectureExplainOn();
    L.phase = 'answer'; L.playing = true; L.paused = false;
    L.say = it.a === 'O' ? '정답은 O입니다' : '정답은 X입니다';
    L.explainNote = '';
    if (exOn && hasE) {
      // 해설 e 앞머리가 "정답은 O/X입니다" — 정답 배지를 잠깐 보여 준 뒤 바로 해설을 재생한다(중복 낭독 0)
      L.sayVia = 'hi-e';
      render();
      lectureWait(L, LECTURE_ANSWER_PRE_E_MS, function () {
        if (S.lecture !== L || my !== L.token) return;
        lectureExplain(L, my);
      });
      return;
    }
    if (!exOn) L.explainNote = hasE ? '벼락치기모드 — 해설을 건너뛰고 다음 문제로 넘어가요.' : '벼락치기모드 — 다음 문제로 넘어가요.';
    else L.explainNote = '해설 음성 준비 중 — 정답만 안내해요';
    L.sayVia = 'common';
    render();
    playCommonAnswer(it).then(function (res) {
      if (S.lecture !== L || my !== L.token) return;
      if (res === 'blocked') { L.playing = false; L.blocked = true; L.phase = 'idle'; render(); toast('브라우저가 재생을 막았어요 — ▶ 를 한 번 눌러 주세요.'); return; }
      if (res === 'stopped') return;
      if (res === 'done') {
        if (lectureExplainOn() && audioInfo(it).e) { lectureExplain(L, my); return; }   // 정답 비트 도중 해설 ON 으로 바뀌면 해설로
        lectureNext(L);
        return;
      }
      // 공통 정답 음원을 못 읽은 경우 — 정답 배지만 잠깐 보여 주고 다음 문제로
      lectureWait(L, LECTURE_ANSWER_HOLD_MS, function () {
        if (S.lecture !== L || my !== L.token) return;
        if (lectureExplainOn() && audioInfo(it).e) { lectureExplain(L, my); return; }
        lectureNext(L);
      });
    });
  }

  function lectureExplain(L, my) {
    if (S.lecture !== L || my !== L.token) return;
    if (!lectureExplainOn()) { lectureNext(L); return; }
    var e = L.items[L.idx]; if (!e) return;
    var it = e.it; var info = audioInfo(it);
    if (!info || !info.e) { lectureNext(L); return; }
    L.phase = 'e'; L.playing = true; L.paused = false; L.sayVia = 'hi-e'; L.explainNote = '';
    render();
    playSegment(it, 'e').then(function (res) {
      if (S.lecture !== L || my !== L.token || S.route.name !== 'lecture') return;
      if (res === 'blocked') { L.playing = false; L.blocked = true; L.phase = 'idle'; render(); toast('브라우저가 재생을 막았어요 — ▶ 를 한 번 눌러 주세요.'); return; }
      lectureNext(L);
    });
  }

  function lectureNext(L) {
    if (L == null) L = S.lecture;
    if (!L || !L.items.length) return;
    if (L.idx + 1 >= L.items.length) { lectureFinish(); return; }
    lectureStart(L.idx + 1);
  }

  function lectureFinish() {
    var L = S.lecture; if (!L) return;
    lectureStop();
    L.phase = 'done'; L.playing = false; L.paused = false; L.sayVia = ''; L.waitFn = null; L.timerDueAt = 0;
    render();
    toast('강의모드를 끝까지 들었어요! 🎉');
  }

  function lecturePause() {
    var L = S.lecture; if (!L || !L.playing) return;
    L.playing = false; L.paused = true;
    if (L.timer) { clearTimeout(L.timer); L.timer = null; }   // 남은 시간(timerDueAt)과 waitFn 은 그대로 → 계속할 때 이어서
    try { if (window.speechSynthesis) window.speechSynthesis.pause(); } catch (e) {}
    if (L.phase === 'q' || L.phase === 'e') { if (A.el && !A.el.paused) { try { A.el.pause(); } catch (e) {} } }
    render();
  }

  function lectureResume() {
    var L = S.lecture; if (!L) return;
    L.paused = false; L.playing = true;
    if (L.phase === 'q' || L.phase === 'e') {
      if (A.el && A.cur) {
        try { if (window.speechSynthesis) window.speechSynthesis.resume(); } catch (e) {}
        try { var pp = A.el.play(); if (pp && pp.then) pp.then(function () { armEndTimer(); }).catch(function () {}); else armEndTimer(); } catch (e) {}
        render();
        return;
      }
      if (L.phase === 'e') { lectureExplain(L, L.token); return; }
      lectureStart(L.idx); return;
    }
    if ((L.phase === 'silence' || L.phase === 'answer') && L.waitFn) {
      var fn = L.waitFn;
      var remain = Math.max(0, (L.timerDueAt || Date.now()) - Date.now());
      if (L.timer) { clearTimeout(L.timer); L.timer = null; }
      L.timer = setTimeout(function () { L.timer = null; L.timerDueAt = 0; L.waitFn = null; fn(); }, remain);
      render();
      return;
    }
    if (L.phase === 'done') { lectureBegin(); return; }
    if (L.items.length) { lectureStart(L.idx); return; }
    lectureBegin();
  }

  function lectureToggle() {
    var L = S.lecture || (S.lecture = lectureBlank());
    if (L.loading) return;
    if (L.playing) { lecturePause(); return; }
    if (!L.items.length) { lectureBegin(); return; }
    lectureResume();
  }

  function lectureSetExplain(on) {
    on = !!on;
    S.settings.lectureExplain = on;
    saveSettings();
    var L = S.lecture;
    if (L && L.playing && L.phase === 'e' && !on) {
      // 해설을 듣는 도중 해설 OFF → 해설을 멈추고 바로 다음 문제로(벼락치기)
      lectureStop();
      L.playing = true; L.paused = false;
      if (L.idx + 1 >= L.items.length) lectureFinish(); else lectureStart(L.idx + 1);
      toast('해설 OFF — 벼락치기모드(문제 → 침묵 → 정답 → 다음 문제)');
      return;
    }
    toast(on ? '해설 ON — 강의모드(문제 → 침묵 → 정답 → 해설 → 다음 문제)' : '해설 OFF — 벼락치기모드(문제 → 침묵 → 정답 → 다음 문제)');
    render();
  }

  function lecturePhaseLabel(L) {
    if (L.loading || L.phase === 'loading') return '문제를 고르는 중…';
    if (L.phase === 'q') return L.paused ? '⏸ 일시정지 — 문제를 읽다가 멈췄어요' : '🔊 문제를 읽는 중…';
    if (L.phase === 'silence') return L.paused ? '⏸ 일시정지 — 생각할 시간' : '🤔 생각할 시간 (2초)';
    if (L.phase === 'answer') return L.paused ? '⏸ 일시정지 — 정답' : '✅ 정답';
    if (L.phase === 'e') return L.paused ? '⏸ 일시정지 — 해설' : '📖 해설을 읽는 중…';
    if (L.phase === 'done') return '🎉 강의 끝 — ▶ 를 누르면 새로 시작해요';
    if (L.items.length) return '⏸ 멈춤 — ▶ 를 누르면 이어 들어요';
    return '▶ 를 누르면 시작해요';
  }

  function viewLecture(token) {
    var L = S.lecture || (S.lecture = lectureBlank());
    if (L.items.length && !L.loading && L.mode !== studyMode()) {
      // 홈에서 3단 학습모드를 바꾼 뒤 다시 들어오면 그 모드 기준으로 새 풀
      lectureStop(); S.lecture = L = lectureBlank();
    }
    return Promise.resolve(renderLectureHTML());
  }

  function renderLectureHTML() {
    var L = S.lecture || (S.lecture = lectureBlank());
    var cur = lectureCur();
    var phase = L.phase || 'idle';
    var total = L.items.length;
    var exOn = lectureExplainOn();
    var pct = total ? Math.round(((L.idx + (phase === 'done' ? 1 : 0)) / total) * 100) : 0;
    if (pct > 100) pct = 100;
    var qHtml = '', ansHtml = '', noteHtml = '';
    if (cur) {
      var it = cur.it;
      var su = S.meta.subjects[cur.si], un = (su && su.units) ? su.units[cur.ui] : null;
      qHtml = '<div class="qtext lec-q" id="lecQ"><span class="qdim">' + esc((su ? su.name : '') + (un ? ' · ' + un.name : '') + (it.yr && it.yr !== '미확인' ? ' · ' + String(it.yr) + ' 출제' : '')) + '</span>' + esc(cleanUI(it.q)) + '</div>';
      if (phase === 'answer' || phase === 'e') {
        var isO = it.a === 'O';
        ansHtml = '<div class="lec-answer ' + (isO ? 'o' : 'x') + '" id="lecAnswer" role="status" aria-live="polite">' +
          '<span class="lec-ans-kicker">정답</span><b class="lec-ans-big">' + esc(it.a) + '</b>' +
          '<span class="lec-ans-say">' + esc(it.a === 'O' ? '정답은 O입니다' : '정답은 X입니다') + '</span></div>';
        var eText = Array.isArray(it.e) ? String(it.e[0] || '') : String(it.e || it.exp || '');
        if (eText) ansHtml += '<div class="lec-explain-preview" id="lecExplainPreview">' + esc(cleanUI(eText)) + '</div>';
      }
      var bits = [];
      if (L.sayVia === 'hi-e' && phase === 'answer') bits.push('정답 안내는 해설 음성 앞머리가 그대로 읽어요');
      if (L.sayVia === 'common' && phase === 'answer') bits.push('공통 정답 아나운서 음성으로 정답을 읽어요');
      if (L.sayVia === 'visual' && phase === 'answer') bits.push('정답을 화면으로 보여 줘요');
      if (L.explainNote) bits.push(L.explainNote);
      if (L.blocked) bits.push('브라우저가 자동 재생을 막았어요 — ▶ 를 한 번 눌러 주세요');
      if (bits.length) noteHtml = '<p class="lec-note" id="lecNote">' + esc(bits.join(' · ')) + '</p>';
    } else if (!L.loading && phase !== 'loading') {
      noteHtml = '<p class="lec-note" id="lecNote">' + esc('현재 3단 학습모드(' + lectureModeTag() + ')에서 문제 낭독 음성이 있는 O/X 문항을 모아 랜덤으로 자동 재생해요. 해설 ON = 강의모드 · 해설 OFF = 벼락치기.') + '</p>';
    }
    var mainTxt = L.loading ? '불러오는 중…' : L.playing ? '⏸ 일시정지' : phase === 'done' ? '▶ 다시 시작' : L.paused ? '▶ 계속' : '▶ 시작';
    var phaseTxt = lecturePhaseLabel(L);
    return '<div class="lecture-screen" data-phase="' + esc(phase) + '" data-explain="' + (exOn ? 'on' : 'off') + '" data-paused="' + (L.paused ? '1' : '0') + '">' +
      topbar({ title: '🎬 강의모드', sub: exOn ? '해설 ON · 문제 → 침묵 → 정답 → 해설' : '해설 OFF · 벼락치기(문제 → 침묵 → 정답)' }) +
      '<main class="lecture-main">' +
        '<div class="lec-meta"><span class="lec-count" id="lecCount">' + (total ? ('문제 ' + (Math.min(L.idx + 1, total)) + ' / ' + total) : '문제 0') + '</span>' +
          '<span class="lec-chip" id="lecMode">' + esc(lectureModeTag()) + '</span></div>' +
        '<div class="lec-prog"><i id="lecProg" style="width:' + pct + '%"></i></div>' +
        '<div class="lec-phase" id="lecPhase" data-phase="' + esc(phase) + '"><span class="ls-dot"></span>' + esc(phaseTxt) + '</div>' +
        (qHtml ? '<section class="lec-card" id="lecCard">' + qHtml + '</section>' : '') +
        ansHtml +
        noteHtml +
      '</main>' +
      '<footer class="lecture-controls">' +
        '<button type="button" class="lec-explain-toggle ' + (exOn ? 'on' : 'off') + '" id="lecExplainBtn" data-act="lec-explain" aria-pressed="' + (exOn ? 'true' : 'false') + '">' +
          '<span class="let-label">해설</span><span class="let-state">' + (exOn ? 'ON' : 'OFF') + '</span><span class="let-sub">' + (exOn ? '강의모드' : '벼락치기') + '</span><span class="let-sw" aria-hidden="true"><i></i></span></button>' +
        '<div class="lec-btns">' +
          '<button type="button" class="lec-main-btn" id="lecMainBtn" data-act="lec-toggle"' + (L.loading ? ' disabled' : '') + '>' + mainTxt + '</button>' +
          '<button type="button" class="lec-next-btn" id="lecNextBtn" data-act="lec-next"' + (total ? '' : ' disabled') + '>⏭ 다음</button>' +
        '</div>' +
      '</footer>' +
    '</div>';
  }

  // (2026-12-30 사장님 확정) 홈 화면 큰 🎬 강의모드 카드 제거 — 입구는 플레이 화면 [🔥 엑기스] 오른쪽 [🎬 강의] 버튼 1곳만


  // ───────────────────────────────────────────────────── 🎬 플레이 화면 인라인 강의모드 (샘플 1호 · 2026-12-30 22:00~22:02 사장님 확정)
  //   · 위치: 학습(플레이) 화면 상단 [🔥 엑기스] 배지 바로 오른쪽 [🎬 강의] 버튼 하나 — 탭하면 ON/OFF 토글
  //   · 풀: 지금 보고 있던 그 세션(과목 · 개념방 · 3단 학습모드 선택)의 큐 그대로 — 새로 고르지 않는다
  //   · 흐름: 문제 낭독(q) → 2초 침묵 → 정답 공개 → 해설(e) → 다음 문제 자동 (전광판 강의모드와 같은 박자)
  //   · 해설 옵션은 기존 설정 3종을 그대로 따른다 (중복 스위치 없음):
  //       '전체 해설'(always) → 해설 재생 · '틀린 것만'(wrong) → 자동 진행이라 맞고 틀림이 없으므로 '전체 해설'로 동작
  //       '해설 끄기'(skip · 패스) → 문제 → 2초 침묵 → 정답만 안내 → 다음 문제
  //   · 순수 듣기 전용 보호 (22:02 사장님 확정):
  //       ① [🎬 강의] 켜지면 마스터 모드 자동 OFF (settings.masterMode=false · 3단 학습모드가 🎓 마스터면 🔥 엑기스로 전환)
  //       ② 오답노트 기록/편입 OFF · ③ 학업성취도 기록 OFF — 진행·SRS·마스터·학업성취도 그 어떤 학습 기록도 쓰지 않는다
  //       ④ 끄거나 화면을 떠나면 켜기 전 설정(3단 모드 · 마스터 모드)을 그대로 복원
  var SLEC = { on: false, phase: 'off', token: 0, timer: null, timerDueAt: 0, waitFn: null, blocked: false, say: '', sayVia: '', prev: null };
  function studyLectureOnState() { return !!SLEC.on; }
  function studyLectureEffectiveExplain() { return explainReadMode() === 'skip' ? 'skip' : 'always'; }   // 'wrong'(틀린 것만) → 'always' 로 동작
  function studyLectureClearTimer() {
    if (SLEC.timer) { clearTimeout(SLEC.timer); SLEC.timer = null; }
    SLEC.waitFn = null; SLEC.timerDueAt = 0;
  }
  function studyLectureWait(ms, fn) {
    studyLectureClearTimer();
    var my = SLEC.token;
    SLEC.waitFn = fn;
    SLEC.timerDueAt = Date.now() + ms;
    SLEC.timer = setTimeout(function () {
      SLEC.timer = null; SLEC.timerDueAt = 0;
      var f = SLEC.waitFn; SLEC.waitFn = null;
      if (!SLEC.on || my !== SLEC.token || !f) return;
      f();
    }, ms);
  }
  function studyLectureScopeLabel(s) {
    if (!s) return '이 범위';
    if (s.mode === 'unit' || s.mode === 'resume') return (s.title ? s.title + ' 단원' : '이 단원') + (s.total ? ' ' + s.total + '문항' : '');
    if (s.mode === 'concept') return (s.title || '이 개념') + (s.total ? ' ' + s.total + '문항' : '');
    if (s.mode === 'subject') return ((S.meta && S.meta.subjects && S.meta.subjects[s.si]) ? S.meta.subjects[s.si].name : '이 과목') + (s.total ? ' ' + s.total + '문항' : '');
    return (s.title || '이 범위') + (s.total ? ' ' + s.total + '문항' : '');
  }
  function studyLectureSet(on) {
    if (on) {
      var s = S.session;
      if (SLEC.on) {
        // 이미 켜짐 — 자동 재생이 막혀 멈춘 상태면 같은 버튼으로 다시 시작
        if (SLEC.phase === 'blocked' || SLEC.phase === 'stalled') { SLEC.phase = 'idle'; SLEC.blocked = false; render(); return; }
        return;
      }
      if (S.route.name !== 'study' || !s || s.finished || !s.queue || !s.queue.length) {
        toast('지금은 강의모드로 들을 문항이 없어요.');
        return;
      }
      // ① 마스터 모드 자동 OFF — 켜기 전 설정은 기억해 두었다가 끄면 그대로 복원
      SLEC.prev = { studyMode: studyMode(), essenceMode: !!S.settings.essenceMode, masterMode: (S.settings.masterMode !== false) };
      if (studyMode() === 'master') { S.settings.studyMode = 'essence'; S.settings.essenceMode = true; }
      S.settings.masterMode = false;
      saveSettings();
      resetExplainState();
      SLEC.on = true; SLEC.phase = 'idle'; SLEC.blocked = false; SLEC.say = ''; SLEC.sayVia = ''; SLEC.token++;
      autoReadState.key = null;
      toast('🎬 강의모드 ON — ' + studyLectureScopeLabel(s) + ' 그대로 자동으로 들려드려요 (오답노트·학업성취도 기록 안 함)');
      render();
      return;
    }
    studyLectureOff({});
  }
  function studyLectureToggle() { studyLectureSet(!SLEC.on); }
  function studyLectureOff(opts) {
    opts = opts || {};
    if (!SLEC.on && !SLEC.prev) return;
    var was = SLEC.on;
    SLEC.token++; studyLectureClearTimer();
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    stopAudio(); stopVoice();
    if (S.playingKind === 'q' || S.playingKind === 'e') S.playingKind = null;
    SLEC.on = false; SLEC.phase = 'off'; SLEC.blocked = false; SLEC.say = ''; SLEC.sayVia = '';
    if (SLEC.prev) {
      S.settings.studyMode = SLEC.prev.studyMode;
      S.settings.essenceMode = SLEC.prev.essenceMode;
      S.settings.masterMode = SLEC.prev.masterMode;
      SLEC.prev = null;
      saveSettings();
    }
    if (!opts.silent && was && S.route.name === 'study') {
      toast('🎬 강의모드 OFF — 학습 기록이 다시 켜져요.');
      render();
    }
  }
  // 강의 끝(큐 소진) — 설정 복원 + 마무리 안내. 완료 화면(viewFinish)은 이미 렌더되어 있다.
  function studyLectureFinish(s) {
    SLEC.token++; studyLectureClearTimer();
    SLEC.on = false; SLEC.phase = 'off'; SLEC.blocked = false;
    if (S.playingKind === 'q' || S.playingKind === 'e') S.playingKind = null;
    if (SLEC.prev) {
      S.settings.studyMode = SLEC.prev.studyMode;
      S.settings.essenceMode = SLEC.prev.essenceMode;
      S.settings.masterMode = SLEC.prev.masterMode;
      SLEC.prev = null;
      saveSettings();
    }
    toast('🎬 강의모드 — 이 범위를 끝까지 들었어요! (학습 기록에는 담지 않았어요)');
  }

  // render() 뒤에 호출 — 강의모드가 켜져 있으면 현재 문제부터 자동 흐름을 시작한다
  function maybeStudyLecture() {
    if (S.route.name !== 'study' || !SLEC.on) return;
    var s = S.session;
    if (!s) return;
    if (s.finished || !s.queue.length) { studyLectureFinish(s); return; }
    if (SLEC.phase !== 'idle') return;
    if (SLEC.timer) return;
    studyLectureStartQuestion(s);
  }

  function studyLectureStartQuestion(s) {
    var e = s.queue[0];
    if (!e) return;
    var it = e.it;
    var my = ++SLEC.token;
    SLEC.blocked = false; SLEC.say = ''; SLEC.sayVia = '';
    if (s.answered) { studyLectureAfterReveal(s, my); return; }   // 이미 정답을 펼쳐 둔 상태면 해설(또는 정답 안내)부터 이어간다
    if (!audioInfo(it)) {
      // 문제 낭독 음성이 없는 문항 — 화면으로 잠깐 보여 주고 정답 공개
      SLEC.phase = 'silence'; SLEC.timerDueAt = Date.now() + 800;
      render();
      studyLectureWait(800, function () { studyLectureReveal(s, my); });
      return;
    }
    SLEC.phase = 'q';
    S.playingKind = 'q';
    render();
    playSegment(it, 'q').then(function (res) {
      if (!SLEC.on || my !== SLEC.token || S.session !== s || S.route.name !== 'study') return;
      if (S.playingKind === 'q') S.playingKind = null;
      if (res === 'blocked') { SLEC.phase = 'blocked'; SLEC.blocked = true; render(); toast('브라우저가 자동 재생을 막았어요 — [🎬 강의]를 한 번 더 눌러 다시 시작해 주세요.'); return; }
      if (res !== 'done') { SLEC.phase = 'stalled'; render(); return; }
      SLEC.phase = 'silence'; SLEC.timerDueAt = Date.now() + LECTURE_SILENCE_MS;
      render();
      studyLectureWait(LECTURE_SILENCE_MS, function () { studyLectureReveal(s, my); });
    });
  }

  // 정답 공개 — 순수 듣기: recordAnswer 를 부르지 않는다 (오답노트·학업성취도·SRS·진행·마스터 어느 것도 쓰지 않음)
  function studyLectureReveal(s, my) {
    if (!SLEC.on || my !== SLEC.token || S.session !== s || S.route.name !== 'study') return;
    if (!s.queue.length) return;
    var e = s.queue[0], it = e.it;
    if (!s.answered) {
      s.answered = true;
      s.ok = true;                       // 정답을 공개하는 화면 — 맞음/틀림 채점 아님
      s.stats.done += 1;
      s.stats.correct += 1;              // 화면 표시용(세션 메모리 · 저장 안 함)
      s.msg = '🎬 강의모드 — 학습 기록에 저장하지 않았어요';
      s._lectureCount = (Number(s._lectureCount) || 0) + 1;
    }
    SLEC.phase = 'answer';
    SLEC.say = it.a === 'O' ? '정답은 O입니다' : '정답은 X입니다';
    render();
    studyLectureAfterReveal(s, my);
  }

  function studyLectureAfterReveal(s, my) {
    if (!SLEC.on || my !== SLEC.token || S.session !== s || S.route.name !== 'study') return;
    var e = s.queue[0]; if (!e) return;
    var it = e.it; var info = audioInfo(it);
    var eff = studyLectureEffectiveExplain();
    if (eff === 'always' && info && info.e) {
      SLEC.phase = 'e'; SLEC.sayVia = 'answer-in-e';
      S.playingKind = 'e';
      render();
      playSegment(it, 'e').then(function (res) {
        if (!SLEC.on || my !== SLEC.token || S.session !== s || S.route.name !== 'study') return;
        if (S.playingKind === 'e') S.playingKind = null;
        if (res === 'blocked') { SLEC.phase = 'blocked'; SLEC.blocked = true; render(); toast('브라우저가 자동 재생을 막았어요 — [🎬 강의]를 한 번 더 눌러 다시 시작해 주세요.'); return; }
        studyLectureNext(s);
      });
      return;
    }
    // '패스'(해설 끄기) 또는 해설 음성이 없는 문항 — 공통 정답 아나운서 음원(common_answer_{o|x}_{f|m}.m4a)만 재생하고 다음 문제로
    //   (Web Speech 기계음 0% · 지금 설정된 성우 선희/현수 그대로 · 음원을 못 읽으면 정답 배지 1.4초 유지 후 다음 문제)
    SLEC.phase = 'hold'; SLEC.sayVia = 'common';
    render();
    playCommonAnswer(it).then(function (res) {
      if (!SLEC.on || my !== SLEC.token || S.session !== s || S.route.name !== 'study') return;
      if (res === 'blocked') { SLEC.phase = 'blocked'; SLEC.blocked = true; render(); toast('브라우저가 자동 재생을 막았어요 — [🎬 강의]를 한 번 더 눌러 다시 시작해 주세요.'); return; }
      if (res === 'stopped') return;
      if (res === 'done') { studyLectureNext(s); return; }
      SLEC.sayVia = 'visual';
      SLEC.timerDueAt = Date.now() + LECTURE_ANSWER_HOLD_MS;
      render();
      studyLectureWait(LECTURE_ANSWER_HOLD_MS, function () {
        if (!SLEC.on || my !== SLEC.token || S.session !== s) return;
        studyLectureNext(s);
      });
    });
  }

  function studyLectureNext(s) {
    if (!SLEC.on || S.session !== s) return;
    SLEC.token++; studyLectureClearTimer();
    SLEC.phase = 'idle';
    nextQuestion();
  }

  // 🎬 강의모드 — 해설 음성(e)이 없는 문항(Q_ONLY) 한 줄 안내 (설정 고장처럼 보이지 않게)
  function lectureNoEHTML(it) {
    if (!studyLectureOnState()) return '';
    if (studyLectureEffectiveExplain() === 'skip') return '';
    var inf = audioInfo(it);
    if (inf && inf.e) return '';
    return '<div class="lecture-no-e" id="lectureNoENote" role="status"><span aria-hidden="true">🎧</span><span>해설 음성 준비 중 — 정답만 안내해요</span></div>';
  }

  // ───────────────────────────────────────────────────── Wake Lock
  var wakeSentinel = null;
  function requestWake() {
    if (!S.settings.wake) return;
    if (!('wakeLock' in navigator)) return;
    if (document.visibilityState !== 'visible') return;
    if (wakeSentinel) return;
    try {
      navigator.wakeLock.request('screen').then(function (sentinel) {
        wakeSentinel = sentinel;
        sentinel.addEventListener('release', function () { if (wakeSentinel === sentinel) wakeSentinel = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  function releaseWake() {
    if (wakeSentinel) { try { wakeSentinel.release(); } catch (e) {} wakeSentinel = null; }
  }

  // ───────────────────────────────────────────────────── 공통 조각
  // 부엉이 시리즈 정체성 — 부엉이 상표(얼굴·눈)는 모든 앱이 그대로 쓰고, config 의 brand.mascotVariant · theme.series 로
  // 시험별 소품(prop) · 히어로 배경 데코(deco) · 시리즈 배지가 자동으로 바뀐다 (core 하드코딩 0).
  var PROP_ICONS = {
    building: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="9" width="7" height="12" rx="1" fill="currentColor"/><rect x="13" y="3" width="7" height="18" rx="1" fill="currentColor" opacity=".82"/><g fill="#fff" opacity=".9"><rect x="5.6" y="11" width="3.8" height="1.5" rx=".4"/><rect x="5.6" y="14" width="3.8" height="1.5" rx=".4"/><rect x="5.6" y="17" width="3.8" height="1.5" rx=".4"/><rect x="14.6" y="5.5" width="3.8" height="1.5" rx=".4"/><rect x="14.6" y="9" width="3.8" height="1.5" rx=".4"/><rect x="14.6" y="12.5" width="3.8" height="1.5" rx=".4"/><rect x="14.6" y="16" width="3.8" height="1.5" rx=".4"/></g></svg>',
    key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8.5" r="4.2" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M11 11.6 20 20.6M15.6 16.2l2.3-2.3M18.2 18.8l2.3-2.3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.6 2 5 13.6h5.4L9.4 22 19 10.2h-5.7z" fill="currentColor"/></svg>'
  };
  var HERO_DECOS = {
    skyline: '<svg viewBox="0 0 240 120" aria-hidden="true"><g fill="rgba(255,255,255,.09)"><rect x="6" y="58" width="34" height="62" rx="3"/><rect x="44" y="32" width="40" height="88" rx="3"/><rect x="88" y="66" width="30" height="54" rx="3"/><rect x="122" y="20" width="46" height="100" rx="3"/><rect x="172" y="50" width="34" height="70" rx="3"/><rect x="210" y="76" width="26" height="44" rx="3"/><path d="M44 32l20-14 20 14zM122 20l23-14 23 14zM172 50l17-12 17 12z" fill="rgba(255,255,255,.07)"/></g><g style="stroke:var(--gold-2);stroke-opacity:.5" stroke-width="1.2"><path d="M50 44h28M50 54h28M50 64h28M50 74h28M50 84h28M50 94h28M128 32h34M128 42h34M128 52h34M128 62h34M128 72h34M128 82h34M128 92h34M12 68h22M12 78h22M12 88h22M94 76h18M94 86h18M94 96h18M178 62h22M178 72h22M178 82h22M178 92h22"/></g><path d="M0 120h240" stroke="rgba(255,255,255,.2)" stroke-width="1"/></svg>',
    roofkey: '<svg viewBox="0 0 240 120" aria-hidden="true"><g fill="rgba(255,255,255,.09)"><path d="M12 72 64 28l52 44v48H12z"/><path d="M126 84l32-26 32 26v36h-64z"/></g><g fill="none" style="stroke:var(--gold-2);stroke-opacity:.55" stroke-width="1.6"><path d="M12 72 64 28l52 44"/><path d="M126 84l32-26 32 26"/><circle cx="64" cy="84" r="11"/><path d="M64 95v18M64 104h6M64 109h5"/><rect x="148" y="92" width="22" height="28" rx="2"/><path d="M153 92V80h12v12"/></g><path d="M0 120h240" stroke="rgba(255,255,255,.2)" stroke-width="1"/></svg>',
    bolt: '<svg viewBox="0 0 240 120" aria-hidden="true"><g fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.4"><path d="M0 28h58l22 22h48l16-16h46l20 18h30"/><path d="M0 68h40l24-20h44l18 18h58l20-20h36"/><path d="M0 102h88l22-22h62l22 22h46"/><circle cx="58" cy="28" r="3.4"/><circle cx="188" cy="34" r="3.4"/><circle cx="112" cy="68" r="3.4"/><circle cx="198" cy="102" r="3.4"/></g><path d="M170 6 132 66h27l-10 48 45-66h-29z" style="fill:var(--gold-2);fill-opacity:.55"/></svg>'
  };
  function mascotVariant() { var b = (S.meta && S.meta.brand) || {}; return b.mascotVariant || {}; }
  function seriesInfo() { var t = (S.meta && S.meta.theme) || {}; return t.series || {}; }
  function owlMascotHTML() {
    var mv = mascotVariant();
    var prop = PROP_ICONS[mv.prop] ? '<span class="owl-prop" data-prop="' + esc(mv.prop) + '" title="' + esc(mv.concept || '') + '">' + PROP_ICONS[mv.prop] + '</span>' : '';
    // 2026-12-27 사장님 확정 — 🦉 부엉이 캐릭터는 1호 주택관리사보의 3D 부엉이(헤드셋·파란 O) 원본 이미지 하나로 전 앱 통일.
    //   모든 앱 icons/icon-192.png 가 이 원본이라 헤더 .brand·대문 .wc-brand 가 같은 3D 부엉이를 보여 준다.
    //   (임시 평면 부엉이 SVG 벡터 제거 · 시험별 소형 소품 배지 PROP_ICONS 는 그대로 유지)
    var art = '<img class="owl-svg owl-img" src="icons/icon-192.png" alt="부엉이" decoding="async">';
    return '<span class="owl-mark" data-mascot="' + esc(mv.id || 'base') + '" title="' + esc(mv.label || '부엉이') + '">' + art + prop + '</span>';
  }
  function heroDecoHTML() {
    var s = seriesInfo(), mv = mascotVariant();
    var id = s.deco || mv.deco;
    if (!id || id === 'none' || !HERO_DECOS[id]) return '';
    return '<div class="hero-deco" data-deco="' + esc(id) + '" title="' + esc(s.decoLabel || s.concept || '') + '" aria-hidden="true">' + HERO_DECOS[id] + '</div>';
  }
  function seriesBadgeHTML() {
    var s = seriesInfo();
    if (!s.badge) return '';
    return '<div class="series-badge" id="seriesBadge" data-concept="' + esc(s.concept || '') + '" title="' + esc(s.decoLabel || s.concept || '') + '"><i class="sb-dot" aria-hidden="true"></i>' + esc(s.badge) + '</div>';
  }
  function brandBlockHTML() {
    var meta = S.meta || {};
    return '<div class="brand">' + owlMascotHTML() + '<div><h1 class="brand-name">' + esc(meta.name) + '</h1>' +
      '<div class="brand-sub">' + esc((meta.brand && meta.brand.sub) || '') + '</div>' + seriesBadgeHTML() + '</div></div>';
  }

  function gearBtnHTML(ctx) {
    var hero = ctx === 'hero';
    return '<button type="button" class="gear-btn' + (hero ? ' hero-gear' : '') + '"' + (hero ? ' id="homeSettingsBtn"' : '') +
      ' data-act="go" data-href="#/settings" aria-label="설정" title="설정"><span aria-hidden="true">⚙️</span></button>';
  }

  function topbar(o) {
    var rtName = S.route && S.route.name;
    var showGear = o.gear !== false && rtName !== 'study' && rtName !== 'listen' && rtName !== 'welcome' && rtName !== 'lecture' && rtName !== 'settings';
    var right = (o.right || '') + (showGear ? gearBtnHTML('top') : '');
    return '<header class="topbar">' +
      '<button type="button" class="backbtn" data-act="back" aria-label="전단계로 돌아가기" title="전단계로"><span aria-hidden="true">←</span></button>' +
      '<div class="topbar-titles"><div class="topbar-title">' + esc(o.title || '') + '</div>' +
      (o.sub ? '<div class="topbar-sub">' + esc(o.sub) + '</div>' : '') + '</div>' +
      (right ? '<div class="topbar-right">' + right + '</div>' : '') +
      '</header>';
  }

  var TAB_ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    subjects: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H20v-3"/></svg>',
    wrong: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/></svg>',
    my: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>'
  };

  function renderTabbar() {
    var bar = document.getElementById('tabbar');
    if (!bar) return;
    var rt = S.route;
    var hidden = (rt.name === 'study' || rt.name === 'listen' || rt.name === 'welcome' || rt.name === 'lecture');
    bar.classList.toggle('hidden', hidden);
    if (hidden) { bar.innerHTML = ''; return; }
    var active = rt.name === 'home' ? 'home'
      : (rt.name === 'subjects' || rt.name === 'subject' || rt.name === 'examInfo') ? 'subjects'
      : rt.name === 'wrong' ? 'wrong'
      : (rt.name === 'my' || rt.name === 'settings' || rt.name === 'guide' || rt.name === 'plans' || rt.name === 'auth' || rt.name === 'legal' || rt.name === 'checkout' || rt.name === 'feedback') ? 'my' : '';
    var wc = wrongCount();
    function tab(id, href, label, icon, on, badge) {
      return '<button type="button" class="tab ' + (on ? 'on' : '') + '" data-act="tab" data-href="' + href + '" aria-current="' + (on ? 'page' : 'false') + '">' +
        icon + '<span>' + label + '</span>' + (badge ? '<span class="tabdot">' + badge + '</span>' : '') + '</button>';
    }
    bar.innerHTML =
      tab('home', '#/', '홈', TAB_ICONS.home, active === 'home') +
      tab('subjects', '#/subjects', '과목', TAB_ICONS.subjects, active === 'subjects') +
      tab('wrong', '#/wrong', '오답노트', TAB_ICONS.wrong, active === 'wrong', wc > 0 ? (wc > 99 ? '99+' : String(wc)) : '') +
      tab('my', '#/my', '내 학습', TAB_ICONS.my, active === 'my');
  }

  // ───────────────────────────────────────────────────── 화면: 홈
  function ddayChipHtml(roundName) {
    var sess = sessionOf(roundName);
    var has = sessHasDate(sess);
    if (!sess && roundIndex(roundName) > 0) return '';
    return '<button type="button" class="dday-chip' + (has ? '' : ' tbd') + '" data-act="go" data-href="#/exam-info" aria-label="' + esc(roundName) + ' 시험 정보 보기">' +
      '<span class="dc-round">' + esc(roundName) + '</span>' +
      '<span class="dc-body">' + (has
        ? '<span class="dc-day">' + ddayText(sess.examDate) + '</span><span class="dc-date">' + dateLabel(sess.examDate) + ' (' + esc(sess.examDay || '') + ')</span>'
        : '<span class="dc-day">일정 확인 중</span><span class="dc-date">공식 공고 대기</span>') +
      '</span><span class="dc-info" aria-hidden="true">ⓘ</span></button>';
  }

  function homeRoundBlock(round, idx) {
    var subs = S.meta.subjects.filter(function (s) { return s.round === round; });
    var d = sessionOf(round) || {};
    var achA = achInfo();
    var achBySi = {};
    if (achA && achA.ready) (achA.subjects || []).forEach(function (x) { achBySi[x.si] = x; });
    var achFailH = (achA && achA.failLine > 0) ? achA.failLine : 0;   // 🎚 과락선 눈금 — 과락 있는 시험만
    var rows = subs.map(function (su) {
      var subjTot = visibleSubjectTotal(su);
      var as = achBySi[su.si] || null;
      var aPct = as ? as.pct : 0;
      var aTxt = as ? achPctRound(aPct) : '…';
      var aLow = !!(as && as.belowFail && as.earned > 0);
      var dpcH = diffOn() ? diffPoolCounts(su.si) : null;
      var subjTotS = dpcH ? dpcH.diff : subjTot;
      var va = dpcH ? dpcH.audioDiff : visibleAudioSubject(su);
      var ab = (su.audioComplete && va >= subjTotS) ? '<span class="badge audio">🎧 음성 완비</span>'
        : va > 0 ? '<span class="badge audio">🎧 ' + fmt(va) + '</span>'
        : '<span class="badge plain">🎧 준비 중</span>';
      return '<div class="subj-card" data-tone="' + roundTone(su.round) + '" data-si="' + su.si + '">' +
        '<button type="button" class="subj-main" data-act="open-subject" data-si="' + su.si + '" aria-label="' + esc(su.name) + ' 단원별로 보기">' +
          '<div class="subj-top"><span class="subj-name">' + esc(su.name) + '</span>' + ab + '</div>' +
          '<div class="subj-meta"><span>' + su.units.length + '단원</span><span>·</span>' +
            (diffOn() ? '<span class="dcap">난이도 ' + esc(diffLabel(diffMode())) + '</span><span>·</span>' : '') +
            (essenceOn()
              ? '<span class="ess-meta">' + studyModeTag() + ' ' + essenceNumHTML('subj', su.si) + '문항</span><span>·</span><span>전체 ' + (diffOn() ? diffNumSpan('subj', su.si) : fmt(subjTot)) + '문항</span>'
              : '<span>전체 ' + (diffOn() ? diffNumSpan('subj', su.si) : fmt(subjTot)) + '문항</span>') + '</div>' +
        '</button>' +
        // 🩺 #36529 — 성취도 바 탭 → 이 과목의 부족 단원·개념 쪽집게 진단 시트(2단계) · 카드 본문 탭은 기존대로 과목 상세
        '<button type="button" class="subj-bar subj-bar-diag" data-act="open-ach-diag-subject" data-si="' + su.si + '" aria-label="' + esc(su.name + ' 성취도 ' + aTxt + '%' + (achFailH > 0 ? ' · 과락선 ' + achFailH + '%' : '') + ' — 눌러서 부족한 단원·개념 진단 보기') + '">' +
          '<div class="bar ' + (idx === 0 ? 'navy' : idx === 1 ? 'emerald' : 'gold') + '"><i id="subjAchFill-' + su.si + '" style="width:' + Math.max(0, Math.min(100, aPct)).toFixed(1) + '%"></i>' + achFailTickHTML(achFailH, 'subj-fail') + '</div><span class="pct' + (aLow ? ' low' : '') + '" id="subjAchPct-' + su.si + '" data-pct="' + aTxt + '" aria-label="' + esc(su.name + ' 성취도 ' + aTxt + '%' + (achFailH > 0 ? ' · 과락선 ' + achFailH + '%' : '')) + '">' + aTxt + '%</span><span class="sbd-hint" aria-hidden="true">부족 진단 ›</span>' +
        '</button>' +
        '</div>';
    }).join('');
    return '<div class="round-block">' +
      '<div class="round-head"><span class="round-pill' + roundPillCls(round) + '">' + esc(round) + '</span><span class="round-name">' + (idx === 0 ? esc(round) + ' 시험' : '구 출제기준 기출') + '</span>' +
      '<span class="round-date">' + (sessHasDate(d) ? dateLabel(d.examDate) + ' (' + esc(d.examDay || '') + ') · ' + ddayText(d.examDate) : (idx === 0 ? '일정 확인 중' : '')) + '</span></div>' +
      '<div class="subj-list">' + rows + '</div></div>';
  }

  function viewHomeEmpty() {
    var meta = S.meta;
    var chips = roundNames().map(ddayChipHtml).join('');
    return '<div class="screen home">' +
      '<section class="hero">' + heroDecoHTML() +
        '<div class="hero-top">' +
          brandBlockHTML() + gearBtnHTML('hero') +
          '<div class="dday-row">' + chips + '</div>' +
        '</div>' +
      '</section>' +
      '<section class="card data-empty" id="dataEmpty">' +
        '<div class="de-ico">🦉</div>' +
        '<h2>' + esc(meta.name) + ' 문항 준비 중</h2>' +
        '<p>' + esc(meta.dataNote || '문항 데이터를 준비 중이에요.') + '</p>' +
        '<div class="de-actions">' +
          '<button type="button" class="btn line" data-act="go" data-href="#/exam-info">📅 시험 정보 · 합격 기준</button>' +
          '<button type="button" class="btn soft" data-act="go" data-href="#/subjects">과목 구성 보기</button>' +
        '</div>' +
      '</section>' +
      '<p class="fineprint">문항 0건 · 지어낸 문항 없음 — 데이터를 연결하면 이 앱이 그대로 채워져요.</p>' +
      '<div class="gate-link-row"><button type="button" class="gate-link" id="homeWelcomeLink" data-act="go" data-href="#/welcome">🏠 대문·앱 소개 다시 보기</button></div>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 대문 (#/welcome · 앱 소개 + 로그인)
  // 블로그(license-ox.tistory.com)의 매력 요소를 접목: ① 와이드 부엉이 배너(히어로 맨 위) ② 깔끔한 알약 특징 칩 줄
  function viewWelcome() {
    var meta = S.meta || {};
    var fem = audioDisplay('female'), mal = audioDisplay('male');
    var yr = (meta.exam && meta.exam.year) || '';
    var trust = '핵심 기출문제 기반' + (yr ? ' · ' + yr + '년 시험 대비' : '');
    var freeN = paywallLimit();
    // 대문 특징 문구는 실제 탑재 상태에 맞춘다 — 녹음 음성(withAudio)이 0이면 '음성 준비 중', 이웃 개념 판(nb)이 비면 이웃 비교 문구를 쓰지 않는다 (2026-12-26 뮤즈 P0-6)
    var audioReady = Number(meta.withAudio) > 0;
    var nbReady = !!(S.neighbors && S.neighbors.groups && S.neighbors.groups.length);
    // 🎙️ '100%' 문구는 실제로 전 문항에 음성이 있을 때만 — 부분 음성 앱의 거짓 100% 표기 방지 (2027-01-01)
    var wcAudioTotal = Number(meta.total) || 0;
    var wcAudioHave = Number(meta.withAudio) || 0;
    var wcAudioFull = wcAudioTotal > 0 && wcAudioHave >= wcAudioTotal;
    var wcVoiceTitle = wcAudioFull ? '100% 아나운서 사람 목소리'
      : (wcAudioTotal > 0 ? '아나운서 사람 목소리 ' + fmt(wcAudioHave) + '/' + fmt(wcAudioTotal) + '문항' : '아나운서 사람 목소리');
    var wcVoiceChip = audioReady ? '여성·남성 음성' : '아나운서 음성 준비 중';
    var wcVoiceCard = audioReady
      ? '<div class="wc-card"><div class="wc-ico" aria-hidden="true">🎙️</div><div class="wc-cardbody"><b>' + wcVoiceTitle + '</b><span>' + esc(fem.name + ' · ' + mal.name) + ' — 기계음 대신 사람 아나운서 녹음</span></div></div>'
      : '<div class="wc-card"><div class="wc-ico" aria-hidden="true">🎙️</div><div class="wc-cardbody"><b>아나운서 음성 준비 중</b><span>기계음 대신 사람 아나운서 녹음을 준비하고 있어요 — 지금은 문제와 해설을 화면으로 읽어요</span></div></div>';
    var wcConceptCard = nbReady
      ? '<div class="wc-card"><div class="wc-ico" aria-hidden="true">🧩</div><div class="wc-cardbody"><b>입체 해설 &amp; 이웃 개념 한눈에 비교</b><span>왜 맞는지 3단 해설 · 헷갈리는 이웃 개념을 나란히 비교</span></div></div>'
      : '<div class="wc-card"><div class="wc-ico" aria-hidden="true">🧩</div><div class="wc-cardbody"><b>입체 해설 3단</b><span>왜 맞는지 3단 해설 — 핵심 개념과 변형 예시, 함정까지</span></div></div>';
    var wcHandsCard = audioReady
      ? '<div class="wc-card"><div class="wc-ico" aria-hidden="true">🎧</div><div class="wc-cardbody"><b>출퇴근·잠들기 전 핸즈프리</b><span>음성 답하기 + O/X 버튼 — 손대지 않고 듣고 답해요</span></div></div>'
      : '<div class="wc-card"><div class="wc-ico" aria-hidden="true">🎧</div><div class="wc-cardbody"><b>출퇴근 길 반복 학습</b><span>O/X 버튼과 음성 답하기 — 음성 해설이 준비되면 손대지 않고 이어 들을 수 있어요</span></div></div>';
    return '<div class="screen narrow welcome" id="welcomeScreen">' +
      '<section class="wc-hero">' + heroDecoHTML() +
        '<div class="wc-hero-in">' +
          '<div class="wc-banner-wrap"><img class="wc-banner" id="welcomeBanner" src="icons/welcome-banner.webp" alt="스탠드 조명과 노트북 앞에서 문제를 내는 부엉이 일러스트" width="1200" height="514" decoding="async" fetchpriority="high"></div>' +
          '<div class="wc-brand">' + owlMascotHTML() +
            '<div class="wc-brandtxt">' +
              '<div class="wc-kicker">졸음 예방 기출 학습</div>' +
              '<h1 class="wc-name' + (meta.appName ? ' long' : '') + '" id="welcomeAppName">' + esc(meta.appName || meta.name) + '</h1>' +
              '<div class="wc-sub">' + esc((meta.appName ? meta.name + ' · ' : '') + ((meta.brand && meta.brand.sub) || '')) + '</div>' +
            '</div>' +
          '</div>' +
          '<p class="wc-copy"><span class="wc-copy-a">듣기만 하면 졸립니다.</span><br><b class="wc-copy-b">듣고, 답해야 넘어가는 기출 학습.</b></p>' +
          '<ul class="wc-chips" id="welcomeChips" aria-label="한눈에 보는 핵심 기능">' +
            '<li class="wc-chip"><span class="wc-chip-ico" aria-hidden="true">🎧</span>' + wcVoiceChip + '</li>' +
            '<li class="wc-chip"><span class="wc-chip-ico" aria-hidden="true">🎤</span>음성답하기</li>' +
            '<li class="wc-chip"><span class="wc-chip-ico wc-dots" aria-hidden="true"><i>●</i>○○</span>3회 패스</li>' +
            '<li class="wc-chip"><span class="wc-chip-ico" aria-hidden="true">💾</span>진도 자동 저장</li>' +
          '</ul>' +
        '</div>' +
      '</section>' +
      '<section class="wc-actions">' +
        '<div class="wc-btns">' +
          '<button type="button" class="btn gold wide wc-btn" id="welcomeLogin" data-act="welcome-go" data-v="auth">로그인 · 회원가입</button>' +
          '<button type="button" class="btn navy wide wc-btn" id="welcomeTrial" data-act="welcome-go" data-v="trial">로그인 없이 매일 무료 ' + freeN + '문제 체험</button>' +
        '</div>' +
        '<button type="button" class="wc-skip" id="welcomeSkip" data-act="welcome-go" data-v="home">둘러보기 (홈으로)</button>' +
      '</section>' +
      '<section class="wc-cards" id="welcomeCards" aria-label="앱 핵심 특징">' +
        wcVoiceCard +
        wcConceptCard +
        wcHandsCard +
      '</section>' +
      '<div class="wc-trust" id="welcomeTrust"><span class="wc-trust-ico" aria-hidden="true">🛡️</span>' + esc(trust) + '</div>' +
    '</div>';
  }

  function viewHome() {
    var meta = S.meta;
    if (meta.dataEmpty || !meta.total) return viewHomeEmpty();
    ensureEssenceReady();
    if (diffOn()) ensureDiffDataLoaded();
    ensureAchReady().then(refreshAchDom);
    S.achRenderSig = achSigOf(achInfo());
    var essOn = essenceOn();
    var today = todayCount();
    var goal = S.settings.goal;
    var pct = goal > 0 ? clamp(today / goal, 0, 1) : 0;
    // 🎯 목표 원 숫자 자동 축소 (2026-12-27 사장님 스크린샷 포착 — 138/120 이 원 밖으로 삐져나오던 문제)
    //   원 지름 92px · 테두리 안쪽 지름 ≈ 65px → 글자 수 6자 이상이면 단계별로 글자 크기를 줄여 원 안에 쏙 들어가게 한다.
    var goalTxt = today + '/' + goal;
    var goalLen = String(goalTxt).length;
    var goalSzCls = goalLen >= 9 ? ' xs3' : goalLen >= 8 ? ' xs2' : goalLen >= 7 ? ' xs' : goalLen >= 6 ? ' sm' : '';
    var C = 2 * Math.PI * 37;
    var ringOffset = C * (1 - pct);
    var wc = wrongCount();
    var streak = streakDays();
    var last = S.progress.last;
    var ctaSub = '';
    if (last && meta.subjects[last.si]) {
      var su = meta.subjects[last.si];
      var un = su.units[last.ui];
      if (un) {
        var unitTot = visibleUnitTotal(last.si, un);
        var unitNow = Math.min(unitTot, (last.idx != null ? last.idx : 0) + 1);
        ctaSub = (essOn ? '🔥 ' : '') + su.name + ' · ' + un.name + ' · ' + unitNow + ' / ' + ((essOn && essenceUnitCount(last.si, last.ui) != null) ? essenceUnitCount(last.si, last.ui) : unitTot);
      }
    }
    if (!ctaSub) ctaSub = (essOn ? '🔥 ' : '') + meta.subjects[0].name + ' · ' + meta.subjects[0].units[0].name + ' · 처음부터';
    var chips = roundNames().map(ddayChipHtml).join('');
    // 취약 단원 (뮤즈 숙달도 참고 — 근거 있는 표시만)
    var weak = weakUnit();
    var weakSub = '문제를 풀면 약한 단원을 짚어드려요', weakHref = '#/subjects';
    if (weak) {
      var wsu = meta.subjects[weak.si], wun = wsu.units[weak.ui];
      weakSub = wsu.name + ' · ' + wun.name + (weak.wrong ? ' · 오답 ' + weak.wrong : '');
      weakHref = '#/study/unit/' + weak.si + '/' + weak.ui;
    }
    var qCount = featInt('quickCount', 10), qMin = featInt('quickMinutes', 5);
    // 2026-12-27 사장님 확정(#35220): 홈 상단 컴팩트 개편 — 알람 ON/OFF·시간 설정 카드는 ⚙️ 설정(#/settings · #setAlarm)으로 이동.
    //   D-day 행 오른쪽 자리에 차수별(1·2차) 또는 단일 '성취도 X.X%' 미니 카드를 나란히 두고, 가로 학업성취도 박스는 제거.
    return '<div class="screen home">' +
      '<section class="hero">' + heroDecoHTML() +
        '<div class="hero-top">' +
          brandBlockHTML() + gearBtnHTML('hero') +
          // 2026-12-27 #36285 — 성취도 안내 줄을 D-day | 성취도 행 바로 위(grid-column 1/-1)로 묶는다
          '<div class="dday-alarm-grid">' + homeAchFootHTML() + '<div class="dday-row">' + chips + '</div>' + homeAchMiniHTML() + '</div>' +
        '</div>' +
        '<div class="hero-main">' +
          '<button type="button" class="ring" id="goalRing" data-act="open-goal" aria-label="오늘의 목표 바꾸기">' +
            '<svg viewBox="0 0 92 92" aria-hidden="true"><circle class="ring-bg" cx="46" cy="46" r="37"/>' +
            '<circle class="ring-fg" cx="46" cy="46" r="37" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + ringOffset.toFixed(1) + '"/></svg>' +
            '<span class="ring-text"><b class="ring-val' + goalSzCls + '">' + goalTxt + '</b><span>오늘의 목표</span></span>' +
          '</button>' +
          '<div class="goal-info">' +
            '<div class="goal-kicker">TODAY\'S GOAL</div>' +
            '<div class="goal-title">' + (today >= goal ? '오늘 목표 달성! 🎉' : '오늘 ' + (goal - today) + '문제 더 풀면 돼요') + '</div>' +
            '<div class="goal-row">' +
              '<span class="streak-chip" id="streakChip" title="연속 학습 일수">🔥 <b>' + streak + '</b>일 연속</span>' +
              '<span class="goal-sub">오늘 ' + today + ' / ' + goal + '문제</span>' +
            '</div>' +
            '<button type="button" class="goal-edit" data-act="open-goal">목표 바꾸기</button>' +
          '</div>' +
          '<button type="button" class="cta" id="resumeBtn" data-act="resume">' +
            '<span class="cta-play" aria-hidden="true">▶</span>' +
            '<span class="cta-body"><span class="cta-title">바로 이어 풀기</span><span class="cta-sub">' + esc(ctaSub) + '</span></span>' +
            '<span class="cta-arrow" aria-hidden="true">→</span>' +
          '</button>' +
        '</div>' +
      '</section>' +
      lectureModeHomeHTML() +
      killerRowHTML() +
      essenceToggleHTML(false) +
      typeFilterHTML(null) +
      '<div class="quick-start">' +
        '<button type="button" class="qs-card" id="quick5" data-act="go" data-href="#/study/quick">' +
          '<span class="qs-ico">⏱️</span><span class="qs-title">자투리 ' + qMin + '분</span><span class="qs-sub">' + (essOn ? studyModeTagShort() + ' ' + qCount + '문제 랜덤 · 1탭 시작' : qCount + '문제 랜덤 · 1탭 시작') + '</span></button>' +
        '<button type="button" class="qs-card wrong" id="wrongCard" data-act="go" data-href="#/wrong">' +
          '<span class="qs-ico">📕</span><span class="qs-title">오답 집중 복습</span><span class="qs-sub">' + (wc > 0 ? '오답 ' + wc + '문제 다시 풀기 →' : '아직 오답 없음') + '</span></button>' +
        '<button type="button" class="qs-card weak" id="weakCard" data-act="go" data-href="' + weakHref + '">' +
          '<span class="qs-ico">🎯</span><span class="qs-body"><span class="qs-title">취약 단원 집중</span><span class="qs-sub">' + esc(weakSub) + '</span></span><span class="qs-arrow" aria-hidden="true">›</span></button>' +
      '</div>' +
      reviewCardHTML() +
      trialCardHTML() +
      '<section class="section">' +
        '<div class="section-head"><h2 class="section-title">내 과목 <small>' + meta.subjects.length + '과목 · ' + (essOn ? studyModeTag() + ' ' + essenceNumHTML('total') + '문항' : (diffOn() ? diffNumSpan('exam', -1) : fmt(visibleTotal())) + '문항') + '</small></h2>' +
        '<button type="button" class="section-link" data-act="go" data-href="#/subjects">전체 보기 ›</button></div>' +
        '<div class="rounds-grid">' + roundNames().map(homeRoundBlock).join('') + '</div>' +
        '<button type="button" class="myox-entry" id="homeMyoxBtn" data-act="myox-new" aria-label="나만의 OX 문제 만들기">' +
          '<span class="myox-entry-ico" aria-hidden="true">✏️</span>' +
          '<span class="myox-entry-body"><b>＋ 나만의 OX 문제 만들기</b><small>' + (myoxExamItems().length ? '내가 쓴 문제 ' + myoxExamItems().length + '개 · 이어서 쓰기' : '과목 → 단원 → 소단원 골라 넣는 직접 쓴 O/X · 이 기기에만 저장') + '</small></span>' +
          '<span class="myox-entry-arrow" aria-hidden="true">›</span>' +
        '</button>' +
        '<button type="button" class="myox-home-link" id="homeMyoxListBtn" data-act="go" data-href="#/myox">내가 쓴 나만의 OX 보기 (' + fmt(myoxExamItems().length) + '개) ›</button>' +
      '</section>' +
      '<section class="section">' +
        '<button type="button" class="subj-cta" data-act="go" data-href="#/exam-info"><b>📅 시험 정보 · 합격 기준</b><span>' + esc(roundNames().map(function (r) { var p = (meta.passCriteria.rounds || {})[r]; return r + (p ? ' ' + p.type : ''); }).join(' · ')) + '</span><span class="chev" aria-hidden="true">›</span></button>' +
      '</section>' +
      '<section class="section home-help">' +
        '<div class="help-row">' +
          '<button type="button" class="help-btn" id="homeAskBtn" data-act="open-ask-general"><span class="help-ico">🦉</span><span class="help-body"><b>부엉이에게 질문하기</b><span>질문·오류 제보</span></span></button>' +
          '<button type="button" class="help-btn" id="homeFeedbackBtn" data-act="go" data-href="#/feedback"><span class="help-ico">⭐</span><span class="help-body"><b>앱 평가하기</b><span>별점·의견 남기기</span></span></button>' +
        '</div>' +
        '<div class="gate-link-row"><button type="button" class="gate-link" id="homeWelcomeLink" data-act="go" data-href="#/welcome">🏠 대문·앱 소개 다시 보기</button></div>' +
      '</section>' +
    '</div>';
  }

  // 홈: 오늘의 망각곡선 복습 (Anki식 SRS) — dueDate <= 오늘 문항만 모아 1탭 진입
  function reviewCardHTML() {
    var c = srsCounts();
    var due = c.today > 0;
    var title = '오늘의 망각곡선 복습 (' + c.today + '문제)';
    var sub = due ? '지금 바로 복습 · 1탭 시작 →' : '오늘 복습할 문제 없음 · 내일 ' + c.tomorrow + '문제 예정';
    return '<button type="button" class="review-card' + (due ? ' due' : '') + '" id="reviewCard" data-act="go" data-href="#/review">' +
      '<span class="qs-ico">🔄</span><span class="qs-body"><span class="qs-title" id="reviewCardTitle">' + esc(title) + '</span><span class="qs-sub" id="reviewCardSub">' + esc(sub) + '</span></span><span class="qs-arrow" aria-hidden="true">›</span></button>';
  }

  function trialCardHTML() {
    var done = trialDoneToday();
    var title = done ? '오늘 맛보기 완료 (내일 다시!)' : '오늘의 맛보기 (5문제)';
    var sub = done ? '내일 자정에 새 5문제가 열려요 →' : '매일 무료 5문제 · 가입 없이 1탭 체험 →';
    return '<button type="button" class="trial-card' + (done ? ' done' : '') + '" id="trialCard" data-act="go" data-href="#/trial">' +
      '<span class="qs-ico">' + (done ? '✅' : '🎁') + '</span><span class="qs-body"><span class="qs-title" id="trialCardTitle">' + title + '</span><span class="qs-sub">' + sub + '</span></span><span class="qs-arrow" aria-hidden="true">›</span></button>';
  }

  // ───────────────────────────────────────────────────── 화면: 과목 목록
  function viewSubjects() {
    ensureEssenceReady();
    if (diffOn()) ensureDiffDataLoaded();
    var essOn = essenceOn();
    var rounds = S.meta.rounds;
    var active = S.subjectsRound || rounds[0].name;
    if (!rounds.some(function (r) { return r.name === active; })) active = rounds[0].name;
    var seg = rounds.map(function (r) {
      return '<button type="button" class="' + (r.name === active ? 'on' : '') + '" data-act="subj-round" data-v="' + esc(r.name) + '">' + esc(r.name) + ' · ' + r.subjects.length + '과목</button>';
    }).join('');
    var roundObj = rounds.filter(function (r) { return r.name === active; })[0] || rounds[0];
    var d = sessionOf(roundObj.name) || {};
    var list = roundObj.subjects.map(function (si) {
      var su = S.meta.subjects[si];
      if (!su) return '';
      var passed = passedInSubject(si);
      var subjTot = visibleSubjectTotal(su);
      var pct = subjTot ? Math.min(100, Math.round(passed / subjTot * 100)) : 0;
      var dpcS = diffOn() ? diffPoolCounts(su.si) : null;
      var cntTxt = typeCountText(dpcS ? dpcS.typesDiff : suCounts(su));
      var dpcH = diffOn() ? diffPoolCounts(su.si) : null;
      var subjTotS = dpcH ? dpcH.diff : subjTot;
      var va = dpcH ? dpcH.audioDiff : visibleAudioSubject(su);
      var ab = (su.audioComplete && va >= subjTotS) ? '<span class="badge audio">🎧 음성 완비</span>'
        : va > 0 ? '<span class="badge audio">🎧 ' + fmt(va) + '</span>'
        : '<span class="badge plain">🎧 준비 중</span>';
      var metaLine = su.total > 0
        ? '<div class="subj-meta"><span>' + su.units.length + '단원</span><span>·</span>' +
          (diffOn() ? '<span class="dcap">난이도 ' + esc(diffLabel(diffMode())) + '</span><span>·</span>' : '') +
          (essOn
            ? '<span class="ess-meta">' + studyModeTag() + ' ' + essenceNumHTML('subj', su.si) + '문항</span><span>·</span><span>전체 ' + (diffOn() ? diffNumSpan('subj', su.si) : fmt(subjTot)) + '문항</span><span>·</span>'
            : '<span>전체 ' + (diffOn() ? diffNumSpan('subj', su.si) : fmt(subjTot)) + '문항</span><span>·</span>') +
          (cntTxt ? '<span>' + cntTxt + '</span>' : '') + '</div>'
        : '<div class="subj-meta"><span>문항 준비 중</span></div>';
      return '<div class="subj-card" data-tone="' + roundTone(su.round) + '" data-si="' + su.si + '">' +
        '<button type="button" class="subj-main" data-act="open-subject" data-si="' + su.si + '" aria-label="' + esc(su.name) + ' 단원별로 보기">' +
          '<div class="subj-top"><span class="subj-name">' + esc(su.name) + '</span>' + ab + '</div>' +
          metaLine +
          '<div class="subj-bar"><div class="bar ' + roundTone(su.round) + '"><i style="width:' + pct + '%"></i></div><span class="pct">패스 ' + fmt(passed) + ' · ' + pct + '%</span></div>' +
        '</button>' +
        '</div>';
    }).join('');
    if (!list) {
      list = '<div class="card empty"><div class="empty-ico">🦉</div><b>문항 준비 중이에요</b><p>' + esc(S.meta.dataNote || '데이터를 연결하면 여기에 과목이 나타나요.') + '</p></div>';
    }
    var schedTxt = sessHasDate(d)
      ? roundObj.name + ' 시험일 ' + dateLabel(d.examDate) + ' (' + esc(d.examDay || '') + ') · ' + ddayText(d.examDate)
      : (rounds.indexOf(roundObj) === 0 ? roundObj.name + ' 시험일 · 일정 확인 중' : roundObj.name + ' · 구 출제기준 5과목 공개 기출');
    return '<div class="screen narrow">' +
      topbar({ title: '과목', sub: S.meta.subjects.length + '과목 · ' + (diffOn() ? '난이도 ' + diffLabel(diffMode()) + ' · ' : '') + fmt(diffOn() ? diffExamPoolN(visibleTotal()) : visibleTotal()) + '문항 · 과목을 누르면 단원별로 골라 풀어요' }) +
      essenceToggleHTML(true) +
      typeFilterHTML(null) +
      '<div class="seg-wrap"><div class="seg" role="tablist">' + seg + '</div></div>' +
      '<div class="subj-list">' + list + '</div>' +
      '<p class="fineprint">' + schedTxt + ' — 시험 일정과 합격 기준은 시험 정보 화면에서 확인해요.</p>' +
      '<div class="cta-row"><button type="button" class="btn line wide" data-act="go" data-href="#/exam-info">📅 시험 정보 · 합격 기준 보기</button></div>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 과목 상세(단원 목록)
  // 2026-12-25 사용자 요청("엑기스문제선택했으면 바로 문제풀이화면… 설정 버튼이 너무 많지 않나?") —
  //   중복된 거대 설정(전체/엑기스 · 유형 토글 · 귀로 듣기 · 한눈에 보기 숫자 박스)을 걷어내고,
  //   맨 위에 [과목명 + 현재 모드 한 줄 요약 + 큰 [바로 풀기 →]] · 바로 아래 단원(파트) 목록만 보인다.
  //   설정 변경은 오른쪽 위 ⚙️ 바텀시트에서 (기존과 100% 동일하게 즉시 반영).
  function viewSubject(si) {
    var su = S.meta.subjects[si];
    if (!su) return '<div class="screen narrow">' + topbar({ title: '과목' }) + '<div class="empty"><b>과목을 찾을 수 없어요.</b></div></div>';
    if (su.total > 0) { ensureEssenceReady(); ensureAchReady().then(refreshAchDom); S.achRenderSig = achSigOf(achInfo()); }
    // 🎚️ 난이도 필터 중에는 카드 숫자를 실제 필터된 문항 수로 맞추려 이 과목 데이터가 필요 — 도착하면 바로 그린다 (실패하면 기존 숫자로 폴백)
    if (diffOn() && su.total > 0 && !S.subjects[si]) {
      return ensureSubject(si).then(function () { return viewSubjectBody(si); }, function () { return viewSubjectBody(si); });
    }
    return viewSubjectBody(si);
  }
  function viewSubjectBody(si) {
    var su = S.meta.subjects[si];
    if (!su) return '<div class="screen narrow">' + topbar({ title: '과목' }) + '<div class="empty"><b>과목을 찾을 수 없어요.</b></div></div>';
    var essOn = essenceOn();
    var passed = passedInSubject(si);
    var visTotal = visibleSubjectTotal(su);
    var pct = visTotal ? Math.min(100, Math.round(passed / visTotal * 100)) : 0;
    var d = sessionOf(su.round) || {};
    var tone = roundTone(su.round);
    var parts = su.parts && su.parts.length ? su.parts : [{ name: '', label: '', units: su.units.map(function (u) { return u.ui; }), total: su.total }];
    var unitsHtml = '';
    parts.forEach(function (part) {
      var partTot = 0;
      (part.units || []).forEach(function (ui) { var uu = su.units[ui]; if (uu) partTot += visibleUnitTotal(si, uu); });
      if (part.name) {
        unitsHtml += '<div class="part-head" data-tone="' + tone + '"><span class="part-name">' + esc(part.name) + '</span><span class="part-label">' + esc(part.label) + '</span><span class="part-total">' + (diffOn() ? diffNumSpan('part', si, (part.units || []).join(',')) : fmt(partTot)) + '문항</span></div>';
      }
      unitsHtml += '<div class="unit-list">';
      part.units.forEach(function (ui) {
        var u = su.units[ui];
        if (!u) return;
        var ut = visibleUnitTotal(si, u);
        var up = passedInUnit(si, ui);
        var upct = ut ? Math.min(100, Math.round(up / ut * 100)) : 0;
        var wc = wrongInUnit(si, ui);
        var dpcU = (diffOn() && diffPoolCounts(si)) ? diffPoolCounts(si).units[ui] : null;
        var utS = dpcU ? dpcU.diff : ut;
        var va = dpcU ? dpcU.audioDiff : visibleAudioUnit(si, u);
        var ab = (va > 0 && va === utS) ? '<span class="badge audio">🎧 음성 완비</span>'
          : va > 0 ? '<span class="badge audio">🎧 ' + fmt(va) + '/' + fmt(utS) + '</span>'
          : '<span class="badge audio pending">🎧 준비 중</span>';
        var bits = [];
        if (diffOn()) bits.push(diffChipHTML());   // 🎚️ 난이도 배지 + 필터된 실제 숫자 (2026-12-31)
        if (essOn) {
          bits.push(studyModeTag() + ' ' + essenceNumHTML('unit', si, ui) + '문항');
          bits.push('전체 ' + (diffOn() ? diffNumSpan('unit', si, ui) : fmt(ut)) + '문항');
        } else {
          bits.push((diffOn() ? diffNumSpan('unit', si, ui) : fmt(ut)) + '문항');
          var uc = unitCounts(si, u), tp = typePrefs();
          TYPE_KEYS.forEach(function (k) { if (tp[k] && uc[k]) bits.push(TYPE_META_LABEL[k] + ' ' + fmt(dpcU ? dpcU.typesDiff[k] : uc[k])); });
        }
        var uach = achUnitInfo(si, ui);
        var uachTxt = uach ? achPctRound(uach.pct) : '…';
        var uachLow = !!(uach && uach.belowFail && uach.earned > 0);
        var flags = '';
        if (wc > 0) flags += '<span class="badge weak">오답 ' + wc + '</span>';
        else if (upct >= 100) flags += '<span class="badge mastery">숙달</span>';
        unitsHtml += '<button type="button" class="unit-row" data-tone="' + tone + '" data-act="go" data-href="#/study/unit/' + si + '/' + ui + '">' +
          '<div class="unit-main">' +
            '<div class="unit-top"><span class="unit-name">' + esc(u.name) + '</span>' + ab + '</div>' +
            '<div class="unit-meta">' + bits.join(' · ') + '</div>' +
            '<div class="unit-bar"><div class="bar ' + tone + '"><i style="width:' + (uach ? Math.max(0, Math.min(100, uach.pct)).toFixed(1) : 0) + '%"></i></div><span class="unit-ach-pct' + (uachLow ? ' low' : '') + '" id="unitAchPct-' + si + '-' + ui + '" data-pct="' + uachTxt + '" aria-label="' + esc(u.name + ' 성취도 ' + uachTxt + '%') + '">' + uachTxt + '%</span></div>' +
            (flags ? '<div class="uflag-row" style="margin-top:6px">' + flags + '</div>' : '') +
          '</div>' +
          '<span class="unit-chev" aria-hidden="true">›</span>' +
        '</button>';
      });
      unitsHtml += '</div>';
    });
    var hasAudio = su.oxWithAudio > 0;
    var tpNow = typePrefs();
    var tcNow = suCounts(su);
    var tcUse = (diffOn() && diffPoolCounts(si)) ? diffPoolCounts(si).typesDiff : tcNow;
    var typeNames = TYPE_KEYS.filter(function (k) { return tpNow[k] && tcUse[k] > 0; }).map(function (k) { return TYPE_LABEL[k]; }).join('·') || '전체';
    var modeN = essOn ? essenceSubjectCount(si) : (diffOn() ? diffSubjPoolN(si, visTotal) : visTotal);
    if (modeN == null) modeN = diffOn() ? diffSubjPoolN(si, visTotal) : visTotal;
    // 📊 이 과목의 학업성취도 — 상단 카드 진행 막대에 반영 (학업성취도 X.X% + 합격선 점선)
    var achAll = achInfo();
    var achSub = null;
    if (achAll && achAll.ready) { for (var asi = 0; asi < (achAll.subjects || []).length; asi++) if (Number(achAll.subjects[asi].si) === Number(si)) { achSub = achAll.subjects[asi]; break; } }
    var achP = achSub ? achSub.pct : 0;
    var achTxt = achSub ? achPct1(achP) : '…';
    var achPl = achPassPos(achAll.passLine);
    var achFailS = (achAll && achAll.failLine > 0) ? achAll.failLine : 0;   // 🎚 과락선 눈금 — 과락 있는 시험만
    var summaryHTML = '';
    var sheetHTML = '';
    if (su.total > 0) {
      // 2026-12-25 사용자 요청("총 전체 엑기스문제듣기의 크기는 좀 줄이는 게 반정도로") — 상단 요약을 절반 높이로 슬림하게:
      //   좌측 = 모드 한 줄 + 보조줄(전체·음성·패스) + 유형 배지 + 얇은 진행바, 우측 = 컴팩트 [바로 풀기 →] 나란히.
      summaryHTML = '<section class="subj-hero slim" data-tone="' + tone + '" id="subjectHero">' +
          '<div class="sh-main">' +
            '<div class="sh-line"><span class="sh-mode" id="subjectSummary">' + (diffOn() ? diffChipHTML() + ' ' : '') + (essOn ? studyModeTag() : '전체') + ' · ' + esc(typeNames) + ' ' + (essOn ? essenceNumHTML('subj', si) : (diffOn() ? diffNumSpan('subj', si) : fmt(modeN))) + '문항</span></div>' +
            '<div class="sh-sub" id="subjectSubSummary">' + (diffOn() ? '난이도 ' + esc(diffLabel(diffMode())) + ' 기준 · ' : '') + '전체 ' + (diffOn() ? diffNumSpan('subj', si) : fmt(visTotal)) + '문항 · 🎧 음성 ' + fmt((diffOn() && diffPoolCounts(si)) ? diffPoolCounts(si).audioDiff : visibleAudioSubject(su)) + ' · <span class="sh-pass">패스 ' + fmt(passed) + ' (' + pct + '%)</span></div>' +
            '<div class="type-line" id="subjectTypes">' + typeBadgesHTML(tcUse) + '</div>' +
            '<div class="sum-bar ach-sum-bar" id="subjectAchBar" data-ach="' + (achSub ? 'ready' : 'loading') + '"' + (achFailS > 0 ? ' data-fail="' + achFailS + '"' : '') + ' role="button" tabindex="0" data-act="open-ach-diag-subject" data-si="' + si + '" aria-label="' + esc(su.name + ' 학업성취도 ' + achTxt + '% · 합격선 ' + achAll.passLine + '%' + (achFailS > 0 ? ' · 과락선 ' + achFailS + '%' : '') + ' — 눌러서 부족한 단원·개념 진단 보기') + '">' +
              '<div class="bar ' + tone + ' ach-track"><i id="subjectAchFill" style="width:' + Math.max(0, Math.min(100, achP)).toFixed(1) + '%"></i><span class="ach-sum-mark" style="left:' + achPl + '%"><em class="ach-sum-mark-txt">합격선 ' + achAll.passLine + '%</em></span>' + achFailTickHTML(achFailS, 'ach-sum-fail', achFailS > 0 ? ('과락선 ' + achFailS + '%') : '') + '</div>' +
              '<span class="pct" id="subjectAchVal">학업성취도 ' + achTxt + '%</span>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn ' + (essOn ? 'coral' : 'navy') + ' sh-go" id="subjectStudyBtn" data-act="start-subject" data-si="' + si + '">바로 풀기 →</button>' +
        '</section>' + unitsHtml;
      sheetHTML = '<div class="study-sheet-wrap' + (S.subjectSheetOpen ? ' open' : '') + '" id="subjectSheetWrap">' +
        '<div class="study-sheet-backdrop" data-act="close-subject-settings"></div>' +
        '<div class="study-sheet subj-sheet" role="dialog" aria-modal="true" aria-label="학습 범위·유형 설정">' +
          '<div class="sheet-grip"></div>' +
          '<div class="study-sheet-head"><h3>⚙️ 학습 범위 · 유형 설정</h3><button type="button" class="study-sheet-close" id="subjectSheetClose" data-act="close-subject-settings" aria-label="설정 닫기">✕</button></div>' +
          essenceToggleHTML(true, si) +
          typeFilterHTML(si) +
          (hasAudio ? '<div class="subj-sheet-extra"><button type="button" class="btn wide listen-ear" data-act="listen-subject" data-si="' + si + '" title="이 과목의 O/X 문제를 음성으로 들으며 답해요">🎧 귀로 듣기</button></div>' : '') +
          '<p class="sh-note">바꾸는 즉시 이 과목의 문항 수와 [바로 풀기] 범위에 반영돼요.</p>' +
        '</div>' +
      '</div>';
    } else {
      summaryHTML = '<section class="card data-empty"><div class="de-ico">🦉</div><h2>' + esc(su.name) + ' 문항 준비 중</h2>' +
        '<p>' + esc(S.meta.dataNote || '이 과목의 문항 데이터는 아직 연결되지 않았어요.') + '</p></section>';
    }
    return '<div class="screen narrow subject-clean">' +
      topbar({ title: su.name, sub: su.round + ' 시험 · ' + su.units.length + '단원 · ' + (diffOn() ? '난이도 ' + diffLabel(diffMode()) + ' ' : '') + fmt(diffOn() ? diffSubjPoolN(si, visTotal) : visTotal) + '문항', gear: false,
        right: (su.total > 0 ? '<button type="button" class="gear-btn" id="subjectGearBtn" data-act="open-subject-settings" aria-label="학습 범위·유형 설정" title="학습 범위·유형 설정"><span aria-hidden="true">⚙️</span></button>' : '') }) +
      (su.total > 0 ? summaryHTML + sheetHTML : summaryHTML) +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 문제 풀이
  // 중요도 별표 · 출제년도 · 출제 횟수 — 화면 칩 표시 전용 (아나운서 낭독 대본에는 넣지 않음)
  function examMetaOf(it) {
    if (it._xm !== undefined) return it._xm;
    var fr = String(it.freq || ''), x = null, m;
    if ((m = fr.match(/^기출\s*(\d+)\s*회\s*확정\((.*)\)\s*$/))) {
      x = { n: Number(m[1]), years: (m[2].match(/(?:19|20)\d{2}/g) || []), kind: '확정' };
    } else if ((m = fr.match(/^기출\s*(\d+)\s*회\s*\((.*)\)\s*$/))) {
      // 2026-12-29 신규 기출 OX 무손실 데이터 형식(개념방 기준 출제 회차·연도)
      //   "기출 5회(제59회·제60회·제61회·제62회·제63회, 2022·2023·2024·2025·2026)"  (Q-Net·법무사·사복1급)
      //   "기출 6회(2020·2022·2023·2024·2025·2026)"                                  (9급·사복직)
      var inner = m[2] || '';
      var ys = inner.match(/(?:19|20)\d{2}/g) || [];
      var rds = (inner.match(/제\s*\d+\s*회/g) || []).map(function (s) { return s.replace(/\s+/g, ''); });
      x = { n: Number(m[1]), years: ys, rounds: rds, kind: ys.length ? '기출' : '회차' };
    } else if ((m = fr.match(/^추정:\s*기출\s*(\d+)\s*회/))) {
      x = { n: Number(m[1]), years: [], kind: '추정' };
    } else if ((m = fr.match(/^((?:19|20)\d{2})\s*[~\-]\s*((?:19|20)\d{2})년.*?(\d+)\s*회/))) {
      x = { n: Number(m[3]), years: [m[1], m[2]], kind: '분석' };
    }
    if (!x && it.yr && it.yr !== '미확인') x = { n: 1, years: [String(it.yr)], kind: '연도' };
    it._xm = x;
    return x;
  }
  function examChipText(it) {
    var x = examMetaOf(it);
    if (!x) return '';
    if (x.kind === '추정') return '기출 ' + x.n + '회 추정';
    var ys = x.years || [];
    var ytxt = '';
    if (ys.length === 1) ytxt = ys[0];
    else if (ys.length === 2 && (x.kind === '분석' || x.kind === '기출' || x.kind === '회차')) ytxt = ys[0] + '~' + ys[1];
    else if ((x.kind === '기출' || x.kind === '회차') && ys.length > 2) ytxt = ys[0] + '~' + ys[ys.length - 1];
    else if (ys.length) ytxt = ys.join(', ');
    if (x.kind === '연도') return ytxt + ' 출제';
    return '기출 ' + x.n + '회' + (ytxt ? ' · ' + ytxt : '');
  }
  function examChipTitle(it) {
    var x = examMetaOf(it);
    if (!x) return '출제 횟수 · 출제년도';
    if (x.kind === '추정') return '기출 ' + x.n + '회 추정';
    if (x.kind === '연도') return (x.years && x.years[0]) ? (x.years[0] + ' 출제') : '출제년도';
    if (x.kind === '기출' || x.kind === '회차') {
      var parts = ['같은 개념 기출 ' + x.n + '회'];
      if (x.rounds && x.rounds.length) parts.push(x.rounds.join('·'));
      if (x.years && x.years.length) parts.push(x.years.join('·'));
      return parts.join(' · ');
    }
    return '출제 횟수 · 출제년도';
  }
  function questionMetaChips(it) {
    // 문제 유형 배지 — 계산·단답형은 '단답형'으로 통일하고 문제 카드 표시만 '계산형 단답 / 주관식 단답 / O/X' 로 또렷하게
    var qt = it.qt || 'ox';
    var qtTxt = qt === 'ox' ? 'O / X' : qt === 'calc' ? '🧮 계산형 단답' : '✏️ 주관식 단답';
    var h = '<span class="qtype qt-' + qt + '" data-qt="' + qt + '">' + qtTxt + '</span>';
    if (it.stars) h += '<span class="badge stars" data-chip="stars" title="중요도 별표">' + esc(it.stars) + '</span>';
    var exTxt = examChipText(it);
    if (exTxt) h += '<span class="badge exam" data-chip="examfreq" title="' + esc(examChipTitle(it)) + '">📅 ' + esc(exTxt) + '</span>';
    if (it.sl) h += '<span class="badge ' + (it.sl === '기출' ? 'gold' : 'plain') + '">' + esc(it.sl === '기출' ? '핵심 기출' : it.sl) + '</span>';
    var lawTxt = lawLabel(it.law);
    if (lawTxt) h += '<span class="meta-plain">' + esc(lawTxt) + '</span>';
    return h;
  }

  // 하단 고정 액션 바에 들어가는 답 컨트롤 (O/X 크게, 또는 입력 + 확인)
  function studyControlsHTML(s, it) {
    var dis = (s.answered || studyLectureOnState()) ? ' disabled' : '';
    if (it.qt === 'ox') {
      var oCls = '', xCls = '';
      if (s.answered) {
        if (it.a === 'O') oCls = ' is-correct'; else xCls = ' is-correct';
        if (!s.ok) { if (it.a !== 'O') oCls = ' is-wrong'; if (it.a !== 'X') xCls = ' is-wrong'; }
      }
      return '<div class="ox-row">' +
        '<button type="button" class="oxbtn ox-o' + oCls + '" data-act="answer" data-v="O"' + dis + '><span class="oxmark">✓</span><span class="oxletter">O</span><span class="oxcap">맞다</span></button>' +
        '<button type="button" class="oxbtn ox-x' + xCls + '" data-act="answer" data-v="X"' + dis + '><span class="oxmark">✓</span><span class="oxletter">X</span><span class="oxcap">틀리다</span></button>' +
        '</div>';
    }
    // 계산=골드 테두리·크림 틴트 · 단답=에메랄드 테두리·민트 틴트 — 아래 답변 입력칸이 한눈에 보이게
    var isCalc = it.qt === 'calc';
    var ph = isCalc ? '예: 숫자 입력' : '정답을 직접 입력해 주세요';
    var im = isCalc ? 'decimal' : 'text';
    var aria = isCalc ? '계산 답 입력' : '주관식 단답 답 입력';
    return '<div class="inputrow">' +
      '<div class="inputwrap ' + (isCalc ? 'ans-calc' : 'ans-short') + '"><input id="ansInput" type="text" inputmode="' + im + '" autocomplete="off" placeholder="' + ph + '" aria-label="' + aria + '" value="' + esc(s.draft || '') + '"' + dis + '>' +
      (isCalc && it.au ? '<span class="unit">' + esc(it.au) + '</span>' : '') + '</div>' +
      '<button type="button" class="submitbtn" data-act="submit"' + dis + '>확인</button>' +
      '</div>';
  }

  function studyHintsHTML(s, it) {
    if (s.answered) return '';
    // 🎯 마스터 모드 — conceptId 가 있는 문항에만 '모르겠어요'(오답과 같은 트리거: 같은 개념 보강 예약) 버튼을 붙인다
    var unsure = masteryOnItem(it)
      ? '<button type="button" class="hintbtn unsurebtn" id="unsureBtn" data-act="unsure" aria-label="모르겠어요 — 오답 처리하고 같은 개념 문제를 2~3문제 뒤에 다시 보여 드려요">🤔 모르겠어요</button>'
      : '';
    if (it.qt !== 'calc') return unsure ? ('<div class="hintrow hintrow-unsure">' + unsure + '</div>') : '';
    var h = '<div class="hintrow">' +
      '<button type="button" class="hintbtn" data-act="hint" data-v="formula">공식 보기</button>' +
      '<button type="button" class="hintbtn" data-act="hint" data-v="step">첫 단계 보기</button>' + unsure +
      '</div>';
    if (s.hints.formula && it.formula) h += '<div class="hintbox">🧮 ' + esc(it.formula) + '</div>';
    if (s.hints.step && it.steps && it.steps.length) h += '<div class="hintbox">① ' + esc(it.steps[0]) + '</div>';
    return h;
  }

  // 🎯 마스터 모드 — 정답/해설 화면 하단의 아주 컴팩트한 상태 한 줄: 미마스터 (1/2) / 마스터 완료 ✅
  function masterStatusHTML(it) {
    if (!masteryOnItem(it)) return '';
    var m = masteryRecord(it.conceptId);
    var done = !!(m && m.status === 'mastered');
    var streak = m ? Math.min(2, Number(m.streak) || 0) : 0;
    if (done) streak = 2;
    var cname = it.conceptName || (m && m.conceptName) || '';
    return '<div class="master-status-line' + (done ? ' done' : '') + '" id="masterStatusLine" data-status="' + (done ? 'mastered' : 'learning') + '" data-streak="' + streak + '" data-concept-id="' + esc(it.conceptId) + '">' +
      '<span class="ms-ico" aria-hidden="true">🎯</span>' +
      '<span class="ms-name">' + esc(cname) + '</span>' +
      '<span class="ms-state">' + (done ? '마스터 완료 ✅' : '미마스터 (' + streak + '/2)') + '</span>' +
    '</div>';
  }

  // 🎯 마스터 모드 "작동 중" 미니 배지 — 학습 화면 상단(진행 바 아래)의 아주 작은 알약(높이 24px · 탭 없는 표시 전용).
  //   · 이번 세션에서 마스터 모드가 추적 중인 개념(masterQueued — 오답·'모르겠어요'로 보강 예약) 중
  //     아직 mastered 전이고 '이 개념 나중에'(masterSkip)로 건너뛰지 않은 개념이 1개 이상일 때만 보인다.
  //   · 대기 구간(보강 문제가 나오기 전 · 보강 정답 1회 뒤 2연속 정답 전) → '🎯 마스터 모드 작동 중 · 대기 N'
  //   · 보강 문항이 실제로 출제된 화면 → 같은 자리에서 '🎯 마스터 모드 작동 중 · {개념명} · 0/2' (또는 1/2)
  //   · 2연속 정답으로 마스터 완료되면(status='mastered') 자동으로 사라진다(기존 '🎉 마스터 완료!' 토스트 유지).
  function masterActiveConceptIds(s) {
    var out = [];
    if (!s || !masterOn()) return out;
    var mq = s.masterQueued || {};
    for (var cid in mq) {
      if (!Object.prototype.hasOwnProperty.call(mq, cid)) continue;
      if (s.masterSkip && s.masterSkip[cid]) continue;
      var m = masteryRecord(cid);
      if (!m || m.status === 'mastered') continue;
      out.push(cid);
    }
    return out;
  }
  function masterMiniBadgeHTML(s, e, it) {
    if (!s || !masterOn()) return '';
    var active = masterActiveConceptIds(s);
    if (e && e._isMasterFollowup && masteryOnItem(it)) {
      var m = masteryRecord(it.conceptId);
      if (!(m && m.status === 'mastered')) {
        var cname = e._followupReason || it.conceptName || '';
        var streak = Math.max(0, Math.min(2, Number(m && m.streak) || 0));
        return '<div class="master-mini-row" id="masterMiniRow">' +
          '<span class="master-mini-badge followup" id="masterMiniBadge" role="status" aria-live="polite" data-state="followup" data-count="' + active.length + '" data-streak="' + streak + '" data-concept-id="' + esc(it.conceptId) + '">' +
            '<span class="mmb-lead">🎯 마스터 모드 작동 중 · </span><span class="mmb-name">' + esc(cname) + '</span><span class="mmb-tail"> · ' + streak + '/2</span>' +
          '</span>' +
        '</div>';
      }
    }
    if (!active.length) return '';
    return '<div class="master-mini-row" id="masterMiniRow">' +
      '<span class="master-mini-badge" id="masterMiniBadge" role="status" aria-live="polite" data-state="waiting" data-count="' + active.length + '">' +
        '<span class="mmb-lead">🎯 마스터 모드 작동 중 · </span><span class="mmb-tail">대기 ' + active.length + '</span>' +
      '</span>' +
    '</div>';
  }

  function voiceStateInfo() {
    if (!srAvailable()) return { on: false, text: '🎤 음성답하기 · 이 기기 미지원 — O/X 버튼으로 답해 주세요' };
    if (!S.settings.voice) return { on: false, text: '🎤 음성답하기 꺼짐 — 여기를 누르면 켜져요' };
    if (V.gestureNeeded) return { on: false, text: '🎤 음성답하기 꺼짐 — 여기를 한 번 누르면 자동으로 들어요' };
    return { on: true, text: '🎤 음성답하기 켜짐 — “참” 또는 “거짓”으로 답해요' };
  }

  function audioBarHTML(s, it) {
    var infH = audioInfo(it);
    var has = !!infH;
    var hasE = !!(infH && infH.e);   // 해설 음성(e) 보유 여부 — Q_ONLY(문제 낭독만)는 false
    var st = S.settings;
    var playing = S.playingKind;
    var voiceName = audioDisplay(st.gender === 'male' ? 'male' : 'female').label;
    var status;
    var statusCls = '';
    if (S.voiceMsg) { status = S.voiceMsg; statusCls = ' warn'; }
    else if (SLEC.on) {
      if (playing === 'q') status = '🎬 강의모드 · 🔊 문제를 읽는 중…';
      else if (playing === 'e') status = '🎬 강의모드 · 📖 해설을 읽는 중…';
      else if (SLEC.phase === 'silence') status = '🎬 강의모드 · 🤔 생각할 시간 (2초)…';
      else if (SLEC.phase === 'answer' || SLEC.phase === 'hold') status = (SLEC.sayVia === 'common' && A.cur && A.cur.kind === 'answer' && A.el && !A.el.paused) ? '🎬 강의모드 · 🔊 정답 안내를 읽는 중…' : '🎬 강의모드 · ✅ 정답 안내 — 곧 다음 문제로 넘어가요…';
      else if (SLEC.phase === 'blocked' || SLEC.phase === 'stalled') status = '🎬 강의모드 — [🎬 강의]를 눌러 다시 시작해요';
      else status = '🎬 강의모드 — 자동으로 이어서 들려드려요';
      statusCls = ' live';
    }
    else if (!has) { status = '🎧 이 문항은 아나운서 음성 준비 중 — 화면으로 읽고 답해 주세요'; }
    else if (playing === 'q') { status = '🔊 문제를 읽는 중…'; statusCls = ' live'; }
    else if (playing === 'e' && A.paused) { status = '⏸ 멈춤 — 비교표를 천천히 읽고 [▶ 계속]·[↺ 한 번 더]로 이어 들으세요'; statusCls = ' live'; }
    else if (explainHold === 'timer') { status = '⏸ 멈춤 — 자동 넘김을 멈춰 두었어요 · [▶ 계속] 누르면 넘어가요'; statusCls = ' live'; }
    else if (playing === 'e') { status = '📖 해설을 읽는 중…'; statusCls = ' live'; }
    else if (autoNextState.dueAt) {
      // 예약된 자동 흐름 — 자동 넘김이면 다음 문제로, 반복 재생이면 이 문제를 처음부터 다시 읽는다
      if (autoNextState.repeat) status = '🔁 ' + (autoNextState.skipped ? '1.2초' : '1.6초') + ' 뒤 이 문제를 다시 읽어 드려요…';
      else status = (autoNextState.skipped ? '⏭ 해설 생략 — 곧 다음 문제로 넘어가요…' : '⏭ 해설이 끝났어요 — 곧 다음 문제로 넘어가요…');
      statusCls = ' live';
    }
    else if (s.answered && autoNextState.explainDone && hasE) { status = (autoNextState.skipped ? '📖 해설을 생략했어요 — [📖 해설] 버튼으로 듣거나 [다음 문제 →] 를 눌러 주세요' : '📖 해설을 다 읽었어요 — [다음 문제 →] 를 눌러 주세요'); statusCls = ' live'; }
    else if (has && !hasE) { status = s.answered ? '🎧 이 문항은 문제 낭독만 제공돼요 — 해설 음성은 준비 중이에요' : '🎧 아나운서 음성 · ' + voiceName + ' (문제 낭독만)'; }
    else { status = '🎧 아나운서 음성 · ' + voiceName; }
    // 음성답하기는 O/X 전용 — 계산·단답 문제에서는 버튼을 눈에 띄게 dim 처리 (누르면 O/X 전용 안내가 나와요)
    var voiceOx = (it.qt || 'ox') === 'ox';
    var voiceCls = voiceOx ? (st.voice ? ' on' : ' ready') + (V.gestureNeeded ? ' need' : '') : ' off-qt';
    var voiceTitle = voiceOx ? '마이크로 말로 답하기 — 꺼져 있으면 누르면 바로 켜져요' : '음성 답하기는 O/X 문제 전용이에요 — 계산·단답은 입력칸에 직접 답해 주세요';
    var tipTxt = voiceOx ? voiceTipText() : '🎤 음성답하기는 O/X 문제에서만 쓰는 기능이에요 — 계산·단답은 아래 입력칸에 답을 적어 주세요';
    // ── 🧹 2026-12-25 — 밝은 테마(밝은 블루 · 밝은 그린)도 다크 쇼츠형과 '같은 구조'로 통일:
    //    화면 밖에는 슬림 [▶ 문제 듣기] (+ 라이트: [📖 해설]) · [🎤 음성답하기] · 작은 설정 요약만 —
    //    여/남·배속·자동 낭독·자동 넘김·해설 듣기 모드·음성 답하기·출제 순서·학습 화면 테마는 전부 ⚙️ 바텀시트(studySheetHTML) 안에 모은다.
    //    (색감은 테마별 CSS — 다크는 골드 계열, 라이트는 기존 흰 카드·사파이어/에메랄드 포인트 그대로)
    var isDark = isStudyDarkTheme();
    if (s.answered) {
      // 채점 후 — 2026-12-27 사장님 지시: 해설 재생 줄을 [⏸ 멈춤 / ▶ 계속] · [↺ 한 번 더] 두 버튼으로 분리
      //   (+ 🎤 해설 명령 · 진행시간 · 진행바) · 멈춤 중에는 자동 넘김 타이머도 멈춰 비교표를 충분히 읽는다
      var infS = audioInfo(it);
      var hasE = !!(infS && infS.e);   // Q_ONLY — 해설 버튼·재생은 e 가 있을 때만 활성화
      var eLenS = hasE ? Math.max(0, infS.e[1] - infS.e[0]) : 0;
      var initTimeS = hasE ? ('0:00 / ' + fmtTime(eLenS)) : '';
      var exBusy = hasE && ((playing === 'e' && A.cur && !A.paused) || (!!autoNextState.dueAt && explainHold !== 'timer'));
      var exPaused = hasE && ((playing === 'e' && A.paused) || explainHold === 'timer');
      var exToggleLabel = exBusy ? '⏸ 멈춤' : (exPaused ? '▶ 계속' : '▶ 해설 듣기');
      var exToggleAria = !hasE ? '해설 음성 준비 중' : (exBusy ? '해설 재생 멈춤 — 비교표를 천천히 읽어요' : (exPaused ? '해설 이어 듣기' : '해설 듣기 시작'));
      return '<div class="audiobar compact shorts-answered' + (hasE ? '' : ' noaudio') + (exPaused ? ' ex-paused' : '') + '" id="audiobar">' +
        '<div class="ab-mini ab-mini-2row">' +
          '<span class="exp-pill">핵심 해설</span>' +
          '<button type="button" class="ab-btn primary ab-mini-play sh-explain-play ab-ex-toggle" id="explainToggleBtn" data-act="explain-toggle"' + (hasE ? '' : ' disabled') + ' aria-label="' + esc(exToggleAria) + '">' + exToggleLabel + '</button>' +
          '<button type="button" class="ab-btn ab-ex-again" id="explainAgainBtn" data-act="explain-again"' + (hasE ? '' : ' disabled') + ' aria-label="해설을 처음부터 다시 듣기">↺ 한 번 더</button>' +
          '<button type="button" class="ab-btn voice ab-ex-mic" id="explainVoiceBtn" data-act="mic" aria-label="음성 명령 — 멈춰 · 다시" title="음성 명령 — ‘멈춰’·‘한 번 더’라고 말해요">🎤</button>' +
          (hasE ? '<span class="ab-mini-progwrap"><span class="ab-mini-time" id="audtime">' + esc(initTimeS) + '</span><span class="ab-mini-prog" aria-hidden="true"><i id="audbar" style="width:0%"></i></span></span>' : '') +
        '</div>' +
        '<div class="ab-status ab-mini-status' + statusCls + '"><span class="dot"></span><span id="audstatus">' + esc(status) + '</span></div>' +
        '<span class="sr-only" id="voiceTip">' + esc(tipTxt) + '</span>' +
      '</div>';
    }
    // 채점 전 — 슬림 액션 바. 다크는 [▶ 문제 듣기]가 문제 카드 우상단(절대 위치), 라이트는 바 안에 [▶ 문제 듣기] [📖 해설] [🎤 음성답하기] 나란히
    var sumChip = '<button type="button" class="sb-summary" id="studySettingChip" data-act="open-study-settings" aria-label="음성·화면 설정 열기">' + esc(studySettingsSummary()) + '</button>';
    var explainBtn = isDark ? '' : '<button type="button" class="ab-btn sb-explain" data-act="play" data-v="e"' + (hasE ? '' : ' disabled') + '>' + (playing === 'e' ? '⏸ 해설' : '📖 해설') + '</button>';
    return '<div class="audiobar shorts-bar' + (has ? '' : ' noaudio') + '" id="audiobar">' +
        '<div class="sb-main">' +
          '<button type="button" class="ab-btn primary sb-play" id="abPlayQ" data-act="play" data-v="q"' + (has ? '' : ' disabled') + '>' + (playing === 'q' ? '⏸ 듣는 중…' : '▶ 문제 듣기') + '</button>' +
          explainBtn +
          '<span class="sb-spacer"></span>' +
          '<button type="button" class="ab-btn voice' + voiceCls + '" id="voiceBtn" data-act="mic"' + (voiceOx ? '' : ' data-voice="off-qt"') + ' title="' + voiceTitle + '" aria-pressed="' + (voiceOx && st.voice ? 'true' : 'false') + '">🎤 음성답하기 ("참"/"거짓")</button>' +
          (isDark ? sumChip : '') +
        '</div>' +
        '<div class="ab-status' + statusCls + '"><span class="dot"></span><span id="audstatus">' + esc(status) + '</span>' + (has ? '<span id="audtime"' + (isDark ? ' style="margin-left:auto"' : '') + '></span>' : '') + (isDark ? '' : sumChip) + '</div>' +
        '<div class="ab-prog"><i id="audbar" style="width:0%"></i></div>' +
        '<span class="sr-only" id="voiceTip">' + esc(tipTxt) + '</span>' +
      '</div>';
  }

  // ───────────────────────────────────────────────────── 3차 업그레이드: 입체적 해설 카드 (규칙 기반 · 지어낸 내용 0)
  // ① 결론 리드 분리 · ② A vs B 비교 카드(정확할 때만) · ③ 함정어 칩 · ④ 핵심 숫자 인라인 강조 · ⑤ 이웃 개념 판
  var EX_VERDICT_RE = /^(틀린 설명입니다|맞는 설명입니다|틀린 설명|맞는 설명|맞습니다|틀립니다|아닙니다)\.?\s*/;
  var EX_VERB_RE = /(하고|하며|하되|하여|해서|이고|이며|이지만|입니다|이다|된다|한다|있다|없다|않다|않는|경우|때문|수\s*있|수\s*없|한다는|된다는|되는|하는|있는|없는|않는|같은|인\s*것|할\s*것|합니다|됩니다|습니다)/;
  var EX_LABEL_BAD_RE = /(정답|출제 당시|문항|회차|제\s*\d+\s*회|구법|기출)/;
  var EX_BADPREV = '하되는있없않같받보오주드또시것';

  function exSentences(t) {
    var out = [], buf = '', s = String(t == null ? '' : t);
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      buf += c;
      if (c === '.' || c === '!' || c === '?') {
        if (i + 1 >= s.length || /\s/.test(s.charAt(i + 1))) {
          var q = buf.trim(); if (q) out.push(q); buf = '';
        }
      }
    }
    var last = buf.trim(); if (last) out.push(last);
    return out;
  }

  function exVerdict(e0) {
    var t = String(e0 == null ? '' : e0).replace(/^\s+/, '');
    var m = EX_VERDICT_RE.exec(t);
    if (!m) return { verdict: '', kind: '', rest: t };
    var v = m[1];
    return { verdict: v, kind: /^맞/.test(v) ? 'ok' : 'no', rest: t.slice(m[0].length).trim() };
  }

  function exSplitE1(e1) {
    var s = String(e1 == null ? '' : e1).trim();
    if (!s) return { rows: [], texts: [] };
    var segs = s.split(' · ');
    var rows = [], texts = [];
    for (var i = 0; i < segs.length; i++) {
      var m = /^(핵심 개념|변형 예시|근거|출처)\s*:\s*([\s\S]*)$/.exec(segs[i].trim());
      if (!m) return { rows: [], texts: [s] };
      rows.push({ k: m[1], v: m[2].trim() });
      if (m[1] === '핵심 개념' || m[1] === '변형 예시') texts.push(m[2].trim());
    }
    if (rows.length < 2) return { rows: [], texts: [s] };
    return { rows: rows, texts: texts };
  }

  function exLastCond(x) {
    var re = /(이면|으면|경우에는|때에는|경우|때(?!문))/g, m, last = null;
    while ((m = re.exec(x))) last = { w: m[1], end: m.index + m[0].length };
    return last;
  }
  function exCleanTerm(t) {
    t = String(t == null ? '' : t).trim().replace(/^[.,;:\s]+|[.,;:\s]+$/g, '');
    var pats = [/(을|를)\s+/, /(은|는)\s+/, /(이|가)\s+/, /(이고|이며|이지만|이다|입니다|하고|하되|하며|하여|합니다|됩니다)/];
    var cut = t.length;
    for (var i = 0; i < pats.length; i++) {
      var m = pats[i].exec(t);
      if (m && m.index >= 2 && m.index < cut) cut = m.index;
    }
    t = t.slice(0, cut).trim();
    t = t.replace(/(이|가|을|를|은|는|도|만|에|에서|으로|로|와|과|의)$/, '').trim();
    return t;
  }
  function exTermOk(t) {
    if (!t || t.length > 16) return false;
    if (EX_VERB_RE.test(t)) return false;
    if (/(하|되|있|없|않|같|고|며|서|면)$/.test(t)) return false;
    if (t.split(' ').length - 1 > 2) return false;
    return true;
  }
  function exTrimBody(t) {
    t = String(t == null ? '' : t).trim();
    t = t.replace(/(이고|이며|이지만|이다|입니다|합니다|됩니다|한다|이었습니다|아닙니다|아니다)$/, '').trim();
    t = t.replace(/[.\s]+$/, '').trim();
    return t;
  }
  function exTopicSplit(x) {
    for (var i = 1; i < x.length; i++) {
      var c = x.charAt(i);
      if (c !== '은' && c !== '는') continue;
      var prev = x.charAt(i - 1);
      if (EX_BADPREV.indexOf(prev) >= 0) continue;
      if (prev === '혹') continue;
      if (x.charAt(i - 2) === '또') continue;
      var pre = x.slice(0, i).trim(), post = x.slice(i + 1).trim();
      var lab = pre.replace(/(에서|으로|로|에)$/, '').trim();
      if (lab.length < 1 || lab.length > 22 || post.length < 1 || post.length > 30) continue;
      if (EX_VERB_RE.test(lab) || EX_LABEL_BAD_RE.test(lab)) continue;
      if (lab === post) continue;
      if (lab.indexOf('또 ') === 0) continue;
      if ((lab.match(/\(/g) || []).length !== (lab.match(/\)/g) || []).length) continue;
      if (/(은|는)\s/.test(lab)) continue;
      return { label: lab, body: post };
    }
    return null;
  }
  function exTryCond(s) {
    var parts = s.split(', ');
    if (parts.length !== 2) return null;
    var a = parts[0].trim(), b = parts[1].trim();
    if (a.length > 50 || b.length > 50) return null;
    var ma = exLastCond(a), mb = exLastCond(b);
    if (!ma || !mb) return null;
    var aBody = a.slice(0, ma.end).trim(), bBody = b.slice(0, mb.end).trim();
    var aRest = a.slice(ma.end).trim(), bRest = b.slice(mb.end).trim();
    if (!aRest || !bRest) return null;
    if (aBody.length < 5 || bBody.length < 5) return null;
    if (/^(그|이|해당)\s*(경우|때)$/.test(aBody) || /^(그|이|해당)\s*(경우|때)$/.test(bBody)) return null;
    if (!/(이면|으면)$/.test(ma.w) && !/(이면|으면)$/.test(mb.w)) return null;
    var la = exCleanTerm(aRest), lb = exCleanTerm(bRest);
    if (!exTermOk(la) || !exTermOk(lb) || la === lb) return null;
    return { kind: 'cond', left: { label: la, body: aBody }, right: { label: lb, body: bBody } };
  }
  function exTryPair(s) {
    var parts = s.split(', ');
    if (parts.length !== 2) return null;
    var ta = exTopicSplit(parts[0].trim()), tb = exTopicSplit(parts[1].trim());
    if (!ta || !tb) return null;
    var ba = exTrimBody(ta.body), bb = exTrimBody(tb.body);
    if (ba.length < 1 || ba.length > 30 || bb.length < 1 || bb.length > 30) return null;
    if (EX_LABEL_BAD_RE.test(tb.label) || EX_LABEL_BAD_RE.test(bb)) return null;
    if (ta.label === tb.label) return null;
    return { kind: 'pair', left: { label: ta.label, body: ba }, right: { label: tb.label, body: bb } };
  }
  function exTryNot(s) {
    var m = /(?:이|가|은|는)?\s*아니라/.exec(s);
    if (!m) return null;
    var left = s.slice(0, m.index).trim().replace(/^,+\s*|\s*,+$/g, '').trim();
    var right = s.slice(m.index + m[0].length).trim().replace(/^,+\s*|\s*,+$/g, '').trim();
    if (left.length < 2 || left.length > 70) return null;
    if (EX_LABEL_BAD_RE.test(s)) return null;
    if (!/(입니다|이다)\.?$/.test(right)) return null;
    var rr = right.replace(/(입니다|이다)\.?$/, '').trim();
    if (rr.length < 2 || rr.length > 16 || EX_VERB_RE.test(rr)) return null;
    var lab = null, re = /[은는이가]/g, mm;
    while ((mm = re.exec(left))) {
      var cand = left.slice(mm.index + 1).trim();
      if (cand.length >= 2 && cand.length <= 16 && !EX_VERB_RE.test(cand) && !/(하|되|있|없|않|같)$/.test(cand)) lab = cand;
    }
    if (!lab) return null;
    lab = lab.replace(/(이|가|은|는)$/, '').trim();
    if (lab.length < 2 || lab.length > 16 || lab === rr) return null;
    return { kind: 'not', left: { label: lab, body: left }, right: { label: rr, body: right } };
  }
  function exTryMarker(s) {
    var marks = ['이와 달리', '반대로', '반면', '한편', '에 반해'];
    for (var k = 0; k < marks.length; k++) {
      var i = s.indexOf(marks[k]);
      if (i <= 0) continue;
      var left = s.slice(0, i).trim().replace(/[.,\s]+$/, '');
      var right = s.slice(i + marks[k].length).trim();
      var tl = exTopicSplit(left), tr = exTopicSplit(right);
      if (!tl || !tr) continue;
      var ba = exTrimBody(tl.body), bb = exTrimBody(tr.body);
      if (ba.length < 1 || ba.length > 30 || bb.length < 1 || bb.length > 30) continue;
      if (tl.label === tr.label) continue;
      return { kind: 'marker', left: { label: tl.label, body: ba }, right: { label: tr.label, body: bb } };
    }
    return null;
  }
  function exTryAll(s) {
    return exTryCond(s) || exTryPair(s) || exTryMarker(s) || exTryNot(s);
  }
  function exFindCompare(e0Sents, e1Texts) {
    var i, j, r, ss;
    for (i = 0; i < e0Sents.length; i++) {
      r = exTryAll(e0Sents[i]);
      if (r) { r.src = 'e0'; return r; }
    }
    for (j = 0; j < e1Texts.length; j++) {
      ss = exSentences(e1Texts[j]);
      for (i = 0; i < ss.length; i++) {
        r = exTryAll(ss[i]);
        if (r) { r.src = 'e1'; return r; }
      }
    }
    return null;
  }

  var EX_TRAP_DEFS = [
    ['관계없이', /관계\s*없이/], ['관계없는', /관계\s*없는/],
    ['에 한하여', /에\s*한하여|에\s*한해|에\s*한정/],
    ['할 수 있다', /할\s*수\s*있(?:다|습니다|음|는)/], ['할 수 없다', /할\s*수\s*없(?:다|습니다|음|는)/],
    ['불구하고', /불구하고/], ['예외 없이', /예외\s*없이/],
    ['항상', /항상/], ['반드시', /반드시/], ['언제나', /언제나/],
    ['절대', /절대/], ['즉시', /즉시/], ['소급', /소급/], ['추정', /추정/], ['간주', /간주/],
    ['제외', /제외/], ['포함', /포함/], ['모두', /모두/], ['전부', /전부/], ['모든', /모든/],
    ['오직', /오직/], ['유일', /유일/],
    ['없다', /없(?:다|습니다|음)/], ['아니다', /아(?:니다|닙니다|닌)/]
  ];
  function exTrapWords(it, e2) {
    var q = cleanUI(String((it && it.q) || ''));
    var src = [q, String((it && it.trapType) || ''), String(e2 || '')].join(' ');
    var cands = [];
    for (var i = 0; i < EX_TRAP_DEFS.length; i++) {
      var re = new RegExp(EX_TRAP_DEFS[i][1].source, 'g'), m;
      while ((m = re.exec(src))) {
        if (!m[0]) { re.lastIndex += 1; continue; }
        cands.push({ s: m.index, e: m.index + m[0].length, k: EX_TRAP_DEFS[i][0] });
      }
    }
    cands.sort(function (a, b) { return (b.e - b.s) - (a.e - a.s) || a.s - b.s; });
    var chosen = [];
    for (var c = 0; c < cands.length; c++) {
      var x = cands[c], ok = true;
      for (var y = 0; y < chosen.length; y++) if (!(x.e <= chosen[y].s || x.s >= chosen[y].e)) { ok = false; break; }
      if (ok) chosen.push(x);
    }
    chosen.sort(function (a, b) { return a.s - b.s; });
    var out = [];
    for (var z = 0; z < chosen.length && out.length < 3; z++) if (out.indexOf(chosen[z].k) < 0) out.push(chosen[z].k);
    return out;
  }

  var EX_NUM_RE = /(?:20\d{2}년\s?\d{1,2}월\s?\d{1,2}일|20\d{2}[-.]\s?\d{1,2}[-.]\s?\d{1,2}|\d{1,2}월\s?\d{1,2}일|\d[\d,]*(?:\.\d+)?\s*(?:천)?분의\s?\d[\d,]*|\d[\d,]*(?:\.\d+)?\s*(?:년도|년|개월|일|시간|분|초|세대|세|명|인|회|차|개|천만원|만원|억원|원|점|%|퍼센트|㎡|제곱미터|m²|m2|mm|cm|km|m|평|리터|ℓ|kg|톤|층|호|실|동|가구|배|등|번|월|주|조|항|시|℃|lx|kW|W|MPa|Pa))/g;
  function numHi(t) {
    return String(t == null ? '' : t).replace(EX_NUM_RE, function (m) { return '<mark class="num-hi">' + m + '</mark>'; });
  }
  function numHiCount(t) { var m = String(t == null ? '' : t).match(EX_NUM_RE); return m ? m.length : 0; }

  // ───────────────────────────────────── ✨ 해설 핵심·차이 키워드 3색 자동 하이라이트 (2026-12-25)
  //   · 골드 kw-num = 숫자·기간·비율(기존 mark.num-hi 그대로) + 기준어(현행·개정·신설·원칙적으로)
  //   · 민트 kw-pos = 긍정·인정·성립·유효·가능·추인·해지·O
  //   · 코랄 kw-neg = 부정·무효·취소·불가·금지·거절·X·~않(~할 수 없)
  //   · 가독성 최우선: 문장당 3곳 이하 · 문단당 최대 5곳(짧을수록 더 적게) · 같은 단어 1회만 · 색 종류별 상한(긍정 2·부정 2·기준어 1)
  //   · esc() → numHi() 로 만든 HTML 안에서 '태그 밖 본문'에만 span 을 끼워 넣는다(중첩 span 0 · 원시 태그 0 · mark 내부 침범 0)
  //   · 규칙 순서(p 우선): 부정(무효·불가능·~않) → 긍정(인정·유효·적법·가능) → 기준어. 겹치면 높은 p 하나만 남긴다.
  var EX_KW_RULES = [
    { k: 'neg', p: 130, re: /[가-힣]{0,3}(?:할|될|들일|받을|볼|올|갈|줄|얻을|쓸|있을)\s*수\s*없(?:습니다|다|음|는|어|게)?/g },
    { k: 'neg', p: 128, re: /효력이?\s*없(?:습니다|다|음|는|어|게)?/g },
    { k: 'neg', p: 126, re: /(?:추인|인정|성립|유효|적법|추정)(?:되지|하지)\s*않(?:습니다|다|는다|는|아|음|고|게)?/g },
    { k: 'neg', p: 124, re: /추인\s*거절|취소\s*간주|무효화|불가능|불인정|소급효/g },
    { k: 'neg', p: 122, re: /→\s*X|틀립니다|틀렸습니다|틀린\s*설명|옳지\s*않(?:습니다|다|는다|는)?/g },
    { k: 'neg', p: 120, re: /금지|위법|위반|거절|과태료|벌칙|박탈|상실|무효/g },
    { k: 'neg', p: 100, re: /부정(?!\s*(?:지|청탁|당))|불가(?![분능피])|취소|소멸(?!\s*시효)|제외|제한(?!\s*(?:능력|기간))/g },
    { k: 'neg', p: 98, re: /않습니다|않는다|않는|않게|않으면|않은|않음|아닙니다|아니다|아닌/g },
    { k: 'pos', p: 90, re: /인정(?:됩니다|된다|되는|됨|되어|된|할|받|해|하며|하고|하여)?/g },
    { k: 'pos', p: 89, re: /유효(?!\s*발열)(?:합니다|하다|한|로|하게|이|해|하며|하고|하여)?/g },
    { k: 'pos', p: 88, re: /적법(?:합니다|하다|한|하게|성|이|해|하며|하고|하여)?/g },
    { k: 'pos', p: 87, re: /추인(?:됩니다|된다|되는|됨|되어|된|할|으로|에|하며|하고|하여|해)?/g },
    { k: 'pos', p: 86, re: /성립(?!\s*(?:요소|요건))(?:합니다|한다|됩니다|된다|되는|하는|하며|하고|하여|해|한|할|됨)?/g },
    { k: 'pos', p: 85, re: /장래효|맞습니다|옳습니다|→\s*O|O가?\s*맞/g },
    { k: 'pos', p: 84, re: /가능(?!\s*(?:여부|액|가치|총소득|성))/g },
    { k: 'pos', p: 82, re: /해지(?!\s*(?:위약금|권|통고|신고|사유|요건|청구|비용|·))|허용|면제|보장|효력이\s*(?:있|생|발생|미치)[가-힣]{0,3}/g },
    { k: 'num', p: 80, re: /현행|원칙적으로|개정\s*(?:전|후|된|되는|됩니다|된다|으로|에\s*따라)|신설/g },
    { k: 'pos', p: 50, able: true, re: /할\s*수\s*있(?:습니다|다|는|음|고|어)?/g },
  ];
  function exKwMaxFor(raw, opt) {
    if (opt && opt.max != null) return opt.max;
    var n = String(raw || '').length;
    return n >= 150 ? 5 : n >= 80 ? 4 : n >= 34 ? 3 : 2;
  }
  function exKwHi(raw, opt) {
    raw = String(raw == null ? '' : raw);
    if (!raw) return '';
    opt = opt || {};
    var html = numHi(esc(raw));
    if (opt.plain) return html;
    if (/함정\s*(?:유형\s*:\s*)?없음/.test(raw)) return html;   // '함정 없음 — 정개념 확인' 상투구는 색칠하지 않는다
    // 1) 보호 구간 — 이미 마크된 숫자(num-hi) 내부와 출처 문장('근거:'·'출처:'·'Q-Net' 이후)은 건드리지 않는다
    var prot = [], m, reMark = /<mark class="num-hi">[\s\S]*?<\/mark>/g;
    while ((m = reMark.exec(html))) prot.push([m.index, m.index + m[0].length]);
    var srcAt = -1, ks = ['근거:', '출처:', 'Q-Net', '공공누리'];
    for (var ki = 0; ki < ks.length; ki++) { var ii = html.indexOf(ks[ki]); if (ii >= 0 && (srcAt < 0 || ii < srcAt)) srcAt = ii; }
    if (srcAt >= 0) prot.push([srcAt, html.length]);
    function inProt(s, e) { for (var i = 0; i < prot.length; i++) if (s < prot[i][1] && e > prot[i][0]) return true; return false; }
    // 2) 규칙별 매치 수집 (태그 밖 본문에만 — 규칙은 한글 단어라 ASCII 태그와 겹치지 않는다)
    var cands = [];
    for (var ri = 0; ri < EX_KW_RULES.length; ri++) {
      var R = EX_KW_RULES[ri];
      if (opt.skipAble && R.able) continue;
      R.re.lastIndex = 0;
      var mm;
      while ((mm = R.re.exec(html))) {
        if (!mm[0]) { R.re.lastIndex += 1; continue; }
        var s0 = mm.index, e0 = s0 + mm[0].length;
        if (inProt(s0, e0)) continue;
        cands.push({ s: s0, e: e0, t: mm[0], k: R.k, p: R.p });
      }
    }
    cands.sort(function (a, b) { return (b.p - a.p) || ((b.e - b.s) - (a.e - a.s)) || (a.s - b.s); });
    // 3) 문장 인덱스 — 문장당 3곳 이하
    var sentEnds = [], sx = /[.!?](?=\s|$)/g;
    while ((m = sx.exec(html))) sentEnds.push(m.index);
    function sentOf(pos) { var c = 0; for (var i = 0; i < sentEnds.length; i++) { if (sentEnds[i] < pos) c++; else break; } return c; }
    var maxTotal = exKwMaxFor(raw, opt);
    var chosen = [], used = {}, sentCnt = {}, kindCnt = { num: 0, pos: 0, neg: 0 };
    for (var ci = 0; ci < cands.length; ci++) {
      var c0 = cands[ci];
      if (chosen.length >= maxTotal) break;
      var key = c0.t.replace(/\s+/g, '');
      if (used[key]) continue;
      var bad = false;
      for (var cj = 0; cj < chosen.length; cj++) if (c0.s < chosen[cj].e && c0.e > chosen[cj].s) { bad = true; break; }
      if (bad) continue;
      var si0 = sentOf(c0.s);
      if ((sentCnt[si0] || 0) >= 3) continue;
      if (kindCnt[c0.k] >= (c0.k === 'num' ? 1 : 2)) continue;
      chosen.push(c0); used[key] = 1; sentCnt[si0] = (sentCnt[si0] || 0) + 1; kindCnt[c0.k]++;
    }
    if (!chosen.length) return html;
    chosen.sort(function (a, b) { return a.s - b.s; });
    var out = '', cur = 0;
    for (var ai = 0; ai < chosen.length; ai++) {
      out += html.slice(cur, chosen[ai].s) + '<span class="ex-kw kw-' + chosen[ai].k + '">' + html.slice(chosen[ai].s, chosen[ai].e) + '</span>';
      cur = chosen[ai].e;
    }
    return out + html.slice(cur);
  }

  function explainParts(it) {
    var e = (it && it.e) || [];
    var e0 = cleanUI(String(e[0] || '')).trim();
    var e1 = cleanUI(String(e[1] || '')).trim();
    var e2 = cleanUI(String(e[2] || '')).trim();
    var v = exVerdict(e0);
    var sents = exSentences(v.rest);
    var lead = sents.length ? sents[0] : '';
    var body = sents.slice(1).join(' ').trim();
    var split = exSplitE1(e1);
    var cmp = exFindCompare(sents, split.texts);
    var traps = exTrapWords(it, e2);
    return {
      verdict: v.verdict, verdictKind: v.kind, lead: lead, body: body,
      e1: e1, e1rows: split.rows, e2: e2, compare: cmp, trapWords: traps
    };
  }

  function cmpCardHTML(c) {
    if (!c || !c.left || !c.right) return '';
    if (!c.left.label || !c.right.label || !c.left.body || !c.right.body) return '';
    return '<div class="cmp-card" data-cmp="' + esc(c.kind || '') + '">' +
      '<div class="cmp-col cmp-left"><div class="cmp-label">' + exKwHi(c.left.label, { max: 1 }) + '</div><div class="cmp-body">' + exKwHi(c.left.body, { max: 2 }) + '</div></div>' +
      '<div class="cmp-vs" aria-hidden="true">VS</div>' +
      '<div class="cmp-col cmp-right"><div class="cmp-label">' + exKwHi(c.right.label, { max: 1 }) + '</div><div class="cmp-body">' + exKwHi(c.right.body, { max: 2 }) + '</div></div>' +
    '</div>';
  }
  function e2RowsHTML(rows) {
    var clsMap = { '핵심 개념': 'concept', '변형 예시': 'variant', '근거': 'basis', '출처': 'basis' };
    var rank = { '핵심 개념': 0, '변형 예시': 1, '근거': 2, '출처': 3 };
    var list = (rows || []).filter(function (r) { return r && r.v; });
    if (!list.length) return '';
    list = list.slice().sort(function (a, b) { return (rank[a.k] == null ? 9 : rank[a.k]) - (rank[b.k] == null ? 9 : rank[b.k]); });
    var inline = '', folded = [];
    list.forEach(function (r) {
      var cls = clsMap[r.k] || 'etc';
      var txt = String(r.v || '');
      // 긴 '근거'·'출처' 문단(Q-Net … 공공누리 …)은 기본 접힘 — 탭하면 100% 원문 그대로 펼쳐진다 (데이터 보존 100%)
      if ((r.k === '근거' || r.k === '출처') && txt.length >= 40) { folded.push(r); return; }
      inline += '<div class="e2-row ' + cls + '"><span class="e2-k">' + esc(r.k) + '</span><span class="e2-v">' + ((cls === 'concept' || cls === 'variant') ? exKwHi(r.v, { max: cls === 'concept' ? 2 : 1, skipAble: cls === 'variant' }) : numHi(esc(r.v))) + '</span></div>';
    });
    folded.forEach(function (r) {
      inline += '<details class="e2-row ' + (clsMap[r.k] || 'basis') + ' e2-more" data-e2-k="' + esc(r.k) + '">' +
        '<summary class="e2-sum"><span class="e2-k">' + esc(r.k) + '</span><span class="e2-sum-txt">' + esc(r.k === '출처' ? '출처 보기' : '출처·근거 보기') + '</span><span class="e2-chev" aria-hidden="true">▾</span></summary>' +
        '<div class="e2-v">' + numHi(esc(r.v)) + '</div>' +
      '</details>';
    });
    return '<div class="e2-rows">' + inline + '</div>';
  }
  function trapChipsHTML(words) {
    if (!words || !words.length) return '';
    return '<div class="trap-chips" data-trap-count="' + words.length + '"><span class="trap-head">⚠ 이 단어 주의</span>' +
      words.map(function (w) { return '<span class="trap-chip">' + esc(w) + '</span>'; }).join('') + '</div>';
  }

  function neighborFor(it) {
    var nb = S.neighbors;
    if (!nb || !nb.items || !nb.groups) return null;
    var m = nb.items[it && it.id];
    if (!m) return null;
    var g = nb.groups[m.g];
    if (!g || !g.cells || !g.cells.length) return null;
    return { g: g, cur: (typeof m.cur === 'number' ? m.cur : -1), q: m.q || [] };
  }
  function neighborHTML(it) {
    var n = neighborFor(it);
    if (!n) return '';
    var g = n.g;
    var cells = g.cells.map(function (c, i) {
      var cur = i === n.cur, qhit = n.q.indexOf(i) >= 0;
      var cls = 'nb-cell' + (cur ? ' cur' : '') + (qhit && !cur ? ' qhit' : '');
      return '<div class="' + cls + '"' + (cur ? ' aria-current="true"' : '') + '>' +
        '<div class="nb-top"><b class="nb-label">' + esc(c.label) + '</b>' +
        (cur ? '<span class="nb-tag cur-tag">이 문항</span>' : '') +
        (qhit && !cur ? '<span class="nb-tag q-tag">지문 등장</span>' : '') +
        '</div>' +
        '<div class="nb-body">' + numHi(esc(c.body || '')) + '</div>' +
      '</div>';
    }).join('');
    return '<section class="neighbor-card" id="neighborCard" aria-label="이웃 개념 판">' +
      '<div class="nb-head"><span class="nb-ico">🧭</span>' +
        '<div class="nb-headtxt"><b class="nb-title">' + esc(g.title || '이웃 개념') + '</b>' +
        (g.subtitle ? '<span class="nb-sub">' + esc(g.subtitle) + '</span>' : '') + '</div>' +
        '<span class="nb-count">' + g.cells.length + '종 비교</span></div>' +
      '<div class="nb-scroll" tabindex="0" role="group" aria-label="' + esc(g.title || '이웃 개념') + ' 가로로 넘겨 보기">' +
        '<div class="nb-grid" style="--nb-cols:' + g.cells.length + '">' + cells + '</div>' +
      '</div>' +
      '<div class="nb-foot">' + (g.basis ? '기준: ' + esc(g.basis) + ' · ' : '') + '각 칸은 기존 문항 해설에서 그대로 발췌' +
        '<span class="nb-swipe"> · 옆으로 넘겨 보세요 →</span></div>' +
    '</section>';
  }

  // 채점 후 슬림 1줄 결과 배너 — [✓ 정답입니다!] + [정답 O · 3연속 · 🔄 14일 뒤 복습]
  //   기존 배너(정답/오답 + 연속 정답 문구 + 정답 표기)와 SRS 복습 일정 칩(#srsChip)을 한 줄에 통합한다.
  function slimBannerHTML(s, it, ok, ansTxt) {
    var srsTxt = srsChipText(S.srs[it.id]);
    var msg = String(s.msg || '');
    var parts = [];
    if (ok) {
      parts.push('<span class="rmini-ans">정답 ' + esc(it.qt === 'ox' ? it.a : ansTxt) + '</span>');
      var mm = /(\d+)\s*번\s*연속\s*정답/.exec(msg);
      if (mm) parts.push('<span class="rmini-streak">' + esc(mm[1] + '연속') + '</span>');
      else if (msg.indexOf('오답노트에서 지웠어요') >= 0) parts.push('<span class="rmini-streak">오답노트 정리</span>');
    } else {
      parts.push('<span class="rmini-ans">정답 ' + esc(ansTxt) + '</span>');
      if (s.mode === 'trial') {
        if (s.requeued && s.requeued[it.id]) parts.push('<span class="rmini-streak">' + featInt('requeueMin', 3) + '~' + featInt('requeueMax', 5) + '문제 뒤 재출제</span>');
      } else if (s.isWrongMode) {
        parts.push('<span class="rmini-streak">오답노트 유지</span>');
      } else {
        parts.push('<span class="rmini-streak">오답노트 담김</span>');
        if (s.requeued && s.requeued[it.id]) parts.push('<span class="rmini-streak">' + featInt('requeueMin', 3) + '~' + featInt('requeueMax', 5) + '문제 뒤 재출제</span>');
      }
    }
    if (srsTxt) parts.push('<span class="srs-chip slim-chip" id="srsChip" title="망각곡선 간격 반복(SRS) — 다음 자동 복습 일정">' + esc(srsTxt) + '</span>');
    if (isStudyDarkTheme()) {
      // 🦉 쇼츠형 다크 — 상단 3D O/X 배지 + 대형 [정답은 O/X!] 배너 (+ 핵심 한 줄·연속·SRS)
      var isOx = it.qt === 'ox';
      var ansLetter = isOx ? (it.a === 'O' ? 'O' : 'X') : (ok ? '✓' : '✗');
      var badgeCls = isOx ? (it.a === 'O' ? 'o' : 'x') : (ok ? 'ok' : 'no');
      var titleS = isOx ? (ok ? ('정답은 ' + it.a + '! 🎉') : ('아쉬워요! 정답은 ' + it.a))
        : (ok ? '정답이에요! 🎉' : ('아쉬워요! 정답은 ' + ansTxt));
      var leadS = '';
      try { leadS = explainParts(it).lead || ''; } catch (eS) {}
      return '<div class="resultbanner slim shorts-banner ' + (ok ? 'correct' : 'wrong') + '">' +
        '<div class="rmark ans-badge ' + badgeCls + '">' + esc(ansLetter) + '</div>' +
        '<div class="ans-info">' +
          '<b class="rtitle">' + esc(titleS) + '</b>' +
          (leadS ? '<div class="ans-sub">' + esc(leadS) + '</div>' : '') +
          '<div class="rmini">' + parts.join('<span class="rdot" aria-hidden="true">·</span>') + '</div>' +
        '</div>' +
      '</div>';
    }
    return '<div class="resultbanner slim ' + (ok ? 'correct' : 'wrong') + '">' +
      '<div class="rmark">' + (ok ? '✓' : '✗') + '</div>' +
      '<b class="rtitle">' + (ok ? '정답입니다!' : '오답입니다!') + '</b>' +
      '<div class="rmini">' + parts.join('<span class="rdot" aria-hidden="true">·</span>') + '</div>' +
    '</div>';
  }

  function explainHTML(s, it) {
    var ok = s.ok;
    var ansTxt = answerDisplay(it);
    var banner = slimBannerHTML(s, it, ok, ansTxt);
    var word = it.qt === 'ox' ? (it.a === 'O' ? 'O' : 'X') : '이 답';
    var extra = '';
    if (it.qt === 'calc') {
      extra = '<div class="stepsbox"><div class="formula">🧮 ' + esc(it.formula || '') + '</div><ol>' +
        (it.steps || []).map(function (st) { return '<li>' + esc(st) + '</li>'; }).join('') + '</ol>' +
        (it.rd ? '<div class="rd">반올림·단위 기준: ' + esc(it.rd) + '</div>' : '') + '</div>';
    } else if (it.qt === 'short') {
      var acc = [it.ans].concat(it.acc || []).filter(function (v, i, a) { return a.indexOf(v) === i; });
      extra = '<div class="accepted">인정 답안: ' + acc.map(function (a) { return '<code>' + esc(a) + '</code>'; }).join('') + '</div>';
    }
    var p = explainParts(it);
    var verdict = p.verdict ? '<span class="ex-verdict ' + p.verdictKind + '">' + (p.verdictKind === 'ok' ? '✓' : '✗') + ' ' + esc(p.verdict) + '</span>' : '';
    var cmp = cmpCardHTML(p.compare);
    var traps = trapChipsHTML(p.trapWords);
    var e1body = (p.lead ? '<p class="ex-lead">' + exKwHi(p.lead, { max: 2 }) + '</p>' : '') +
                 (p.body ? '<p class="ex-body">' + exKwHi(p.body) + '</p>' : '') + cmp;
    if (!e1body) e1body = '<p class="ex-body">' + exKwHi(cleanUI((it.e && it.e[0]) || ''), { max: 4 }) + '</p>';
    var e2body = p.e1rows.length ? e2RowsHTML(p.e1rows) : (p.e1 ? '<p>' + exKwHi(p.e1, { max: 3 }) + '</p>' : '');
    var e3body = traps + (p.e2 ? '<p>' + exKwHi(p.e2, { max: 2 }) + '</p>' : '');
    var nb = neighborHTML(it);
    var darkExp = isStudyDarkTheme();
    var t1 = darkExp ? ('왜 ' + word + '인가? (핵심 원리)') : ('왜 ' + word + '인가');
    var t2 = darkExp ? '같이 알아야 할 핵심 비교' : '핵심 개념';
    var t3 = darkExp ? '함정 포인트 · 바꿔치기 주의' : '함정 · 바꿔치기';
    var expHead = ''; // 쇼츠형: '핵심 해설' 골드 배지는 해설 듣기 줄(audiobar) 왼쪽에 함께 — 줄 하나를 아낀다
    var srcHtml = it.src ? (darkExp
      ? '<details class="shorts-src"><summary>📄 출처·근거 보기 (눌러서 펼치기)</summary><div class="srcline">출처: ' + esc(cleanUI(it.src)) + '</div></details>'
      : '<div class="srcline">출처: ' + esc(cleanUI(it.src)) + '</div>') : '';
    return banner + expHead +
      '<div class="explain">' +
        '<div class="ecard e1"><div class="ehead"><span class="enum">1</span><span class="etitle">' + esc(t1) + '</span>' + verdict + '</div>' + e1body + extra + '</div>' +
        '<div class="ecard e2"><div class="ehead"><span class="enum">2</span><span class="etitle">' + esc(t2) + '</span></div>' + e2body + '</div>' +
        '<div class="ecard e3"><div class="ehead"><span class="enum">3</span><span class="etitle">' + esc(t3) + '</span></div>' + e3body + '</div>' +
        nb +
      '</div>' +
      srcHtml;
  }

  function viewFinish(s) {
    if (s && s.mode === 'trial') return viewTrialFinish(s);
    var lecN = Number(s && s._lectureCount) || 0;
    var attempted = s.stats.correct + s.stats.wrong;
    var rate = attempted ? Math.round(s.stats.correct / attempted * 100) : 0;
    var wc = wrongCount();
    var backHref = '#/', backLabel = '홈으로';
    if (s.mode === 'unit' || s.mode === 'resume' || s.mode === 'subject' || s.mode === 'concept') { backHref = '#/subject/' + s.si; backLabel = '과목으로'; }
    else if (s.mode === 'wrong' || s.mode === 'weak10') { backHref = '#/wrong'; backLabel = '오답노트로'; }
    // 망각곡선 복습 — 한 유형만 골라 끝냈는데 오늘 복습 대기가 남아 있으면 이어서 할 수 있게 안내
    var revRemain = s.mode === 'review' ? rvCountsTotal(reviewDueTypeCounts()) : 0;
    // 🔀 소분류(단원) 완주 — 원래 단원 순서(1→2→3…)의 바로 아래 [다음 단원: ○○○ →] 를 크게 · 마지막 단원이면 과목 완료 안내
    var unitNavHTML = '';
    if (s && (s.mode === 'unit' || s.mode === 'resume') && s.si != null && s.ui != null && S.meta && S.meta.subjects && S.meta.subjects[s.si]) {
      var fSu = S.meta.subjects[s.si];
      var fNxt = nextUnitAfter(s.si, s.ui);
      var fStep = '<div class="fnu-step">단원 ' + (s.ui + 1) + ' / ' + fSu.units.length + (s.title ? ' · ' + esc(s.title) : '') + '</div>';
      if (fNxt) {
        unitNavHTML = '<div class="finish-next-unit" id="finishNextUnit">' + fStep +
          '<button type="button" class="btn navy wide fnu-btn" id="nextUnitBtn" data-act="go" data-href="#/study/unit/' + s.si + '/' + fNxt.ui + '">' +
            '다음 단원: ' + esc(fNxt.name) + ' →</button>' +
        '</div>';
      } else {
        unitNavHTML = '<div class="finish-subject-done" id="finishSubjectDone">' + fStep +
          '<b>🎓 ' + esc(fSu.name) + ' 과목 완료!</b><span>마지막 단원까지 모두 마쳤어요.</span></div>';
      }
    }
    return '<div class="screen narrow study-screen">' +
      topbar({ title: s.title || '학습', sub: lecN > 0 ? '🎬 강의 완료' : (s.mode === 'review' ? '망각곡선 복습 완료' : '학습 완료') }) +
      '<section class="card finish">' +
        (lecN > 0 ? (
        '<div class="finish-badge">🎬</div>' +
        '<h2>강의 완료!</h2>' +
        '<p>' + esc(s.sub || '') + '</p>' +
        '<div class="finish-stats">' +
          '<div class="stat-tile"><b>' + fmt(lecN) + '</b><span>들은 문제</span></div>' +
          '<div class="stat-tile emerald"><b>0</b><span>오답노트 기록</span></div>' +
          '<div class="stat-tile"><b>0</b><span>성취도 기록</span></div>' +
        '</div>' +
        '<p class="fineprint" id="finishLectureNote">🎬 강의모드로 들은 문항은 오답노트·학업성취도·진행 기록에 저장되지 않았어요.</p>'
        ) : (
        '<div class="finish-badge">🎉</div>' +
        '<h2>' + (s.mode === 'review' ? '오늘의 복습 완료!' : '학습 완료!') + '</h2>' +
        '<p>' + esc(s.sub || '') + '</p>' +
        '<div class="finish-stats">' +
          '<div class="stat-tile"><b>' + fmt(attempted) + '</b><span>푼 문제</span></div>' +
          '<div class="stat-tile emerald"><b>' + fmt(s.stats.correct) + '</b><span>정답</span></div>' +
          '<div class="stat-tile coral"><b>' + fmt(s.stats.wrong) + '</b><span>오답</span></div>' +
        '</div>' +
        '<div class="sum-bar" style="margin-bottom:16px"><div class="bar emerald"><i style="width:' + rate + '%"></i></div><span class="pct">정답률 ' + rate + '%</span></div>'
        )) +
        '<div class="finish-actions">' +
          unitNavHTML +
          (s.mode === 'review' && revRemain > 0 ? '<button type="button" class="btn gold wide" id="reviewContinueBtn" data-act="review-continue">남은 복습 ' + fmt(revRemain) + '문제 이어 하기 →</button>' : '') +
          (wc > 0 ? '<button type="button" class="btn coral wide" data-act="go" data-href="#/study/wrong">오답 ' + wc + '문제 다시 풀기</button>' : '') +
          '<button type="button" class="btn navy wide" data-act="go" data-href="' + backHref + '">' + backLabel + '</button>' +
          '<button type="button" class="btn line wide" data-act="go" data-href="#/">홈으로</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  // 🎯 개념 단독 집중 출제 예외 방어 — 이 conceptId 에 매핑된 문항이 0개일 때 친절 안내 + 해당 소단원(없으면 과목) 전체 풀기
  function viewConceptEmpty(s) {
    var su = (s && s.si != null && S.meta.subjects[s.si]) ? S.meta.subjects[s.si] : null;
    var subjName = su ? su.name : '이 과목';
    var cname = (s && s.title && s.title !== '개념 집중') ? s.title : '요청한 개념';
    var unitName = (s && s.unitName) ? s.unitName : '';
    var canUnit = !!(su && s.ui != null && su.units && su.units[s.ui]);
    var unitBtn = canUnit
      ? '<button type="button" class="btn gold wide" id="conceptEmptyUnitBtn" data-act="go" data-href="#/study/unit/' + s.si + '/' + s.ui + '" aria-label="' + esc(unitName + ' 전체 풀기') + '">' + esc(unitName) + ' 전체 풀기 →</button>'
      : '';
    var subjBtn = '<button type="button" class="' + (canUnit ? 'btn line' : 'btn gold') + ' wide" id="conceptEmptySubjectBtn" data-act="go" data-href="#/study/subject/' + (s && s.si != null ? s.si : 0) + '" aria-label="' + esc(subjName + ' 전체 풀기') + '">' + esc(subjName) + ' 전체 풀기 →</button>';
    return '<div class="screen narrow study-screen">' +
      topbar({ title: cname, sub: '개념 집중 출제' }) +
      '<section class="card empty concept-empty" id="conceptEmpty">' +
        '<div class="empty-ico">🦉</div>' +
        '<b>이 개념에 연결된 문항을 찾지 못했어요</b>' +
        '<p>「' + esc(cname) + '」 개념에 매핑된 문항이 아직 없어요.<br>' +
          (canUnit ? '대신 <b>' + esc(unitName) + '</b> 소단원 전체를 풀어 보세요.' : esc(subjName) + ' 전체를 풀어 보세요.') + '</p>' +
        '<div class="cta-row">' + unitBtn + subjBtn +
          '<button type="button" class="btn line wide" data-act="go" data-href="#/subject/' + (s && s.si != null ? s.si : 0) + '">과목 상세로</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  function viewPaywallBlock(s) {
    var pw = paywallCfg();
    return '<div class="screen narrow study-screen">' +
      topbar({ title: s ? s.title : '문제 풀이', sub: '오늘의 무료 학습 완료' }) +
      '<section class="card paywall-card" id="paywallCard">' +
        '<div class="pw-ico">🔒</div>' +
        '<h2>매일 무료 ' + paywallLimit() + '문제를 다 풀었어요</h2>' +
        '<p>플랜을 보면 더 풀 수 있어요. 내일 자정에 무료 ' + paywallLimit() + '문제가 다시 열려요.</p>' +
        '<div class="cta-row">' +
          '<button type="button" class="btn gold grow" data-act="go" data-href="#/plans">플랜 보기 →</button>' +
          '<button type="button" class="btn line grow" data-act="go" data-href="#/">홈으로</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  function viewReviewEmpty() {
    var c = srsCounts();
    var sel = reviewTypeSel();
    return '<div class="screen narrow study-screen">' +
      topbar({ title: '오늘의 망각곡선 복습', sub: '복습 대기 0문제' }) +
      rvFilterBarHTML('review', reviewDueTypeCounts(), sel) +
      reviewMasterSummaryHTML() +
      '<section class="card empty" id="reviewEmpty"><div class="empty-ico">🔄</div><b>오늘 복습할 문제 없음</b>' +
      '<p>' + (c.tomorrow > 0 ? '내일 ' + c.tomorrow + '문제가 예정돼 있어요.' : '문제를 풀면 망각곡선 간격으로 다시 복습할 때를 알려 드려요.') + '</p>' +
      '<div class="cta-row" style="max-width:320px;margin:16px auto 0"><button type="button" class="btn navy wide" data-act="go" data-href="#/subjects">과목 보러 가기</button></div></section>' +
      '<p class="fineprint">정답 1회 → 내일 · 2회 연속 → 3일 뒤 · 3회 연속 → 7일 뒤 · 4회 이상 → 14·28·56·60일(최대 60일) 간격으로 다시 나와요. 틀리면 오늘 바로 복습 대상이 돼요.</p>' +
    '</div>';
  }

  // 복습 화면에서 고른 유형의 오늘 복습 대기 문항이 0건일 때 — 친절 안내 + [전체로 보기]
  function viewReviewTypeEmpty() {
    var sel = reviewTypeSel();
    var counts = reviewDueTypeCounts();
    var c = srsCounts();
    var selLabel = RV_LABEL[sel] || '선택한';
    return '<div class="screen narrow study-screen">' +
      topbar({ title: '오늘의 망각곡선 복습', sub: '복습 대기 0문제' }) +
      rvFilterBarHTML('review', counts, sel) +
      reviewMasterSummaryHTML() +
      '<section class="card empty review-type-empty" id="reviewTypeEmpty"><div class="empty-ico">🎛️</div>' +
      '<b>이 유형은 오늘 복습할 문제가 없어요</b>' +
      '<p>오늘 복습할 ‘' + esc(selLabel) + '’ 문제는 없어요.<br>다른 유형을 고르거나 전체로 돌아가 보세요.</p>' +
      '<div class="cta-row">' +
        '<button type="button" class="btn navy wide" id="reviewTypeAllBtn" data-act="review-type" data-v="all">전체로 보기 (' + fmt(rvCountsTotal(counts)) + '문제)</button>' +
        '<button type="button" class="btn line wide" data-act="go" data-href="#/subjects">과목 보러 가기</button>' +
      '</div></section>' +
      '<p class="fineprint">오늘 복습 대기 ' + fmt(rvCountsTotal(counts)) + '문제' + (c.tomorrow > 0 ? ' · 내일 ' + fmt(c.tomorrow) + '문제 예정' : '') + ' — 정답 1회 → 내일 · 2회 연속 → 3일 뒤 · 3회 연속 → 7일 뒤 간격으로 다시 나와요.</p>' +
    '</div>';
  }

  // 🔥 엑기스 모드에서 그 단원(과목)에 엑기스 문항이 0개일 때 친절 안내 + 원클릭 [전체 보기로 전환]
  function viewEssenceEmpty(s) {
    var isSubj = !!(s && s.essenceEmptySubject);
    var backHref = isSubj ? '#/subjects' : '#/subject/' + (s && s.si != null ? s.si : 0);
    var diffHere = !!(s && s.essenceDiffEmpty);
    var dlab = diffHere ? diffLabel(s.diffKey || diffMode()) : '';
    var essAllN = diffHere ? (Number(s.essenceAllTotal) || 0) : 0;
    var totalTxt = (s && s.total) ? '전체 문제로 보면 ' + fmt(s.total) + '문항을 풀 수 있어요.' : '전체 문제로 보면 모든 문항을 풀 수 있어요.';
    var title = diffHere
      ? (isSubj ? '이 과목은 난이도 [' + esc(dlab) + '] 기준 ' + studyModeTagShort() + ' 문항이 없어요' : '이 단원은 난이도 [' + esc(dlab) + '] 기준 ' + studyModeTagShort() + ' 문항이 없어요')
      : (isSubj ? ('이 과목은 ' + studyModeTagShort() + ' 문항이 없습니다') : ('이 단원은 ' + studyModeTagShort() + ' 문항이 없습니다'));
    var reasonHtml = diffHere
      ? '<p id="essenceDiffReason">현재 난이도 [' + esc(dlab) + '] 기준 ' + studyModeTagShort() + ' 문항이 없어요.' + (essAllN > 0 ? ' (전체 난이도에는 ' + fmt(essAllN) + '문항)' : '') +
        ((s && s.total) ? '<br>같은 난이도의 전체 문제로 보면 ' + fmt(s.total) + '문항을 풀 수 있어요.' : '') + '</p>'
      : '<p>이 ' + (isSubj ? '과목' : '단원') + '에는 ' + studyModeTagShort() + ' 선정 기준에 맞는 문항이 없어요.<br>' + totalTxt + '</p>';
    return '<div class="screen narrow study-screen">' +
      topbar({ title: (s && s.title) || '문제 풀이', sub: studyModeTag() + ' 핵심 모드', right: '<span class="essence-chip" id="studyEssenceChip">' + studyModeTag() + '</span>' }) +
      '<section class="card empty essence-empty" id="essenceEmpty">' +
        '<div class="empty-ico">🔥</div>' +
        '<b>' + title + '</b>' +
        reasonHtml +
        '<div class="cta-row">' +
          ((diffHere && essAllN > 0) ? '<button type="button" class="btn gold wide" id="essenceDiffAll" data-act="set-difficulty" data-v="all">전체 난이도로 보기</button>' : '') +
          '<button type="button" class="btn ' + ((diffHere && essAllN > 0) ? 'line' : 'gold') + ' wide" id="essenceFallbackAll" data-act="essence-mode" data-v="all">전체 보기로 전환</button>' +
          '<button type="button" class="btn line wide" data-act="go" data-href="' + backHref + '">' + (isSubj ? '과목 보러 가기' : '단원 목록으로') + '</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  // 🎚️ 난이도 필터로 이 범위의 문항이 0건일 때 — 안내 + 원클릭 [전체(골고루)로 보기]
  function viewDiffEmpty(s) {
    var kind = (s && s.diffEmptyKind) || 'unit';
    var what = kind === 'subject' ? '과목' : kind === 'quick' ? '전 과목' : '단원';
    var cur = diffLabel(diffMode());
    return '<div class="screen narrow study-screen">' +
      topbar({ title: (s && s.title) || '문제 풀이', sub: '난이도 선택' }) +
      '<section class="card empty diff-empty" id="diffEmpty">' +
        '<div class="empty-ico">🎚️</div>' +
        '<b>지금 난이도에는 문항이 없어요</b>' +
        '<p>지금 난이도는 ‘' + esc(cur) + '’이에요.<br>이 ' + what + '에는 ‘' + esc(cur) + '’ 난이도 문항이 없어요.' +
          (s && s.total ? '<br>전체 난이도로 보면 ' + fmt(s.total) + '문항을 풀 수 있어요.' : '') + '</p>' +
        '<div class="cta-row">' +
          '<button type="button" class="btn gold wide" id="diffAllOn" data-act="set-difficulty" data-v="all">전체(골고루)로 보기</button>' +
          '<button type="button" class="btn line wide" data-act="go" data-href="#/settings">설정으로 가기</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  // 현재 켜 둔 유형(OX·계산·단답)으로 이 범위의 문항이 0건일 때 — 안내 + 원클릭 [모든 유형 켜기]
  function viewTypeEmpty(s) {
    var t = typePrefs();
    var onLabels = TYPE_KEYS.filter(function (k) { return t[k]; }).map(function (k) { return TYPE_LABEL[k]; }).join(' · ') || '없음';
    var kind = (s && s.typeEmptyKind) || 'unit';
    var what = kind === 'subject' ? '과목' : kind === 'quick' ? '전 과목' : kind === 'trial' ? '맛보기 범위' : '단원';
    return '<div class="screen narrow study-screen">' +
      topbar({ title: (s && s.title) || '문제 풀이', sub: '문제 유형 선택' }) +
      '<section class="card empty type-empty" id="typeEmpty">' +
        '<div class="empty-ico">🎛️</div>' +
        '<b>지금 켜 둔 유형에는 문항이 없어요</b>' +
        '<p>현재 켜 둔 유형은 <b>' + esc(onLabels) + '</b>예요.<br>이 ' + what + '의 문항을 풀려면 다른 유형을 함께 켜 주세요.</p>' +
        '<div class="cta-row">' +
          '<button type="button" class="btn gold wide" id="typeAllOn" data-act="types-all">모든 유형 켜기</button>' +
          '<button type="button" class="btn line wide" data-act="go" data-href="#/">홈으로</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  // 👁 숨긴 문제만 남았을 때 — '숨긴 문제만 남았어요 → 복원하기' 안내 (과목·단원 전체가 0문항으로 보이지 않게)
  function viewHiddenEmpty(s) {
    var isSubj = (s && s.hiddenEmptyKind === 'subject') || (s && s.ui == null);
    var su = (s && s.si != null && S.meta.subjects[s.si]) ? S.meta.subjects[s.si] : null;
    var n = (s && s.hiddenN) || 0;
    var backHref = isSubj ? '#/subjects' : '#/subject/' + (s && s.si != null ? s.si : 0);
    var scopeSi = (s && s.si != null) ? s.si : '';
    var scopeUi = (!isSubj && s && s.ui != null) ? s.ui : '';
    return '<div class="screen narrow study-screen">' +
      topbar({ title: (s && s.title) || '문제 풀이', sub: '숨긴 문제 안내' }) +
      '<section class="card empty hidden-empty" id="hiddenEmpty">' +
        '<div class="empty-ico">👁️</div>' +
        '<b>숨긴 문제만 남았어요</b>' +
        '<p>' + (isSubj ? '이 과목' : '이 단원') + '의 문항 ' + fmt(n) + '개를 모두 숨겨 두었어요.<br>숨긴 문제는 설정 › 숨긴 문제 보기에서 언제든 되살릴 수 있어요.</p>' +
        '<div class="cta-row">' +
          '<button type="button" class="btn gold wide" id="hiddenEmptyRestore" data-act="hidden-restore-scope" data-si="' + esc(scopeSi) + '" data-ui="' + esc(scopeUi) + '">숨긴 문제 ' + fmt(n) + '개 복원하기</button>' +
          '<button type="button" class="btn line wide" id="hiddenEmptySettings" data-act="go" data-href="#/settings">⚙️ 설정 › 숨긴 문제 보기</button>' +
          '<button type="button" class="btn line wide" data-act="go" data-href="' + backHref + '">' + (isSubj ? '과목 보러 가기' : '단원 목록으로') + '</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  function studyGearHTML() {
    return '<button type="button" class="gear-btn study-gear" id="studyGearBtn" data-act="open-study-settings" aria-label="음성·화면 설정" title="음성·화면 설정"><span aria-hidden="true">⚙️</span></button>';
  }

  // 학습 화면 머리말 — 모든 테마 공통(쇼츠형·라이트): [←] [시험 필] [과목 필] … [⚙️] /
  //   아래 줄: 단원 · 차수 · 🔥 엑기스 + n / total — 색만 CSS(.theme-dark 또는 .theme-light)에서 테마별로 다르다.
  //   (라이트도 같은 필 구조라 긴 '과목명 · 1차 · 🔥 엑기스'가 잘리지 않고 서브라인 한 줄로 정리된다)
  function studyHeaderHTML(s, essShow, curNo, total, theme) {
    var chip = essShow ? '<span class="essence-chip" id="studyEssenceChip" title="한 개념당 최상 대표 선정">' + studyModeTag() + '</span>' : '';
    // 🎬 플레이 화면 인라인 강의모드 — [🔥 엑기스] 배지 바로 오른쪽 빈 자리 (2026-12-30 22:00 사장님 확정)
    var slOn = studyLectureOnState();
    var lecBtn = '<button type="button" class="lecture-chip' + (slOn ? ' on' : '') + '" id="studyLectureBtn" data-act="study-lecture" data-lecture="' + (slOn ? 'on' : 'off') + '" role="switch" aria-checked="' + (slOn ? 'true' : 'false') + '" aria-label="강의모드" title="지금 보는 과목·개념 그대로 자동 강의모드 켜기/끄기">🎬 강의' + (slOn ? ' ON' : '') + '</button>';
    var step = '<span class="stepcount" id="stepCount">' + curNo + ' / ' + total + '</span>';
    var su = (s.si != null && S.meta.subjects[s.si]) ? S.meta.subjects[s.si] : null;
    var examTxt = S.meta.name || '';
    var subjTxt = su ? su.name : (s.title || '');
    var subBits = [];
    if (s.mode === 'concept') {
      subBits.push((s.unitName ? s.unitName + ' › ' : '') + (s.title || '개념'));
      subBits.push('집중 ' + s.total + '문제');
      if (su && su.round) subBits.push(su.round);
    } else {
      if (s.title && su) subBits.push(s.title);
      if (su && su.round) subBits.push(su.round);
      if (!su && s.sub) subBits.push(s.sub);
    }
    return '<header class="topbar shorts-top">' +
        '<button type="button" class="backbtn" data-act="back" aria-label="전단계로 돌아가기" title="전단계로"><span aria-hidden="true">←</span></button>' +
        '<div class="shorts-pills"><span class="sp-pill sp-exam">' + esc(examTxt) + '</span>' +
          (subjTxt ? '<span class="sp-pill sp-subj">' + esc(subjTxt) + '</span>' : '') + '</div>' +
        '<div class="topbar-right">' + studyTopLectureHTML(s) + studyGearHTML() + '</div>' +
      '</header>' +
      '<div class="shorts-subline">' +
        '<span class="shorts-subleft">' +
          '<span class="shorts-subtxt">' + esc(subBits.join(' · ')) + (subBits.length && chip ? ' · ' : '') + '</span>' +
          chip + lecBtn +
        '</span>' + step +
      '</div>';
  }

  // ⚙️ 음성·화면 설정 바텀시트 — 화면 밖의 모든 상세 설정(목소리·배속·자동 낭독·자동 넘김·해설 듣기 모드·음성 답하기·출제 순서·테마)을 여기 한 곳에 모은다.
  //   · 2026-12-25부터 라이트 테마(밝은 블루/밝은 그린)도 다크 쇼츠형과 똑같이 전체 설정을 이 시트 안에 모은다(본문 오디오 바에는 상세 설정 없음).
  //   · 맨 아래 '학습 화면 테마' 3단 칩으로 테마 즉시 전환(localStorage 저장 · 언제든 되돌리기)
  function studySheetHTML(theme) {
    var st = S.settings;
    var open = !!S.studySheetOpen;
    var fem = audioDisplay('female'), mal = audioDisplay('male');
    var inner;
    var curTheme = studyTheme();
    var themeBtns = studyThemeOptions().map(function (o) {
      var on = curTheme === o.id;
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-act="set-study-theme" data-v="' + o.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(o.label) + '</button>';
    }).join('');
    var themeSub = '앱 전체 색상을 바꿔요 · 탭 한 번으로 자동 저장';
    var themeRow = '<div class="sh-row sh-row-col sh-theme-row"><div class="sh-label"><b>앱 테마</b><span>' + esc(themeSub) + '</span></div>' +
      '<div class="seg sh-seg sh-theme-seg" id="studyThemeSeg" role="group" aria-label="앱 테마">' + themeBtns + '</div></div>';
    // 🔀 출제 순서 — 랜덤(기본 · 새로 들어갈 때마다 단원 안 문항을 새로 섞어 출제) ↔ 순서대로(원래 순서 1번→끝)
    //   · 단원(소분류) 진입: 그 단원 안 문항만 섞는다 · 과목 상세 [바로 풀기 →]: 과목 전체 문항을 섞는다
    //   · 단원 순서 자체(1→2→3…)는 절대 안 섞는다 — 단원 완주 후 [다음 단원: ○○○ →] 로 다음 소분류로
    var curOrder = orderMode();
    var orderBtns = orderModeOptions().map(function (o) {
      var on = curOrder === o.id;
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-act="set-order-mode" data-v="' + o.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(o.label) + '</button>';
    }).join('');
    var orderRow = '<div class="sh-row sh-row-col sh-order-row"><div class="sh-label"><b>출제 순서</b><span>' +
      (curOrder === 'seq' ? '단원 안 문항을 1번부터 차례대로 출제해요' : '새로 들어갈 때마다 단원 안 문항을 새로 섞어 출제해요') +
      '</span></div>' +
      '<div class="seg sh-seg sh-order-seg" id="studyOrderSeg" role="group" aria-label="출제 순서">' + orderBtns + '</div></div>';
    // 🎚️ 난이도 — 전체(골고루) | 하 | 중 | 상 (설정 › 학습 화면과 같은 설정 · 같은 set-difficulty 동작)
    var shDiffCur = diffMode();
    var shDiffRow = '<div class="sh-row sh-row-col sh-diff-row"><div class="sh-label"><b>난이도</b><span>' +
      (shDiffCur === 'all' ? '하·중·상 골고루 섞어 출제해요' : diffLabel(shDiffCur) + ' 난이도 문항만 출제해요') +
      '</span></div>' +
      '<div class="seg sh-seg sh-diff-seg" id="studySheetDiffSeg" role="group" aria-label="난이도">' + diffSegHtml() + '</div></div>';
    var rateBtns = rateOptions().map(function (r) {
      return '<button type="button" class="' + (Math.abs(st.rate - r) < 0.001 ? 'on' : '') + '" data-act="set-rate" data-v="' + r + '">' + Number(r).toFixed(1) + 'x</button>';
    }).join('');
    // 🎯 마스터 모드 ON/OFF 토글 (기본 ON) — 틀리거나 모르겠어요 → 같은 개념을 2~3문항 뒤에 다시 · 2연속 정답이면 마스터
    var masterRow = '<div class="sh-row sh-master-row"><div class="sh-label"><b>마스터 모드</b><span>' +
      (masterOn() ? '틀리면 같은 개념을 2~3문제 뒤에 다시 · 2연속 정답이면 마스터' : '껐어요 — 일반 출제로만 풀어요') +
      '</span></div>' +
      '<button type="button" class="toggle sh-toggle' + (masterOn() ? ' on' : '') + '" id="masterModeChip" data-act="toggle-master-mode" role="switch" aria-checked="' + (masterOn() ? 'true' : 'false') + '" aria-label="마스터 모드"></button></div>';
    inner =
      '<div class="sh-row"><div class="sh-label"><b>목소리</b><span>편안한 아나운서 톤</span></div>' +
        '<div class="seg sh-seg" aria-label="목소리"><button type="button" class="' + (st.gender === 'female' ? 'on' : '') + '" data-act="set-gender" data-v="female">' + esc(fem.short) + ' (' + esc(fem.name.replace(/^[여남]성\s*/, '')) + ')</button>' +
        '<button type="button" class="' + (st.gender === 'male' ? 'on' : '') + '" data-act="set-gender" data-v="male">' + esc(mal.short) + ' (' + esc(mal.name.replace(/^[여남]성\s*/, '')) + ')</button></div></div>' +
      '<div class="sh-row"><div class="sh-label"><b>재생 속도</b><span>출퇴근엔 1.2x 추천</span></div>' +
        '<div class="seg sh-seg" aria-label="배속">' + rateBtns + '</div></div>' +
      '<div class="sh-row"><div class="sh-label"><b>자동 낭독</b><span>문제 바뀌면 자동 재생</span></div>' +
        '<button type="button" class="toggle sh-toggle' + (st.autoRead ? ' on' : '') + '" id="autoReadChip" data-act="toggle-autoread" role="switch" aria-checked="' + (st.autoRead ? 'true' : 'false') + '" aria-label="자동 낭독"></button></div>' +
      '<div class="sh-row"><div class="sh-label"><b>문제 자동 넘김</b><span>해설 끝나면 다음 문제 (끄면 반복 재생)</span></div>' +
        '<button type="button" class="toggle sh-toggle' + (st.autoNext ? ' on' : '') + '" id="autoNextChip" data-act="toggle-autonext" role="switch" aria-checked="' + (st.autoNext ? 'true' : 'false') + '" aria-label="문제 자동 넘김"></button></div>' +
      '<div class="sh-row sh-row-col"><div class="sh-label"><b>해설 듣기</b><span>전체 해설 · 틀린 것만 · 끄기 중 하나</span></div>' +
        '<div class="ex-toggles ab-explain-toggles sh-explain" id="abExplainMode" role="group" aria-label="해설 듣기 모드">' + explainToggleHTML('') + '</div></div>' +
      '<div class="sh-row"><div class="sh-label"><b>음성 답하기</b><span>“참” / “거짓”으로 말로 답해요</span></div>' +
        '<button type="button" class="toggle sh-toggle' + (st.voice ? ' on' : '') + '" id="studyVoiceToggle" data-act="toggle-voice" role="switch" aria-checked="' + (st.voice ? 'true' : 'false') + '" aria-label="음성 답하기"></button></div>' +
      orderRow +
      masterRow +
      shDiffRow +
      themeRow;
    return '<div class="study-sheet-wrap' + (open ? ' open' : '') + '" id="studySheetWrap">' +
      '<div class="study-sheet-backdrop" data-act="close-study-settings"></div>' +
      '<div class="study-sheet" role="dialog" aria-modal="true" aria-label="음성·화면 설정">' +
        '<div class="sheet-grip"></div>' +
        '<div class="study-sheet-head"><h3>⚙️ 음성 · 화면 설정</h3><button type="button" class="study-sheet-close" id="studySheetClose" data-act="close-study-settings" aria-label="설정 닫기">✕</button></div>' +
        inner +
      '</div>' +
    '</div>';
  }

  function viewStudy(s) {
    if (s && s.mode === 'review' && s.total === 0) return s.reviewTypeEmpty ? viewReviewTypeEmpty() : viewReviewEmpty();
    if (s && (s.mode === 'wrong' || s.mode === 'weak10') && s.total === 0 && s.wrongEmpty) return viewWrongEmpty(s);
    if (s && s.typeEmpty) return viewTypeEmpty(s);
    if (s && s.diffEmpty) return viewDiffEmpty(s);
    if (s && s.conceptEmpty) return viewConceptEmpty(s);
    if (s && s.essenceEmpty) return viewEssenceEmpty(s);
    if (s && s.hiddenEmpty) return viewHiddenEmpty(s);
    if (!s || s.finished || !s.queue.length) {
      if (s && s.mode === 'trial') return s.trialItems && s.trialItems.length ? viewTrialFinish(s) : viewTrialEmpty();
      return viewFinish(s || { title: '학습', sub: '', mode: 'unit', si: 0, stats: { correct: 0, wrong: 0 } });
    }
    if (paywallBlocked() && s.mode !== 'trial') return viewPaywallBlock(s);
    var e = s.queue[0], it = e.it;
    var total = s.total;
    var curNo = Math.min(s.stats.done + (s.answered ? 0 : 1), total);
    var pct = total ? Math.round(s.stats.done / total * 100) : 0;
    var given = '';
    if (it.qt === 'calc' && it.given && it.given.length) {
      given = '<div class="given-chips">' + it.given.map(function (g) { return '<span class="given-chip">' + esc(g) + '</span>'; }).join('') + '</div>';
    }
    var hasMore = s.queue.length > 1;
    var barHtml;
    if (s.answered) {
      barHtml = '<div class="nextrow" id="nextrow">' +
        '<button type="button" class="askbtn askchip" id="studyAskChip" data-act="open-ask" title="이 문제에 대해 부엉이에게 질문하기">🦉 부엉이에게 질문</button>' +
        '<button type="button" class="nextbtn" data-act="next">' + (hasMore ? '다음 문제 →' : '학습 결과 보기 →') + '</button>' +
      '</div>';
    } else {
      barHtml = '<div class="study-hints" id="studyHints">' + studyHintsHTML(s, it) + '</div>' + studyControlsHTML(s, it);
    }
    var essShow = essenceOn() && (s.mode === 'unit' || s.mode === 'subject' || s.mode === 'quick' || s.mode === 'resume');
    var theme = studyTheme();
    var askBtn = s.answered ? '' : '<button type="button" class="askbtn" data-act="open-ask" title="이 문제에 대해 부엉이에게 질문하기">🦉 부엉이에게 질문·오류제보</button>';
    // 👁 숨기기 — 이 문제를 내 화면에서만 빼고 다음 문제로 (설정 › 숨긴 문제 보기에서 복원)
    var hideBtn = (s.mode === 'trial') ? '' : '<button type="button" class="hidebtn" id="studyHideBtn" data-act="hide-current" title="이 문제를 내 화면에서 숨기기 — 설정에서 복원할 수 있어요" aria-label="이 문제 숨기기">👁 숨기기</button>';
    var qTxtClean = cleanUI(it.q);
    var qCls = qTxtClean.length > 100 ? ' q-xl' : qTxtClean.length > 58 ? ' q-lg' : '';
    // 🧠 마스터 기억 유지 복습 — nextDueAt 도래 개념 자동 출제 문항 상단 칩
    var masteryReviewBar = (e && e._isMasteryReview)
      ? '<div class="master-followup-bar mastery-review-bar" id="masteryReviewBar">' +
          '<span class="master-followup-chip mastery-review-chip" id="masteryReviewChip">🧠 기억 유지 복습 · ' + esc(e._masteryReviewName || it.conceptName || '') + '</span>' +
        '</div>'
      : '';
    // 🎯 마스터 모드 — 보강 문항 상단의 작은 칩 + '이 개념 나중에' 버튼
    var masterBar = (masteryOnItem(it) && e && e._isMasterFollowup)
      ? '<div class="master-followup-bar" id="masterFollowupBar">' +
          '<span class="master-followup-chip" id="masterFollowupChip">🎯 마스터 보강 · ' + esc(e._followupReason || it.conceptName || '') + '</span>' +
          '<button type="button" class="master-later-btn" id="masterLaterBtn" data-act="master-later" data-cid="' + esc(it.conceptId) + '" aria-label="이 개념 보강 나중에 하기">이 개념 나중에</button>' +
        '</div>'
      : '';
    return '<div class="screen narrow study-screen theme-' + theme + (isStudyDarkTheme(theme) ? ' theme-dark' : '') + (s.answered ? ' answered' : '') + '" data-study-theme="' + theme + '" data-lecture="' + (studyLectureOnState() ? 'on' : 'off') + '">' +
      studyHeaderHTML(s, essShow, curNo, total, theme) +
      '<div class="study-progress"><i style="width:' + pct + '%"></i></div>' +
      masterMiniBadgeHTML(s, e, it) +
      (s.mode === 'concept' ? '<div class="concept-focus-bar" id="conceptFocusBar"><span class="cfb-ico" aria-hidden="true">🎯</span><span class="cfb-txt">' + esc(conceptFocusLabel(s.unitName, s.title, s.total)) + '</span></div>' : '') +
      '<div class="study-body">' +
        (s.mode === 'review' ? rvFilterBarHTML('review', reviewDueTypeCounts(), reviewTypeSel()) + reviewMasterSummaryHTML() : '') +
        '<div class="study-hero">' +
          '<section class="qcard" id="qcard">' +
            masteryReviewBar +
            masterBar +
            '<div class="qmeta">' + questionMetaChips(it) + '<span class="qmeta-acts">' + askBtn + hideBtn + '</span></div>' +
            given +
            '<p class="qtext' + qCls + '">' + esc(qTxtClean) + '</p>' +
          '</section>' +
          audioBarHTML(s, it) +
          lectureNoEHTML(it) +
        '</div>' +
        '<section id="explainArea">' + (s.answered ? explainHTML(s, it) : '') + '</section>' +
        (s.answered ? masterStatusHTML(it) : '') +
      '</div>' +
      '<div class="actbar" id="actbar"><div class="actbar-inner">' + barHtml + '</div></div>' +
      studySheetHTML(theme) +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 오답노트
  // ───────────────────────────────────────────────────── 🧭 오답노트 + 약점 코치 (2026-12-27)
  //   · 오답노트 맨 위 진단 카드 1장 — ① 계산형 vs 개념형 ② 자주 틀리는 이유(함정 TOP 3) ③ 보강할 개념 TOP 3 + [약점 10문제만 바로 잡기 →]
  //   · 이미 쌓이는 오답 기록(S.progress.wrong) · 문항의 qt(계산형) · trapType/e[2]/q(함정 패턴) · conceptId·conceptName(개념) 만으로 집계한다.
  //   · 차분한 앰버/네이비 딥 톤 — 빨강 남발 금지 · 긴 사족 금지 · 데이터가 없으면 정직하게 "오답이 쌓이면 분석돼요".
  //   ※ [COACH-ENGINE-BEGIN] ~ [COACH-ENGINE-END] 는 DOM·저장소 의존 없는 순수 함수만 담는다 — scripts/test_coach_engine.py 가 그대로 추출해 검증한다.
  // [COACH-ENGINE-BEGIN]
  var COACH_TRAP_ORDER = ['neg', 'number', 'revision', 'opposite', 'view', 'exception', 'swap', 'confuse'];
  var COACH_TRAP_LABELS = {
    neg: '부정어', number: '숫자·기한', revision: '개정·최신 기준', opposite: '반대 개념',
    exception: '예외·조건 누락', view: '보기·사례 적용', swap: '용어·바꿔치기', confuse: '개념·분류 혼동'
  };
  var COACH_NEG_STEM_RE = /(옳지\s*(?:않은|않는|못한)\s*(?:것|설명|보기)?|(?:아닌|틀린|잘못된)\s*것(?:은|을)|해당하지\s*않는\s*것(?:은|을)|거리가\s*먼\s*것|관계(?:가)?\s*없는\s*것(?:은|을)|아닌\s*설명(?:은|을)?)/;
  var COACH_TRAP_RES = {
    number: /수치|숫자|계산|기한|기간|비율|금액|날짜|개월|면적|단위|공식|연도|시점/,
    revision: /개정|신설|폐지|현행|구법|한시/,
    opposite: /반대|역전|거꾸로|뒤집|인과/,
    exception: /예외|조건\s*누락|조건누락|누락|빠뜨|제외/,
    view: /보기|사례|적용\s*오류|판례/,
    swap: /바꿔치기|바꿔|주체|기관|명칭|순서|위치|호칭|대상/,
    confuse: /혼동|구분|분류|용어|개념|회상|오인|착각|암기|진위|핵심/
  };
  // 문항 1개 → 함정 패턴 키('' = 함정 데이터 없음(정개념·빈값))
  function coachTrapKey(it) {
    if (!it) return '';
    var tt = String(it.trapType || '').trim();
    if (!tt || /^없음/.test(tt)) return '';
    var q = String(it.q || '');
    var e = it.e || [];
    var e2 = String(e[2] || '');
    if (COACH_NEG_STEM_RE.test(q)) return 'neg';
    if (/부정어|옳지\s*않은|틀린\s*것/.test(tt)) return 'neg';
    for (var i = 0; i < COACH_TRAP_ORDER.length; i++) {
      var k = COACH_TRAP_ORDER[i];
      if (k !== 'neg' && COACH_TRAP_RES[k].test(tt)) return k;
    }
    if (/개정\s*전|구법|폐지|한시|신설/.test(e2)) return 'revision';
    return 'swap';
  }
  function coachTrapLabel(key) { return COACH_TRAP_LABELS[key] || '기타'; }
  // 오답 목록(entries: [{ it, w, si, subName, round }]) → 진단 { total, calc{ n, pct }, concept{ n, pct }, traps[], topTraps[], concepts[], topConcepts[] }
  function coachDiag(entries) {
    var list = entries || [];
    var total = list.length, calcN = 0;
    var trapCounts = {}, trapSeen = [];
    var conceptMap = {}, conceptList = [];
    for (var i = 0; i < total; i++) {
      var en = list[i] || {};
      var it = en.it || en;
      var qt = String(it.qt || 'ox');
      if (qt === 'calc') calcN += 1;
      var tk = coachTrapKey(it);
      if (tk) {
        if (!trapCounts[tk]) { trapCounts[tk] = 0; trapSeen.push(tk); }
        trapCounts[tk] += 1;
      }
      var cid = String(it.conceptId || it.conceptName || it.concept || it.id || '');
      if (!cid) continue;
      var c = conceptMap[cid];
      if (!c) {
        c = conceptMap[cid] = {
          cid: cid, name: String(it.conceptName || it.concept || cid),
          si: Number(en.si != null ? en.si : (en.w && en.w.si)) || 0,
          subName: String(en.subName || ''), round: String(en.round || ''),
          n: 0, wrongSum: 0, calc: false, tier: 0
        };
        conceptList.push(c);
      }
      c.n += 1;
      var wc = en.w ? Number(en.w.wrongCount) : 1;
      c.wrongSum += (isFinite(wc) && wc > 0) ? wc : 1;
      if (qt === 'calc') c.calc = true;
      var sm = String(it.stars || '').match(/★/g);
      var tr = sm ? Math.min(3, sm.length) : 1;
      if (tr > c.tier) c.tier = tr;
      if (!c.subName && en.subName) c.subName = String(en.subName);
      if (!c.round && en.round) c.round = String(en.round);
    }
    var traps = trapSeen.map(function (k) { return { key: k, label: coachTrapLabel(k), n: trapCounts[k] }; });
    traps.sort(function (a, b) { return (b.n - a.n) || (COACH_TRAP_ORDER.indexOf(a.key) - COACH_TRAP_ORDER.indexOf(b.key)); });
    conceptList.sort(function (a, b) {
      return (b.n - a.n) || (b.wrongSum - a.wrongSum)
        || ((b.tier * (b.calc ? 1.5 : 1)) - (a.tier * (a.calc ? 1.5 : 1)))
        || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    var calcPct = total ? Math.round(calcN / total * 100) : 0;
    return {
      total: total,
      calc: { n: calcN, pct: calcPct },
      concept: { n: total - calcN, pct: total ? 100 - calcPct : 0 },
      traps: traps,
      topTraps: traps.slice(0, 3),
      concepts: conceptList,
      topConcepts: conceptList.slice(0, 3)
    };
  }
  // [COACH-ENGINE-END]

  // 현재 오답노트(선택한 유형 필터 반영) → 코치 입력 목록
  function wrongCoachEntries() {
    var sel = wrongTypeSel();
    var out = [];
    Object.keys((S.progress && S.progress.wrong) || {}).forEach(function (id) {
      var w = S.progress.wrong[id]; if (!w) return;
      if (isHiddenId(id)) return;   // 👁 숨긴 문항은 약점 코치·약점 10문제에서도 제외
      var pay = S.subjects[w.si]; if (!pay || !pay.units) return;
      var u = pay.units[w.ui]; if (!u) return;
      var it = null;
      for (var i = 0; i < u.items.length; i++) if (u.items[i].id === id) { it = u.items[i]; break; }
      if (!it) return;
      var qt = it.qt || w.qt || 'ox';
      if (qt === 'short' && !subjectAllowsShort(w.si)) return;
      if (sel !== 'all' && qt !== sel) return;
      var su = S.meta.subjects[w.si];
      out.push({ it: it, w: w, si: w.si, ui: w.ui, subName: su ? su.name : '', round: su ? su.round : '' });
    });
    return out;
  }

  // [약점 10문제만 바로 잡기 →] 1탭 세션 큐 — 보강 개념 TOP 3의 오답 → 같은 개념의 다른 문항(안 본 문항 우선) → 나머지 오답 순으로 최대 limit문제
  function buildWeak10Entries(limit) {
    var lim = Math.max(1, Number(limit) || 10);
    var entries = wrongCoachEntries();
    if (!entries.length) return { entries: [], diag: null };
    var diag = coachDiag(entries);
    var top = (diag.topConcepts || []).slice();
    var sel = wrongTypeSel();
    var picked = [], used = {};
    function add(en) {
      if (!en || !en.it || isHiddenId(en.it.id) || used[en.it.id] || picked.length >= lim) return false;
      used[en.it.id] = true;
      picked.push({ it: en.it, si: en.si, ui: en.ui });
      return true;
    }
    // ① 보강 개념 TOP 3 의 오답부터 — 약점이 큰 개념 순
    top.forEach(function (c) {
      entries.filter(function (en) { return String(en.it.conceptId || '') === c.cid; })
        .sort(function (a, b) { return (Number(a.w && a.w.addedAt) || 0) - (Number(b.w && b.w.addedAt) || 0); })
        .forEach(add);
    });
    // ② 같은 개념의 다른 문항(아직 안 본 문항 우선)으로 10문제까지
    var where = (S.progress && S.progress.where) || {};
    top.forEach(function (c) {
      var pay = S.subjects[c.si]; if (!pay || !pay.units) return;
      var cand = [];
      pay.units.forEach(function (u, ui) {
        (u.items || []).forEach(function (it) {
          if (!it || String(it.conceptId || '') !== c.cid || used[it.id]) return;
          var qt = it.qt || 'ox';
          if (qt === 'short' && !subjectAllowsShort(c.si)) return;
          if (sel !== 'all' && qt !== sel) return;
          cand.push({ it: it, si: c.si, ui: ui, seen: where[it.id] ? 1 : 0 });
        });
      });
      cand.sort(function (a, b) { return a.seen - b.seen; });
      cand.forEach(add);
    });
    // ③ 그래도 10개가 안 되면 — 나머지 오답(다른 개념)까지
    entries.forEach(add);
    return { entries: picked, diag: diag };
  }

  // 오답노트 맨 위 진단 카드 1장 — 차분한 앰버/네이비 딥 톤 · 빨강 0
  function wrongCoachHTML(d) {
    if (!d || !d.total) return '';
    var traps = d.topTraps || [], cons = d.topConcepts || [];
    var maxTrap = traps.length ? traps[0].n : 1;
    var maxCon = cons.length ? cons[0].n : 1;
    var trapRows = traps.map(function (t, i) {
      var w = Math.max(8, Math.round(t.n / maxTrap * 100));
      return '<div class="coach-rank" data-trap="' + esc(t.key) + '"><span class="cr-no">' + (i + 1) + '</span>' +
        '<span class="cr-label">' + esc(t.label) + '</span>' +
        '<span class="cr-bar" aria-hidden="true"><i style="width:' + w + '%"></i></span>' +
        '<span class="cr-cnt">' + t.n + '건</span></div>';
    }).join('');
    var conRows = cons.map(function (c, i) {
      var bits = [c.subName, c.round].filter(Boolean).join(' · ');
      var w = Math.max(10, Math.round(c.n / maxCon * 100));
      return '<li class="coach-con" data-cid="' + esc(c.cid) + '"><span class="cc-no">' + (i + 1) + '</span>' +
        '<div class="cc-body"><b class="cc-name">' + esc(c.name) + '</b>' +
        '<span class="cc-meta">' + esc((bits ? bits + ' · ' : '') + '오답 ' + c.n + '건') + '</span></div>' +
        '<span class="cc-bar" aria-hidden="true"><i style="width:' + w + '%"></i></span></li>';
    }).join('');
    var calcPct = d.calc.pct, conPct = d.concept.pct;
    return '<section class="card coach-card" id="wrongCoachCard" aria-label="오답노트 + 약점 코치">' +
      '<div class="coach-head"><span class="coach-ico" aria-hidden="true">🧭</span>' +
        '<div class="coach-headtxt"><h2 class="coach-title" id="coachTitle">오답노트 + 약점 코치</h2>' +
        '<span class="coach-sub">내 오답 ' + d.total + '건을 진단했어요</span></div></div>' +
      '<div class="coach-sec" id="coachArea">' +
        '<div class="coach-sec-head"><span class="coach-num">1</span><b>부족한 영역</b><span class="coach-hint">계산형 vs 개념형</span></div>' +
        '<div class="coach-split" role="img" aria-label="계산형 ' + d.calc.n + '건 ' + calcPct + '%, 개념형 ' + d.concept.n + '건 ' + conPct + '%">' +
          '<i class="cs-calc" style="width:' + calcPct + '%"></i><i class="cs-concept" style="width:' + conPct + '%"></i></div>' +
        '<div class="coach-legend">' +
          '<span class="cl-item calc" id="coachCalc"><i></i>계산형 <b>' + d.calc.n + '건</b><em>' + calcPct + '%</em></span>' +
          '<span class="cl-item concept" id="coachConcept"><i></i>개념형 <b>' + d.concept.n + '건</b><em>' + conPct + '%</em></span>' +
        '</div>' +
      '</div>' +
      '<div class="coach-sec" id="coachTraps">' +
        '<div class="coach-sec-head"><span class="coach-num">2</span><b>자주 틀리는 이유</b><span class="coach-hint">함정 TOP 3</span></div>' +
        (traps.length ? '<div class="coach-ranks" id="coachTrapList">' + trapRows + '</div>'
          : '<p class="coach-empty" id="coachTrapEmpty">오답이 쌓이면 분석돼요</p>') +
      '</div>' +
      '<div class="coach-sec" id="coachConcepts">' +
        '<div class="coach-sec-head"><span class="coach-num">3</span><b>보강할 개념 TOP 3</b></div>' +
        (cons.length ? '<ol class="coach-cons" id="coachConceptList">' + conRows + '</ol>'
          : '<p class="coach-empty" id="coachConceptEmpty">오답이 쌓이면 보강 개념을 추천해요</p>') +
        '<button type="button" class="btn coach-go" id="coachGoBtn" data-act="go" data-href="#/study/weak10">약점 10문제만 바로 잡기 <span aria-hidden="true">→</span></button>' +
      '</div>' +
    '</section>';
  }

  function viewWrong(token) {
    var ids = Object.keys(S.progress.wrong || {}).filter(function (id) { return !isHiddenId(id); });
    var sis = [];
    ids.forEach(function (id) { var w = S.progress.wrong[id]; if (w && sis.indexOf(w.si) < 0) sis.push(w.si); });
    return Promise.all(sis.map(function (si) { return ensureSubject(si); })).then(function () {
      if (token !== S.renderToken) return null;
      var groups = {};
      ids.forEach(function (id) {
        var w = S.progress.wrong[id];
        var pay = S.subjects[w.si];
        if (!pay) return;
        var u = pay.units[w.ui];
        if (!u) return;
        var it = null;
        for (var i = 0; i < u.items.length; i++) if (u.items[i].id === id) { it = u.items[i]; break; }
        if (!it) return;
        groups[w.si] = groups[w.si] || {};
        (groups[w.si][w.ui] = groups[w.si][w.ui] || []).push({ it: it, w: w });
      });
      // 유형별 건수 (시험이 허용하는 유형만 — subjectAllowsShort=false 과목의 단답은 세지 않는다)
      var counts = { ox: 0, calc: 0, short: 0 };
      function wrongQt(si, x) {
        var qt = x.it.qt || 'ox';
        if (qt === 'short' && !subjectAllowsShort(si)) return '';
        return counts[qt] != null ? qt : 'ox';
      }
      Object.keys(groups).forEach(function (si) {
        Object.keys(groups[si]).forEach(function (ui) {
          groups[si][ui].forEach(function (x) { var qt = wrongQt(Number(si), x); if (qt) counts[qt] += 1; });
        });
      });
      var totalAll = rvCountsTotal(counts);
      var sel = wrongTypeSel();
      // 선택한 유형만 남긴 그룹(리스트 필터)
      var fgroups = {};
      var total = 0;
      Object.keys(groups).forEach(function (si) {
        Object.keys(groups[si]).forEach(function (ui) {
          var arr = groups[si][ui].filter(function (x) {
            var qt = wrongQt(Number(si), x);
            return !!qt && (sel === 'all' || qt === sel);
          });
          if (!arr.length) return;
          fgroups[si] = fgroups[si] || {};
          fgroups[si][ui] = arr;
          total += arr.length;
        });
      });
      var coachEntries = [];
      if (total) {
        Object.keys(fgroups).forEach(function (si) {
          var suC = S.meta.subjects[si];
          Object.keys(fgroups[si]).forEach(function (ui) {
            fgroups[si][ui].forEach(function (x) {
              coachEntries.push({ it: x.it, w: x.w, si: Number(si), ui: Number(ui), subName: suC ? suC.name : '', round: suC ? suC.round : '' });
            });
          });
        });
      }
      var coachHtml = total ? wrongCoachHTML(coachDiag(coachEntries)) : '';
      var body = '';
      if (!totalAll) {
        body = '<div class="card empty"><div class="empty-ico">📕</div><b>아직 오답이 없어요</b>' +
          '<p>문제를 풀다 틀리면 여기에 모여요.<br>오답노트에서 맞히면 바로 지워져요.</p>' +
          '<div class="cta-row" style="max-width:320px;margin:16px auto 0"><button type="button" class="btn navy wide" data-act="go" data-href="#/subjects">과목 보러 가기</button></div></div>';
      } else if (!total) {
        body = '<div class="card empty wrong-type-empty" id="wrongTypeEmpty"><div class="empty-ico">🎛️</div><b>이 유형의 오답은 없어요</b>' +
          '<p>‘' + esc(RV_LABEL[sel]) + '’ 유형으로 틀린 문제는 아직 없어요.<br>다른 유형을 고르거나 전체로 돌아가 보세요.</p>' +
          '<div class="cta-row" style="max-width:320px;margin:16px auto 0"><button type="button" class="btn navy wide" id="wrongTypeAllBtn" data-act="wrong-type" data-v="all">전체 오답 보기</button></div></div>';
      } else {
        Object.keys(fgroups).map(Number).sort(function (a, b) { return a - b; }).forEach(function (si) {
          var su = S.meta.subjects[si];
          var units = fgroups[si];
          var subjCount = 0;
          Object.keys(units).forEach(function (ui) { subjCount += units[ui].length; });
          body += '<div class="wsubj"><span class="badge ' + (roundTone(su.round) === 'navy' ? 'navy' : roundTone(su.round)) + '">' + esc(su.round) + '</span>' +
            '<span class="wsubj-name">' + esc(su.name) + '</span><span class="wsubj-count">' + subjCount + '문제</span></div>';
          Object.keys(units).map(Number).sort(function (a, b) { return a - b; }).forEach(function (ui) {
            var un = su.units[ui];
            var arr = units[ui];
            body += '<div class="card wunit">' +
              '<div class="wunit-head"><span class="wunit-name">' + esc(un.name) + '</span>' +
              '<span class="badge coral">' + arr.length + '</span>' +
              '<button type="button" class="btn sm coral" data-act="go" data-href="#/study/wrong/' + si + '/' + ui + '">다시 풀기</button></div>' +
              '<div class="witems">' +
              arr.map(function (x) {
                var qtl = x.it.qt === 'ox' ? 'O/X' : x.it.qt === 'calc' ? '계산' : '단답';
                var qtc = x.it.qt === 'ox' ? 'navy' : x.it.qt === 'calc' ? 'gold' : 'emerald';
                return '<div class="witem" data-id="' + esc(x.it.id) + '">' +
                  '<div style="min-width:0;flex:1 1 auto"><div class="witem-q">' + esc(x.it.q) + '</div>' +
                  '<div class="witem-meta"><span class="badge ' + qtc + '">' + qtl + '</span><span class="meta-plain" style="font-size:11px;color:var(--muted);font-weight:700">정답 ' + esc(answerDisplay(x.it)) + '</span></div></div>' +
                  '<button type="button" class="delbtn" data-act="wrong-del" data-id="' + esc(x.it.id) + '" aria-label="오답 삭제" title="오답 삭제">🗑</button>' +
                  '</div>';
              }).join('') +
              '</div></div>';
          });
        });
      }
      var heroLabel = sel === 'all' ? '누적 오답 문제' : RV_LABEL[sel] + ' 오답 문제';
      var ctaLabel = sel === 'all' ? '오답 전체 다시 풀기 →' : RV_LABEL[sel] + ' 오답만 다시 풀기 →';
      return '<div class="screen narrow">' +
        topbar({ title: '오답노트', sub: '틀린 문제만 모아서 다시 풀어요', right: '<span class="stepcount">' + fmt(total) + '문제</span>' }) +
        '<div class="wrong-hero">' +
          '<div><div class="wh-num">' + fmt(total) + '</div><div class="wh-label">' + esc(heroLabel) + '</div></div>' +
          '<button type="button" class="btn coral wh-cta" id="wrongAllBtn" data-act="go" data-href="#/study/wrong"' + (total ? '' : ' disabled') + '>' + esc(ctaLabel) + '</button>' +
        '</div>' +
        (totalAll ? rvFilterBarHTML('wrong', counts, sel) : '') +
        coachHtml +
        body +
      '</div>';
    });
  }

  // 오답 풀이 세션에서 선택한 유형의 오답이 0건일 때(직접 주소 진입 등) — 친절 안내 + 전체로 복귀
  function viewWrongEmpty(s) {
    var sel = wrongTypeSel();
    var isWeak = !!(s && s.mode === 'weak10');
    var title = isWeak ? '약점 문항이 없어요' : (sel === 'all' ? '이 범위에는 오답이 없어요' : '이 유형의 오답은 없어요');
    var msg = isWeak ? '오답이 쌓이면 약점 문항을 모아 10문제로 만들어 드려요.' : (sel === 'all' ? '다시 풀 오답 문제가 없어요.' : '‘' + RV_LABEL[sel] + '’ 유형으로 틀린 문제는 아직 없어요.');
    return '<div class="screen narrow study-screen">' +
      topbar({ title: (s && s.title) || '오답 풀기', sub: '오답 0문제' }) +
      '<section class="card empty wrong-type-empty" id="wrongTypeEmpty"' + (isWeak ? ' data-mode="weak10"' : '') + '><div class="empty-ico">📕</div><b>' + esc(title) + '</b>' +
      '<p>' + esc(msg) + '<br>다른 유형을 고르거나 전체 오답노트로 돌아가 보세요.</p>' +
      '<div class="cta-row">' +
        '<button type="button" class="btn navy wide" id="wrongTypeAllBtn" data-act="wrong-type" data-v="all" data-href="#/wrong">전체 오답 보기</button>' +
        '<button type="button" class="btn line wide" data-act="go" data-href="#/wrong">오답노트로</button>' +
      '</div></section>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 출퇴근 귀로만 모드
  // 🎧 강의모드 (2027-01-02 사장님 확정) — 홈·학습 화면 상단 버튼 + 진입 즉시 연속 듣기 시작
  //   · 흐름: 질문 낭독 → (음성/터치) 답하기 → (모드에 따라) 명품해설 또는 정답 안내만 → 자동 다음 질문
  //   · 해설 듣기 설정(explainReadMode): 'always'(전체 해설)=모든 문항 명품해설 · 'wrong'(틀린 것만)=오답 기록이 있는 문항만 명품해설 · 'skip'(질문·답만)=정답 안내만 → 자동 다음 질문
  var listenAutoStart = false;

  // 강의모드 하단 안내 — 현재 해설 모드(3단)에 맞는 흐름 문구
  function listenFlowNoteHTML() {
    var m = explainReadMode();
    if (S.settings.autoNext) {
      if (m === 'always') return '질문 → 답하기 → 명품해설 → 자동 다음 질문으로 이어져요.';
      if (m === 'wrong') return '질문 → 답하기 → 오답 기록이 있는 문제만 명품해설 → 자동 다음 질문으로 이어져요.';
      return '질문 → 답하기 → 정답 안내만 듣고 다음 질문으로 넘어가요.';
    }
    if (m === 'always') return '🔁 문제 반복 재생 — 해설 뒤 다음 문제로 넘어가지 않고 이 문제를 계속 다시 읽어 드려요.';
    if (m === 'wrong') return '🔁 문제 반복 재생 — 오답 기록이 있는 문제만 해설을 읽고 이 문제를 계속 다시 읽어 드려요.';
    return '🔁 문제 반복 재생 — 질문·답만 확인하고 이 문제를 계속 다시 읽어 드려요.';
  }

  function lectureModeHomeHTML() {
    var ex = explainReadMode();
    var exSub = ex === 'always' ? '질문 → 답하기 → 명품해설 → 자동 다음'
      : ex === 'wrong' ? '질문 → 답하기 → 틀린 문제만 명품해설 → 자동 다음'
      : '질문 → 답하기만 → 자동 다음 (해설 없음)';
    return '<button type="button" class="lecture-home" id="homeLectureModeBtn" data-act="go" data-href="#/listen" aria-label="강의모드 — 질문 · 답하기 · 명품해설 · 자동 다음 질문으로 이어 듣기">' +
      '<span class="lh-ico" aria-hidden="true">🎧</span>' +
      '<span class="lh-body"><b>🎧 강의모드</b><span>' + exSub + '</span></span>' +
      '<span class="lh-go" aria-hidden="true">시작 ›</span>' +
    '</button>';
  }

  function studyTopLectureHTML(s) {
    var si = (s && s.si != null) ? String(s.si) : '';
    var ui = (s && s.ui != null) ? String(s.ui) : '';
    return '<button type="button" class="lecture-top" id="studyLectureModeBtn" data-act="listen-here" data-si="' + si + '" data-ui="' + ui + '" aria-label="강의모드 — 지금 보는 과목·단원 그대로 질문 · 답하기 · 명품해설 이어 듣기" title="강의모드 — 지금 보는 과목·단원 그대로 이어 듣기">🎧 강의모드</button>';
  }

  // #/listen 으로 들어오면(버튼·링크·뒤로가기) 손대지 않고 바로 듣기 루프를 시작한다 — 한 번만 실행
  function maybeStartListen() {
    if (S.route.name !== 'listen' || !listenAutoStart) return;
    listenAutoStart = false;
    var L = S.listen;
    if (!L || !L.items.length) return;
    if (paywallBlocked()) return;
    if (L.phase === 'idle' || (L.phase === 'wait' && !L.answered)) listenStart(L.idx || 0);
  }

  function listenStatusInfo(L) {
    if (!L.items.length) return { cls: '', text: '' };
    var it = L.items[L.idx].it;
    // 🔁 문제 반복 재생 — 다음 문제로 넘어가지 않고 같은 문제를 다시 읽을 예약이 걸린 상태
    if (L.repeatDueAt) return { cls: 'live', text: '🔁 ' + ((L.repeatDelay || AUTO_NEXT_DELAY) / 1000).toFixed(1) + '초 뒤 이 문제를 다시 읽어 드려요…' };
    if (L.answered) {
      if (L.phase === 'rq') return { cls: L.ok ? 'ok' : 'no', text: (L.ok ? '✓ 정답이에요' : '✗ 아쉬워요 — 정답은 ' + it.a) + ' · 🔁 문제를 다시 읽는 중…' };
      if (!listenItemExplainOn(it, L.wrongHist)) return { cls: L.ok ? 'ok' : 'no', text: (L.ok ? '✓ 정답이에요 · ' : '✗ 아쉬워요 — 정답은 ' + it.a + ' · ') + '정답 안내만 듣고 다음 문제로 넘어가요…' };
      return { cls: L.ok ? 'ok' : 'no', text: (L.ok ? '✓ 정답이에요 · ' : '✗ 아쉬워요 — 정답은 ' + it.a + ' · ') + '해설을 읽는 중…' };
    }
    if (L.phase === 'wait') {
      return {
        cls: 'live',
        text: (srAvailable() && S.settings.voice && !V.gestureNeeded) ? '🎤 듣는 중… “참” 또는 “거짓”이라고 말해 주세요'
          : (srAvailable() && S.settings.voice && V.gestureNeeded ? '🎤 [음성답하기]를 한 번 누르면 바로 들어요'
          : '문제를 다 들었어요 — 아래 O / X 버튼을 눌러 주세요')
      };
    }
    if (L.phase === 'q') return L.playing ? { cls: 'live', text: '🔊 문제를 읽는 중…' } : { cls: '', text: '⏸ 일시정지 — ▶ 를 누르면 이어 들어요' };
    if (L.phase === 'e') return { cls: 'live', text: '📖 해설을 읽는 중…' };
    return { cls: '', text: '▶ 를 누르면 문제를 읽어 드려요' };
  }

  function renderListenHTML() {
    var L = S.listen;
    if (!L) return '';
    var su = S.meta.subjects[L.si];
    var un = su && su.units[L.ui];
    var pickLabel = (su ? su.name + ' · ' : '') + (un ? un.name : '단원 선택');
    var pickRight = L.weak ? '<span class="listen-weak-tag">🎧 약점 ' + L.items.length + '문제</span>'
      : '<button type="button" class="pickbtn" data-act="open-listener" aria-label="단원 선택">' + esc(pickLabel) + ' ▾</button>';
    if (!L.items.length) {
      return '<div class="listen-screen">' +
        topbar({ title: L.weak ? '내 약점 10분 오디오북' : '🎧 강의모드', sub: L.weak ? '약점 문항 오디오' : '아나운서 음성 O/X', right: pickRight }) +
        '<div class="listen-main"><div class="empty" style="color:#EAF1FB"><div class="empty-ico">🎧</div><b>' + (L.weak ? '지금은 약점 오디오북으로 모을 문항이 없어요' : '귀를 풀 O/X 음성이 아직 없어요') + '</b>' +
        '<p style="color:rgba(234,241,251,.6)">' + (L.weak ? '문제를 조금 풀면 자주 틀린·미마스터 문항을 여기에 모아 드려요.' : '아나운서 음성이 준비된 단원이 생기면 여기에서 들을 수 있어요.') + '</p></div>' +
        (L.weak ? '<button type="button" class="btn gold" data-act="go" data-href="#/">홈으로</button>' : (su && su.oxWithAudio > 0 ? '<button type="button" class="btn gold" data-act="open-listener">단원 선택하기</button>' : '')) +
        '</div></div>';
    }
    var e = L.items[L.idx], it = e.it;
    var st = listenStatusInfo(L);
    var bars = '';
    for (var i = 0; i < 26; i++) {
      var h = 12 + ((i * 7 + (i % 3) * 5) % 26);
      bars += '<i style="height:' + h + 'px;animation-delay:-' + ((i % 7) * 0.12).toFixed(2) + 's"></i>';
    }
    var isPlaying = L.playing && (L.phase === 'q' || L.phase === 'e' || L.phase === 'rq');
    var oCls = '', xCls = '';
    if (L.answered) {
      if (it.a === 'O') oCls = ' is-correct'; else xCls = ' is-correct';
      if (!L.ok) { if (it.a !== 'O') oCls = ' is-wrong'; if (it.a !== 'X') xCls = ' is-wrong'; }
    }
    var blocked = paywallBlocked();
    var dis = (L.answered || L.phase === 'idle' || blocked) ? ' disabled' : '';
    var fem = audioDisplay('female'), mal = audioDisplay('male');
    var rateBtns = rateOptions().map(function (r) {
      return '<button type="button" class="' + (Math.abs(S.settings.rate - r) < 0.001 ? 'on' : '') + '" data-act="set-rate" data-v="' + r + '">' + Number(r).toFixed(1) + 'x</button>';
    }).join('');
    var pwBanner = blocked ? '<div class="listen-status no" id="listenPaywall" style="margin-top:10px">🔒 매일 무료 5문제를 다 썼어요 — 플랜을 보면 계속 들을 수 있어요</div>' : '';
    var vs = voiceStateInfo();
    var voiceLabel = '<button type="button" class="voice-state ' + (vs.on ? 'on' : 'off') + '" id="listenVoiceLabel" data-act="listen-mic" title="누르면 음성답하기를 켜고 바로 듣기 시작해요"><span class="vs-dot"></span>' + esc(vs.text) + '</button>';
    return '<div class="listen-screen">' +
      topbar({ title: L.weak ? '내 약점 10분 오디오북' : '🎧 강의모드', sub: L.weak ? ('자주 틀린·미마스터 문항 · 약 ' + Math.max(1, Math.round((Number(L.estSec) || 0) / 60)) + '분') : '아나운서 음성 O/X · 손대지 않고 이어 듣기', right: pickRight }) +
      '<main class="listen-main">' +
        '<div class="listen-count">문제 ' + (L.idx + 1) + ' / ' + L.items.length + '</div>' +
        '<div class="wave' + (isPlaying ? ' on' : '') + '" id="wave" aria-hidden="true">' + bars + '</div>' +
        '<div class="listen-q"><span class="qdim">' + (it.qt === 'ox' ? 'O / X' : it.qt === 'calc' ? '계산' : '단답') + (it.yr && it.yr !== '미확인' ? ' · ' + esc(it.yr) + ' 출제' : '') + '</span>' + esc(cleanUI(it.q)) + '</div>' +
        '<div class="listen-status ' + st.cls + '" id="listenStatus"><span class="ls-dot"></span>' + esc(st.text) + '</div>' +
        voiceLabel +
        pwBanner +
        '<div class="listen-ox">' +
          '<button type="button" class="lox ox-o' + oCls + '" data-act="l-answer" data-v="O"' + dis + '>O <small>맞다</small></button>' +
          '<button type="button" class="lox ox-x' + xCls + '" data-act="l-answer" data-v="X"' + dis + '>X <small>틀리다</small></button>' +
        '</div>' +
        '<div class="lc-prog" style="width:100%;max-width:340px"><i id="lProgBar" style="width:0%"></i></div>' +
      '</main>' +
      '<footer class="listen-controls">' +
        '<div class="lc-main">' +
          '<button type="button" class="lc-side" data-act="l-prev" aria-label="이전 문제">⏮</button>' +
          '<button type="button" class="lc-play" id="lPlay" data-act="l-play" aria-label="재생 또는 일시정지">' + (isPlaying ? '⏸' : '▶') + '</button>' +
          '<button type="button" class="lc-side" data-act="l-next" aria-label="다음 문제">⏭</button>' +
        '</div>' +
        '<div class="lc-opts">' +
          '<div class="seg dark small" aria-label="목소리"><button type="button" class="' + (S.settings.gender === 'female' ? 'on' : '') + '" data-act="set-gender" data-v="female">' + esc(fem.name) + '</button><button type="button" class="' + (S.settings.gender === 'male' ? 'on' : '') + '" data-act="set-gender" data-v="male">' + esc(mal.name) + '</button></div>' +
          '<div class="seg dark small" aria-label="배속">' + rateBtns + '</div>' +
        '</div>' +
        '<div class="lc-explain" id="listenExplainRow" role="group" aria-label="강의모드 해설 듣기">' +
          '<span class="lc-ex-label">해설</span>' +
          '<button type="button" class="lc-ex-btn' + (explainReadMode() === 'always' ? ' on' : '') + '" id="listenExAlways" data-act="set-explain-mode" data-v="always" aria-pressed="' + (explainReadMode() === 'always' ? 'true' : 'false') + '">🎧 모든 해설</button>' +
          '<button type="button" class="lc-ex-btn' + (explainReadMode() === 'wrong' ? ' on' : '') + '" id="listenExWrong" data-act="set-explain-mode" data-v="wrong" aria-pressed="' + (explainReadMode() === 'wrong' ? 'true' : 'false') + '">틀린 것만</button>' +
          '<button type="button" class="lc-ex-btn' + (explainReadMode() === 'skip' ? ' on' : '') + '" id="listenExAnswerOnly" data-act="set-explain-mode" data-v="skip" aria-pressed="' + (explainReadMode() === 'skip' ? 'true' : 'false') + '">질문·답만</button>' +
        '</div>' +
        '<div class="lc-note">' + (L.weak ? esc(L.weakFallback ? '약점 기록이 아직 없어 빈출(★★★) 미풀이 문항으로 준비했어요.' : '자주 틀렸거나 아직 마스터하지 못한 문항만 모았어요.') : ('아나운서 음성 · ' + esc((su ? su.name : '') + (un ? ' ' + un.name : '')))) + ' — 문제를 다 들으면 말로 답해 주세요.<br>' + listenFlowNoteHTML() + '<br>🎤 다시 듣기: “다시”·“한번 더” / 답변: “참”·“거짓” (또는 “맞다”·“틀리다”)</div>' +
      '</footer>' +
    '</div>';
  }

  function viewListen(token) {
    if (S.route && S.route.params && S.route.params.weak) return viewWeakListen(token);
    var si = S.settings.listenSi, ui = S.settings.listenUi;
    var su = si != null ? S.meta.subjects[si] : null;
    var unitOk = su && su.units && su.units[ui] && su.units[ui].oxWithAudio > 0;
    if (!unitOk) {
      var pick = defaultListenUnit();
      if (!pick) {
        S.listen = { si: -1, ui: -1, items: [], idx: 0, phase: 'idle', answered: false, ok: null, playing: false, token: 0 };
        return Promise.resolve(renderListenHTML());
      }
      si = pick.si; ui = pick.ui;
      S.settings.listenSi = si; S.settings.listenUi = ui; saveSettings();
    }
    if (S.listen && S.listen.si === si && S.listen.ui === ui) return Promise.resolve(renderListenHTML());
    return ensureSubject(si).then(function (pay) {
      if (token !== S.renderToken) return null;
      if (S.listen && S.listen.si === si && S.listen.ui === ui) return renderListenHTML();
      S.listen = buildListen(pay, si, ui);
      return renderListenHTML();
    });
  }

  // ───────────────────────────────────────────────────── 화면: 내 학습 · 설정
  function myQuestionsHTML() {
    var qs = S.questions || [];
    if (!qs.length) {
      return '<div class="card q-empty"><b>아직 남긴 질문이 없어요</b><span>문제 풀이 화면에서 <b>🦉 부엉이에게 질문·오류제보</b>를 누르면 문항 정보와 함께 질문을 남길 수 있어요.</span></div>';
    }
    var examName = (S.meta && S.meta.name) || '';
    return '<div class="qlist">' + qs.map(function (q) {
      var d = new Date(q.createdAt || Date.now());
      var when = (d.getMonth() + 1) + '.' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      var tc = q.type === '법령·오류 제보' ? 'coral' : q.type === '기타' ? 'plain' : 'navy';
      return '<div class="card qcard2" data-qid="' + esc(q.qid) + '">' +
        '<div class="q2-top"><span class="badge ' + tc + '">' + esc(q.type || '질문') + '</span>' +
          '<span class="badge gold">⏳ 답변 대기</span><span class="q2-when">' + when + (q.channel === 'blog' ? ' · 블로그' : '') + (q.visibility === 'public' ? ' · 🌐 공개 FAQ' : (q.visibility === 'private' ? ' · 🔒 비공개' : '')) + '</span>' +
          '<button type="button" class="delbtn" data-act="question-del" data-qid="' + esc(q.qid) + '" aria-label="질문 삭제" title="질문 삭제">🗑</button></div>' +
        '<div class="q2-ref">' + esc([q.exam || examName, q.subject, q.unit].filter(Boolean).join(' · ')) + ' · <span class="q2-id">' + esc(q.itemId || '') + '</span></div>' +
        '<div class="q2-text">' + esc(q.text || '') + '</div>' +
        (q.q ? '<div class="q2-item">Q. ' + esc(q.q) + '</div>' : '') +
        '<div class="q2-status">⏳ 부엉이 선생님 답변을 기다리는 중 — 질문은 이 기기에 저장됐어요. 나중에 서버·알림을 연결하면 답변을 받아볼 수 있어요.</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function planStatusHTML() {
    var expiredTxt = planExpired() ? ' · 이용 기간이 끝났어요(' + dateLabel(S.settings.planExpiresAt) + ')' : '';
    // C1: 이용 중(만료 전) 상태를 무료 분기보다 먼저 — 결제 직후에도 '무료 이용 기간'이 남던 모순 제거
    if (hasPlan()) {
      var pl = planOf(S.settings.plan);
      var extra = (S.settings.planExpiresAt ? ' · ' + dateLabel(S.settings.planExpiresAt) + '까지' : '') + (S.settings.planCanceled ? ' · 해지 예약' : '');
      return '<div class="plan-status" id="planStatus"><span class="ps-dot"></span><div><b>' + esc(pl ? pl.name : S.settings.plan) + ' 이용 중</b> <span>· 무제한 학습' + esc(extra) + '</span></div></div>';
    }
    if (!paywallEnabled()) {
      return '<div class="plan-status free" id="planStatus"><span class="ps-dot"></span><div><b>무료 이용 기간</b> <span>· 모든 문항 자유롭게 풀 수 있어요' + esc(expiredTxt) + '</span></div></div>';
    }
    return '<div class="plan-status free" id="planStatus"><span class="ps-dot"></span><div><b>매일 무료 ' + paywallLimit() + '문제</b> <span>· 오늘 ' + todayCount() + ' / ' + paywallLimit() + '문제 · 자정(00:00)에 다시 열려요' + esc(expiredTxt) + '</span></div></div>';
  }

  // 내 학습: 합격 준비도 게이지 (Pocket Prep식 Readiness) — 투명한 공식·과목별 막대·과락 위험 배지
  function readinessCardHTML() {
    var r = readinessInfo();
    var has = r.hasData;
    var formula = r.formula;
    var subsHtml = '';
    if (has) {
      subsHtml = '<div class="rd-subs" id="readinessSubs">' + r.subs.map(function (x) {
        var accTxt = x.accuracy == null ? '—' : Math.round(x.accuracy * 100) + '%';
        var covTxt = (x.coverage * 100).toFixed(x.practiced && x.coverage < 0.01 ? 2 : 1) + '%';
        var valTxt = x.answers === 0 ? '아직 안 푼 과목' : ('정답률 ' + accTxt + ' · 커버율 ' + covTxt);
        var tone = x.risk ? 'coral' : (x.readiness >= 60 ? 'emerald' : 'navy');
        return '<div class="rd-row' + (x.risk ? ' risk' : '') + '" data-si="' + x.si + '" data-risk="' + (x.risk ? '1' : '0') + '">' +
          '<div class="rd-row-top"><span class="rd-sub-name">' + esc(x.name) + ' <small>' + esc(x.round) + '</small></span>' +
            (x.risk ? '<span class="risk-badge" id="rdRisk' + x.si + '" title="' + esc(x.round + ' 절대평가 · 매 과목 40점 이상 — 최근 정답률 ' + accTxt + ' (40% 미만)') + '">⚠ 과락 위험</span>' : '') +
            '<span class="rd-sub-val">' + esc(valTxt) + '</span></div>' +
          '<div class="rd-bar"><div class="bar ' + tone + '"><i style="width:' + clamp(x.readiness, 0, 100) + '%"></i></div><span class="rd-sub-pct">' + x.readiness + '%</span></div>' +
        '</div>';
      }).join('') + '</div>';
    } else {
      subsHtml = '<p class="rd-hint" id="readinessHint">문제를 풀고 답하면 과목별 정답률과 커버율로 점수를 계산해요. 실제 기록으로만 계산하고, 지어낸 점수는 넣지 않아요.</p>';
    }
    var head;
    if (has) {
      var accP = r.accuracy == null ? '—' : Math.round(r.accuracy * 100) + '%';
      var covP = (r.coverage * 100).toFixed(r.coverage < 0.01 ? 2 : 1) + '%';
      head = '<div class="rd-score-row">' +
          '<div class="rd-num" id="readinessPct" aria-label="합격 준비도 ' + r.score + '퍼센트">' + r.score + '%</div>' +
          '<div class="rd-meta"><div class="rd-title">합격 준비도 <span class="rd-info" id="readinessInfo" title="' + esc(formula) + '">ⓘ</span></div>' +
          '<div class="rd-meta2">최근 정답률 ' + accP + ' · 커버율 ' + covP + ' · 푼 문항 ' + fmt(r.practiced) + ' / ' + fmt(r.total) + (r.riskCount ? ' · <b class="rd-risk-num">과락 위험 ' + r.riskCount + '과목</b>' : '') + '</div></div>' +
        '</div>' +
        '<div class="rd-gauge" role="img" aria-label="합격 준비도 ' + r.score + '%"><i style="width:' + clamp(r.score, 0, 100) + '%"></i></div>';
    } else {
      head = '<div class="rd-score-row"><div class="rd-num empty" id="readinessPct">풀기 시작하면 계산돼요</div>' +
        '<span class="rd-info" id="readinessInfo" title="' + esc(formula) + '">ⓘ</span></div>' +
        '<div class="rd-gauge"><i style="width:0%"></i></div>';
    }
    return '<section class="card readiness-card" id="readinessCard">' +
      head + subsHtml +
      '<p class="rd-formula" id="readinessFormula">빈출도와 최근 학습 기록을 종합한 참고 지표예요. 실제 시험 점수를 보장하지 않아요.' + (r.noFailCut ? ' · 이 시험은 과목 과락 없음(평균 ' + achPassLineFrom(achPcOf()) + '점 이상 합격)' : ' · 절대평가 회차 과목 정답률 40% 미만은 ⚠ 과락 위험') + '</p>' +
    '</section>';
  }

  // 내 학습: 복습 예정 요약 (오늘 N / 내일 N / 장기 기억 N)
  function reviewSummaryHTML() {
    var c = srsCounts();
    return '<section class="card rev-summary" id="myReviewSummary">' +
      '<div class="rev-head"><b>🔄 망각곡선 복습 예정</b>' +
        '<button type="button" class="section-link" id="myReviewLink" data-act="go" data-href="#/review">복습 하러 가기 ›</button></div>' +
      '<div class="rev-grid">' +
        '<div class="rev-tile today"><b id="revToday">' + c.today + '</b><span>오늘</span></div>' +
        '<div class="rev-tile"><b id="revTomorrow">' + c.tomorrow + '</b><span>내일</span></div>' +
        '<div class="rev-tile long"><b id="revLong">' + c.longTerm + '</b><span>장기 기억</span></div>' +
      '</div>' +
      '<p class="rev-note">오늘 = 복습 기한이 오늘까지인 문항 · 내일 = 내일 복습 예정 · 장기 기억 = 14일 이상 간격(정답 4회 연속 이상)</p>' +
    '</section>';
  }

  // U7: 결제 후 내 이용권 요약 카드 (플랜명·시작일·만료일/다음 결제일·해지 버튼)
  function passCardHTML() {
    if (!hasPlan()) return '';
    var pl = planOf(S.settings.plan);
    var exp = S.settings.planExpiresAt || '';
    var started = planStartedYMD();
    var isAuto = !!(pl && pl.autoRenew);
    var canceled = !!S.settings.planCanceled;
    var name = pl ? pl.name : S.settings.plan;
    return '<section class="card voucher-card" id="myPassCard">' +
      '<div class="v-head"><b>🎫 내 이용권</b><span class="badge ' + (canceled ? 'plain' : 'gold') + '" id="passStateBadge">' + (canceled ? '해지 예약' : '이용 중') + '</span></div>' +
      '<div class="v-row"><span>플랜</span><b id="passPlanName">' + esc(name) + '</b></div>' +
      (started ? '<div class="v-row"><span>시작일</span><b id="passStart">' + esc(dateLabel(started)) + '</b></div>' : '') +
      (exp ? '<div class="v-row"><span>' + (isAuto ? '다음 결제일' : '만료일') + '</span><b id="passExpires">' + esc(dateLabel(exp)) + '</b></div>' : '') +
      '<p class="v-note" id="passNote">' + (canceled ? '해지 예약됨 — ' + esc(dateLabel(exp)) + '까지 이용할 수 있고 다음 결제는 없어요.' : (isAuto ? '매월 같은 날짜에 자동 결제돼요. 다음 결제일 전날까지 해지할 수 있어요.' : '1회 결제 · 이용 기간 동안 추가 결제 없이 이용할 수 있어요.')) + '</p>' +
      '<div class="v-actions">' +
        '<button type="button" class="btn line grow" id="myPassPlansBtn" data-act="go" data-href="#/plans">플랜 보기</button>' +
        (canceled
          ? '<button type="button" class="btn soft grow" id="myPassResumeBtn" data-act="plan-resume">해지 예약 취소</button>'
          : '<button type="button" class="btn soft grow" id="myPassCancelBtn" data-act="plan-cancel-open">' + (isAuto ? '구독 해지(미리보기)' : '이용권 해지(미리보기)') + '</button>') +
      '</div>' +
    '</section>';
  }

  function viewMy() {
    var st = S.settings;
    var passed = passedCount(), learning = learningCount(), wc = wrongCount();
    var today = todayCount();
    var streak = streakDays();
    var tpct = st.goal ? Math.min(100, Math.round(today / st.goal * 100)) : 0;
    var fem = audioDisplay('female'), mal = audioDisplay('male');
    function segRate() {
      return rateOptions().map(function (r) {
        return '<button type="button" class="' + (Math.abs(st.rate - r) < 0.001 ? 'on' : '') + '" data-act="set-rate" data-v="' + r + '">' + Number(r).toFixed(1) + 'x</button>';
      }).join('');
    }
    function segGoal() {
      return goalOptions().map(function (n) {
        return '<button type="button" class="' + (st.goal === n ? 'on' : '') + '" data-act="set-goal" data-v="' + n + '">' + n + '</button>';
      }).join('');
    }
    ensureEssenceReady();
    ensureAchReady().then(refreshAchDom);
    S.achRenderSig = achSigOf(achInfo());
    return '<div class="screen narrow">' +
      topbar({ title: '내 학습', sub: '통계와 학습 설정' }) +
      myAchCardHTML() +
      readinessCardHTML() +
      reviewSummaryHTML() +
      accountCardHTML() +
      passCardHTML() +
      '<div class="my-stats">' +
        '<div class="mystat pass"><b>' + fmt(passed) + '</b><span>' + passStreakGoal() + '번 맞혀 패스</span></div>' +
        '<div class="mystat study"><b>' + fmt(learning) + '</b><span>학습 중</span></div>' +
        '<div class="mystat wrong"><b>' + fmt(wc) + '</b><span>오답노트</span></div>' +
        '<div class="mystat total"><b>' + fmt(visibleTotal()) + '</b><span>전체 문항</span></div>' +
      '</div>' +
      '<div class="today-line"><span class="tl-text">오늘 ' + today + ' / ' + st.goal + '문제 · 🔥 ' + streak + '일 연속</span><div class="bar"><i style="width:' + tpct + '%"></i></div></div>' +
      '<section class="section" id="myQuestions">' +
        '<div class="section-head"><h2 class="section-title">내가 남긴 질문 <small>' + (S.questions.length ? S.questions.length + '개 · 답변 대기 ' + S.questions.filter(function (q) { return q.status === 'waiting'; }).length + '개' : '0개') + '</small></h2>' +
          '<button type="button" class="section-link" data-act="go" data-href="#/guide">질문 방법 ›</button></div>' +
        myQuestionsHTML() +
      '</section>' +
      '<section class="card set-card">' +
        '<div class="set-row"><div class="set-label"><b>기본 아나운서 목소리</b><span>' + esc(fem.label) + ' · ' + esc(mal.label) + '</span></div>' +
          '<div class="set-control"><div class="seg"><button type="button" class="' + (st.gender === 'female' ? 'on' : '') + '" data-act="set-gender" data-v="female">' + esc(fem.name) + '</button><button type="button" class="' + (st.gender === 'male' ? 'on' : '') + '" data-act="set-gender" data-v="male">' + esc(mal.name) + '</button></div></div></div>' +
        '<div class="set-row"><div class="set-label"><b>기본 배속</b><span>문제·해설 음성에 바로 적용돼요</span></div>' +
          '<div class="set-control"><div class="seg">' + segRate() + '</div></div></div>' +
        '<div class="set-row"><div class="set-label"><b>하루 목표 문항 수</b><span>홈의 오늘 목표 링에 반영돼요</span></div>' +
          '<div class="set-control"><div class="seg">' + segGoal() + '</div></div></div>' +
        '<div class="set-row"><div class="set-label"><b>음성 답하기</b><span>강의모드에서 “참 / 거짓”으로 답해요</span></div>' +
          '<div class="set-control"><button type="button" class="toggle ' + (st.voice ? 'on' : '') + '" data-act="toggle-voice" role="switch" aria-checked="' + (st.voice ? 'true' : 'false') + '" aria-label="음성 답하기"></button></div></div>' +
        '<div class="set-row" style="padding:0"><button type="button" class="set-link" data-act="go" data-href="#/guide">학습 안내 · 법령 기준 <span class="set-chev" aria-hidden="true">›</span></button></div>' +
      '</section>' +
      '<section class="section" id="myPlan">' +
        '<div class="section-head"><h2 class="section-title">플랜</h2>' +
          '<button type="button" class="section-link" data-act="go" data-href="#/plans">플랜 보기 ›</button></div>' +
        planStatusHTML() +
      '</section>' +
      '<button type="button" class="danger-btn" id="resetBtn" data-act="open-reset">학습 기록 초기화</button>' +
      '<section class="section" id="myHelp">' +
        '<div class="section-head"><h2 class="section-title">도움 & 의견</h2></div>' +
        '<div class="help-row">' +
          '<button type="button" class="help-btn" id="myAskBtn" data-act="open-ask-general"><span class="help-ico">🦉</span><span class="help-body"><b>부엉이에게 질문하기</b><span>질문·오류 제보</span></span></button>' +
          '<button type="button" class="help-btn" id="myFeedbackBtn" data-act="go" data-href="#/feedback"><span class="help-ico">⭐</span><span class="help-body"><b>앱 평가하기</b><span>별점·의견 남기기</span></span></button>' +
        '</div>' +
        '<div class="legal-links" id="myLegalLinks">' +
          '<button type="button" class="legal-link" data-act="go" data-href="#/legal/terms">이용약관</button>' +
          '<button type="button" class="legal-link" data-act="go" data-href="#/legal/privacy">개인정보처리방침</button>' +
          '<button type="button" class="legal-link" data-act="go" data-href="#/legal/refund">환불·청약철회</button>' +
          '<button type="button" class="legal-link" data-act="go" data-href="#/legal/business">사업자 정보 · 출처</button>' +
          (isMember() ? '<button type="button" class="legal-link danger" data-act="open-withdraw">회원 탈퇴</button>' : '') +
        '</div>' +
        '<div class="gate-link-row"><button type="button" class="gate-link" id="myWelcomeLink" data-act="go" data-href="#/welcome">🏠 대문·앱 소개 다시 보기</button></div>' +
      '</section>' +
      '<p class="fineprint">' + esc(S.meta.name) + ' · ' + S.meta.subjects.length + '과목 ' + fmt(visibleTotal()) + '문항 중 아나운서 음성 ' + fmt(S.meta.withAudio) + '문항 · 법령 기준일은 확인된 문항만 표시돼요.</p>' +
    '</div>';
  }

  function accountCardHTML() {
    if (isMember()) {
      var a = S.auth;
      var pv = a.provider === 'demo' ? '데모 체험 계정' : a.provider === 'email' ? '이메일 계정' : '간편 로그인';
      return '<div class="acct-card member" id="myAccount">' +
        '<div class="acct-avatar">🦉</div>' +
        '<div class="acct-info"><b>' + esc(a.email || '회원') + '</b><span>로그인됨 · ' + pv + '</span></div>' +
        '<div class="acct-actions">' +
          '<button type="button" class="btn sm line" id="logoutBtn" data-act="auth-logout">로그아웃</button>' +
          '<button type="button" class="btn sm coral" id="withdrawBtn" data-act="open-withdraw">회원 탈퇴</button>' +
        '</div>' +
      '</div>';
    }
    return '<div class="acct-card guest" id="myAccount">' +
      '<div class="acct-avatar">🙂</div>' +
      '<div class="acct-info"><b>비회원으로 학습 중이에요</b><span>로그인하면 계정에 이용권을 보관할 수 있어요</span></div>' +
      '<button type="button" class="btn sm navy acct-login" id="myLoginBtn" data-act="go" data-href="#/auth">로그인 · 회원가입</button>' +
    '</div>';
  }

  function viewPlans() {
    var pw = paywallCfg();
    var plans = pw.plans || [];
    var curId = hasPlan() ? S.settings.plan : '';
    var curPl = curId ? planOf(curId) : null;
    var canceled = !!S.settings.planCanceled;
    var exp = S.settings.planExpiresAt ? dateLabel(S.settings.planExpiresAt) : '';
    var rows = plans.map(function (p, i) {
      var current = curId === p.id;
      var rec = p.badge === '추천' && !current;
      return '<div class="card plan-card' + (current ? ' current' : rec ? ' recommended' : '') + '" data-plan="' + esc(p.id) + '">' +
        '<div class="plan-top"><span class="plan-name">' + esc(p.name) + '</span>' +
        (p.badge ? '<span class="plan-badge">' + esc(p.badge) + '</span>' : '') +
        '<span class="plan-price">' + esc(p.price) + '<small>' + esc(p.period) + '</small></span></div>' +
        '<div class="plan-note">' + esc(p.note) + '</div>' +
        '<button type="button" class="btn ' + (current ? 'soft' : rec ? 'gold' : 'navy') + ' plan-btn" data-act="plan-pick" data-v="' + esc(p.id) + '"' + (current ? ' disabled' : '') + '>' + (current ? '이용 중' : (curId ? '이 플랜으로 변경' : '이 플랜 선택')) + '</button>' +
      '</div>';
    }).join('');
    var statusLine;
    if (curId) {
      var isAuto = !!(curPl && curPl.autoRenew);
      statusLine = '<div class="plan-status" id="plansStatus"><span class="ps-dot"></span><div><b>' + esc(curPl ? curPl.name : curId) + ' 이용 중</b> <span>· 무제한 학습' +
        (exp ? ' · ' + (isAuto ? '다음 결제일 ' : '만료일 ') + esc(exp) : '') + (canceled ? ' · 해지 예약' : '') + '</span></div></div>' +
        '<div class="plan-current-actions">' +
          (canceled
            ? '<span class="badge plain">해지 예약됨 · ' + esc(exp) + '까지 이용</span>' + '<button type="button" class="btn line sm" id="plansResumeBtn" data-act="plan-resume">해지 예약 취소</button>'
            : '<button type="button" class="btn line sm" id="plansCancelBtn" data-act="plan-cancel-open">' + (isAuto ? '구독 해지(미리보기)' : '이용권 해지(미리보기)') + '</button>') +
        '</div>' +
        '<p class="fineprint" id="plansStoreNote">실제 출시 후에는 Google Play/App Store 구독 관리에서도 해지할 수 있어요. 지금은 미리보기라 결제·환불이 일어나지 않아요.</p>';
    } else if (!paywallEnabled()) {
      var ex2 = planExpired() ? ' · 이전 이용 기간이 ' + dateLabel(S.settings.planExpiresAt) + '에 끝났어요' : '';
      statusLine = '<div class="plan-status free" id="plansStatus"><span class="ps-dot"></span><div><b>출시 전 무료 이용 기간</b> <span>· 모든 문항을 자유롭게 풀 수 있어요' + esc(ex2) + '</span></div></div>';
    } else {
      var ex3 = planExpired() ? ' · 이전 이용 기간이 ' + dateLabel(S.settings.planExpiresAt) + '에 끝났어요' : '';
      statusLine = '<div class="plan-status free" id="plansStatus"><span class="ps-dot"></span><div><b>매일 무료 ' + paywallLimit() + '문제</b> <span>· 오늘 ' + todayCount() + ' / ' + paywallLimit() + ' · 자정(00:00)에 다시 열려요' + esc(ex3) + '</span></div></div>';
    }
    var planNote = demoMode()
      ? ('🧪 신규 고객 체험 모드 — 실제 출시와 같은 유료화가 켜져 있어요. 매일 무료 ' + paywallLimit() + '문제를 다 풀면 플랜을 골라 ' + fmt(S.meta.total) + '문항을 마음껏 풀 수 있어요. 모의 결제는 실제 결제·청구가 일어나지 않아요.')
      : ((pw.note || '') + (pw.pricingStatus ? ' 가격·할인은 ' + esc(pw.pricingStatus) + '이에요.' : ''));
    return '<div class="screen narrow">' +
      topbar({ title: '플랜 안내', sub: esc(pw.headline || (S.meta.name + ' 학습 플랜')) }) +
      statusLine +
      '<div class="plan-list">' + rows + '</div>' +
      '<p class="fineprint">' + esc(planNote) + '</p>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 맛보기 체험 (매일 무료 5문제 · 날짜별 시드)
  function viewTrialEmpty() {
    return '<div class="screen narrow study-screen">' +
      topbar({ title: '맛보기 체험', sub: '체험 문항 준비 중' }) +
      '<section class="card data-empty" id="trialEmpty">' +
        '<div class="de-ico">🦉</div>' +
        '<h2>맛보기 체험 문항을 준비 중이에요</h2>' +
        '<p>' + esc((S.meta && S.meta.dataNote) || '문항 데이터를 연결하면 맛보기 체험이 열려요.') + '</p>' +
        '<div class="de-actions"><button type="button" class="btn navy" data-act="go" data-href="#/">홈으로</button></div>' +
      '</section>' +
    '</div>';
  }

  function viewTrialFinish(s) {
    var attempted = s.stats.correct + s.stats.wrong;
    var rate = attempted ? Math.round(s.stats.correct / attempted * 100) : 0;
    var items = s.trialItems || [];
    var qtLabel = function (qt) { return qt === 'ox' ? 'O/X' : qt === 'calc' ? '계산' : '단답'; };
    var rows = items.map(function (it, i) {
      return '<li class="tf-item"><span class="tf-no">' + (i + 1) + '</span><span class="tf-body"><b>' + esc(it.subject) + ' · ' + esc(it.unit) + '</b><span>' + esc(qtLabel(it.qt)) + '</span></span></li>';
    }).join('');
    return '<div class="screen narrow study-screen">' +
      topbar({ title: '맛보기 체험', sub: '오늘의 무료 5문제 완료' }) +
      '<section class="card finish trial-finish" id="trialFinish">' +
        '<div class="finish-badge">🎉</div>' +
        '<h2>맛보기 체험 완료!</h2>' +
        '<p>' + esc(S.meta.name) + ' 핵심 ' + fmt(attempted) + '문제를 풀었어요</p>' +
        '<div class="finish-stats">' +
          '<div class="stat-tile emerald"><b>' + fmt(s.stats.correct) + '</b><span>정답</span></div>' +
          '<div class="stat-tile coral"><b>' + fmt(s.stats.wrong) + '</b><span>오답</span></div>' +
          '<div class="stat-tile"><b>' + rate + '%</b><span>정답률</span></div>' +
        '</div>' +
        (rows ? '<ul class="tf-list">' + rows + '</ul>' : '') +
        '<div class="trial-lock-note" id="trialLockNote">오늘의 무료 5문제를 완료했어요! 내일 자정에 새 5문제가 열립니다.</div>' +
        '<div class="finish-actions">' +
          '<button type="button" class="btn gold wide" id="trialPlansBtn" data-act="go" data-href="#/plans">전체 문항 시작하기 · 플랜 보기 →</button>' +
          '<button type="button" class="btn line wide" id="trialMoreBtn" data-act="go" data-href="#/">계속 둘러보기</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  function viewTrialLocked() {
    var t = trialState();
    var n = (t.ids || []).length || 5;
    var sc = Math.max(0, Math.min(n, Number(t.score) || 0));
    var rate = n ? Math.round(sc / n * 100) : 0;
    return '<div class="screen narrow study-screen">' +
      topbar({ title: '맛보기 체험', sub: '오늘 맛보기 완료' }) +
      '<section class="card finish trial-finish" id="trialLocked">' +
        '<div class="finish-badge">✅</div>' +
        '<h2>오늘 맛보기 완료!</h2>' +
        '<p>' + esc(S.meta.name) + ' · 오늘의 무료 맛보기 ' + n + '문제</p>' +
        '<div class="finish-stats">' +
          '<div class="stat-tile emerald"><b>' + fmt(sc) + '</b><span>정답</span></div>' +
          '<div class="stat-tile coral"><b>' + fmt(n - sc) + '</b><span>오답</span></div>' +
          '<div class="stat-tile"><b>' + rate + '%</b><span>정답률</span></div>' +
        '</div>' +
        '<div class="trial-lock-note" id="trialLockNote">오늘의 무료 5문제를 완료했어요! 내일 자정에 새 5문제가 열립니다.</div>' +
        '<div class="finish-actions">' +
          '<button type="button" class="btn gold wide" id="trialPlansBtn" data-act="go" data-href="#/plans">전체 문항 시작하기 · 플랜 보기 →</button>' +
          '<button type="button" class="btn line wide" id="trialMoreBtn" data-act="go" data-href="#/">계속 둘러보기</button>' +
        '</div>' +
      '</section>' +
    '</div>';
  }

  function viewTrialRoute(token) {
    var s = S.session;
    if (s && s.mode === 'trial') {
      if (s.finished) return Promise.resolve(s.trialItems && s.trialItems.length ? viewTrialFinish(s) : viewTrialEmpty());
      if (s.queue.length) return Promise.resolve(viewStudy(s));
    }
    if (trialDoneToday()) return Promise.resolve(viewTrialLocked());
    return prepareStudy(S.route, token).then(function (x) { return x ? viewStudy(x) : null; });
  }

  // 🧭 약점 10문제 바로 잡기 라우트(#/study/weak10) — 10문제를 다 풀면 완료 화면을 보여 주고, 다시 들어오면 지금 오답으로 새로 만든다
  function viewWeak10Route(token) {
    var s = S.session;
    if (s && s.mode === 'weak10') {
      if (s.finished) return Promise.resolve(viewFinish(s));
      if (s.queue.length) return Promise.resolve(viewStudy(s));
      if (s.total === 0 && s.wrongEmpty) return Promise.resolve(viewWrongEmpty(s));
    }
    return prepareStudy(S.route, token).then(function (x) {
      if (!x) return null;
      if (x.mode === 'weak10' && x.total === 0 && x.wrongEmpty) return viewWrongEmpty(x);
      return viewStudy(x);
    });
  }

  // 망각곡선 복습 라우트(#/review) — 복습 큐 세션을 유지하고, 다 풀면 복습 완료 화면을 보여 준다
  function viewReviewRoute(token) {
    var s = S.session;
    if (s && s.mode === 'review') {
      if (s.finished) return Promise.resolve(viewFinish(s));
      if (s.queue.length) return Promise.resolve(viewStudy(s));
      if (s.total === 0) return Promise.resolve(s.reviewTypeEmpty ? viewReviewTypeEmpty() : viewReviewEmpty());
    }
    return prepareStudy(S.route, token).then(function (x) {
      if (!x) return null;
      if (x.mode === 'review' && x.total === 0) return x.reviewTypeEmpty ? viewReviewTypeEmpty() : viewReviewEmpty();
      return viewStudy(x);
    });
  }

  // ───────────────────────────────────────────────────── 화면: 로그인 / 회원가입 (#/auth)
  function resetAuthUi() {
    S.authUi = { tab: 'login', agreeTerms: false, marketing: false, email: '', pw: '', err: '', errField: '', focusId: null };
  }
  function viewAuth() {
    var u = S.authUi;
    var mem = isMember();
    var top = topbar({ title: '로그인 · 회원가입', sub: '계정에 학습과 이용권을 보관해요' });
    // U5: 로그인 중이면 가입/로그인 폼을 숨기고 계정 카드만 보여 준다
    if (mem) {
      return '<div class="screen narrow">' + top +
        '<div class="card acct-card member" id="authSigned">' +
          '<div class="acct-avatar">🦉</div><div class="acct-info"><b>' + esc(S.auth.email || '회원') + '</b><span>이미 로그인돼 있어요 · 아래 버튼으로 로그아웃할 수 있어요</span></div>' +
          '<button type="button" class="btn sm line" id="authLogoutBtn" data-act="auth-logout">로그아웃</button></div>' +
        '<div class="cta-row"><button type="button" class="btn navy wide" data-act="go" data-href="#/my">내 학습으로 가기</button></div>' +
        '<p class="fineprint">다른 계정으로 로그인하려면 먼저 로그아웃해 주세요. 로그인 상태는 이 기기에만 저장돼요.</p>' +
      '</div>';
    }
    var tab = u.tab === 'signup' ? 'signup' : 'login';
    var tabs = '<div class="seg auth-tabs" role="tablist">' +
      '<button type="button" class="' + (tab === 'login' ? 'on' : '') + '" data-act="auth-tab" data-v="login" role="tab" aria-selected="' + (tab === 'login' ? 'true' : 'false') + '">로그인</button>' +
      '<button type="button" class="' + (tab === 'signup' ? 'on' : '') + '" data-act="auth-tab" data-v="signup" role="tab" aria-selected="' + (tab === 'signup' ? 'true' : 'false') + '">회원가입</button>' +
      '</div>';
    var errField = u.errField || '';
    var errHtml = u.err ? '<div class="af-err" id="authErr" role="alert" aria-live="assertive">' + esc(u.err) + '</div>' : '';
    var desc = errHtml ? ' aria-describedby="authErr"' : '';
    var emailInput = '<label class="af-label" for="authEmail">이메일</label>' +
      '<input id="authEmail" class="af-input" type="email" inputmode="email" autocomplete="email" placeholder="example@email.com" data-allow-select value="' + esc(u.email || '') + '"' + (errField === 'email' ? ' aria-invalid="true"' : '') + desc + ' required>';
    var pwInput = '<label class="af-label" for="authPw">비밀번호</label>' +
      '<input id="authPw" class="af-input" type="password" autocomplete="' + (tab === 'login' ? 'current-password' : 'new-password') + '" placeholder="비밀번호(4자 이상)" data-allow-select value="' + esc(u.pw || '') + '"' + (errField === 'pw' ? ' aria-invalid="true"' : '') + desc + ' required>';
    var demoNote = '<p class="auth-note">지금은 체험용 데모예요 — 실제 서버 인증은 출시 때 연결돼요. 입력한 이메일·비밀번호는 서버로 보내지 않고 이 기기에 로그인 상태만 저장해요.</p>';
    var form;
    if (tab === 'login') {
      form = '<div class="auth-card card">' + emailInput + pwInput + errHtml +
        '<button type="button" class="btn navy wide" id="authLoginBtn" data-act="auth-login">로그인</button>' + demoNote +
      '</div>';
    } else {
      var agree = !!u.agreeTerms;
      form = '<div class="auth-card card">' + emailInput + pwInput +
        '<div class="agree-box">' +
          '<label class="agree-row" for="authAgreeTerms"><input type="checkbox" id="authAgreeTerms" data-chk="agreeTerms"' + (agree ? ' checked' : '') + (errField === 'terms' ? ' aria-invalid="true"' : '') + '><span><b>[필수]</b> 이용약관 및 개인정보처리방침에 동의합니다</span></label>' +
          '<div class="agree-links"><button type="button" class="linkbtn" data-act="go" data-href="#/legal/terms">이용약관 보기</button><button type="button" class="linkbtn" data-act="go" data-href="#/legal/privacy">개인정보처리방침 보기</button></div>' +
          '<label class="agree-row" for="authAgreeMarketing"><input type="checkbox" id="authAgreeMarketing" data-chk="marketing"' + (u.marketing ? ' checked' : '') + '><span><b>[선택]</b> 이벤트·혜택 등 마케팅 정보 수신에 동의합니다</span></label>' +
        '</div>' +
        errHtml +
        '<button type="button" class="btn navy wide" id="authSignupBtn" data-act="auth-signup">회원가입</button>' + demoNote +
      '</div>';
    }
    var social = '<div class="card social-box">' +
      '<div class="social-title">간편 로그인</div>' +
      '<div class="social-row">' +
        '<button type="button" class="social-btn kakao" id="socialKakao" data-act="auth-social" data-v="kakao">카카오로 시작하기</button>' +
        '<button type="button" class="social-btn naver" id="socialNaver" data-act="auth-social" data-v="naver">네이버로 시작하기</button>' +
        '<button type="button" class="social-btn google" id="socialGoogle" data-act="auth-social" data-v="google">구글로 시작하기</button>' +
        '<button type="button" class="social-btn apple" id="socialApple" data-act="auth-social" data-v="apple">애플로 시작하기</button>' +
      '</div>' +
      '<button type="button" class="btn soft wide" id="authDemoBtn" data-act="auth-demo">데모 체험 로그인</button>' +
      '<p class="auth-note">카카오·네이버·구글·애플 간편 로그인은 출시 시 실제 계정 연동 예정이에요. 지금은 데모 체험 로그인으로 미리 볼 수 있어요.</p>' +
    '</div>';
    return '<div class="screen narrow">' + top +
      tabs + form + social +
      '<div class="cta-row"><button type="button" class="btn line wide" id="authGuestBtn" data-act="auth-guest">비회원으로 계속 학습하기</button></div>' +
      '<p class="fineprint">회원가입은 선택이에요. 비회원으로도 매일 무료 5문제를 똑같이 풀 수 있어요. <button type="button" class="linkbtn" data-act="go" data-href="#/legal/terms">이용약관</button> · <button type="button" class="linkbtn" data-act="go" data-href="#/legal/privacy">개인정보처리방침</button></p>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 결제 확인 (#/checkout)
  function checkoutState(planId) {
    var pl = planOf(planId);
    if (!pl) return null;
    if (!S.checkout || S.checkout.planId !== planId) {
      S.checkout = { planId: planId, method: 'store', agreeWithdraw: false, agreeOrder: false, agreeChange: false };
    }
    return S.checkout;
  }

  function nextMonthLabel() {
    try {
      return dateLabel(planExpiryFor('monthly'));
    } catch (e) { return '결제일로부터 1개월 뒤'; }
  }

  function viewCheckout(planId) {
    var plans = paywallCfg().plans || [];
    if (!planId && plans.length) planId = plans[0].id;
    var pl = planOf(planId);
    if (!pl) {
      return '<div class="screen narrow">' + topbar({ title: '결제 확인', sub: '플랜을 찾을 수 없어요' }) +
        '<section class="card data-empty"><div class="de-ico">🦉</div><h2>선택한 플랜을 찾을 수 없어요</h2><p>플랜 화면에서 다시 골라 주세요.</p>' +
        '<div class="de-actions"><button type="button" class="btn navy" data-act="go" data-href="#/plans">플랜 보기</button></div></section></div>';
    }
    var ck = checkoutState(pl.id);
    var pw = paywallCfg();
    var isAuto = !!pl.autoRenew;
    var curId = hasPlan() ? S.settings.plan : '';
    var curPl = curId ? planOf(curId) : null;
    var curName = curPl ? curPl.name : curId;
    var curExp = S.settings.planExpiresAt ? dateLabel(S.settings.planExpiresAt) : '';
    var samePlan = !!curId && curId === pl.id;
    var changing = !!curId && curId !== pl.id;
    var methods = [
      { id: 'store', title: '스토어 인앱결제', sub: 'Google Play · App Store · 출시 예정' },
      { id: 'card', title: '카드 · 간편결제(PG)', sub: 'PG 연동 예정' },
    ];
    var methodHtml = methods.map(function (m) {
      var on = ck.method === m.id;
      return '<button type="button" class="pm-opt' + (on ? ' on' : '') + '" id="pm_' + m.id + '" data-act="pay-method" data-v="' + m.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="pm-radio" aria-hidden="true"></span><span class="pm-body"><b>' + esc(m.title) + '</b><small>' + esc(m.sub) + '</small></span>' +
        (on ? '<span class="pm-on">선택</span>' : '') + '</button>';
    }).join('');
    var renewalHtml;
    if (isAuto) {
      renewalHtml = '<div class="renew-box" id="renewBox">' +
        '<b>🔁 자동갱신 상품이에요</b>' +
        '<p>다음 결제일: <b>' + esc(nextMonthLabel()) + '</b> (' + esc(pl.price) + ', 부가세 포함)에 같은 금액이 자동 결제돼요.</p>' +
        '<p>' + esc(pl.renewalNote || '해지 방법: Google Play/App Store 구독 관리 또는 앱 내 [설정 → 결제 · 이용권]에서 다음 결제일 전날까지 해지할 수 있어요. 해지하면 이미 결제한 기간이 끝날 때까지 이용할 수 있어요.') + '</p>' +
      '</div>';
    } else {
      renewalHtml = '<div class="renew-box off" id="renewBox"><b>1회 결제 · 자동갱신 아님</b><p>한 번 결제하면 이용 기간 동안 추가 결제 없이 이용할 수 있어요.</p></div>';
    }
    var discRows = '';
    if (pl.listPrice && pl.listPrice !== pl.price) {
      discRows += '<div class="order-row"><span>정가</span><b class="strike">' + esc(pl.listPrice) + '</b></div>';
      if (pl.discount) discRows += '<div class="order-row"><span>할인</span><b class="disc">' + esc(pl.discount) + '</b></div>';
    } else if (pl.discount && String(pl.discount).indexOf('할인 없음') !== 0) {
      discRows += '<div class="order-row"><span>가격 안내</span><b class="disc">' + esc(pl.discount) + '</b></div>';
    }
    var changeHtml = '';
    if (samePlan) {
      changeHtml += '<div class="warn-box" id="planChangeWarn"><b>이미 이 플랜을 이용 중이에요</b><span>' + esc(curName) + (curExp ? ' · ' + esc(curExp) + '까지' : '') + '. 다른 플랜은 [플랜 보기]에서 골라 주세요.</span></div>';
    } else if (changing) {
      changeHtml += '<div class="warn-box" id="planChangeWarn"><b>플랜 변경 확인이 필요해요</b><span>지금 <b>' + esc(curName) + '</b>' + (curExp ? '(' + esc(curExp) + '까지)' : '') + ' 이용 중이에요. 이 플랜으로 바꾸면 남은 기간은 새 플랜의 이용 기간으로 대체돼요.</span></div>';
    }
    var agreeChangeHtml = changing
      ? '<label class="agree-row" for="chkChange"><input type="checkbox" id="chkChange" data-chk="agreeChange"' + (ck.agreeChange ? ' checked' : '') + '><span><b>[필수]</b> 이용 중인 플랜이 새 플랜으로 변경되는 점을 확인했어요</span></label>'
      : '';
    var payDisabled = !(ck.agreeWithdraw && ck.agreeOrder) || samePlan || (changing && !ck.agreeChange);
    var acctLine = isMember()
      ? '<div class="ck-acct member" id="checkoutAcct"><span>🦉 <b>' + esc(S.auth.email || '회원') + '</b> 계정으로 결제합니다</span></div>'
      : '<div class="ck-acct guest" id="checkoutAcct"><span>비회원으로 결제합니다 — 로그인·회원가입하면 이용권을 계정에 보관할 수 있어요</span><button type="button" class="linkbtn" id="checkoutAuthLink" data-act="go" data-href="#/auth">로그인 · 회원가입</button></div>';
    return '<div class="screen narrow">' +
      topbar({ title: '결제 확인', sub: '결제 전 주문 내용을 확인해 주세요' }) +
      '<div class="preview-banner" id="previewBanner"><b>' + (demoMode() ? '🧪 모의 결제 · 체험 모드' : '🔒 안전 미리보기') + '</b><span>' + (demoMode()
        ? '실제 결제는 일어나지 않아요. 결제 버튼을 누르면 이 기기에서 바로 ' + fmt(S.meta.total) + '문항 잠금이 풀려요.'
        : '지금은 실제 결제가 일어나지 않아요. 결제 버튼을 누르면 이 기기에서 테스트용으로 이용권만 해제돼요.') + '</span></div>' +
      acctLine + changeHtml +
      '<section class="card order-card" id="orderCard">' +
        '<div class="order-head"><span class="badge navy">' + esc(S.meta.name) + '</span><span class="order-plan">' + esc(pl.name) + '</span></div>' +
        '<div class="order-row"><span>상품명</span><b>' + esc(S.meta.name) + ' ' + esc(pl.name) + '</b></div>' +
        '<div class="order-row"><span>이용 기간</span><b>' + esc(pl.duration || pl.period || '') + '</b></div>' +
        discRows +
        '<div class="order-row total"><span>총 결제 금액 <small>(부가세 포함)</small></span><b id="orderTotal">' + esc(pl.price) + '</b></div>' +
        '<p class="order-sub">' + esc(pl.note || '') + '</p>' +
      '</section>' +
      renewalHtml +
      '<section class="card pay-card">' +
        '<div class="pay-title">결제 수단</div>' +
        '<div class="pm-list" role="group" aria-label="결제 수단">' + methodHtml + '</div>' +
        '<p class="auth-note">실제 결제는 출시 후 스토어 인앱결제 또는 PG 연동으로 활성화돼요 — 지금은 결제 수단 선택만 미리 볼 수 있어요.</p>' +
      '</section>' +
      '<section class="card agree-card" id="agreeCard">' +
        '<div class="pay-title">결제 전 확인 · 동의</div>' +
        agreeChangeHtml +
        '<label class="agree-row" for="chkWithdraw"><input type="checkbox" id="chkWithdraw" data-chk="agreeWithdraw"' + (ck.agreeWithdraw ? ' checked' : '') + '><span><b>[필수]</b> 디지털 콘텐츠 제공 개시(열람·음성 재생) 시 청약철회(환불)가 제한될 수 있음을 확인함 <small>「전자상거래 등에서의 소비자보호에 관한 법률」 제17조 제2항 제5호</small></span></label>' +
        '<label class="agree-row" for="chkOrder"><input type="checkbox" id="chkOrder" data-chk="agreeOrder"' + (ck.agreeOrder ? ' checked' : '') + '><span><b>[필수]</b> 주문 내용·결제 조건·이용약관·환불 정책을 확인하고 결제에 동의함</span></label>' +
        '<div class="agree-links"><button type="button" class="linkbtn" data-act="go" data-href="#/legal/terms">이용약관</button><button type="button" class="linkbtn" data-act="go" data-href="#/legal/refund">환불·청약철회 정책</button><button type="button" class="linkbtn" data-act="go" data-href="#/legal/business">사업자 정보</button></div>' +
      '</section>' +
      '<div class="cta-row">' +
        '<button type="button" class="btn gold wide" id="payBtn" data-act="pay-confirm"' + (payDisabled ? ' disabled' : '') + '>' + (demoMode() ? '모의 결제' : '결제하기(미리보기)') + ' · ' + esc(pl.price) + '</button>' +
      '</div>' +
      '<p class="fineprint">' + (demoMode()
        ? '모의 결제는 체험용이라 실제 결제·청구가 일어나지 않아요. 결제를 완료하면 모든 과목·문항의 잠금이 즉시 풀리고 #/my · #/settings에 이용권과 해지 버튼이 나타나요.'
        : '결제 버튼은 테스트용 해제(미리보기)로 동작해요 — 실제 결제·청구는 일어나지 않아요.' + (pw.pricingStatus ? ' 가격·할인은 ' + esc(pw.pricingStatus) + '이에요.' : '')) + '</p>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 법적 고지 (#/legal)
  var LEGAL_TABS = [
    { id: 'terms', label: '이용약관' },
    { id: 'privacy', label: '개인정보처리방침' },
    { id: 'refund', label: '환불·청약철회' },
    { id: 'business', label: '사업자 정보 · 출처' }
  ];

  function legalFacts() {
    var L = legalCfg();
    return {
      operator: lv(L.operatorName), ceo: lv(L.ceoName), biz: lv(L.businessRegNo), mail: lv(L.mailOrderRegNo),
      addr: lv(L.address), email: lv(L.supportEmail), phone: lv(L.supportPhone), officer: lv(L.privacyOfficer),
      eff: lv(L.effectiveDate), org: lv(L.sourceOrg), notice: lv(L.sourceNotice)
    };
  }

  function legalContactHtml(L) {
    return '<div class="legal-contact">' +
      '<div><span>상호</span><b>' + esc(L.operator) + '</b></div>' +
      '<div><span>대표자</span><b>' + esc(L.ceo) + '</b></div>' +
      '<div><span>사업자등록번호</span><b>' + esc(L.biz) + '</b></div>' +
      '<div><span>통신판매업 신고번호</span><b>' + esc(L.mail) + '</b></div>' +
      '<div><span>사업장 주소</span><b>' + esc(L.addr) + '</b></div>' +
      '<div><span>고객센터 이메일</span><b>' + esc(L.email) + '</b></div>' +
      '<div><span>고객센터 전화</span><b>' + esc(L.phone) + '</b></div>' +
      '<div><span>개인정보보호책임자</span><b>' + esc(L.officer) + '</b></div>' +
    '</div>';
  }

  function legalTermsHtml(L, name) {
    return '<section class="card legal-card" id="legalTerms">' +
      '<h2>이용약관</h2><p class="legal-lead">시행일: ' + esc(L.eff) + ' · 버전 1.0</p>' +
      '<h3>제1조 (목적)</h3><p>이 약관은 ' + esc(L.operator) + '(이하 "운영자")이 제공하는 모바일 애플리케이션 ' + name + '(이하 "서비스")의 이용과 관련하여 운영자와 이용자 간의 권리·의무 및 책임 사항을 정하는 것을 목적으로 합니다.</p>' +
      '<h3>제2조 (정의)</h3><ul>' +
        '<li>"서비스"란 운영자가 제공하는 ' + name + ' 문제, 3단 해설, 아나운서 음성 해설, 계산·단답 문제 풀이, 오답노트, 학습 진도 관리 등의 기능을 제공하는 앱 및 관련 웹 서비스를 말합니다.</li>' +
        '<li>"이용자"란 이 약관에 따라 서비스를 이용하는 사람을 말합니다. 회원가입 없이 비회원으로도 학습할 수 있습니다.</li>' +
        '<li>"이용권"이란 운영자가 유료로 제공하는 학습 상품을 말하며, 유효기간 동안 해당 범위의 문항과 기능을 이용할 수 있는 권리입니다.</li></ul>' +
      '<h3>제3조 (약관의 게시와 개정)</h3><ul>' +
        '<li>운영자는 이 약관을 앱 내 [법적 고지] 화면에 게시합니다.</li>' +
        '<li>운영자는 관련 법령을 위반하지 않는 범위에서 이 약관을 개정할 수 있습니다.</li>' +
        '<li>약관을 개정할 경우 적용일자 및 개정 사유를 명시하여 적용일자 7일 전부터 게시합니다. 다만 이용자에게 불리한 변경은 30일 전에 알립니다.</li>' +
        '<li>이용자가 개정 약관의 적용일 이후에도 서비스를 계속 이용하는 경우 개정 약관에 동의한 것으로 봅니다.</li></ul>' +
      '<h3>제4조 (이용계약의 성립)</h3><ul>' +
        '<li>서비스는 별도의 회원가입 절차 없이 설치 즉시 비회원으로 이용할 수 있습니다. 회원가입은 선택 사항입니다.</li>' +
        '<li>유료 이용권의 이용계약은 이용자가 결제 확인 화면에서 상품·가격·이용 기간·청약철회 제한을 확인하고 대금을 지급하면 성립합니다.</li>' +
        '<li>만 14세 미만 아동은 유료 이용권을 구매할 수 없으며, 미성년자가 결제하는 경우 법정대리인의 동의가 필요합니다.</li></ul>' +
      '<h3>제5조 (서비스의 내용)</h3><ul>' +
        '<li>문제은행: 핵심 기출문제를 OX·계산·단답 형식으로 재구성한 문항</li>' +
        '<li>아나운서 음성 해설: 여성·남성 아나운서 목소리로 문제와 해설을 읽어 주는 기능' + (Number(S.meta && S.meta.withAudio) > 0 ? '' : ' (아직 준비 중이며, 녹음이 끝난 문항부터 제공)') + '</li>' +
        '<li>3단 해설, 계산·단답 문제 풀이, 오답노트와 오답 집중 다시 풀기</li>' +
        '<li>학습 진도 관리, 매일 무료 맛보기 5문제, 음성 답하기(선택·지원 기기), 화면 켜짐 유지(지원 기기)</li></ul>' +
      '<h3>제6조 (결제)</h3><ul>' +
        '<li>유료 이용권의 결제는 Google Play(Android) 또는 Apple App Store(iOS)의 인앱결제 또는 운영자가 지정한 결제 수단으로 이루어집니다. 결제 수단 정보(카드번호 등)는 결제 사업자가 처리하며 운영자는 이를 수집·보관하지 않습니다.</li>' +
        '<li>가격은 부가가치세를 포함한 금액으로 표시합니다.</li>' +
        '<li>월 구독 등 자동갱신 상품은 결제 확인 화면에 다음 결제일과 해지 방법(스토어 구독 관리 또는 앱 내 [설정 → 결제 · 이용권] 해지)을 안내합니다.</li>' +
        '<li>결제 오류·중복 결제의 경우 스토어 고객센터 또는 운영자 문의처로 연락해 주시면 확인 후 환불 등 필요한 조치를 합니다.</li></ul>' +
      '<h3>제7조 (청약철회 및 환불)</h3><ul>' +
        '<li>이용자는 관련 법령과 각 스토어의 환불 정책에 따라 청약철회 또는 환불을 요청할 수 있습니다. 자세한 기준은 [환불·청약철회] 탭에서 확인할 수 있습니다.</li>' +
        '<li>디지털 콘텐츠의 특성상 이용권을 구매한 뒤 콘텐츠의 이용을 개시한 경우에는 「전자상거래 등에서의 소비자보호에 관한 법률」 제17조 제2항에 따라 청약철회가 제한될 수 있습니다. 운영자는 결제 전에 이 사실을 고지하고 이용자의 동의를 받습니다.</li>' +
        '<li>운영자의 귀책 사유로 서비스가 제공되지 않거나 이용권을 전혀 사용하지 못한 경우 전액 환불을 요청할 수 있습니다.</li></ul>' +
      '<h3>제8조 (이용자의 의무)</h3><ul>' +
        '<li>이용자는 서비스 또는 콘텐츠를 무단으로 복제·녹음·저장·배포·판매·대여하거나 2차적 저작물로 이용하는 행위, 자동화 수단(크롤러·스크립트 등)으로 문항·해설·음성을 대량 수집하거나 과도한 부하를 주는 행위, 결제 없이 유료 기능을 우회하거나 타인의 결제 정보를 도용하는 행위, 법령 또는 공서양속에 반하는 행위를 하여서는 안 됩니다.</li>' +
        '<li>이용자는 자신의 기기와 결제 계정을 안전하게 관리할 책임이 있습니다.</li></ul>' +
      '<h3>제9조 (서비스의 변경·중단)</h3><ul>' +
        '<li>운영자는 서비스의 내용·기능을 개선하기 위해 변경할 수 있으며, 중요한 변경은 사전에 안내합니다.</li>' +
        '<li>시스템 점검, 호스팅·통신 장애, 천재지변, 법령·정책 변경 등 불가항력의 경우 서비스의 전부 또는 일부를 일시 중단할 수 있습니다.</li>' +
        '<li>서비스의 영구 종료 시에는 최소 30일 전에 안내하고, 이용 중인 유료 이용권에 대해서는 잔여 기간에 비례하여 환불합니다.</li></ul>' +
      '<h3>제10조 (지적재산권 및 콘텐츠 출처)</h3><ul>' +
        '<li>서비스와 콘텐츠에 관한 저작권·상표권 등 일체의 지식재산권은 운영자 또는 정당한 권리자에게 귀속됩니다. 개인적인 학습 목적의 이용은 허용됩니다.</li>' +
        '<li>기출문제는 공개 기출과 공개 복원자료를 참고해 OX·계산·단답 형식으로 재구성했으며, 문항별로 출처와 기준, 라이선스 확인 상태를 표시합니다. 공공저작물을 사용한 부분은 해당 이용 조건에 따라 출처를 표시합니다.</li>' +
        '<li>권리 침해가 있다고 판단되는 경우 고객센터 이메일로 연락해 주시면 확인 후 지체 없이 조치합니다.</li></ul>' +
      '<h3>제11조 (정확성·면책)</h3><ul>' +
        '<li>서비스는 시험 학습을 돕기 위한 보조 자료이며, 합격을 보장하지 않습니다.</li>' +
        '<li>운영자는 문제·정답·해설이 관계 법령과 공개 기출에 맞도록 최신 법령을 반영하고 점검하지만, 법령 개정·판례 변경·원문 표기 차이 등으로 오류가 있을 수 있습니다. 이용자는 학습 시 최신 법령과 공식 교재를 함께 확인해야 합니다.</li>' +
        '<li>오류를 발견한 경우 고객센터 이메일로 알려 주시면 확인 후 정정하며, 정정 내용은 앱 업데이트 또는 공지로 안내합니다.</li>' +
        '<li>운영자는 천재지변, 이용자의 기기·통신 환경, 제3자 호스팅·스토어 장애 등 운영자의 귀책 사유가 없는 사유로 발생한 손해에 대해 책임을 지지 않습니다. 다만 관련 법령에 따른 책임은 제한하지 않습니다.</li></ul>' +
      '<h3>제12조 (회원 탈퇴·학습 데이터 삭제)</h3><ul>' +
        '<li>회원은 앱의 [내 학습 → 회원 탈퇴] 또는 [법적 고지 → 회원 탈퇴]에서 언제든지 탈퇴할 수 있습니다. 탈퇴 시 로컬 계정 정보와 선택 동의·질문 기록 등 이 기기에 저장된 데이터가 삭제됩니다.</li>' +
        '<li>비회원 이용자는 [내 학습 → 학습 기록 초기화]로 학습 기록을 삭제할 수 있으며, 앱을 삭제하면 기기 내 모든 데이터가 삭제됩니다.</li></ul>' +
      '<h3>제13조 (분쟁 해결 및 준거법)</h3><ul>' +
        '<li>이 약관은 대한민국 법률에 따라 해석·적용됩니다.</li>' +
        '<li>서비스 이용과 관련한 분쟁은 상호 협의로 해결하며, 협의가 이루어지지 않으면 민사소송법이 정하는 관할 법원에 제소합니다.</li>' +
        '<li>운영자는 이용자의 의견·불만을 접수하여 처리하며, 소비자분쟁해결기준 등 관련 기준을 따릅니다.</li></ul>' +
      '<h3>제14조 (문의처)</h3>' + legalContactHtml(L) +
      '<p class="legal-lead">부칙 — 이 약관은 ' + esc(L.eff) + '부터 시행합니다.</p>' +
    '</section>';
  }

  function legalPrivacyHtml(L, name) {
    return '<section class="card legal-card" id="legalPrivacy">' +
      '<h2>개인정보처리방침</h2><p class="legal-lead">시행일: ' + esc(L.eff) + ' · 버전 1.0</p>' +
      '<p>' + esc(L.operator) + '(이하 "운영자")은 「개인정보 보호법」 등 대한민국 관계 법령을 준수하며, 이용자의 개인정보를 안전하게 처리하기 위해 다음과 같이 개인정보처리방침을 정하고 게시합니다. 이 방침은 모바일 앱 ' + name + '에 적용됩니다.</p>' +
      '<h3>1. 수집하는 개인정보의 항목 및 수집 방법</h3><ul>' +
        '<li>앱은 회원가입 없이 비회원으로 이용할 수 있으며, 이름·전화번호·주소·위치·연락처·광고 식별자 등 이용자를 직접 식별하는 정보를 수집하지 않습니다.</li>' +
        '<li><b>학습 기록·설정(기기 내 저장)</b> — 문항별 맞힌 횟수·패스 여부, 오답노트, 과목·단원별 진행 상태, 목소리·배속·자동 듣기·음성 답하기 등 설정. 이용자 기기 내부 저장소(localStorage)에만 저장합니다.</li>' +
        '<li><b>회원가입 정보(선택)</b> — 이메일 주소, 비밀번호. 현재는 서버 인증을 연결하기 전 데모 상태이며, 입력값을 서버로 전송하지 않고 로그인 상태만 이 기기에 저장합니다. 서버 인증을 연결할 때는 비밀번호를 암호화해 보관하고 수집 항목·보관 기간을 이 방침에 반영합니다.</li>' +
        '<li><b>마이크 음성(선택)</b> — 음성 답하기 기능을 켜고 말한 "참/거짓" 등 답변 음성. 운영자는 저장하지 않으며, 기기 운영체제·브라우저의 음성 인식 기능에서 일시 처리합니다.</li>' +
        '<li><b>구매·이용권 정보(유료 이용 시)</b> — 스토어 구매 영수증(구매 토큰·주문 번호), 이용권 종류·구매·만료일. 이용권 확인 목적으로만 사용합니다.</li>' +
        '<li><b>접속 기록(자동 생성)</b> — IP 주소, 기기·브라우저 정보, 접속 시각. 앱 파일·음성 파일을 내려받을 때 정적 파일 호스팅 사업자의 서버 로그에 기록될 수 있습니다.</li>' +
        '<li><b>앱 평가·질문 기록</b> — 이용자가 남긴 별점·카테고리·한 줄 의견과 질문은 이 기기에만 저장됩니다.</li></ul>' +
      '<h3>2. 개인정보의 처리 목적</h3><ul>' +
        '<li>학습 진도·오답노트 저장 및 학습 이어하기</li>' +
        '<li>아나운서 음성 해설(음성이 준비된 문항)·음성 답하기·맛보기 체험 등 앱 기능 제공</li>' +
        '<li>유료 이용권의 구매 확인 및 이용 기간 관리</li>' +
        '<li>서비스 오류·의견 접수 대응 및 품질 개선</li>' +
        '<li>법령상 의무 이행</li></ul>' +
      '<h3>3. 개인정보의 보유 및 이용 기간, 파기</h3><ul>' +
        '<li>기기 내 학습 기록·설정·질문·평가 기록은 이용자가 앱의 [내 학습 → 학습 기록 초기화] 또는 [회원 탈퇴]를 하거나 앱을 삭제할 때까지 기기에 보관되며, 그때 즉시 파기됩니다.</li>' +
        '<li>운영 서버: 현재 운영자는 학습 기록을 서버에 보관하지 않습니다. 서버를 도입하는 경우 보관 기간·파기 절차를 이 방침에 반영합니다.</li>' +
        '<li>구매·이용권 정보: 이용권 확인에 필요한 기간 동안 보관 후 파기하며, 전자상거래법 등 관련 법령에 보존 의무가 있는 거래 기록은 해당 기간 동안 보관합니다.</li>' +
        '<li>문의 내용: 처리 완료 후 필요한 기간 이내 보관·파기합니다.</li></ul>' +
      '<h3>4. 개인정보의 제3자 제공</h3><p>운영자는 이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 이용자가 사전에 동의한 경우 또는 법령의 규정에 따라 수사기관 등이 적법한 절차로 요구한 경우에는 예외로 합니다.</p>' +
      '<h3>5. 개인정보 처리의 위탁 및 해외 이전</h3><ul>' +
        '<li><b>GitHub, Inc.</b> — 앱 파일·아나운서 음성 파일의 정적 호스팅(미국 등 GitHub 서버 소재국, 접속 시). 정적 파일 요청에 포함된 접속 IP·기기 정보가 호스팅 사업자 로그에 기록될 수 있으며, 운영자가 보유한 개인정보를 전송하지 않습니다.</li>' +
        '<li><b>Google LLC(Google Play) / Apple Inc.(App Store)</b> — 앱 배포, 인앱결제, 환불 처리. 결제·설치 정보는 각 스토어 사업자가 자체 정책에 따라 처리합니다.</li>' +
        '<li><b>기기 운영체제·브라우저의 음성 인식 서비스</b> — 음성 답하기를 켠 경우에만 음성의 문자 변환을 일시 처리합니다(운영자는 저장하지 않음).</li></ul>' +
      '<h3>6. 이용자와 법정대리인의 권리·행위 방법</h3><ul>' +
        '<li>열람·정정·삭제: 앱의 [내 학습]에서 학습 진도·오답노트를 확인하고 [학습 기록 초기화]로 직접 삭제할 수 있습니다. 그 밖의 요청은 아래 문의처로 하시면 지체 없이 처리합니다.</li>' +
        '<li>회원 탈퇴: [내 학습 → 회원 탈퇴] 또는 [법적 고지 → 회원 탈퇴]에서 언제든지 탈퇴할 수 있으며, 탈퇴 시 로컬 계정 정보와 선택 데이터가 삭제됩니다.</li>' +
        '<li>마이크 권한 철회: 기기 설정에서 언제든지 끌 수 있으며, 앱의 [음성 답하기] 토글을 끄면 마이크를 사용하지 않습니다.</li>' +
        '<li>동의 철회: 마이크 음성 처리와 마케팅 정보 수신은 선택 사항이므로 동의하지 않아도 모든 학습 기능을 이용할 수 있습니다.</li></ul>' +
      '<h3>7. 개인정보의 안전성 확보 조치</h3><ul>' +
        '<li>기기 내 저장 최소화: 학습 기록은 기기 내부 저장소에만 보관하며 운영 서버로 전송하지 않습니다.</li>' +
        '<li>전송 구간 암호화: 앱과 콘텐츠 호스팅 간 통신은 HTTPS를 사용합니다.</li>' +
        '<li>최소 권한: 마이크 권한은 음성 답하기를 켤 때에만 요청합니다. 연락처·위치·저장공간·사진 권한은 요청하지 않습니다.</li>' +
        '<li>접근 제한: 운영자는 이용자의 학습 기록에 접근할 수 없습니다.</li></ul>' +
      '<h3>8. 아동·청소년의 개인정보</h3><p>앱은 만 14세 미만 아동을 대상으로 하지 않으며, 만 14세 미만 아동의 개인정보를 수집하지 않습니다. 만 14세 미만 이용자가 결제·문의를 하는 경우에는 법정대리인의 동의가 필요합니다.</p>' +
      '<h3>9. 쿠키·자동 수집 장치</h3><p>앱은 광고·분석 목적의 쿠키나 추적 SDK를 사용하지 않습니다. 앱 동작을 위해 기기 저장소(localStorage)에 학습 기록·설정만 저장합니다.</p>' +
      '<h3>10. 콘텐츠 출처 및 지식재산권 안내</h3><ul>' +
        '<li>앱의 문제·해설·음성·화면 디자인은 운영자 또는 정당한 권리자의 저작물이며, 무단 복제·배포·판매를 금합니다.</li>' +
        '<li>기출문제는 ' + esc(L.org) + '에 공개된 기출문제와 공개 복원자료를 참고해 OX·계산·단답으로 재구성하고, 문항마다 출처와 기준, 라이선스 확인 상태를 표시했습니다. 공공저작물을 사용한 부분은 해당 이용 조건에 따라 출처를 표시합니다.</li>' +
        '<li>해설은 자체 문장으로 새로 작성했습니다. 기출문제의 정답·해설에 오류가 있다고 판단되면 고객센터 이메일로 알려 주시기 바랍니다.</li></ul>' +
      '<h3>11. 개인정보처리방침의 변경</h3><p>이 방침을 변경하는 경우 시행일 7일 전부터 앱 내 공지 및 이 페이지에 게시합니다. 이용자 권리에 중대한 변경(수집 항목·제3자 제공·보관 기간 등)이 있는 경우 30일 전에 알립니다.</p>' +
      '<h3>12. 문의처 및 권리 구제</h3>' + legalContactHtml(L) +
      '<ul class="legal-orgs">' +
        '<li>개인정보분쟁조정위원회: 1833-6972 (www.kopico.go.kr)</li>' +
        '<li>개인정보침해신고센터: 118 (privacy.kisa.or.kr)</li>' +
        '<li>대검찰청 사이버수사과: 1301 · 경찰청 사이버수사국: 182</li></ul>' +
      '<p class="legal-lead">부칙 — 이 방침은 ' + esc(L.eff) + '부터 시행합니다.</p>' +
    '</section>';
  }

  function legalRefundHtml(L, name) {
    return '<section class="card legal-card" id="legalRefund">' +
      '<h2>환불·청약철회 정책</h2><p class="legal-lead">' + name + ' · 유료 이용권 기준</p>' +
      '<h3>1. 7일 이내 미사용 시 전액 환불</h3><p>결제일로부터 7일 이내이고 디지털 콘텐츠를 전혀 이용하지 않은 경우 전액 환불을 요청할 수 있습니다. Google Play·Apple App Store를 통한 결제는 해당 스토어의 환불 정책과 절차에 따라 신청할 수 있습니다.</p>' +
      '<h3>2. 디지털 콘텐츠 개시 후 청약철회 제한</h3><p>이용권을 구매한 뒤 콘텐츠의 열람·음성 재생 등 제공을 개시한 경우에는 「전자상거래 등에서의 소비자보호에 관한 법률」 제17조 제2항 제5호에 따라 청약철회가 제한될 수 있습니다. 운영자는 결제 전에 이 사실을 고지하고 이용자의 동의를 받습니다.</p>' +
      '<h3>3. 운영자 귀책 사유</h3><p>운영자의 귀책 사유로 서비스가 제공되지 않거나 이용권을 전혀 사용하지 못한 경우 전액 환불을 요청할 수 있습니다.</p>' +
      '<h3>4. 중도 해지 기준</h3><ul>' +
        '<li>월 구독 등 자동갱신 상품은 다음 결제일 전날까지 해지하면 추가 결제가 중단되며, 이미 결제한 이용 기간의 만료일까지 이용할 수 있습니다.</li>' +
        '<li>해지 방법: 앱 내 [설정 → 결제 · 이용권] 또는 [내 학습 → 플랜]의 구독 해지 버튼, 또는 Google Play/App Store 구독 관리에서 해지할 수 있습니다.</li>' +
        '<li>중도 해지 시 잔여 기간에 대한 환불은 관계 법령과 스토어 정책에 따릅니다. 1회 결제 상품은 구매 후 콘텐츠를 이용한 경우 잔여 기간 환불이 제한될 수 있습니다.</li></ul>' +
      '<h3>5. 과오납 환급</h3><p>중복 결제·결제 오류로 과오납이 발생한 경우 확인 후 결제 수단으로 환급합니다. 결제 오류·중복 결제는 스토어 고객센터 또는 운영자 문의처로 연락해 주세요.</p>' +
      '<h3>6. 환불 처리 기간·방법</h3><p>환불은 원칙적으로 결제 수단으로 이루어지며 스토어 정책에 따른 기간이 걸릴 수 있습니다. 서비스가 영구 종료되는 경우 최소 30일 전에 안내하고 잔여 기간에 비례하여 환불합니다.</p>' +
      '<h3>7. 문의처</h3>' + legalContactHtml(L) +
    '</section>';
  }

  function legalBusinessHtml(L, name) {
    var rows = [
      ['상호', L.operator], ['대표자', L.ceo], ['사업자등록번호', L.biz], ['통신판매업 신고번호', L.mail],
      ['사업장 주소', L.addr], ['고객센터 이메일', L.email], ['고객센터 전화', L.phone],
      ['개인정보보호책임자', L.officer], ['약관·방침 시행일', L.eff]
    ];
    var biz = rows.map(function (r) {
      var pending = isPendingLegal(r[1]);
      return '<div class="biz-row"><span>' + esc(r[0]) + '</span><b' + (pending ? ' class="pending"' : '') + '>' + esc(r[1]) + '</b>' + (pending ? '<span class="pending-badge">출시 전</span>' : '') + '</div>';
    }).join('');
    return '<section class="card legal-card" id="legalBusiness">' +
      '<h2>사업자 정보 · 출처</h2>' +
      '<p class="legal-lead">전자상거래법에 따른 사업자 정보예요. "출시 전 입력 예정" 항목은 출시 전에 실제 정보로 채워집니다 — 지어낸 번호·주소는 넣지 않았어요.</p>' +
      '<div class="biz-grid" id="bizGrid">' + biz + '</div>' +
      '<h3>콘텐츠 출처 · 이용 조건</h3>' +
      '<div class="source-box" id="sourceNotice">' + esc(L.notice) + '</div>' +
      '<ul>' +
        '<li><b>출처·이용 조건</b> — 공공저작물을 사용한 부분은 해당 이용 조건에 따라 출처를 표시하며, 문항별 라이선스 확인 상태를 데이터에 표시합니다.</li>' +
        '<li><b>기출 출처</b> — ' + esc(L.org) + ' 공개 기출을 참고해 재구성하고, 문항별 출처(회차·조문·교재)를 표시합니다.</li>' +
        '<li><b>해설·음성</b> — 해설은 자체 문장으로 새로 작성했습니다. ' + (Number(S.meta && S.meta.withAudio) > 0 ? '아나운서 음성은 운영자가 제작했습니다.' : '아나운서 음성은 아직 준비 중이며, 녹음이 끝난 문항부터 순차 제공합니다.') + '</li>' +
        '<li><b>면책</b> — 이 앱은 ' + esc(L.org) + ' 등 공식 기관과 제휴하거나 보증을 받은 앱이 아닌 독자 학습 서비스입니다.</li></ul>' +
      '<h3>콘텐츠 보호 안내</h3>' +
      '<p>앱의 문제·해설·음성은 저작권법의 보호를 받습니다. 화면의 복사·우클릭·드래그를 기본 차단하고 있으며, 무단 복제·배포·판매는 금지됩니다. 브라우저 차단은 일반 사용자 보호 수준이며, 화면 캡처·개발자 도구까지 완전히 막는 기술적 조치는 출시 시 네이티브 보안으로 보완합니다.</p>' +
    '</section>';
  }

  function viewLegal(tab) {
    var L = legalFacts();
    var name = esc(S.meta.name);
    var tabs = '<div class="legal-tabs" role="tablist">' + LEGAL_TABS.map(function (t) {
      var on = t.id === tab;
      return '<button type="button" class="ltab' + (on ? ' on' : '') + '" data-act="legal-tab" data-v="' + t.id + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '">' + esc(t.label) + '</button>';
    }).join('') + '</div>';
    var body;
    if (tab === 'privacy') body = legalPrivacyHtml(L, name);
    else if (tab === 'refund') body = legalRefundHtml(L, name);
    else if (tab === 'business') body = legalBusinessHtml(L, name);
    else body = legalTermsHtml(L, name);
    return '<div class="screen narrow">' +
      topbar({ title: '법적 고지', sub: '이용약관 · 개인정보 · 환불 · 사업자 정보' }) +
      tabs + body +
      '<div class="legal-foot">' +
        '<button type="button" class="btn line wide" id="legalWithdrawBtn" data-act="open-withdraw">회원 탈퇴</button>' +
        '<p class="fineprint">' + name + ' · ' + esc(L.operator) + ' · 문의 ' + esc(L.email) + '</p>' +
      '</div>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 설정 (#/settings · ⚙️)
  function alarmPermState() {
    if (typeof Notification === 'undefined') return { key: 'none', label: '이 브라우저는 웹 알림을 지원하지 않아요' };
    var p = Notification.permission;
    if (p === 'granted') return { key: 'granted', label: '허용됨 — 브라우저/앱이 열려 있을 때 알람을 보내 드려요' };
    if (p === 'denied') return { key: 'denied', label: '차단됨 — 주소창 왼쪽 사이트 설정에서 알림을 허용으로 바꿔 주세요' };
    return { key: 'default', label: '아직 허용 전 — [알림 권한 허용]을 눌러 주세요' };
  }
  function alarmPermToast(res) {
    if (res === 'granted') toast('알림 권한을 허용했어요 — 브라우저/앱이 열려 있을 때 알람을 보내 드려요.');
    else if (res === 'denied') toast('알림이 차단됐어요 — 주소창 왼쪽 사이트 설정에서 알림을 허용으로 바꿔 주세요.');
    else toast('알림 권한을 허용하지 않았어요 — 필요할 때 다시 눌러 주세요.');
  }
  // 학습 알람(하루 1번) — 웹에서는 앱/브라우저가 열려 있고 알림 권한이 있을 때만 실제로 뜬다
  function checkAlarm() {
    var st = S.settings;
    if (!st || !st.alarmOn || !st.alarmTime) return false;
    var parts = String(st.alarmTime).split(':');
    var am = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    if (!isFinite(am)) return false;
    var k = kstNow();
    var today = todayKST();
    if (k.hh * 60 + k.mm < am || st.alarmLastDate === today) return false;
    st.alarmLastDate = today; saveSettings();
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        var title = (S.meta && S.meta.appName) || '부엉이 학습';
        var body = '오늘의 무료 ' + paywallLimit() + '문제를 풀어 볼까요?';
        try { new Notification(title, { body: body, tag: 'owl-alarm-' + today }); } catch (e) {}
      }
    } catch (e) {}
    return true;
  }
  // ✏️ 나만의 OX 쓰기/수정 시트 — 과목 → 단원 → 소단원(개념) 3단계 선택
  function myoxEditSheetHTML(mEd, mEid) {
    mEd = mEd || {};
    var curSi = (mEd.si == null) ? '' : String(mEd.si);
    var curUi = (mEd.ui == null) ? '' : String(mEd.ui);
    var curCid = mEd.cid || '';
    var subList = (S.meta.subjects || []).map(function (su) { return { id: su.si, label: (su.round ? su.round + ' · ' : '') + su.name }; });
    var subOpts = myoxSelectOpts(subList, curSi, '과목 선택 안 함(공통)', 'id', 'label');
    var siN = curSi === '' ? null : parseInt(curSi, 10);
    var uiN = curUi === '' ? null : parseInt(curUi, 10);
    var unitOpts = myoxSelectOpts(myoxUnitList(siN), curUi, '단원 선택', 'ui', 'name');
    var conOpts = myoxSelectOpts(myoxConceptList(siN, uiN), curCid, '소단원(개념) 선택', 'id', 'name');
    return '<div class="sheet-grip"></div>' +
      '<h3>✏️ ' + (mEid ? '나만의 OX 수정' : '나만의 OX 문제 만들기') + '</h3>' +
      '<p class="sheet-sub">내가 직접 쓴 O/X 문제는 이 기기에만 저장돼요. 과목 → 단원 → 소단원(개념)을 골라 넣으면 그 단원에 모여요.</p>' +
      '<div class="ask-field-label">과목</div>' +
      '<select id="myoxSubject" class="af-input myox-select" data-allow-select aria-label="과목 선택">' + subOpts + '</select>' +
      '<div class="ask-field-label">단원 <span class="myox-opt">(과목을 고르면 열려요)</span></div>' +
      '<select id="myoxUnit" class="af-input myox-select" data-allow-select aria-label="단원 선택">' + unitOpts + '</select>' +
      '<div class="ask-field-label">소단원(개념) <span class="myox-opt">(단원을 고르면 열려요)</span></div>' +
      '<select id="myoxConcept" class="af-input myox-select" data-allow-select aria-label="소단원(개념) 선택">' + conOpts + '</select>' +
      '<div class="ask-field-label">문제 문장 <span class="myox-req">(필수)</span></div>' +
      '<textarea id="myoxQ" data-allow-select class="ask-textarea myox-textarea" rows="3" maxlength="400" placeholder="예: 헷갈리는 법 조문이나 자주 틀리는 함정을 O/X 문장 하나로 적어 보세요." aria-label="문제 문장">' + esc(mEd.q || '') + '</textarea>' +
      '<div class="ask-field-label">정답</div>' +
      '<div class="myox-ansrow" role="group" aria-label="정답 선택">' +
        '<button type="button" class="myox-ansbtn o' + (mEd.a !== 'X' ? ' on' : '') + '" id="myoxAnsO" data-act="myox-ans" data-v="O" aria-pressed="' + (mEd.a !== 'X' ? 'true' : 'false') + '"><b>O</b><span>맞다</span></button>' +
        '<button type="button" class="myox-ansbtn x' + (mEd.a === 'X' ? ' on' : '') + '" id="myoxAnsX" data-act="myox-ans" data-v="X" aria-pressed="' + (mEd.a === 'X' ? 'true' : 'false') + '"><b>X</b><span>틀리다</span></button>' +
      '</div>' +
      '<div class="ask-field-label">한 줄 해설 <span class="myox-opt">(선택)</span></div>' +
      '<textarea id="myoxE" data-allow-select class="ask-textarea myox-textarea" rows="2" maxlength="300" placeholder="예: 왜 그런지 한 줄로 정리해 두면 복습할 때 좋아요." aria-label="한 줄 해설">' + esc(mEd.e || '') + '</textarea>' +
      '<div class="sheet-actions">' +
        '<button type="button" class="btn soft grow" data-act="close-sheet">취소</button>' +
        '<button type="button" class="btn navy grow" id="myoxSaveBtn" data-act="myox-save">' + (mEid ? '수정 저장' : '저장') + '</button>' +
      '</div>';
  }
  // ───────────────────────────────────────────────────── 화면: ✏️ 나만의 OX (직접 쓴 O/X 문제)
  function viewMyox() {
    var items = myoxExamItems().slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var n = items.length;
    var cards = items.map(function (x) {
      var subjTxt = x.subject || '공통';
      var tries = Number(x.tries) || 0, okN = Number(x.ok) || 0;
      var path = [x.unit, x.concept].filter(function (v) { return !!v; }).join(' › ');
      return '<article class="card myox-card" data-id="' + esc(x.id) + '">' +
        '<div class="myox-card-top"><span class="badge navy myox-subj">' + esc(subjTxt) + '</span>' +
          '<span class="myox-ans-badge ' + (x.a === 'X' ? 'x' : 'o') + '" title="정답">정답 ' + esc(x.a) + '</span>' +
          (tries ? '<span class="myox-stat">푼 ' + tries + '번 · 맞힘 ' + okN + '</span>' : '<span class="myox-stat">아직 안 풀었어요</span>') +
        '</div>' +
        (path ? '<p class="myox-card-path">' + esc(path) + '</p>' : '') +
        '<p class="myox-card-q">' + esc(x.q) + '</p>' +
        (x.e ? '<p class="myox-card-e">💡 ' + esc(x.e) + '</p>' : '') +
        '<div class="myox-card-actions">' +
          '<button type="button" class="btn navy sm myox-play-btn" data-act="myox-play" data-id="' + esc(x.id) + '">▶ 풀기</button>' +
          '<button type="button" class="btn line sm" data-act="myox-edit" data-id="' + esc(x.id) + '">✏️ 수정</button>' +
          '<button type="button" class="btn soft sm" data-act="myox-delete" data-id="' + esc(x.id) + '">삭제</button>' +
        '</div>' +
      '</article>';
    }).join('');
    var hero = '<section class="card myox-hero" id="myoxHero">' +
      '<div class="myox-hero-top"><div><div class="myox-hero-num">' + fmt(n) + '</div><div class="myox-hero-lbl">내가 쓴 OX 문제</div></div>' +
        '<button type="button" class="btn gold myox-new-btn" id="myoxNewBtn" data-act="myox-new">＋ 새 OX 쓰기</button></div>' +
      '<p class="myox-hero-note">직접 쓴 문제는 이 기기에만 저장되고 내 화면에서만 보여요. 과목 → 단원 → 소단원(개념)을 골라 넣으면 그 단원에 모여요. 언제든 수정·삭제할 수 있어요.</p>' +
      (n ? '<button type="button" class="btn line wide myox-playall-btn" id="myoxPlayAllBtn" data-act="myox-play" data-id="all">전체 ' + fmt(n) + '문제 한 번에 풀기 →</button>' : '') +
    '</section>';
    var body;
    if (n) body = '<div class="myox-list" id="myoxList">' + cards + '</div>';
    else body = '<section class="card empty myox-empty" id="myoxEmpty"><div class="empty-ico">✏️</div><b>아직 쓴 문제가 없어요</b>' +
      '<p>헷갈리는 법 조문이나 내가 자주 틀리는 함정을<br>O/X 문장 하나로 적어 두면 바로 풀어 볼 수 있어요.</p>' +
      '<div class="cta-row"><button type="button" class="btn gold wide" id="myoxEmptyNewBtn" data-act="myox-new">✏️ 첫 OX 문제 만들기</button></div></section>';
    return '<div class="screen narrow myox-screen">' +
      topbar({ title: '나만의 OX 문제 만들기', sub: n ? '내가 직접 쓴 문제 ' + fmt(n) + '개' : '직접 쓴 O/X 문제로 공부해요', gear: false }) +
      hero + body +
    '</div>';
  }

  // ✏️ 나만의 OX 풀기 — #/myox/play/{id} 또는 #/myox/play/all (전체)
  function viewMyoxPlay(pid) {
    var allItems = myoxExamItems();
    var key = 'myoxplay:' + String(pid || '');
    var wantIds;
    if (pid === 'all') {
      wantIds = allItems.slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).map(function (x) { return x.id; });
    } else {
      var one = myoxById(pid);
      wantIds = one ? [one.id] : [];
    }
    if (!S.myoxPlay || S.myoxPlay.key !== key) {
      S.myoxPlay = { key: key, pid: pid, ids: wantIds.slice(), idx: 0, answered: false, picked: null, ok: null, correct: 0, wrong: 0 };
    } else {
      var alive = {};
      allItems.forEach(function (x) { alive[x.id] = true; });
      S.myoxPlay.ids = S.myoxPlay.ids.filter(function (id) { return alive[id]; });
    }
    var mp = S.myoxPlay;
    if (!mp.ids.length) {
      return '<div class="screen narrow myox-screen">' + topbar({ title: '나만의 OX', sub: '풀 문제', gear: false }) +
        '<section class="card empty myox-empty" id="myoxPlayEmpty"><div class="empty-ico">✏️</div><b>풀 수 있는 문제가 없어요</b>' +
        '<p>삭제되었거나 아직 쓰지 않은 문제예요.</p>' +
        '<div class="cta-row"><button type="button" class="btn gold wide" data-act="go" data-href="#/myox">나만의 OX로</button></div></section></div>';
    }
    if (mp.idx >= mp.ids.length) {
      var tried = mp.correct + mp.wrong;
      var pct = tried ? Math.round(mp.correct / tried * 100) : 0;
      return '<div class="screen narrow myox-screen">' + topbar({ title: '나만의 OX', sub: '풀이 완료', gear: false }) +
        '<section class="card finish myox-finish" id="myoxFinish">' +
          '<div class="finish-badge">🎉</div>' +
          '<h2>나만의 OX 완료!</h2>' +
          '<p>내가 쓴 문제 ' + fmt(tried) + '개를 모두 풀었어요.</p>' +
          '<div class="finish-stats"><div class="stat-tile"><b>' + fmt(tried) + '</b><span>푼 문제</span></div>' +
            '<div class="stat-tile emerald"><b>' + fmt(mp.correct) + '</b><span>정답</span></div>' +
            '<div class="stat-tile coral"><b>' + fmt(mp.wrong) + '</b><span>오답</span></div></div>' +
          '<div class="sum-bar" style="margin-bottom:16px"><div class="bar emerald"><i style="width:' + pct + '%"></i></div><span class="pct">정답률 ' + pct + '%</span></div>' +
          '<div class="finish-actions">' +
            '<button type="button" class="btn navy wide" id="myoxAgainBtn" data-act="myox-again">한 번 더 풀기</button>' +
            '<button type="button" class="btn line wide" data-act="go" data-href="#/myox">나만의 OX 목록으로</button>' +
            '<button type="button" class="btn line wide" data-act="go" data-href="#/">홈으로</button>' +
          '</div>' +
        '</section></div>';
    }
    var it = myoxById(mp.ids[mp.idx]);
    if (!it) { mp.idx += 1; return viewMyoxPlay(pid); }
    var total = mp.ids.length, curNo = mp.idx + 1;
    var pctBar = Math.round(mp.idx / total * 100);
    var subjTxt = it.subject || '공통';
    var pathTxt = [it.unit, it.concept].filter(function (v) { return !!v; }).join(' › ');
    var oCls = '', xCls = '';
    if (mp.answered) {
      if (it.a === 'O') oCls = ' is-correct'; else xCls = ' is-correct';
      if (!mp.ok) { if (it.a !== 'O') oCls = ' is-wrong'; if (it.a !== 'X') xCls = ' is-wrong'; }
    }
    var dis = mp.answered ? ' disabled' : '';
    var answerArea;
    if (mp.answered) {
      answerArea = '<div class="myox-result ' + (mp.ok ? 'ok' : 'no') + '" id="myoxResult">' +
        '<b>' + (mp.ok ? '✅ 정답이에요!' : '❌ 아쉬워요 — 정답은 ' + esc(it.a)) + '</b>' +
        (mp.ok ? '' : '<span>내 답 ' + esc(mp.picked || '') + ' · 정답 ' + esc(it.a) + '</span>') +
      '</div>' +
      (it.e ? '<div class="myox-explain" id="myoxExplain"><b>💡 해설</b><p>' + esc(it.e) + '</p></div>' : '') +
      '<div class="myox-play-actions">' +
        '<button type="button" class="btn navy wide" id="myoxNextBtn" data-act="myox-next">' + (curNo < total ? '다음 문제 →' : '결과 보기 →') + '</button>' +
        '<button type="button" class="btn line wide" data-act="go" data-href="#/myox">그만 풀기</button>' +
      '</div>';
    } else {
      answerArea = '<div class="ox-row myox-oxrow">' +
        '<button type="button" class="oxbtn ox-o" id="myoxOxO" data-act="myox-answer" data-v="O"><span class="oxmark">✓</span><span class="oxletter">O</span><span class="oxcap">맞다</span></button>' +
        '<button type="button" class="oxbtn ox-x" id="myoxOxX" data-act="myox-answer" data-v="X"><span class="oxmark">✓</span><span class="oxletter">X</span><span class="oxcap">틀리다</span></button>' +
      '</div>' +
      '<div class="myox-play-actions"><button type="button" class="btn line wide" data-act="go" data-href="#/myox">그만 풀기</button></div>';
    }
    return '<div class="screen narrow myox-screen myox-play-screen" id="myoxPlayScreen">' +
      topbar({ title: '나만의 OX 풀기', sub: '직접 쓴 문제 · ' + subjTxt, gear: false }) +
      '<div class="myox-play-head"><span class="stepcount" id="myoxStep">' + curNo + ' / ' + total + '</span>' +
        '<div class="myox-play-bar"><i style="width:' + pctBar + '%"></i></div></div>' +
      '<section class="card myox-play-card" id="myoxPlayCard">' +
        '<div class="myox-card-top"><span class="badge navy myox-subj">' + esc(subjTxt) + '</span><span class="badge gold">나만의 OX</span></div>' +
        (pathTxt ? '<p class="myox-card-path">' + esc(pathTxt) + '</p>' : '') +
        '<p class="myox-play-q">' + esc(it.q) + '</p>' +
      '</section>' +
      answerArea +
    '</div>';
  }

  function viewSettings() {
    var st = S.settings;
    var fem = audioDisplay('female'), mal = audioDisplay('male');
    var pl = hasPlan() ? planOf(st.plan) : null;
    var canceled = !!st.planCanceled;
    var exp = st.planExpiresAt ? dateLabel(st.planExpiresAt) : '';
    var isAuto = !!(pl && pl.autoRenew);
    // ① 결제 · 이용권
    var planHtml;
    if (hasPlan()) {
      planHtml = '<div class="v-row"><span>이용 중인 플랜</span><b id="setPlanName">' + esc(pl ? pl.name : st.plan) + '</b></div>' +
        (planStartedYMD() ? '<div class="v-row"><span>시작일</span><b>' + esc(dateLabel(planStartedYMD())) + '</b></div>' : '') +
        (exp ? '<div class="v-row"><span>' + (isAuto ? '다음 결제일' : '만료일') + '</span><b id="setPlanExpires">' + esc(exp) + '</b></div>' : '') +
        '<div class="v-row"><span>상태</span><b id="setPlanState">' + (canceled ? '해지 예약 — ' + esc(exp) + '까지 이용' : '이용 중 · 무제한 학습') + '</b></div>' +
        '<div class="v-actions">' +
          '<button type="button" class="btn line grow" id="setPlansBtn" data-act="go" data-href="#/plans">플랜 보기</button>' +
          (canceled
            ? '<button type="button" class="btn soft grow" id="setResumeBtn" data-act="plan-resume">해지 예약 취소</button>'
            : '<button type="button" class="btn soft grow" id="setCancelBtn" data-act="plan-cancel-open">' + (isAuto ? '구독 해지(미리보기)' : '이용권 해지(미리보기)') + '</button>') +
        '</div>' +
        '<p class="fineprint" id="setStoreNote">실제 출시 후에는 Google Play / App Store 구독 관리에서도 해지할 수 있어요. 지금은 미리보기라 결제·환불이 일어나지 않아요.</p>';
    } else {
      planHtml = '<div class="v-row"><span>이용 상태</span><b id="setPlanName">' + (planExpired() ? '이용 기간 만료(' + esc(exp) + ')' : '무료 이용 중') + '</b></div>' +
        '<p class="v-note" id="setFreePlanNote">' + (paywallEnabled() ? '매일 무료 ' + paywallLimit() + '문제를 풀 수 있어요. 더 풀고 싶으면 플랜을 골라 주세요.' : '지금은 출시 전 무료 이용 기간이에요. 모든 문항을 자유롭게 풀 수 있어요.') + '</p>' +
        '<div class="v-actions"><button type="button" class="btn gold grow" id="setPlansBtn" data-act="go" data-href="#/plans">플랜 보기 · 가격 확인</button></div>';
    }
    // ② 학습 알람
    var ap = alarmPermState();
    var alarmHtml = '<div class="set-row"><div class="set-label"><b>학습 알람(하루 1번)</b><span>매일 정한 시각에 오늘의 무료 문제를 알려 드려요</span></div>' +
        '<div class="set-control"><button type="button" class="toggle ' + (st.alarmOn ? 'on' : '') + '" id="alarmToggle" data-act="alarm-toggle" role="switch" aria-checked="' + (st.alarmOn ? 'true' : 'false') + '" aria-label="학습 알람"></button></div></div>' +
      '<div class="set-row"><div class="set-label"><label for="alarmTime"><b>알람 시각</b></label><span>기본 08:00 · ' + (st.alarmOn ? '알람 켜짐' : '알람 꺼짐') + '</span></div>' +
        '<div class="set-control alarm-time"><input type="time" id="alarmTime" class="af-input" data-allow-select value="' + esc(st.alarmTime || '08:00') + '" aria-label="알람 시각">' +
        '<button type="button" class="btn navy sm" id="alarmSaveBtn" data-act="alarm-save">저장</button></div></div>' +
      '<div class="set-row"><div class="set-label"><b>알림 권한</b><span id="notifState" data-perm="' + esc(ap.key) + '">' + esc(ap.label) + '</span></div>' +
        '<div class="set-control"><button type="button" class="btn line sm" id="notifPermBtn" data-act="notif-request">알림 권한 허용</button></div></div>' +
      '<p class="fineprint" id="alarmHonest">웹에서는 브라우저/앱이 열려 있거나 알림 권한 허용 시 알려 드려요. 정식 앱에서는 푸시 알람으로 매일 정각에 울려요!</p>';
    // ③ 무료 문제
    var freeHtml = '<div class="set-row"><div class="set-label"><b>매일 무료 ' + paywallLimit() + '문제</b><span id="freeRemain">' + esc(freeRemainText()) + '</span></div>' +
        '<div class="set-control"><span class="badge gold">매일 자정 리셋</span></div></div>' +
      '<p class="fineprint" id="freeNote">매일 자정(00:00)에 무료 ' + paywallLimit() + '문제가 다시 열려요. 오늘 푼 문제는 오늘 ' + todayCount() + ' / ' + paywallLimit() + '문제예요.</p>';
    // ④ 학습 환경
    function segRate() {
      return rateOptions().map(function (r) {
        return '<button type="button" class="' + (Math.abs(st.rate - r) < 0.001 ? 'on' : '') + '" data-act="set-rate" data-v="' + r + '">' + Number(r).toFixed(1) + 'x</button>';
      }).join('');
    }
    function segGoal() {
      var opts = goalOptions().slice();
      if (opts.indexOf(st.goal) < 0) opts.push(st.goal);
      opts.sort(function (a, b) { return a - b; });
      return opts.map(function (n) {
        return '<button type="button" class="' + (st.goal === n ? 'on' : '') + '" data-act="set-goal" data-v="' + n + '">' + n + '</button>';
      }).join('');
    }
    var studyHtml = '<div class="set-row"><div class="set-label"><b>기본 아나운서 목소리</b><span>' + esc(fem.label) + ' · ' + esc(mal.label) + '</span></div>' +
        '<div class="set-control"><div class="seg"><button type="button" class="' + (st.gender === 'female' ? 'on' : '') + '" data-act="set-gender" data-v="female">' + esc(fem.name) + '</button><button type="button" class="' + (st.gender === 'male' ? 'on' : '') + '" data-act="set-gender" data-v="male">' + esc(mal.name) + '</button></div></div></div>' +
      '<div class="set-row"><div class="set-label"><b>기본 배속</b><span>문제·해설 음성에 바로 적용돼요</span></div>' +
        '<div class="set-control"><div class="seg">' + segRate() + '</div></div></div>' +
      '<div class="set-row"><div class="set-label"><b>자동 낭독</b><span>문제 화면에 들어오면 아나운서 음성을 자동으로 재생해요</span></div>' +
        '<div class="set-control"><button type="button" class="toggle ' + (st.autoRead ? 'on' : '') + '" data-act="toggle-autoread" role="switch" aria-checked="' + (st.autoRead ? 'true' : 'false') + '" aria-label="자동 낭독"></button></div></div>' +
      '<div class="set-row" id="setAutoNextRow"><div class="set-label"><b>자동 넘김 / 반복 재생</b><span>' + (st.autoNext ? '⏭ 문제 자동 넘김 — 해설이 끝나면 1.6초 뒤 다음 문제로 넘어가요' : '🔁 문제 반복 재생 — 해설이 끝나면 다음 문제로 넘어가지 않고 이 문제를 계속 반복해서 읽어 드려요') + '</span></div>' +
        '<div class="set-control"><button type="button" class="toggle ' + (st.autoNext ? 'on' : '') + '" data-act="toggle-autonext" role="switch" aria-checked="' + (st.autoNext ? 'true' : 'false') + '" aria-label="문제 자동 넘김 / 문제 반복 재생"></button></div></div>' +
      '<div class="set-row" id="setExplainModeRow"><div class="set-label"><b>해설 듣기</b><span>전체 해설 · 틀린 것만 · 끄기 중 하나를 골라요 · 화면 해설 카드는 그대로 보여요</span></div>' +
        '<div class="set-control"><div class="ex-toggles set-explain-toggles" id="setExplainSeg" role="group" aria-label="해설 듣기">' + explainToggleHTML('set') + '</div></div></div>' +
      '<div class="set-row"><div class="set-label"><b>음성 답하기</b><span>강의모드에서 “참 / 거짓”으로 답해요</span></div>' +
        '<div class="set-control"><button type="button" class="toggle ' + (st.voice ? 'on' : '') + '" data-act="toggle-voice" role="switch" aria-checked="' + (st.voice ? 'true' : 'false') + '" aria-label="음성 답하기"></button></div></div>' +
      '<div class="set-row goal-row"><div class="set-label"><b>하루 목표 문제 수</b><span>' + goalMin() + '~' + goalMax() + '문제 · 홈의 오늘 목표 링에 반영돼요</span></div>' +
        '<div class="set-control"><div class="seg goal-seg">' + segGoal() + '</div></div>' +
        '<div class="goal-custom"><label class="af-label" for="goalCustomInput">직접 입력(' + goalMin() + '~' + goalMax() + '문제)</label>' +
          '<div class="goal-custom-row"><input id="goalCustomInput" class="af-input" type="number" inputmode="numeric" min="' + goalMin() + '" max="' + goalMax() + '" step="1" data-allow-select value="' + st.goal + '">' +
          '<button type="button" class="btn navy" id="goalCustomSave" data-act="goal-custom-save">저장</button></div>' +
          '<div class="goal-preview" id="goalPreview">' + esc(goalPaceText(st.goal)) + '</div></div></div>';
    // ③-2 학습 화면 — 학습 화면 테마 · 출제 순서 (학습 화면 ⚙️ 시트와 같은 설정 · 같은 set-study-theme / set-order-mode 동작 재사용 · localStorage 저장)
    //   · 테마 3종: 1호 딥 네이비 / 로열 블루 / 밝은 블루 · 2호 딥 포레스트 / 에메랄드 / 밝은 그린 (1줄 균등 3열)
    //   · 출제 순서 2종: 랜덤(기본) / 순서대로 (1줄 균등 2열) — ⚙️ 시트와 S.settings 를 함께 읽어 항상 같은 선택값을 보여 준다
    var curTheme = studyTheme();
    var setThemeBtns = studyThemeOptions().map(function (o) {
      var on = curTheme === o.id;
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-act="set-study-theme" data-v="' + o.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(o.label) + '</button>';
    }).join('');
    var curOrder = orderMode();
    var setOrderBtns = orderModeOptions().map(function (o) {
      var on = curOrder === o.id;
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-act="set-order-mode" data-v="' + o.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(o.label) + '</button>';
    }).join('');
    var curDiff = diffMode();
    var setDiffBtns = diffSegHtml();
    var diffNote = curDiff === 'all'
      ? '하·중·상 골고루 섞어 출제해요 · 하나를 고르면 그 난이도 문항만 출제해요'
      : diffLabel(curDiff) + ' 난이도 문항만 출제해요 · 일반 풀이와 🎬 강의에 함께 적용돼요';
    var displayHtml = '<section class="section" id="setDisplay"><div class="section-head"><h2 class="section-title">학습 화면 <small>테마 · 출제 순서 · 난이도</small></h2></div>' +
        '<div class="card set-card set-display-card" id="setThemeCard"><div class="set-display-row">' +
          '<div class="set-label"><b>앱 테마</b><span>앱 전체 색상을 바꿔요 · 탭 한 번으로 저장</span></div>' +
          '<div class="seg set-display-seg set-theme-seg" id="studyThemeSeg" role="group" aria-label="앱 테마">' + setThemeBtns + '</div>' +
        '</div></div>' +
        '<div class="card set-card set-display-card" id="setOrderCard"><div class="set-display-row">' +
          '<div class="set-label"><b>출제 순서</b><span>' + (curOrder === 'seq' ? '단원 안 문항을 1번부터 차례대로 출제해요' : '새로 들어갈 때마다 단원 안 문항을 새로 섞어 출제해요') + '</span></div>' +
          '<div class="seg set-display-seg set-order-seg" id="studyOrderSeg" role="group" aria-label="출제 순서">' + setOrderBtns + '</div>' +
        '</div></div>' +
        '<div class="card set-card set-display-card" id="setDifficultyCard"><div class="set-display-row">' +
          '<div class="set-label"><b>난이도</b><span id="setDifficultyNote">' + esc(diffNote) + '</span></div>' +
          '<div class="seg set-display-seg set-diff-seg" id="studyDifficultySeg" role="group" aria-label="난이도">' + setDiffBtns + '</div>' +
        '</div></div>' +
      '</section>';
    // ⑤ 숨긴 문제 — 내 화면에서만 제외한 문항 목록 · 개별 복원 / 전체 복원
    var hMapS = S.hidden || {};
    var hIdsS = Object.keys(hMapS);
    var hOpenS = !!S.hiddenOpen;
    var hRowsS = '';
    if (hIdsS.length) {
      hRowsS = hIdsS.map(function (id) { return hMapS[id] || { id: id }; }).sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); }).map(function (h) {
        var bits = [];
        if (h.subject) bits.push(h.subject);
        if (h.unit) bits.push(h.unit);
        bits.push(h.qt === 'calc' ? '계산형' : h.qt === 'short' ? '주관식' : 'O/X');
        return '<div class="hidden-row" data-id="' + esc(h.id) + '">' +
          '<div class="hidden-row-main"><span class="hidden-row-meta">' + esc(bits.join(' · ')) + '</span>' +
            '<span class="hidden-row-q">' + esc(h.q || '(문장 미리보기 없음)') + '</span></div>' +
          '<button type="button" class="btn navy sm hidden-restore-btn" data-act="hidden-restore" data-id="' + esc(h.id) + '">복원</button>' +
        '</div>';
      }).join('');
    }
    var hiddenHtml = '<section class="section" id="setHidden"><div class="section-head"><h2 class="section-title">숨긴 문제 <small>내 화면에서만 제외</small></h2>' +
        (hIdsS.length ? '<button type="button" class="section-link" id="hiddenRestoreAllBtn" data-act="hidden-restore-all">전체 복원</button>' : '') + '</div>' +
      '<div class="card set-card hidden-card" id="hiddenCard">' +
        '<button type="button" class="set-link hidden-toggle" id="hiddenToggleBtn" data-act="hidden-toggle" aria-expanded="' + (hOpenS ? 'true' : 'false') + '">' +
          '<span class="hidden-toggle-main"><b>👁 숨긴 문제 보기 (' + fmt(hIdsS.length) + '개)</b>' +
            '<small>' + (hIdsS.length ? (hOpenS ? '눌러서 접기' : '눌러서 목록 보기 · 개별 복원') : '아직 숨긴 문제가 없어요') + '</small></span>' +
          '<span class="set-chev" aria-hidden="true">' + (hOpenS ? '⌄' : '›') + '</span></button>' +
        (hOpenS && hIdsS.length ? '<div class="hidden-list" id="hiddenList">' + hRowsS + '</div>' : '') +
      '</div></section>';
    return '<div class="screen narrow settings-screen" id="settingsScreen">' +
      topbar({ title: '설정', sub: '결제 · 알람 · 학습 환경', gear: false }) +
      '<section class="section" id="setPlan"><div class="section-head"><h2 class="section-title">결제 · 이용권</h2></div>' +
        '<div class="card voucher-card" id="setPlanCard">' + planHtml + '</div></section>' +
      '<section class="section" id="setAlarm"><div class="section-head"><h2 class="section-title">학습 알람 <small>하루 1번</small></h2></div>' +
        '<div class="card set-card" id="alarmCard">' + alarmHtml + '</div></section>' +
      '<section class="section" id="setFree"><div class="section-head"><h2 class="section-title">무료 문제 안내</h2></div>' +
        '<div class="card set-card" id="freeCard">' + freeHtml + '</div></section>' +
      displayHtml +
      '<section class="section" id="setStudy"><div class="section-head"><h2 class="section-title">학습 환경</h2></div>' +
        '<div class="card set-card" id="studyCard">' + studyHtml + '</div></section>' +
      hiddenHtml +
      '<section class="section" id="setAccount"><div class="section-head"><h2 class="section-title">계정 · 법적 고지</h2></div>' +
        '<div class="card set-card">' +
          '<div class="set-row" style="padding:0"><button type="button" class="set-link" id="setAccountBtn" data-act="go" data-href="#/auth">계정 · 로그인/회원가입 <span class="set-chev" aria-hidden="true">›</span></button></div>' +
          '<div class="set-row" style="padding:0"><button type="button" class="set-link" id="setLegalBtn" data-act="go" data-href="#/legal">법적 고지 (약관·개인정보·환불) <span class="set-chev" aria-hidden="true">›</span></button></div>' +
          '<div class="set-row" style="padding:0"><button type="button" class="set-link" id="setWelcomeBtn" data-act="go" data-href="#/welcome">🏠 대문 다시 보기 <span class="set-chev" aria-hidden="true">›</span></button></div>' +
        '</div></section>' +
      '<p class="fineprint">' + esc((S.meta && S.meta.appName) || S.meta.name) + ' · 설정은 이 기기에만 저장돼요.</p>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 앱 평가하기 (#/feedback)
  var FB_CATS = ['문제/해설', '음성', '디자인', '기능 제안', '기타'];

  function viewFeedback() {
    var u = S.fbUi;
    if (!u.cat) u.cat = FB_CATS[0];
    var stars = '';
    for (var i = 1; i <= 5; i++) {
      var on = i <= u.stars;
      stars += '<button type="button" class="star-btn' + (on ? ' on' : '') + '" data-act="fb-star" data-v="' + i + '" aria-label="' + i + '점" aria-pressed="' + (u.stars === i ? 'true' : 'false') + '">★</button>';
    }
    var cats = FB_CATS.map(function (c) {
      return '<button type="button" class="ask-type' + (u.cat === c ? ' on' : '') + '" data-act="fb-cat" data-v="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('');
    var url = String((S.meta && S.meta.storeReviewUrl) || '').trim();
    var reviewHtml;
    if (u.submitted) {
      reviewHtml = '<div class="fb-thanks" id="fbThanks"><div class="fb-thanks-ico">🙏</div><b>평가해 주셔서 감사합니다!</b><span>소중한 의견은 이 기기에 저장했어요.</span>' +
        (url ? (u.stars >= 4 ? '<button type="button" class="btn gold wide" id="storeReviewBtn" data-act="store-review">스토어에도 리뷰 남기기</button>' : '') : '<p class="fineprint" id="storeReviewNote">출시 후 스토어 리뷰로 연결됩니다.</p>') +
      '</div>';
    } else {
      reviewHtml = '<p class="fineprint" id="storeReviewNote">' + (url ? '별점 4~5점을 남기면 스토어 리뷰로도 이어드려요.' : '출시 후 스토어 리뷰로 연결됩니다.') + '</p>';
    }
    var list = (S.feedback || []).slice(0, 3).map(function (f) {
      return '<div class="fb-item"><b>★ ' + esc(f.stars) + '</b><span class="fb-cat">' + esc(f.category || '') + '</span><span>' + esc(f.text || '의견 없음') + '</span></div>';
    }).join('');
    return '<div class="screen narrow">' +
      topbar({ title: '앱 평가하기', sub: esc(S.meta.name) + '을(를) 평가해 주세요' }) +
      '<section class="card fb-card" id="fbCard">' +
        '<div class="fb-title">별점 <small>' + (u.stars ? u.stars + ' / 5' : '별을 눌러 주세요') + '</small></div>' +
        '<div class="fb-stars" role="group" aria-label="별점">' + stars + '</div>' +
        '<div class="fb-title">어떤 점을 알려 주시나요?</div>' +
        '<div class="ask-types">' + cats + '</div>' +
        '<div class="fb-title">한 줄 의견 <small>(선택)</small></div>' +
        '<textarea id="fbText" class="ask-textarea" rows="3" data-allow-select placeholder="좋았던 점·아쉬웠던 점을 한 줄로 남겨 주세요" aria-label="한 줄 의견">' + esc(u.text || '') + '</textarea>' +
        '<button type="button" class="btn navy wide" id="fbSubmit" data-act="fb-submit"' + (u.stars > 0 ? '' : ' disabled') + '>평가 제출</button>' +
      '</section>' +
      reviewHtml +
      (list ? '<section class="section"><div class="section-head"><h2 class="section-title">내가 남긴 평가 <small>' + (S.feedback || []).length + '개</small></h2></div>' + list + '</section>' : '') +
    '</div>';
  }

  function viewGuide() {
    var meta = S.meta;
    var feats2 = meta.features || {};
    var fem = audioDisplay('female'), mal = audioDisplay('male');
    var complete = meta.subjects.filter(function (s) { return s.audioComplete && s.total > 0; });
    var completeTxt = complete.length
      ? ', ' + complete.map(function (s) { return s.name + '는 ' + fmt(s.withAudio) + '/' + fmt(s.total); }).join(' · ') + ' 전부 음성 완비예요'
      : '';
    var audioLines;
    if (meta.withAudio > 0) {
      audioLines = '<li>' + esc(fem.label) + ' · ' + esc(mal.label) + '의 아나운서 녹음(.m4a)만 재생해요. 기계음 낭독은 쓰지 않아요.</li>' +
        '<li>음성이 준비된 문항은 ' + fmt(meta.withAudio) + '문항이고' + esc(completeTxt) + '.</li>' +
        '<li>음성이 없는 문항은 “🎧 아나운서 음성 준비 중”으로 표시되고 재생 버튼이 꺼져요.</li>';
    } else {
      audioLines = '<li>아직 아나운서 녹음이 준비되지 않았어요. 준비되면 자동으로 재생 버튼이 켜져요.</li>' +
        '<li>기계음 낭독(브라우저 음성 합성)은 쓰지 않아요 — 아나운서 녹음(.m4a)만 재생해요.</li>';
    }
    var blogHost = String((meta.ask && meta.ask.blogUrl) || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
    var roundSummary = meta.rounds.map(function (r) { return r.name + ' ' + r.subjects.length + '과목'; }).join(' · ');
    var unitTotal = meta.subjects.reduce(function (n, s) { return n + s.units.length; }, 0);
    return '<div class="screen narrow">' +
      topbar({ title: '학습 안내', sub: '채점 · 오답 · 음성 · 법령 기준' }) +
      '<section class="card pass-card">' +
        '<div class="pass-head"><span class="pass-round" style="background:var(--gold)">1</span><b style="font-size:15px;font-weight:800">' + passStreakGoal() + '번 맞혀 패스</b></div>' +
        '<ul class="pass-list"><li>같은 문제를 ' + passStreakGoal() + '번 연속 맞히면 “패스”가 돼요. 틀리면 연속 기록은 0으로 돌아가요.</li><li>패스한 문제는 과목 진행률에 반영돼요.</li></ul>' +
      '</section>' +
      '<section class="card pass-card">' +
        '<div class="pass-head"><span class="pass-round" style="background:var(--coral)">2</span><b style="font-size:15px;font-weight:800">오답노트</b></div>' +
        '<ul class="pass-list"><li>틀린 문제는 오답노트에 담기고, 같은 학습 안에서 <b>' + featInt('requeueMin', 3) + '~' + featInt('requeueMax', 5) + '문제 뒤에 자동으로 다시</b> 나와요.</li><li>오답노트에서 맞히면 오답노트에서 지워져요. 일반 학습에서 ' + passStreakGoal() + '번 연속 맞혀도 패스와 함께 지워져요.</li></ul>' +
      '</section>' +
      '<section class="card pass-card">' +
        '<div class="pass-head"><span class="pass-round" style="background:var(--emerald)">3</span><b style="font-size:15px;font-weight:800">아나운서 음성</b></div>' +
        '<ul class="pass-list">' + audioLines + '</ul>' +
      '</section>' +
      '<section class="card pass-card">' +
        '<div class="pass-head"><span class="pass-round" style="background:var(--navy)">4</span><b style="font-size:15px;font-weight:800">법령 기준 · 출처</b></div>' +
        '<ul class="pass-list"><li>문항마다 핵심 기출문제·자체제작, 출제연도와 출제 횟수, 법령 기준일을 확인된 문항만 표시해요. 지어내지 않아요.</li><li>법령이 바뀐 문항은 현행 기준으로 고쳐 두었어요.</li></ul>' +
      '</section>' +
      '<section class="card pass-card">' +
        '<div class="pass-head"><span class="pass-round" style="background:var(--gold)">5</span><b style="font-size:15px;font-weight:800">🦉 부엉이에게 질문·오류제보</b></div>' +
        '<ul class="pass-list"><li>문제 풀이 화면의 <b>🦉 부엉이에게 질문·오류제보</b> 버튼을 누르면 문항 ID·과목/단원·지문이 자동으로 붙어요.</li><li>시험 종류 칩은 지금 <b>' + esc(meta.name) + '</b>로 고정돼 있고, 유형은 <b>' + esc((meta.ask.types || []).join(' / ')) + '</b> 중에 고르면 위 양식 그대로 <code>[시험: ' + esc(meta.name) + '] / [과목: …] / [단원: …] / [문항ID: …] / [유형: …]</code> 태그가 맨 위에 붙어요.</li><li><b>질문 기록 저장</b>을 누르면 이 기기에 저장돼 <b>내 학습 › 내가 남긴 질문</b>에서 “답변 대기”로 확인할 수 있어요.</li><li><b>블로그 질문 게시판으로 보내기</b>를 누르면 위 태그·질문·지문이 클립보드에 복사되고 ' + esc(blogHost) + ' 질문 게시판이 새 창으로 열려요.</li></ul>' +
      '</section>' +
      '<section class="card pass-card" id="guideSrs">' +
        '<div class="pass-head"><span class="pass-round" style="background:var(--navy-3)">6</span><b style="font-size:15px;font-weight:800">🔄 망각곡선 자동 복습 · 🎯 합격 준비도</b></div>' +
        '<ul class="pass-list">' +
          '<li><b>망각곡선 자동 복습(간격 반복)</b> — 풀고 나면 해설 아래 칩으로 다음 복습일을 알려줘요. 정답 1회 → 내일 · 2회 연속 → 3일 뒤 · 3회 연속 → 7일 뒤 · 4회 이상 → 14·28·56·60일(최대 60일). 틀리면 오늘 바로 복습 대상이 돼요.</li>' +
          '<li>홈의 <b>오늘의 망각곡선 복습</b> 카드나 내 학습의 <b>오늘 / 내일 / 장기 기억</b> 요약에서 복습 대기 문항을 확인하고, 1탭으로 복습을 시작해요. 복습 일정은 시험마다 따로 저장돼요.</li>' +
          '<li><b>합격 준비도</b> — 빈출도와 최근 학습 기록을 종합한 참고 지표예요. 실제 시험 점수를 보장하지 않아요.</li>' +
          (achNoFailCut(achPcOf())
            ? '<li>이 시험은 <b>과목별 과락이 없어요</b> — 전 과목 평균 ' + achPassLineFrom(achPcOf()) + '점 이상이면 합격이에요. 푼 문항이 없으면 점수를 만들지 않고 “풀기 시작하면 계산돼요”로 안내해요.</li>'
            : '<li>절대평가 회차(1차) 과목의 최근 정답률이 40% 미만이면 그 과목 막대 옆에 <b>⚠ 과락 위험</b> 배지가 붙어요. 푼 문항이 없으면 점수를 만들지 않고 “풀기 시작하면 계산돼요”로 안내해요.</li>') +
        '</ul>' +
      '</section>' +
      '<p class="fineprint">' + esc(meta.name) + ' ' + roundSummary + ' · ' + unitTotal + '단원 ' + fmt(meta.total) + '문항 (OX ' + fmt(meta.counts.ox) + ' · 계산 ' + fmt(meta.counts.calc) + ' · 단답 ' + fmt(meta.counts.short) + ')</p>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 화면: 시험 정보 (#/exam-info)
  function viewExamInfo() {
    function rangeHtml(s) { return esc(s).replace(/~/, '~<wbr>'); }
    var sch = S.meta.schedule || { sessions: {} };
    var pc = S.meta.passCriteria || { rounds: {} };
    var rnames = roundNames();
    var schedRounds = rnames.filter(function (r) { return !!sessionOf(r); });
    if (!schedRounds.length) schedRounds = rnames;
    function roundTitle() { return S.meta.exam.round ? '제' + S.meta.exam.round + '회(' + S.meta.exam.year + '년)' : (S.meta.exam.year + '년'); }
    function roundTag() { return S.meta.exam.round ? '제' + S.meta.exam.round + '회' : (S.meta.exam.year + '년'); }
    function dayCard(round, idx) {
      var sess = sessionOf(round) || {};
      var cls = 'iday ' + (idx === 0 ? 'r1' : idx === 1 ? 'r2' : 'r3');
      if (sessHasDate(sess)) {
        return '<div class="' + cls + '">' +
          '<div class="iday-round">' + esc(round) + ' 시험 · ' + esc(roundTag()) + '</div>' +
          '<div class="iday-dday">' + ddayText(sess.examDate) + '</div>' +
          '<div class="iday-date">' + dateLabel(sess.examDate) + ' (' + esc(sess.examDay || '') + ')</div>' +
          '<div class="iday-reg">정기접수 ' + esc(sess.regLabel || '확인 중') + '</div>' +
          '</div>';
      }
      return '<div class="' + cls + '">' +
        '<div class="iday-round">' + esc(round) + ' 시험 · ' + esc(roundTag()) + '</div>' +
        '<div class="iday-dday tbd">일정 확인 중</div>' +
        '<div class="iday-date">공식 시행계획 공고 대기</div>' +
        '<div class="iday-reg">정기접수 확인 중</div>' +
        '</div>';
    }
    function passCard(round, idx) {
      var p = (pc.rounds || {})[round];
      if (!p) return '';
      return '<section class="card pass-card' + roundPassCls(round) + '">' +
        '<div class="pass-head"><span class="pass-round">' + esc(round) + '</span><span class="pass-type">' + esc(p.type) + '</span></div>' +
        '<ul class="pass-list">' + (p.lines || []).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
        '<div class="pass-note">' + esc(p.note) + '</div>' +
        '</section>';
    }
    function schedCell(sess, key, labelKey) {
      var s = sess || {};
      if (key === 'examDate') {
        if (!sessHasDate(s)) return '<td>확인 중</td>';
        return '<td class="now"><b>' + dateLabel(s.examDate) + ' (' + esc(s.examDay || '') + ')</b><span>' + ddayText(s.examDate) + '</span></td>';
      }
      if (key === 'announce') {
        if (s.announceDate) return '<td><b>' + esc(s.announceLabel || '') + '</b><span>' + esc(s.announceTitle || '') + '</span></td>';
        if (s.announceLabel && !/확인/.test(s.announceLabel)) return '<td><b>' + esc(s.announceLabel) + '</b><span>' + esc(s.announceTitle || '') + '</span></td>';
        return '<td>확인 중</td>';
      }
      var v = s[labelKey];
      return '<td>' + (v ? rangeHtml(v) : '확인 중') + '</td>';
    }
    var tableHead = '<tr><th>구분</th>' + schedRounds.map(function (r) { return '<th>' + esc(r) + '</th>'; }).join('') + '</tr>';
    var tableRows =
      '<tr><th>시험일</th>' + schedRounds.map(function (r) { return schedCell(sessionOf(r), 'examDate'); }).join('') + '</tr>' +
      '<tr><th>정기 접수</th>' + schedRounds.map(function (r) { return schedCell(sessionOf(r), 'reg', 'regLabel'); }).join('') + '</tr>' +
      '<tr><th>빈자리 접수</th>' + schedRounds.map(function (r) { return schedCell(sessionOf(r), 'extra', 'extraLabel'); }).join('') + '</tr>' +
      '<tr><th>합격 발표</th>' + schedRounds.map(function (r) { return schedCell(sessionOf(r), 'announce'); }).join('') + '</tr>';
    var subjLinks = S.meta.rounds.map(function (r) {
      var subs = r.subjects.map(function (si) { return S.meta.subjects[si]; }).filter(Boolean);
      if (!subs.length) return '';
      return '<div class="round-block" style="margin-top:10px"><div class="round-head"><span class="round-pill' + roundPillCls(r.name) + '">' + esc(r.name) + '</span>' +
        '<span class="round-name">' + esc(subs.map(function (s) { return s.name; }).join(' · ')) + '</span></div>' +
        '<div class="subj-cta-list">' + subs.map(function (su) {
          return '<button type="button" class="subj-cta" data-act="go" data-href="#/subject/' + su.si + '"><b>' + esc(su.name) + '</b><span>' + fmt(visibleSubjectTotal(su)) + '문항 ›</span><span class="chev" aria-hidden="true">›</span></button>';
        }).join('') + '</div></div>';
    }).join('');
    var passCards = S.meta.rounds.map(function (r, i) { return passCard(r.name, i); }).join('');
    var subTitle = (S.meta.exam.round ? '제' + S.meta.exam.round + '회 · ' : '') + S.meta.exam.year + '년 ' + S.meta.name;
    return '<div class="screen narrow">' +
      topbar({ title: '시험 정보', sub: subTitle }) +
      '<div class="info-hero' + (schedRounds.length === 1 ? ' single' : '') + '">' + schedRounds.map(function (r, i) { return dayCard(r, i); }).join('') + '</div>' +
      '<section class="card set-card" style="padding:6px 16px 8px;margin-top:12px">' +
        '<div class="set-row" style="border-bottom:1px solid var(--line);padding:12px 0 10px"><div class="set-label"><b>📅 ' + esc(roundTitle()) + ' 공식 일정</b><span>' + esc(sch.basis || '') + '</span></div></div>' +
        '<table class="sched-table"><thead>' + tableHead + '</thead><tbody>' + tableRows + '</tbody></table>' +
        '<p class="fineprint" style="margin:8px 0 8px">' + esc(sch.caution || '') + '</p>' +
      '</section>' +
      (passCards ? '<div class="section-head" style="margin-top:20px"><h2 class="section-title">합격 기준</h2></div>' +
      '<div class="pass-grid' + (rnames.length === 1 ? ' single' : '') + '">' + passCards + '</div>' : '') +
      '<div class="section-head" style="margin-top:20px"><h2 class="section-title">과목 구성 <small>누르면 해당 과목으로 이동</small></h2></div>' +
      '<div class="card" style="padding:4px 16px 14px">' + (subjLinks || '<p class="fineprint" style="margin:12px 4px">과목 구성 준비 중</p>') + '</div>' +
      '<p class="fineprint">근거: 합격 기준 — ' + esc(pc.basis || '시행계획 공고') + ' / 일정 — ' + esc(sch.basis || '공고 확인 중') + '. 접수·시험 일정과 선발예정인원·응시료는 최종 시행계획 공고에서 다시 확인해 주세요.</p>' +
    '</div>';
  }

  // ───────────────────────────────────────────────────── 바텀시트
  function openSheet(kind) { S.sheet = { kind: kind }; renderSheet(); }
  function closeSheet() { S.sheet = null; renderSheet(); }

  function openAsk() {
    var s = S.session;
    if (!s || !s.queue.length) return;
    var e = s.queue[0], it = e.it;
    var su = S.meta.subjects[e.si];
    var un = su && su.units[e.ui];
    S.sheet = {
      kind: 'ask',
      data: { type: (S.meta.ask.types || ['질문'])[0], text: '', visibility: 'private' },
      ref: {
        exam: S.meta.name,
        itemId: it.id, si: e.si, ui: e.ui,
        subject: su ? su.name : '', unit: un ? un.name : '', round: su ? su.round : '',
        q: it.q, qt: it.qt,
      },
      idCopied: null,
    };
    renderSheet();
    setTimeout(function () { var ta = document.getElementById('askInput'); if (ta) ta.focus(); }, 60);
    // ① 현재 문제 번호 자동 복사(있을 때) — 시트를 연 직후 문항 ID를 클립보드에 복사하고 칩으로 알려 준다
    var refNow = S.sheet.ref;
    if (refNow && refNow.itemId && !refNow.general && refNow.itemId !== '일반') {
      copyText(refNow.itemId).then(function (ok) {
        if (!S.sheet || S.sheet.kind !== 'ask' || S.sheet.ref !== refNow) return;
        S.sheet.idCopied = !!ok;
        var elC = document.getElementById('askIdCopied');
        if (elC) {
          elC.classList.add(ok ? 'ok' : 'fail');
          elC.textContent = ok ? '✅ 문제 번호 복사됨' : '📋 문제 번호 — 아래 버튼으로 복사';
        }
      });
    }
  }

  function openAskGeneral() {
    S.sheet = {
      kind: 'ask',
      data: { type: (S.meta.ask.types || ['질문'])[0], text: '', visibility: 'private' },
      ref: {
        exam: S.meta.name, general: true,
        itemId: '일반', si: null, ui: null,
        subject: '전체', unit: '공통', round: '', q: '', qt: '',
      },
      idCopied: null,
    };
    renderSheet();
    setTimeout(function () { var ta = document.getElementById('askInput'); if (ta) ta.focus(); }, 60);
  }

  function copyText(t) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(t).then(function () { return true; }).catch(function () { return fallbackCopy(t); });
      }
    } catch (e) {}
    return Promise.resolve(fallbackCopy(t));
  }
  function fallbackCopy(t) {
    try {
      var ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function askTextNow() {
    var el = document.getElementById('askInput');
    if (el && S.sheet && S.sheet.data) S.sheet.data.text = el.value;
    return String((S.sheet && S.sheet.data && S.sheet.data.text) || '').trim();
  }

  function pushQuestion(text, channel) {
    var ref = S.sheet.ref;
    var rec = {
      qid: 'q' + Date.now() + Math.floor(Math.random() * 1000),
      exam: ref.exam || S.meta.name,
      itemId: ref.itemId, si: ref.si, ui: ref.ui, subject: ref.subject, unit: ref.unit,
      q: String(ref.q || '').slice(0, 220), type: S.sheet.data.type, text: text,
      visibility: askVisOf(),
      createdAt: Date.now(), status: 'waiting', channel: channel,
    };
    S.questions.unshift(rec);
    saveQuestions();
    return rec;
  }

  // ───── 🦉 부엉이에게 질문하기 — 공개/비공개 선택 · 전용 이메일(mailto) · 질문 내용 복사
  //   · 티스토리는 외부 비공개 글쓰기 API가 없어서, 질문은 메일(1:1 접수) 또는 복사로 받는다.
  //   · 받을 주소 = config(S.meta.ask.email · S.meta.legal.supportEmail) 중 실제 이메일 형식만 사용(placeholder 무시)
  //     → 없으면 받는 사람이 빈 `mailto:?subject=…&body=…` 안전 폴백.
  function askSupportEmail() {
    var a = (S.meta && S.meta.ask) || {};
    var lg = (S.meta && S.meta.legal) || {};
    var cands = [a.email, a.supportEmail, a.contactEmail, lg.supportEmail];
    for (var i = 0; i < cands.length; i++) {
      var v = String(cands[i] || '').trim();
      if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(v)) return v;
    }
    return '';
  }
  function askVisOf() {
    var d = (S.sheet && S.sheet.data) || {};
    return d.visibility === 'public' ? 'public' : 'private';
  }
  function askVisLabel(v) { return v === 'public' ? '공개 FAQ 허용(익명)' : '비공개로만 답변받기'; }
  function askComposeBlock(ref, type, vis, text) {
    var lines = [askTags(ref || {}, type), '[답변 방식] ' + askVisLabel(vis), '[질문] ' + text];
    if (ref && ref.q) lines.push('[지문] ' + ref.q);
    return lines.join('\n');
  }
  function askMailtoUrl() {
    if (!S.sheet || S.sheet.kind !== 'ask') return '';
    var ref = S.sheet.ref || {};
    var type = (S.sheet.data && S.sheet.data.type) || '';
    var vis = askVisOf();
    var text = askTextNow();
    var email = askSupportEmail();
    var subj = '[부엉이 질문] ' + (ref.exam || S.meta.name) + (ref.itemId && !ref.general ? ' · ' + ref.itemId : '') + (type ? ' · ' + type : '');
    var body = askComposeBlock(ref, type, vis, text);
    return 'mailto:' + email + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body);
  }
  function askMail() {
    if (!S.sheet || S.sheet.kind !== 'ask') return;
    var text = askTextNow();
    if (!text) { toast('질문 내용을 먼저 적어 주세요.'); var ta = document.getElementById('askInput'); if (ta) ta.focus(); return; }
    var vis = askVisOf();
    pushQuestion(text, 'email');
    var url = askMailtoUrl();
    S.askLastMailto = url;
    closeSheet();
    try {
      var a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } catch (e) { try { location.href = url; } catch (e2) {} }
    toast(askSupportEmail() ? '메일 앱에 질문을 담았어요 — 보내기를 누르면 접수돼요.' : '메일 앱에 질문을 담았어요 — [질문 내용 복사]로도 보낼 수 있어요.');
    render();
  }
  function askCopyAll() {
    if (!S.sheet || S.sheet.kind !== 'ask') return;
    var text = askTextNow();
    if (!text) { toast('질문 내용을 먼저 적어 주세요.'); var ta = document.getElementById('askInput'); if (ta) ta.focus(); return; }
    var ref = S.sheet.ref;
    var block = askComposeBlock(ref, S.sheet.data.type, askVisOf(), text);
    pushQuestion(text, 'copy');
    S.askLastBlock = block;
    closeSheet();
    copyText(block).then(function (ok) {
      toast(ok ? '질문 내용을 복사했어요 — 이메일·블로그 질문 게시판에 붙여넣어 주세요.' : '복사하지 못했어요 — 질문 내용을 길게 눌러 직접 복사해 주세요.');
      render();
    });
  }
  function askCopyId() {
    if (!S.sheet || S.sheet.kind !== 'ask') return;
    var ref = S.sheet.ref || {};
    if (!ref.itemId || ref.general || ref.itemId === '일반') { toast('현재 문항이 없어 문제 번호가 없어요.'); return; }
    copyText(ref.itemId).then(function (ok) {
      toast(ok ? '문제 번호를 복사했어요 — ' + ref.itemId : '문제 번호를 복사하지 못했어요.');
      if (ok && S.sheet && S.sheet.ref === ref) S.sheet.idCopied = true;
      var elC = document.getElementById('askIdCopied');
      if (elC) {
        elC.classList.toggle('ok', !!ok);
        elC.textContent = ok ? '✅ 문제 번호 복사됨' : '📋 문제 번호 — 아래 버튼으로 복사';
      }
    });
  }

  function askTags(ref, type) {
    var fmtStr = (S.meta.ask && S.meta.ask.tagFormat) || '[시험: {exam}] / [과목: {subject}] / [단원: {unit}] / [문항ID: {itemId}] / [유형: {type}]';
    return fmtStr
      .replace('{exam}', ref.exam || S.meta.name)
      .replace('{subject}', ref.subject || '')
      .replace('{unit}', ref.unit || '')
      .replace('{itemId}', ref.itemId || '')
      .replace('{type}', type || '');
  }

  function askSave() {
    if (!S.sheet || S.sheet.kind !== 'ask') return;
    var text = askTextNow();
    if (!text) { toast('질문 내용을 먼저 적어 주세요.'); var ta = document.getElementById('askInput'); if (ta) ta.focus(); return; }
    pushQuestion(text, 'local');
    closeSheet();
    toast('질문 기록을 저장했어요 — 내 학습 › 내가 남긴 질문에서 확인해요.');
    render();
  }

  function askToBlog() {
    if (!S.sheet || S.sheet.kind !== 'ask') return;
    var text = askTextNow();
    if (!text) { toast('질문 내용을 먼저 적어 주세요.'); var ta = document.getElementById('askInput'); if (ta) ta.focus(); return; }
    var ref = S.sheet.ref;
    var blogUrl = (S.meta.ask && S.meta.ask.blogUrl) || '';
    var blogHost = blogUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
    var block = askComposeBlock(ref, S.sheet.data.type, askVisOf(), text) +
      '\n(' + blogHost + ' 질문 게시판에 남겨 주세요)';
    pushQuestion(text, 'blog');
    S.askLastBlock = block;
    closeSheet();
    try { window.open(blogUrl, '_blank', 'noopener'); } catch (e) {}
    copyText(block).then(function (ok) {
      toast(ok ? '질문을 복사했어요 — 블로그 질문 게시판에 붙여넣어 주세요.' : '블로그를 열었어요 — 질문 내용을 직접 복사해 붙여넣어 주세요.');
      render();
    });
  }

  function renderSheet() {
    var root = document.getElementById('sheetRoot');
    if (!root) return;
    if (!S.sheet) { root.innerHTML = ''; return; }
    var k = S.sheet.kind;
    var inner = '';
    if (k === 'goal') {
      var goal = S.settings.goal;
      inner = '<div class="sheet-grip"></div><h3>오늘의 목표</h3>' +
        '<p class="sheet-sub">하루에 풀 문제 수를 골라 주세요. 홈의 오늘 목표 링에 바로 반영돼요.</p>' +
        '<div class="sheet-opts">' + goalOptions().concat([100]).filter(function (v, i, a) { return a.indexOf(v) === i; }).map(function (n) {
          return '<button type="button" class="sheet-opt ' + (goal === n ? 'on' : '') + '" data-act="goal-pick" data-v="' + n + '">' + n + '문제<small>' + (goal === n ? '선택 중' : '') + '</small></button>';
        }).join('') + '</div>' +
        '<div class="goal-custom"><label class="af-label" for="goalSheetInput">직접 입력(' + goalMin() + '~' + goalMax() + '문제)</label>' +
          '<div class="goal-custom-row"><input id="goalSheetInput" class="af-input" type="number" inputmode="numeric" min="' + goalMin() + '" max="' + goalMax() + '" step="1" data-allow-select value="' + goal + '">' +
          '<button type="button" class="btn navy" id="goalSheetSave" data-act="goal-custom-save">저장</button></div>' +
          '<div class="goal-preview" id="goalPreview">' + esc(goalPaceText(goal)) + '</div></div>';
    } else if (k === 'listener') {
      var groups = '';
      S.meta.subjects.forEach(function (su) {
        if (!su.oxWithAudio) return;
        var units = su.units.filter(function (u) { return u.oxWithAudio > 0; });
        groups += '<div class="sheet-group-title">' + esc(su.round + ' · ' + su.name) + ' <span style="font-weight:700;color:var(--faint)">(' + units.length + '단원)</span></div>';
        groups += units.map(function (u) {
          var on = S.settings.listenSi === su.si && S.settings.listenUi === u.ui;
          return '<button type="button" class="sheet-opt ' + (on ? 'on' : '') + '" data-act="listen-pick" data-si="' + su.si + '" data-ui="' + u.ui + '">' + esc(u.name) +
            '<small>OX ' + fmt(u.oxWithAudio) + ' · 🎧 ' + fmt(u.oxWithAudio) + '/' + fmt(u.ox) + '</small></button>';
        }).join('');
      });
      var complete = S.meta.subjects.filter(function (s) { return s.audioComplete && s.total > 0; });
      var subTxt = '아나운서 음성(OX)이 있는 단원만 골라 풀 수 있어요.' + (complete.length ? ' ' + complete.map(function (s) { return s.name; }).join(' · ') + '는 전부 음성 완비!' : '');
      inner = '<div class="sheet-grip"></div><h3>귀로 들을 단원</h3>' +
        '<p class="sheet-sub">' + esc(subTxt) + '</p>' +
        '<div class="sheet-opts">' + (groups || '<p class="fineprint">아직 음성 O/X 단원이 없어요.</p>') + '</div>';
    } else if (k === 'reset') {
      inner = '<div class="sheet-grip"></div><h3>학습 기록 초기화</h3>' +
        '<p class="sheet-sub">' + passStreakGoal() + '번 맞혀 패스 · 학습 중 · 오답노트 · 오늘 푼 문제가 모두 지워져요. 되돌릴 수 없어요.</p>' +
        '<div class="sheet-actions"><button type="button" class="btn soft grow" data-act="close-sheet">취소</button>' +
        '<button type="button" class="btn coral grow" data-act="reset-confirm">초기화</button></div>';
    } else if (k === 'withdraw') {
      var wdOk = !!(S.sheet && S.sheet.wdOk);
      inner = '<div class="sheet-grip"></div><h3>회원 탈퇴</h3>' +
        '<p class="sheet-sub">탈퇴하면 이 기기의 아래 데이터가 지워져요. 되돌릴 수 없어요.</p>' +
        '<ul class="wd-list">' +
          '<li>로컬 계정 정보 (이메일·로그인 상태)</li>' +
          '<li>이벤트·마케팅 수신 동의 등 선택 동의</li>' +
          '<li>내가 남긴 질문 · 앱 평가 기록</li>' +
          '<li>이용권 테스트 상태 · 학습 설정</li>' +
          '<li>학습 진도 · 오답노트 (이 기기)</li>' +
        '</ul>' +
        '<label class="af-label" for="withdrawConfirm">확인을 위해 "탈퇴"라고 입력해 주세요</label>' +
        '<input id="withdrawConfirm" class="af-input" type="text" data-allow-select autocomplete="off" placeholder="탈퇴" value="' + esc((S.sheet && S.sheet.wdText) || '') + '">' +
        '<div class="sheet-actions">' +
          '<button type="button" class="btn soft grow" data-act="close-sheet">취소</button>' +
          '<button type="button" class="btn coral grow" id="withdrawConfirmBtn" data-act="withdraw-confirm"' + (wdOk ? '' : ' disabled') + '>회원 탈퇴</button>' +
        '</div>';
    } else if (k === 'plancancel') {
      var cpl = planOf(S.settings.plan) || {};
      var cexp = S.settings.planExpiresAt ? dateLabel(S.settings.planExpiresAt) : '';
      inner = '<div class="sheet-grip"></div><h3>구독 해지(미리보기)</h3>' +
        '<p class="sheet-sub">' + (cpl.autoRenew
          ? '해지하면 다음 결제가 중단되고, 이미 결제한 기간의 만료일(' + esc(cexp) + ')까지 이용할 수 있어요.'
          : '이용권을 해지하면 ' + esc(cexp) + '까지 이용할 수 있어요. 남은 기간 환불은 환불·청약철회 정책에 따라요.') +
        ' 지금은 미리보기라 실제 결제·환불은 일어나지 않아요.</p>' +
        '<div class="sheet-actions">' +
          '<button type="button" class="btn soft grow" data-act="close-sheet">유지하기</button>' +
          '<button type="button" class="btn coral grow" id="planCancelConfirmBtn" data-act="plan-cancel-confirm">해지하기(미리보기)</button>' +
        '</div>';
    } else if (k === 'ask') {
      var ref = S.sheet.ref;
      var types = (S.meta.ask && S.meta.ask.types) || ['질문'];
      var vis = askVisOf();
      var askTo = askSupportEmail();
      var hasId = !!(ref.itemId && !ref.general && ref.itemId !== '일반');
      var idChipTxt = S.sheet.idCopied === true ? '✅ 문제 번호 복사됨' : (S.sheet.idCopied === false ? '📋 문제 번호 — 아래 버튼으로 복사' : '📋 문제 번호 자동 복사 중…');
      var refBlock;
      if (ref.general) {
        refBlock = '<div class="ask-ref">' +
          '<div class="ask-ref-top"><span class="badge gold">일반 질문</span><b>' + esc(ref.exam || S.meta.name) + ' · 앱·학습 전체</b></div>' +
          '<div class="ask-ref-id">문항 ID 없음 — 문제·음성·기능 등 자유롭게 질문해 주세요</div>' +
        '</div>';
      } else {
        refBlock = '<div class="ask-ref">' +
          '<div class="ask-ref-top"><span class="badge navy">' + (ref.qt === 'ox' ? 'O/X' : ref.qt === 'calc' ? '계산' : '단답') + '</span><b>' + esc((ref.round ? ref.round + ' · ' : '') + ref.subject + ' · ' + ref.unit) + '</b></div>' +
          '<div class="ask-ref-id">문항 ID · <b>' + esc(ref.itemId) + '</b>' +
            (hasId ? ' <span class="ask-id-chip' + (S.sheet.idCopied === true ? ' ok' : '') + '" id="askIdCopied">' + esc(idChipTxt) + '</span>' : '') + '</div>' +
          '<div class="ask-ref-q">' + esc(ref.q) + '</div>' +
        '</div>';
      }
      inner = '<div class="sheet-grip"></div>' +
        '<h3>🦉 부엉이에게 질문하기</h3>' +
        '<p class="sheet-sub">' + (ref.general ? '궁금한 점을 적어 주시면 부엉이 선생님이 확인해서 답해 드려요.' : '이 문제의 문항 ID·과목/단원·지문이 자동으로 붙어요. 질문을 적고 답변 방식을 골라 주세요.') + '</p>' +
        refBlock +
        '<div class="ask-field-label">답변 방식</div>' +
        '<div class="ask-vis" role="radiogroup" aria-label="답변 방식">' +
          '<label class="ask-radio' + (vis === 'private' ? ' on' : '') + '" id="askVisPrivateWrap" for="askVisPrivate">' +
            '<input type="radio" name="askQuestionVisibility" id="askVisPrivate" value="private" data-act="ask-vis"' + (vis === 'private' ? ' checked' : '') + '>' +
            '<span class="ar-body"><b>🔒 비공개로만 답변받기</b><small>질문과 답변은 나만 봐요 (1:1 답변)</small></span>' +
          '</label>' +
          '<label class="ask-radio' + (vis === 'public' ? ' on' : '') + '" id="askVisPublicWrap" for="askVisPublic">' +
            '<input type="radio" name="askQuestionVisibility" id="askVisPublic" value="public" data-act="ask-vis"' + (vis === 'public' ? ' checked' : '') + '>' +
            '<span class="ar-body"><b>🌐 공개 FAQ 허용(익명)</b><small>이름 없이 익명으로 블로그 공개 FAQ에 쌓여요</small></span>' +
          '</label>' +
        '</div>' +
        '<div class="ask-field-label">시험 종류</div>' +
        '<div class="ask-exams">' +
          '<button type="button" class="ask-exam on" data-act="ask-exam" aria-pressed="true">🦉 ' + esc(ref.exam || S.meta.name) + ' <span class="chk">✓</span></button>' +
        '</div>' +
        '<p class="ask-exam-note">' + esc((S.meta.ask && S.meta.ask.examChipNote) || '') + '</p>' +
        '<div class="ask-field-label">질문 유형</div>' +
        '<div class="ask-types" role="group" aria-label="질문 유형">' + types.map(function (t) {
          return '<button type="button" class="ask-type ' + (S.sheet.data.type === t ? 'on' : '') + '" data-act="ask-type" data-v="' + esc(t) + '">' + esc(t) + '</button>';
        }).join('') + '</div>' +
        '<div class="ask-tagpreview" data-allow-select>복사될 양식 맨 위: <code>' + esc(askTags(ref, S.sheet.data.type)) + '</code></div>' +
        '<textarea id="askInput" data-allow-select class="ask-textarea" rows="4" placeholder="궁금한 점을 적어 주세요. (예: 해설이 잘 이해되지 않아요)" aria-label="질문 내용">' + esc(S.sheet.data.text || '') + '</textarea>' +
        (hasId ? '<button type="button" class="ask-idbtn" id="askCopyIdBtn" data-act="ask-copy-id">📋 현재 문제 번호 복사 (' + esc(ref.itemId) + ')</button>' : '') +
        '<div class="sheet-actions ask-main-actions">' +
          '<button type="button" class="btn navy wide" id="askMailBtn" data-act="ask-mail">' + (askTo ? '📧 이메일로 질문 보내기' : '📧 메일 앱으로 질문 보내기') + '</button>' +
        '</div>' +
        '<div class="sheet-actions ask-sub-actions">' +
          '<button type="button" class="btn line grow" id="askCopyBtn" data-act="ask-copy">📋 질문 내용 복사</button>' +
          '<button type="button" class="btn soft grow" id="askSaveBtn" data-act="ask-save">질문 기록 저장</button>' +
        '</div>' +
        '<div class="ask-mailrow">' +
          '<span class="ask-mailto" id="askMailTo">' + (askTo ? '받는 곳 · ' + esc(askTo) : '메일 앱에 제목·본문이 미리 채워져 열려요') + '</span>' +
          '<button type="button" class="ask-boardlink" id="askBlogBtn" data-act="ask-blog">블로그 질문 게시판 ›</button>' +
        '</div>' +
        '<p class="ask-note">질문 내용은 이 기기에도 저장돼 <b>내 학습 › 내가 남긴 질문</b>에서 확인할 수 있어요. <b>비공개로만 답변받기</b>는 질문·답변을 공개하지 않고, <b>공개 FAQ 허용(익명)</b>을 고른 질문만 이름 없이 블로그 공개 FAQ에 소개될 수 있어요.</p>';
    } else if (k === 'myox-edit') {
      inner = myoxEditSheetHTML(S.sheet.data || {}, S.sheet.editingId || '');
    } else if (k === 'myox-del') {
      inner = '<div class="sheet-grip"></div><h3>나만의 OX 삭제</h3>' +
        '<p class="sheet-sub">이 문제를 삭제할까요? 되돌릴 수 없어요.</p>' +
        '<div class="myox-del-q">' + esc((S.sheet && S.sheet.q) || '') + '</div>' +
        '<div class="sheet-actions">' +
          '<button type="button" class="btn soft grow" data-act="close-sheet">취소</button>' +
          '<button type="button" class="btn coral grow" id="myoxDelConfirmBtn" data-act="myox-delete-confirm">삭제</button>' +
        '</div>';
    } else if (k === 'achdiag') {
      // 🩺 성취도 2단계 부족 진단 시트 — 1단계(차수/전체 과목별) ↔ 2단계(과목 쪽집게: 소단원 › 개념 TOP 5 · 소단원 TOP 5)
      inner = S.sheet.level === 'subject' ? achDiagSubjectSheetHTML(S.sheet.si, S.sheet.fromRound) : achDiagRoundSheetHTML(S.sheet.round);
    }
    var adStageAttr = '';
    if (k === 'achdiag') {
      var adStageData = S.sheet.level === 'subject' ? achDiagSubjectData(S.sheet.si) : achDiagRoundData(S.sheet.round);
      adStageAttr = ' data-stage="' + ((adStageData && adStageData.stage) || 'early') + '"';
    }
    root.innerHTML = '<div class="overlay" data-act="close-sheet"><div class="sheet' + (k === 'achdiag' ? ' achdiag-sheet' : '') + '" role="dialog" aria-modal="true"' + (k === 'achdiag' ? ' aria-label="학습 진단"' + adStageAttr : '') + '>' + inner + '</div></div>';
  }

  // ───────────────────────────────────────────────────── 토스트
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.classList.remove('has-act');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  // 버튼이 붙는 토스트(예: 👁 숨기기 → [되돌리기]) — 잠깐 떠 있다가 사라진다
  function toastUndo(msgHtml, actHtml, ms) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = '<span class="toast-msg">' + esc(msgHtml) + '</span>' + (actHtml || '');
    el.classList.add('show', 'has-act');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show', 'has-act'); el.innerHTML = ''; }, ms || 3200);
  }

  // ───────────────────────────────────────────────────── 렌더
  function render() {
    var token = ++S.renderToken;
    var rt = S.route;
    if (rt.name === 'study' || rt.name === 'listen' || rt.name === 'lecture') document.body.dataset.screen = rt.name;
    var app = document.getElementById('app');
    var chain;
    if (rt.name === 'welcome') chain = Promise.resolve(viewWelcome());
    else if (rt.name === 'home') chain = Promise.resolve(viewHome());
    else if (rt.name === 'subjects') chain = Promise.resolve(viewSubjects());
    else if (rt.name === 'subject') chain = Promise.resolve(viewSubject(rt.params.si));
    else if (rt.name === 'study' && rt.params.mode === 'trial') chain = viewTrialRoute(token);
    else if (rt.name === 'study' && rt.params.mode === 'review') chain = viewReviewRoute(token);
    else if (rt.name === 'study' && rt.params.mode === 'weak10') chain = viewWeak10Route(token);
    else if (rt.name === 'study') chain = prepareStudy(rt, token).then(function (s) { return s ? viewStudy(s) : null; });
    else if (rt.name === 'wrong') chain = viewWrong(token);
    else if (rt.name === 'listen') chain = viewListen(token);
    else if (rt.name === 'lecture') chain = viewLecture(token);
    else if (rt.name === 'my') chain = Promise.resolve(viewMy());
    else if (rt.name === 'myox') chain = Promise.resolve(viewMyox());
    else if (rt.name === 'myoxPlay') chain = Promise.resolve(viewMyoxPlay(rt.params.pid));
    else if (rt.name === 'settings') chain = Promise.resolve(viewSettings());
    else if (rt.name === 'plans') chain = Promise.resolve(viewPlans());
    else if (rt.name === 'guide') chain = Promise.resolve(viewGuide());
    else if (rt.name === 'examInfo') chain = Promise.resolve(viewExamInfo());
    else if (rt.name === 'auth') chain = Promise.resolve(viewAuth());
    else if (rt.name === 'checkout') chain = Promise.resolve(viewCheckout(rt.params.planId));
    else if (rt.name === 'legal') chain = Promise.resolve(viewLegal(rt.params.tab));
    else if (rt.name === 'feedback') chain = Promise.resolve(viewFeedback());
    else chain = Promise.resolve(viewHome());

    chain.then(function (html) {
      if (token !== S.renderToken || html == null) return;
      document.body.dataset.screen = S.route.name;
      document.body.dataset.essence = essenceOn() ? 'on' : 'off';
      document.body.dataset.studyMode = studyMode();
      document.body.dataset.studyTheme = (S.route.name === 'study') ? studyTheme() : '';
      applyAppTheme();   // 앱 전체 테마 — html·body.app-theme-* 항상 현재 S.settings.studyTheme 와 동기화
      app.innerHTML = html;
      renderTabbar();
      updateDemoBar();
      syncAudioProgress();
      if (S.route.name === 'auth' && S.authUi && S.authUi.focusId) {
        var fe = document.getElementById(S.authUi.focusId);
        S.authUi.focusId = null;
        if (fe) { try { fe.focus(); } catch (e) {} }
      }
      var screen = app.querySelector('.screen');
      if (screen && window.scrollY > 6) screen.classList.add('scrolled');
      if (S.route.name === 'study' || S.route.name === 'listen' || S.route.name === 'lecture') requestWake(); else releaseWake();
      maybeAutoRead();
      maybeStartListen();
      maybeStudyLecture();
    }).catch(function (err) {
      if (token !== S.renderToken) return;
      console.error(err);
      document.body.dataset.screen = S.route.name;
      app.innerHTML = '<div class="screen narrow"><div style="padding:40px 0 14px">' + topbar({ title: '문제가 생겼어요' }) + '</div>' +
        '<div class="card empty"><div class="empty-ico">🦉</div><b>' + esc((err && err.message) || '화면을 불러오지 못했어요.') + '</b>' +
        '<p>잠시 뒤 다시 시도해 주세요.</p>' +
        '<div class="cta-row" style="max-width:300px;margin:16px auto 0"><button type="button" class="btn navy wide" data-act="go" data-href="#/">홈으로</button></div></div></div>';
      renderTabbar();
    });
  }

  // ───────────────────────────────────────────────────── 동작(이벤트 위임)
  function handleAct(act, el, ev) {
    var s = S.session;
    switch (act) {
      case 'back': goBack(); break;
      case 'demo-reset': resetDemoState(); break;
      case 'welcome-go': {
        markWelcomeSeen();
        var wdest = el.getAttribute('data-v');
        if (wdest === 'auth') navigate('#/auth');
        else if (wdest === 'trial') navigate('#/trial');
        else navigate('#/');
        break;
      }
      case 'toggle-autoread': {
        S.settings.autoRead = !S.settings.autoRead;
        saveSettings();
        autoReadState.blocked = false;
        if (!S.settings.autoRead) {
          if (S.playingKind === 'q' || S.playingKind === 'e') { stopAudio(); S.playingKind = null; }
          resetExplainState();
          autoReadState.key = autoReadQuestionKey(S.session);
          toast('자동 낭독 정지 — 다음 문제부터 자동으로 읽지 않아요.');
        } else {
          autoReadState.key = null;
          // 🔁 문제 반복 재생 모드에서 해설이 끝난 문제라면 반복을 다시 이어 간다(자동 낭독 ON이 된 순간)
          if (S.route.name === 'study' && s && s.answered && !s.finished && s.queue.length && !S.settings.autoNext
              && autoNextState.explainDone && !S.playingKind && !A.cur) {
            scheduleAutoNext(s, autoNextState.skipped ? AUTO_REPEAT_SKIP_DELAY : AUTO_NEXT_DELAY, autoNextState.skipped);
          }
          toast('자동 낭독을 켰어요 — 문제 화면에 들어오면 자동으로 읽어 드려요.');
        }
        render();
        break;
      }
      case 'toggle-all-explain': {
        applyExplainMode(explainToggleInfo(explainReadMode()).all.next);
        break;
      }
      case 'toggle-wrong-explain': {
        applyExplainMode(explainToggleInfo(explainReadMode()).wrong.next);
        break;
      }
      case 'set-explain-mode': {   // 하위 호환(외부 호출이 남아 있어도 그대로 동작)
        applyExplainMode(el.getAttribute('data-v'));
        break;
      }
      case 'toggle-autonext': {
        // ⏭ 문제 자동 넘김 ↔ 🔁 문제 반복 재생 — settings.autoNext 하나로 2상태(기존 저장값 100% 호환)
        var prevExplainDone = autoNextState.explainDone, prevSkipped = autoNextState.skipped;
        S.settings.autoNext = !S.settings.autoNext;
        saveSettings();
        clearAutoNext();   // 모드가 바뀌면 이전에 예약된 자동 넘김·반복 타이머는 즉시 취소
        if (!S.settings.autoNext) {
          toast('문제 반복 재생 — 이 문제를 계속 반복해서 읽어 드려요.');
          // 해설이 이미 끝난 문제라면 곧바로 반복 예약 — 자동 낭독 ON 일 때만(무한 루프 안전 가드)
          if (S.route.name === 'study' && s && s.answered && !s.finished && s.queue.length && S.settings.autoRead
              && prevExplainDone && !S.playingKind && !A.cur) {
            scheduleAutoNext(s, prevSkipped ? AUTO_REPEAT_SKIP_DELAY : AUTO_NEXT_DELAY, prevSkipped);
          }
        } else {
          toast('문제 자동 넘김 — 해설이 끝나면 다음 문제로 넘어가요.');
        }
        render();
        break;
      }
      case 'tab':
      case 'go': {
        var href = el.getAttribute('data-href') || '#/';
        if (S.sheet) { S.sheet = null; renderSheet(); }   // 시트 안 [이 개념·이 단원 바로 풀기] 등으로 이동하면 시트를 닫는다
        if (S.route.name === 'study' && S.session && S.session.finished) {
          S.session = null;
          navigate(href, { push: false });
        } else navigate(href);
        break;
      }
      case 'set-difficulty': {
        // 🎚️ 난이도 필터 — 전체(골고루) | 하 | 중 | 상 · 설정 › 학습 화면 + 학습 ⚙️ 시트 공용
        setDifficultyMode(el.getAttribute('data-v') || 'all');
        break;
      }
      case 'essence-mode': {
        // 📚 3단 학습 모드 — 전체(all) ↔ 🔥 엑기스(개념방당 최상 1문항) ↔ 🎓 마스터(방당 상·중·하 최상 대표 3문항)
        //   settings.studyMode 와 settings.essenceMode(하위 호환 불리언)를 함께 저장한다.
        if (studyLectureOnState()) studyLectureOff({ silent: true });   // 강의모드 중 3단 모드 변경 → 강의모드 먼저 종료·설정 복원
        var mv = el.getAttribute('data-v');
        var nextMode = mv === 'master' ? 'master' : mv === 'core' ? 'essence' : 'all';
        if (studyMode() === nextMode) break;
        S.settings.studyMode = nextMode;
        S.settings.essenceMode = (nextMode !== 'all');
        saveSettings();
        if (S.route.name === 'study') {
          stopAudio(); stopVoice(); resetExplainState();
          S.playingKind = null; S.voiceMsg = '';
          S.session = null;
        }
        if (nextMode !== 'all') ensureEssenceReady();
        toast(nextMode === 'master' ? '🎓 마스터 대표 모드 — 한 개념당 기출 우선 상·중·하 최상 대표 1문항씩(최대 3문항)을 풀어요.'
          : nextMode === 'essence' ? '🔥 엑기스 핵심 모드 — 한 개념당 기출 우선 최상 1문항씩 초압축으로 풀어요.'
          : '전체 문항 모드 — 모든 문항을 풀어요.');
        render();
        break;
      }
      case 'toggle-type': {
        // 🎛️ 문제 유형 칩 (O/X · 계산 · 단답) — 홈·과목 상세에서 켜고 끄면 카운트·학습 큐에 바로 반영. 최소 1개 유형은 보호.
        var tq = el.getAttribute('data-v');
        if (TYPE_KEYS.indexOf(tq) < 0) break;
        var scSi = el.getAttribute('data-si');
        var scSiN = (scSi == null || scSi === '') ? null : parseInt(scSi, 10);
        var curT = typePrefs();
        var scCounts = scSiN == null ? examCounts() : suCounts(S.meta.subjects[scSiN]);
        var curAvail = availTypesForCounts(scCounts);
        if (curT[tq]) {
          var remain = curAvail.filter(function (k) { return k !== tq && curT[k]; });
          if (!remain.length) { toast('최소 1개 유형은 켜 두셔야 해요'); break; }
        }
        var nextT = { ox: !!curT.ox, calc: !!curT.calc, short: !!curT.short };
        nextT[tq] = !curT[tq];
        S.settings.types = nextT;
        saveSettings();
        if (S.route.name === 'study') S.session = null;
        render();
        break;
      }
      case 'types-preset': {
        // 🎛️ 홈 문제 유형 모드 3버튼 — [O/X·출퇴근] · [단답형] · [섞기] 원터치 프리셋 (radio 동작: 켜진 버튼을 다시 눌러도 유지)
        var pm = el.getAttribute('data-v');
        var preset = TYPE_MODE_PRESETS[pm];
        if (!preset) break;
        var pcur = typePrefs();
        if (pcur.ox === preset.ox && pcur.calc === preset.calc && pcur.short === preset.short) break;
        S.settings.types = { ox: preset.ox, calc: preset.calc, short: preset.short };
        saveSettings();
        if (S.route.name === 'study') S.session = null;
        toast(pm === 'ox' ? 'O/X·출퇴근 모드 — O/X 문제만 골라요. 귀로 듣고 O/X로 답해요.'
          : pm === 'short' ? shortModeToast()
          : '섞기 모드 — 모든 유형을 섞어 풀어요.');
        render();
        break;
      }
      case 'types-all': {
        S.settings.types = { ox: true, calc: true, short: true };
        saveSettings();
        stopAudio(); stopVoice(); resetExplainState();
        S.playingKind = null; S.voiceMsg = '';
        S.session = null;
        render();
        break;
      }
      case 'wrong-type': {
        // 📕 오답노트 유형 칩 (전체 · O/X · 계산 · 단답) — 단일 선택, S.settings.wrongType 에 저장(새로고침·탭 이동 후 유지)
        var wv = rvClampSel(el.getAttribute('data-v'));
        var whref = el.getAttribute('data-href');
        if (wrongTypeSel() === wv && !whref) break;
        S.settings.wrongType = wv;
        saveSettings();
        if (S.session && (S.session.mode === 'wrong' || S.session.mode === 'weak10')) S.session = null;
        if (whref) navigate(whref); else render();
        break;
      }
      case 'review-type': {
        // 🔄 망각곡선 복습 유형 칩 (전체 · O/X · 계산 · 단답) — 복습 큐를 선택한 유형만으로 다시 만든다
        var rvv = rvClampSel(el.getAttribute('data-v'));
        var sameRev = reviewTypeSel() === rvv && S.session && S.session.mode === 'review' && !S.session.finished && S.session.queue.length > 0;
        if (sameRev) break;
        S.settings.reviewType = rvv;
        saveSettings();
        if (S.session && S.session.mode === 'review') S.session = null;
        stopAudio(); stopVoice(); resetExplainState();
        S.playingKind = null; S.voiceMsg = '';
        render();
        toast(rvv === 'all' ? '전체 유형으로 복습해요' : RV_LABEL[rvv] + ' 문제만 복습해요');
        break;
      }
      case 'review-continue': {
        // 복습 완료 화면 — 오늘 남은 복습 대기(다른 유형 포함)를 전체 유형으로 이어서
        S.settings.reviewType = 'all';
        saveSettings();
        S.session = null;
        if (S.route.hash === '#/review') render(); else navigate('#/review');
        break;
      }
      case 'resume': navigate('#/study/resume'); break;
      case 'open-study-settings': S.studySheetOpen = true; render(); break;
      case 'close-study-settings':
        if (S.studySheetOpen) { S.studySheetOpen = false; render(); }
        break;
      case 'toggle-master-mode': {
        // 🎯 마스터 모드 ON/OFF (기본 ON) — settings.masterMode 저장(localStorage 유지)
        if (studyLectureOnState()) { toast('🎬 강의모드에서는 마스터 모드가 자동으로 꺼져 있어요 — [🎬 강의]를 끄면 다시 켜져요.'); break; }
        S.settings.masterMode = !masterOn();
        saveSettings();
        if (!S.settings.masterMode && S.session) {
          S.session.pendingMaster = [];
          S.session.masterQueued = {};   // 미니 배지·보강 추적 초기화(다시 ON 해도 이전 세션 예약이 되살아나지 않게)
          var qM = [], addM = 0;
          (S.session.queue || []).forEach(function (e2) {
            if (e2 && e2._isMasterFollowup) {
              if (e2._masterAdded) { addM += 1; return; }
              e2._isMasterFollowup = false; delete e2._followupReason; delete e2._masterAdded; delete e2._masterTrack;
            }
            qM.push(e2);
          });
          S.session.queue = qM;
          if (addM) S.session.total = Math.max(1, S.session.total - addM);
        }
        toast(S.settings.masterMode ? '마스터 모드 ON — 틀린 개념을 2~3문제 뒤에 다시 보여 드려요.' : '마스터 모드 OFF — 일반 출제로만 풀어요.');
        render();
        break;
      }
      case 'set-study-theme': {
        var thOpt = studyThemeOption(el.getAttribute('data-v'));
        if (!thOpt || studyTheme() === thOpt.id) break;
        S.settings.studyTheme = thOpt.id; saveSettings();
        applyAppTheme(thOpt.id);   // 탭하는 순간 홈·설정·탭 바·헤더·카드까지 즉시 전환
        toast('앱 전체를 ' + thOpt.name + ' 테마로 바꿨어요.');
        render();
        break;
      }
      case 'set-order-mode': {
        // 🔀 출제 순서 — 랜덤(기본 · 새로 들어갈 때마다 단원 안 문항을 새로 섞어 출제) ↔ 순서대로(원래 순서 1번→끝)
        //   바꾸는 즉시 S.settings.orderMode 에 저장(localStorage 유지)하고, 진행 중인 단원·과목 세션은 새 순서로 다시 시작한다.
        //   (단원 순서 자체 1→2→3… 는 바뀌지 않는다 — 단원 안 출제 순서만 바뀜)
        var omNext = el.getAttribute('data-v') === 'seq' ? 'seq' : 'random';
        if (orderMode() === omNext) break;
        S.settings.orderMode = omNext;
        saveSettings();
        if (S.route.name === 'study' && S.session && (S.session.mode === 'unit' || S.session.mode === 'resume' || S.session.mode === 'subject' || S.session.mode === 'concept')) {
          stopAudio(); stopVoice(); resetExplainState();
          S.playingKind = null; S.voiceMsg = '';
          S.session = null;   // 다음 render → prepareStudy 가 새 orderMode 로 세션을 다시 만든다
        }
        toast(omNext === 'seq' ? '출제 순서: 순서대로 — 1번 문항부터 차례대로 출제해요.' : '출제 순서: 랜덤 — 새로 들어갈 때마다 단원 안 문항을 새로 섞어 출제해요.');
        render();
        break;
      }
      case 'open-subject-settings': S.subjectSheetOpen = true; render(); break;
      case 'close-subject-settings':
        if (S.subjectSheetOpen) { S.subjectSheetOpen = false; render(); }
        break;
      case 'start-subject': {
        // 홈·과목 목록의 과목 카드 본문 탭 → 과목 상세(중복 설정 화면) 없이 바로 현재 모드 문제 풀이(쇼츠형 풀스크린)로 직행
        var stSi = parseInt(el.getAttribute('data-si'), 10);
        if (!isFinite(stSi) || !S.meta.subjects[stSi]) break;
        navigate('#/study/subject/' + stSi);
        break;
      }
      case 'open-subject': {
        // 과목 카드의 작은 [단원 ›] 보조 버튼 → 단원(파트) 목록이 있는 과목 상세로
        var osSi = parseInt(el.getAttribute('data-si'), 10);
        if (!isFinite(osSi) || !S.meta.subjects[osSi]) break;
        navigate('#/subject/' + osSi);
        break;
      }
      case 'open-goal': openSheet('goal'); break;
      // 🩺 성취도 2단계 부족 진단 (#36526·#36529·#36545·#36587) — 홈 미니 카드 → 1단계(차수 과목별) → 2단계(과목 쪽집게: 소단원 › 개념)
      case 'open-ach-diag': {
        S.sheet = { kind: 'achdiag', level: 'round', round: el.getAttribute('data-round') || '' };
        renderSheet();
        break;
      }
      case 'ach-diag-subject': {
        var adSi = parseInt(el.getAttribute('data-si'), 10);
        if (!isFinite(adSi) || !S.meta.subjects[adSi]) break;
        S.sheet = { kind: 'achdiag', level: 'subject', si: adSi, fromRound: el.getAttribute('data-round') || '' };
        renderSheet();
        achDiagPrefetchSubject(adSi);
        break;
      }
      case 'ach-diag-round': {
        S.sheet = { kind: 'achdiag', level: 'round', round: el.getAttribute('data-round') || '' };
        renderSheet();
        break;
      }
      case 'open-ach-diag-subject': {
        var adSi2 = parseInt(el.getAttribute('data-si'), 10);
        if (!isFinite(adSi2) || !S.meta.subjects[adSi2]) break;
        S.sheet = { kind: 'achdiag', level: 'subject', si: adSi2, fromRound: '' };
        renderSheet();
        achDiagPrefetchSubject(adSi2);
        break;
      }
      case 'goal-pick': {
        S.settings.goal = clampGoal(parseInt(el.getAttribute('data-v'), 10) || featInt('goalDefault', 20));
        saveSettings(); closeSheet(); toast('하루 목표를 ' + S.settings.goal + '문제로 바꿨어요.');
        render();
        break;
      }
      case 'goal-custom-save': {
        var inp = (S.sheet && S.sheet.kind === 'goal') ? document.getElementById('goalSheetInput') : document.getElementById('goalCustomInput');
        var rawGoal = inp ? String(inp.value || '').trim() : '';
        var nGoal = parseInt(rawGoal, 10);
        if (!/^\d+$/.test(rawGoal) || !isFinite(nGoal) || nGoal < goalMin() || nGoal > goalMax()) {
          toast('하루 목표는 ' + goalMin() + '~' + goalMax() + ' 사이 숫자로 입력해 주세요.');
          break;
        }
        S.settings.goal = nGoal; saveSettings();
        if (S.sheet && S.sheet.kind === 'goal') closeSheet();
        toast('하루 목표를 ' + nGoal + '문제로 바꿨어요.');
        render();
        break;
      }
      case 'close-sheet':
        if (ev && ev.target === el) closeSheet();
        break;
      case 'subj-round':
        S.subjectsRound = el.getAttribute('data-v');
        render();
        break;
      case 'listen-here': {
        // 🎧 강의모드 — 지금 보는 과목·단원 컨텍스트 그대로 귀로 듣기 시작 (없거나 음성 없는 단원이면 그 과목 첫 음성 단원)
        var lsi = parseInt(el.getAttribute('data-si'), 10);
        var lui = parseInt(el.getAttribute('data-ui'), 10);
        var lsu = (!isNaN(lsi) && S.meta.subjects[lsi]) ? S.meta.subjects[lsi] : null;
        var lPick = null;
        if (lsu) {
          if (!isNaN(lui) && lsu.units && lsu.units[lui] && lsu.units[lui].oxWithAudio > 0) lPick = lsu.units[lui];
          if (!lPick) { for (var li = 0; li < lsu.units.length; li++) if (lsu.units[li].oxWithAudio > 0) { lPick = lsu.units[li]; break; } }
        }
        if (lsu && lPick) {
          stopAudio(); stopVoice(); S.listen = null;
          S.settings.listenSi = lsi; S.settings.listenUi = lPick.ui; saveSettings();
        }
        navigate('#/listen');
        break;
      }
      case 'listen-subject': {
        var si0 = parseInt(el.getAttribute('data-si'), 10);
        var su0 = S.meta.subjects[si0];
        if (!su0) break;
        var first = null;
        for (var i = 0; i < su0.units.length; i++) if (su0.units[i].oxWithAudio > 0) { first = su0.units[i]; break; }
        if (!first) { toast('이 과목에는 아직 귀를 풀 음성이 없어요.'); break; }
        stopAudio(); stopVoice(); S.listen = null;
        S.settings.listenSi = si0; S.settings.listenUi = first.ui; saveSettings();
        navigate('#/listen');
        break;
      }
      case 'study-lecture': studyLectureToggle(); break;
      case 'answer': if (studyLectureOnState()) break; answerOX(el.getAttribute('data-v')); break;
      case 'unsure': {
        // 🎯 모르겠어요 — 오답과 같은 트리거(같은 개념 보강 예약 · streak 0)
        if (studyLectureOnState()) break;
        var sU = S.session;
        if (!sU || sU.answered || !sU.queue.length) break;
        gradeCurrent(false, { unsure: true });
        afterAnswer(sU);
        break;
      }
      case 'master-later': {
        // 🎯 이 개념 나중에 — 이번 세션에서 이 conceptId 보강 삽입을 건너뛴다(현재 보강 문항이면 다음 문제로)
        var sL = S.session;
        if (!sL || !sL.queue.length) break;
        var curE = sL.queue[0];
        var mLaterCid = (curE && curE.it && curE.it.conceptId) || el.getAttribute('data-cid');
        if (!mLaterCid) break;
        if (!sL.masterSkip) sL.masterSkip = {};
        sL.masterSkip[mLaterCid] = true;
        sL.pendingMaster = (sL.pendingMaster || []).filter(function (x) { return !(x.entry && x.entry.it && x.entry.it.conceptId === mLaterCid); });
        var skipCur = !!(curE && curE._isMasterFollowup && curE.it && curE.it.conceptId === mLaterCid);
        var movedLater = [], removedAdded = 0;
        sL.queue = sL.queue.filter(function (e2) {
          if (e2 && e2._isMasterFollowup && e2.it && e2.it.conceptId === mLaterCid) {
            if (e2._masterAdded) { removedAdded += 1; return false; }
            e2._isMasterFollowup = false; delete e2._followupReason; delete e2._masterAdded; delete e2._masterTrack;
            movedLater.push(e2);
            return false;
          }
          return true;
        });
        if (movedLater.length) sL.queue = sL.queue.concat(movedLater);
        if (removedAdded) sL.total = Math.max(1, sL.total - removedAdded);
        if (skipCur) {
          stopAudio(); stopVoice(); resetExplainState();
          S.playingKind = null; S.voiceMsg = '';
          sL.answered = false; sL.ok = null; sL.msg = ''; sL.given = ''; sL.draft = ''; sL.hints = {};
          if (!sL.queue.length) sL.finished = true; else saveLastFromSession(sL);
          window.scrollTo(0, 0);
        }
        toast('이 개념 보강은 이번 세션에서 건너뛸게요.');
        render();
        break;
      }
      case 'submit': if (studyLectureOnState()) break; submitInput(); break;
      case 'hint':
        if (s && !s.answered) { s.hints[el.getAttribute('data-v')] = !s.hints[el.getAttribute('data-v')]; render(); }
        break;
      case 'next': nextQuestion(); break;
      // ── 👁 문항 숨기기 / 복원 ─────────────────────────────
      case 'hide-current': {
        var sH = S.session;
        if (!sH || !sH.queue.length) break;
        if (sH.mode === 'trial') { toast('맛보기 체험 문제는 숨길 수 없어요.'); break; }
        var eH = sH.queue[0], itH = eH.it;
        var wasAnsH = !!sH.answered;
        hiddenAddFromEntry(itH, eH);
        if (sH.pendingRequeue && sH.pendingRequeue.entry && sH.pendingRequeue.entry.it && sH.pendingRequeue.entry.it.id === itH.id) sH.pendingRequeue = null;
        if (Array.isArray(sH.pendingMaster)) sH.pendingMaster = sH.pendingMaster.filter(function (pm) { return !(pm.entry && pm.entry.it && pm.entry.it.id === itH.id); });
        sH.queue.shift();
        sH.total = Math.max(0, (sH.total || 1) - 1);
        sH.answered = false; sH.ok = null; sH.msg = ''; sH.given = ''; sH.draft = ''; sH.hints = {};
        clearAutoNext(); stopAudio(); stopVoice(); resetExplainState();
        S.playingKind = null; S.voiceMsg = '';
        if (!sH.queue.length) sH.finished = true; else saveLastFromSession(sH);
        S.lastHidden = { id: itH.id, session: sH, entry: eH, wasAnswered: wasAnsH, at: Date.now() };
        window.scrollTo(0, 0);
        render();
        toastUndo('👁 이 문제를 숨겼어요', '<button type="button" class="toast-undo" id="toastUndoHide" data-act="unhide-id" data-id="' + esc(itH.id) + '">되돌리기</button>', 3200);
        break;
      }
      case 'unhide-id': {
        var uhId = el.getAttribute('data-id');
        if (!uhId) break;
        var rmOk = hiddenRemove(uhId);
        var lh = S.lastHidden;
        if (rmOk && lh && lh.id === uhId && lh.session && lh.session === S.session && !lh.wasAnswered) {
          if (!lh.session.queue.some(function (x) { return x && x.it && x.it.id === uhId; })) {
            lh.session.queue.unshift(lh.entry);
            lh.session.total = (lh.session.total || 0) + 1;
            lh.session.finished = false;
            saveLastFromSession(lh.session);
          }
        }
        if (lh && lh.id === uhId) S.lastHidden = null;
        var tElU = document.getElementById('toast');
        if (tElU) { tElU.classList.remove('show', 'has-act'); tElU.textContent = ''; }
        toast(rmOk ? '되돌렸어요 — 문제를 다시 보여 드려요.' : '이미 복원된 문제예요.');
        render();
        break;
      }
      case 'hidden-toggle':
        S.hiddenOpen = !S.hiddenOpen;
        render();
        break;
      case 'hidden-restore': {
        var hrId = el.getAttribute('data-id');
        if (hiddenRemove(hrId)) toast('문제를 다시 보이게 했어요.');
        if (!hiddenCount()) S.hiddenOpen = false;
        render();
        break;
      }
      case 'hidden-restore-all': {
        var hnAll = hiddenCount();
        if (!hnAll) break;
        hiddenClearAll();
        S.hiddenOpen = false;
        toast('숨긴 문제 ' + hnAll + '개를 모두 복원했어요.');
        render();
        break;
      }
      case 'hidden-restore-scope': {
        var hsSi = parseInt(el.getAttribute('data-si'), 10);
        var hsUiRaw = el.getAttribute('data-ui');
        var hsUi = (hsUiRaw === '' || hsUiRaw == null) ? null : parseInt(hsUiRaw, 10);
        if (!isFinite(hsSi)) break;
        var hsN = hiddenRestoreScope(hsSi, hsUi);
        if (!hiddenCount()) S.hiddenOpen = false;
        S.session = null;
        toast(hsN ? '숨긴 문제 ' + hsN + '개를 복원했어요.' : '복원할 숨긴 문제가 없어요.');
        render();
        break;
      }
      // ── ✏️ 나만의 OX (직접 쓰기) ──────────────────────────
      case 'myox-new': {
        S.sheet = { kind: 'myox-edit', editingId: null, data: { si: null, subject: '', ui: null, unit: '', cid: '', concept: '', q: '', a: 'O', e: '' } };
        renderSheet();
        setTimeout(function () { var qa = document.getElementById('myoxQ'); if (qa) { try { qa.focus(); } catch (e) {} } }, 80);
        break;
      }
      case 'myox-edit': {
        var meId = el.getAttribute('data-id');
        var meIt = myoxById(meId);
        if (!meIt) { toast('수정할 문제를 찾지 못했어요.'); break; }
        S.sheet = { kind: 'myox-edit', editingId: meId, data: {
          si: (meIt.si == null ? null : meIt.si), subject: meIt.subject || '',
          ui: (meIt.ui == null ? null : meIt.ui), unit: meIt.unit || '',
          cid: meIt.cid || '', concept: meIt.concept || '',
          q: meIt.q, a: meIt.a === 'X' ? 'X' : 'O', e: meIt.e || '' } };
        renderSheet();
        setTimeout(function () { var qa = document.getElementById('myoxQ'); if (qa) { try { qa.focus(); } catch (e) {} } }, 80);
        break;
      }
      case 'myox-ans': {
        if (!S.sheet || S.sheet.kind !== 'myox-edit') break;
        var mq0 = document.getElementById('myoxQ'); if (mq0) S.sheet.data.q = mq0.value;
        var me0 = document.getElementById('myoxE'); if (me0) S.sheet.data.e = me0.value;
        var ms0 = document.getElementById('myoxSubject'); if (ms0) S.sheet.data.si = (ms0.value === '' ? null : parseInt(ms0.value, 10));
        var mu0 = document.getElementById('myoxUnit'); if (mu0) S.sheet.data.ui = (mu0.value === '' ? null : parseInt(mu0.value, 10));
        var mc0 = document.getElementById('myoxConcept'); if (mc0) S.sheet.data.cid = mc0.value || '';
        S.sheet.data.subject = myoxSubjectName(S.sheet.data.si);
        S.sheet.data.unit = myoxUnitName(S.sheet.data.si, S.sheet.data.ui);
        S.sheet.data.concept = S.sheet.data.cid ? myoxConceptName(S.sheet.data.si, S.sheet.data.ui, S.sheet.data.cid) : '';
        S.sheet.data.a = el.getAttribute('data-v') === 'X' ? 'X' : 'O';
        renderSheet();
        break;
      }
      case 'myox-save': {
        if (!S.sheet || S.sheet.kind !== 'myox-edit') break;
        var qElM = document.getElementById('myoxQ');
        var eElM = document.getElementById('myoxE');
        var subElM = document.getElementById('myoxSubject');
        var uElM = document.getElementById('myoxUnit');
        var cElM = document.getElementById('myoxConcept');
        if (qElM) S.sheet.data.q = qElM.value;
        if (eElM) S.sheet.data.e = eElM.value;
        if (subElM) S.sheet.data.si = (subElM.value === '' ? null : parseInt(subElM.value, 10));
        if (uElM) S.sheet.data.ui = (uElM.value === '' ? null : parseInt(uElM.value, 10));
        if (cElM) S.sheet.data.cid = cElM.value || '';
        if (S.sheet.data.si == null) { S.sheet.data.ui = null; S.sheet.data.cid = ''; }
        if (S.sheet.data.ui == null) S.sheet.data.cid = '';
        var mqTxt = String(S.sheet.data.q || '').replace(/\s+/g, ' ').trim();
        if (!mqTxt) { toast('문제 문장을 먼저 적어 주세요.'); if (qElM) qElM.focus(); break; }
        if (mqTxt.length > 400) { toast('문제 문장은 400자 이내로 적어 주세요.'); if (qElM) qElM.focus(); break; }
        var meTxt = String(S.sheet.data.e || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        var mA = S.sheet.data.a === 'X' ? 'X' : 'O';
        var mSi = S.sheet.data.si, mUi = S.sheet.data.ui, mCid = S.sheet.data.cid || '';
        var mSubj = myoxSubjectName(mSi), mUnit = myoxUnitName(mSi, mUi), mConcept = mCid ? myoxConceptName(mSi, mUi, mCid) : '';
        var nowMs = Date.now();
        if (S.sheet.editingId) {
          var exIt = myoxById(S.sheet.editingId);
          if (!exIt) { closeSheet(); toast('수정할 문제를 찾지 못했어요.'); render(); break; }
          exIt.q = mqTxt; exIt.a = mA; exIt.e = meTxt;
          exIt.si = mSi; exIt.subject = mSubj; exIt.ui = mUi; exIt.unit = mUnit; exIt.cid = mCid; exIt.concept = mConcept;
          exIt.updatedAt = nowMs;
          saveMyox();
          closeSheet();
          toast('나만의 OX를 수정했어요.');
          render();
        } else {
          var nIt = { id: myoxNewId(), examId: myoxExamId(), si: mSi, subject: mSubj, ui: mUi, unit: mUnit, cid: mCid, concept: mConcept,
            q: mqTxt, a: mA, e: meTxt, createdAt: nowMs, updatedAt: nowMs, tries: 0, ok: 0 };
          S.myox.push(nIt);
          saveMyox();
          closeSheet();
          toast('나만의 OX에 저장했어요 — 단원·소단원에 넣어 두었어요.');
          if (S.route.name === 'myox') render(); else navigate('#/myox');
        }
        break;
      }
      case 'myox-delete': {
        var mdId = el.getAttribute('data-id');
        var mdIt = myoxById(mdId);
        if (!mdIt) break;
        S.sheet = { kind: 'myox-del', id: mdId, q: String(mdIt.q || '').slice(0, 120) };
        renderSheet();
        break;
      }
      case 'myox-delete-confirm': {
        if (!S.sheet || S.sheet.kind !== 'myox-del') break;
        var dcId = S.sheet.id;
        var beforeN = (S.myox || []).length;
        S.myox = (S.myox || []).filter(function (x) { return !(x && x.id === dcId); });
        if (S.myox.length !== beforeN) saveMyox();
        closeSheet();
        toast('나만의 OX를 삭제했어요.');
        render();
        break;
      }
      case 'myox-play': {
        var mpId = el.getAttribute('data-id') || 'all';
        navigate('#/myox/play/' + encodeURIComponent(mpId));
        break;
      }
      case 'myox-answer': {
        var mps = S.myoxPlay;
        if (!mps || mps.answered) break;
        var mCur = myoxById(mps.ids[mps.idx]);
        if (!mCur) break;
        var mPick = el.getAttribute('data-v') === 'X' ? 'X' : 'O';
        mps.picked = mPick;
        mps.ok = (mPick === mCur.a);
        mps.answered = true;
        if (mps.ok) mps.correct = (Number(mps.correct) || 0) + 1; else mps.wrong = (Number(mps.wrong) || 0) + 1;
        mCur.tries = (Number(mCur.tries) || 0) + 1;
        if (mps.ok) mCur.ok = (Number(mCur.ok) || 0) + 1;
        mCur.lastAt = Date.now();
        saveMyox();
        render();
        break;
      }
      case 'myox-next': {
        var mpn = S.myoxPlay;
        if (!mpn) break;
        mpn.idx = Math.min(mpn.ids.length, (Number(mpn.idx) || 0) + 1);
        mpn.answered = false; mpn.picked = null; mpn.ok = null;
        window.scrollTo(0, 0);
        render();
        break;
      }
      case 'myox-again': {
        if (S.myoxPlay) {
          S.myoxPlay.idx = 0; S.myoxPlay.answered = false; S.myoxPlay.picked = null; S.myoxPlay.ok = null;
          S.myoxPlay.correct = 0; S.myoxPlay.wrong = 0;
        }
        render();
        break;
      }
      case 'play':
        if (studyLectureOnState()) { toast('🎬 강의모드 자동 진행 중 — 멈추려면 [🎬 강의]를 눌러 주세요.'); break; }
        studyPlay(el.getAttribute('data-v') || 'q'); break;
      case 'explain-toggle':
        if (studyLectureOnState()) { toast('🎬 강의모드 자동 진행 중 — 멈추려면 [🎬 강의]를 눌러 주세요.'); break; }
        explainToggleAct(); break;
      case 'explain-again':
        if (studyLectureOnState()) { toast('🎬 강의모드 자동 진행 중 — 멈추려면 [🎬 강의]를 눌러 주세요.'); break; }
        explainAgainAct(); break;
      case 'mic':
        if (studyLectureOnState()) { toast('🎬 강의모드 자동 진행 중 — 멈추려면 [🎬 강의]를 눌러 주세요.'); break; }
        startStudyVoice({ gesture: true }); break;
      case 'listen-mic': startListenVoice({ gesture: true }); break;
      case 'set-gender': {
        var g = el.getAttribute('data-v') === 'male' ? 'male' : 'female';
        if (S.settings.gender === g) break;
        S.settings.gender = g; saveSettings();
        if (A.cur) { stopAudio(); S.playingKind = null; }
        toast('기본 목소리를 ' + audioDisplay(g).name + '(으)로 바꿨어요.');
        render();
        break;
      }
      case 'set-rate': {
        var r = parseFloat(el.getAttribute('data-v')) || 1;
        S.settings.rate = r; saveSettings();
        if (A.el) { try { A.el.playbackRate = r; } catch (e) {} }
        toast('배속 ' + Number(r).toFixed(1) + 'x');
        render();
        break;
      }
      case 'cycle-rate': {
        // 채점 후 슬림 미니 바의 [1.2x] 칩 — 누를 때마다 다음 배속으로 순환 (1.0x → 1.2x → 1.5x → 1.0x)
        var rOpts = rateOptions();
        var curRate = Number(S.settings.rate) || 1;
        var rIdx = 0;
        for (var ri = 0; ri < rOpts.length; ri++) if (Math.abs(Number(rOpts[ri]) - curRate) < 0.001) rIdx = ri;
        var nextRate = Number(rOpts[(rIdx + 1) % rOpts.length]) || 1;
        S.settings.rate = nextRate; saveSettings();
        if (A.el) { try { A.el.playbackRate = nextRate; } catch (e) {} }
        toast('배속 ' + nextRate.toFixed(1) + 'x');
        render();
        break;
      }
      case 'toggle-ab-panel': {
        // 채점 후 컴팩트 오디오 미니 바의 [⚙ 상세] — 기존 전체 오디오 패널을 그 자리에서 펼치고/접는다
        S.explainPanelOpen = !S.explainPanelOpen;
        render();
        break;
      }
      case 'set-goal': {
        S.settings.goal = clampGoal(parseInt(el.getAttribute('data-v'), 10) || featInt('goalDefault', 20)); saveSettings();
        toast('하루 목표를 ' + S.settings.goal + '문제로 바꿨어요.');
        render();
        break;
      }
      case 'toggle-voice': {
        if (!S.settings.voice && !srAvailable()) { toast('이 기기에서는 음성 답하기를 지원하지 않아요.'); break; }
        S.settings.voice = !S.settings.voice; saveSettings();
        if (S.settings.voice) { S.settings.voiceUserOff = false; V.armed = true; V.gestureNeeded = false; V.retryCount = 0; }
        else { S.settings.voiceUserOff = true; V.armed = false; V.gestureNeeded = false; stopVoice(); }
        saveSettings();
        toast('음성 답하기를 ' + (S.settings.voice ? '켰어요' : '껐어요'));
        render();
        break;
      }
      case 'wrong-del': {
        var id = el.getAttribute('data-id');
        if (id && S.progress.wrong[id]) { delete S.progress.wrong[id]; saveProgress(); toast('오답노트에서 지웠어요.'); render(); }
        break;
      }
      case 'open-listener': openSheet('listener'); break;
      case 'open-ask': openAsk(); break;
      case 'ask-type':
        if (S.sheet && S.sheet.kind === 'ask') { askTextNow(); S.sheet.data.type = el.getAttribute('data-v'); renderSheet(); }
        break;
      case 'ask-save': askSave(); break;
      case 'ask-blog': askToBlog(); break;
      case 'ask-mail': askMail(); break;
      case 'ask-copy': askCopyAll(); break;
      case 'ask-copy-id': askCopyId(); break;
      case 'ask-vis': {
        if (!S.sheet || S.sheet.kind !== 'ask') break;
        askTextNow();
        var av = el.value === 'public' ? 'public' : 'private';
        S.sheet.data.visibility = av;
        var wPriv = document.getElementById('askVisPrivateWrap'), wPub = document.getElementById('askVisPublicWrap');
        if (wPriv) wPriv.classList.toggle('on', av === 'private');
        if (wPub) wPub.classList.toggle('on', av === 'public');
        var rPriv = document.getElementById('askVisPrivate'), rPub = document.getElementById('askVisPublic');
        if (rPriv) rPriv.checked = (av === 'private');
        if (rPub) rPub.checked = (av === 'public');
        break;
      }
      case 'ask-exam': toast('지금은 ' + S.meta.name + ' 전용 질문함이에요. 다른 시험은 다음 확장에서 열려요.'); break;
      case 'question-del': {
        var qid = el.getAttribute('data-qid');
        S.questions = (S.questions || []).filter(function (q) { return q.qid !== qid; });
        saveQuestions(); toast('질문을 삭제했어요.'); render();
        break;
      }
      case 'listen-pick': {
        var si = parseInt(el.getAttribute('data-si'), 10);
        var ui = parseInt(el.getAttribute('data-ui'), 10);
        stopAudio(); stopVoice(); S.listen = null;
        S.settings.listenSi = si; S.settings.listenUi = ui; saveSettings();
        closeSheet();
        render();
        break;
      }
      case 'lec-toggle': lectureToggle(); break;
      case 'lec-next': lectureNext(null); break;
      case 'lec-explain': lectureSetExplain(!lectureExplainOn()); break;
      case 'l-play': listenPlayToggle(); break;
      case 'l-prev': listenMove(-1); break;
      case 'l-next': listenMove(1); break;
      case 'l-answer': listenAnswer(el.getAttribute('data-v')); break;
      case 'open-reset': openSheet('reset'); break;
      case 'reset-confirm': {
        stopAudio(); stopVoice();
        S.progress = defaultProgress(); saveProgress();
        S.srs = defaultSrs(); saveSrs();
        S.mastery = defaultMastery(); saveMastery();
        S.ach = defaultAch(); saveAch(); S.achIdx = null;
        closeSheet(); S.session = null; S.listen = null;
        toast('학습 기록을 초기화했어요.');
        render();
        break;
      }
      case 'plan-pick': {
        var planId = el.getAttribute('data-v');
        if (!planOf(planId)) { toast('플랜을 찾을 수 없어요.'); break; }
        S.checkout = { planId: planId, method: 'store', agreeWithdraw: false, agreeOrder: false, agreeChange: false };
        navigate('#/checkout/' + planId);
        break;
      }
      case 'auth-tab': {
        var emEl = document.getElementById('authEmail');
        var pwElT = document.getElementById('authPw');
        if (emEl) S.authUi.email = emEl.value;
        if (pwElT) S.authUi.pw = pwElT.value;
        S.authUi.tab = el.getAttribute('data-v') === 'signup' ? 'signup' : 'login';
        S.authUi.err = ''; S.authUi.errField = ''; S.authUi.focusId = null;
        render();
        break;
      }
      case 'auth-login': {
        var em = String((document.getElementById('authEmail') || {}).value || '').trim();
        var pw = String((document.getElementById('authPw') || {}).value || '');
        var emOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em);
        var pwOk = pw.trim().length >= 4;
        if (!emOk || !pwOk) {
          S.authUi.err = !emOk ? '이메일 형식을 확인해 주세요. (예: example@email.com)' : '비밀번호는 공백을 뺀 4자 이상으로 입력해 주세요.';
          S.authUi.email = em; S.authUi.pw = pw;
          S.authUi.errField = !emOk ? 'email' : 'pw';
          S.authUi.focusId = !emOk ? 'authEmail' : 'authPw';
          render();
          break;
        }
        S.auth = { v: 1, mode: 'member', email: em, provider: 'email', marketing: false, agreedTerms: true, agreedPrivacy: true, joinedAt: Date.now() };
        saveAuth();
        resetAuthUi();
        toast('로그인했어요(데모 — 이 기기에만 저장돼요).');
        afterAuthLand();
        break;
      }
      case 'auth-signup': {
        var em2 = String((document.getElementById('authEmail') || {}).value || '').trim();
        var pw2 = String((document.getElementById('authPw') || {}).value || '');
        var agT = document.getElementById('authAgreeTerms');
        var agM = document.getElementById('authAgreeMarketing');
        var em2Ok = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em2);
        var pw2Ok = pw2.trim().length >= 4;
        if (!agT || !agT.checked || !em2Ok || !pw2Ok) {
          S.authUi.errField = !agT || !agT.checked ? 'terms' : (!em2Ok ? 'email' : 'pw');
          S.authUi.err = S.authUi.errField === 'terms' ? '필수 약관에 동의해 주세요.' : (S.authUi.errField === 'email' ? '이메일 형식을 확인해 주세요. (예: example@email.com)' : '비밀번호는 공백을 뺀 4자 이상으로 입력해 주세요.');
          S.authUi.email = em2; S.authUi.pw = pw2;
          S.authUi.agreeTerms = !!(agT && agT.checked);
          S.authUi.focusId = S.authUi.errField === 'terms' ? 'authAgreeTerms' : (S.authUi.errField === 'email' ? 'authEmail' : 'authPw');
          render();
          break;
        }
        S.auth = { v: 1, mode: 'member', email: em2, provider: 'email', marketing: !!(agM && agM.checked), agreedTerms: true, agreedPrivacy: true, joinedAt: Date.now() };
        saveAuth();
        resetAuthUi();
        toast('회원가입 완료(데모) — 실제 서버 인증은 출시 때 연결돼요.');
        afterAuthLand();
        break;
      }
      case 'auth-social': {
        toast('출시 시 실제 계정 연동 예정이에요 — 지금은 데모 체험 로그인을 이용해 주세요.');
        break;
      }
      case 'auth-demo': {
        S.auth = { v: 1, mode: 'member', email: 'demo@example.com', provider: 'demo', marketing: false, agreedTerms: true, agreedPrivacy: true, joinedAt: Date.now() };
        saveAuth();
        resetAuthUi();
        toast('데모 체험 로그인 — 이 기기에만 저장돼요.');
        afterAuthLand();
        break;
      }
      case 'auth-guest': {
        S.auth = defaultAuth(); saveAuth();
        resetAuthUi();
        toast('비회원으로 계속 학습할게요.');
        navigate('#/');
        break;
      }
      case 'auth-logout': {
        S.auth = defaultAuth(); saveAuth();
        resetAuthUi();
        toast('로그아웃했어요 — 학습 기록은 이 기기에 그대로 남아 있어요.');
        render();
        break;
      }
      case 'alarm-toggle': {
        S.settings.alarmOn = !S.settings.alarmOn; saveSettings();
        if (S.settings.alarmOn) toast('학습 알람을 켰어요 — 매일 ' + (S.settings.alarmTime || '08:00') + '에 알려 드려요.');
        else toast('학습 알람을 껐어요.');
        render();
        break;
      }
      case 'alarm-save': {
        var atEl = document.getElementById('alarmToggle');
        var atVal = document.getElementById('alarmTime');
        var vAt = atVal ? String(atVal.value || '').trim() : '';
        if (!/^\d{2}:\d{2}$/.test(vAt)) { toast('알람 시각을 골라 주세요.'); break; }
        S.settings.alarmTime = vAt; saveSettings();
        toast('학습 알람 시각을 ' + vAt + '로 저장했어요.');
        render();
        break;
      }
      case 'notif-request': {
        if (typeof Notification === 'undefined') { toast('이 브라우저는 웹 알림을 지원하지 않아요.'); break; }
        try {
          var pr = Notification.requestPermission();
          if (pr && pr.then) pr.then(function (res) { alarmPermToast(res); render(); }).catch(function () {});
          else { alarmPermToast(Notification.permission); render(); }
        } catch (e) { toast('알림 권한을 요청하지 못했어요.'); }
        break;
      }
      case 'plan-cancel-open': {
        if (!hasPlan()) { toast('이용 중인 플랜이 없어요.'); break; }
        S.sheet = { kind: 'plancancel' }; renderSheet();
        break;
      }
      case 'plan-cancel-confirm': {
        if (!hasPlan()) { S.sheet = null; renderSheet(); toast('이용 중인 플랜이 없어요.'); break; }
        S.settings.planCanceled = true; saveSettings();
        S.sheet = null; renderSheet();
        toast('구독을 해지했어요(미리보기) — ' + dateLabel(S.settings.planExpiresAt || '') + '까지 이용할 수 있어요.');
        render();
        break;
      }
      case 'plan-resume': {
        if (!hasPlan()) break;
        S.settings.planCanceled = false; saveSettings();
        toast('해지 예약을 취소했어요 — 플랜이 그대로 이어져요.');
        render();
        break;
      }
      case 'legal-tab': {
        var ltab = el.getAttribute('data-v') || 'terms';
        if (['terms', 'privacy', 'refund', 'business'].indexOf(ltab) < 0) break;
        var lh = '#/legal/' + ltab;
        if (location.hash === lh) break;
        S.nav.internalHash = lh;
        location.hash = lh;
        break;
      }
      case 'pay-method': {
        if (!S.checkout) break;
        S.checkout.method = el.getAttribute('data-v') === 'card' ? 'card' : 'store';
        render();
        break;
      }
      case 'pay-confirm': {
        if (!S.checkout) break;
        var ck = S.checkout;
        var pl = planOf(ck.planId);
        if (!pl) break;
        if (!(ck.agreeWithdraw && ck.agreeOrder)) { toast('필수 동의에 모두 체크해 주세요.'); break; }
        var curPlanId = hasPlan() ? S.settings.plan : '';
        if (curPlanId && curPlanId === pl.id) { toast('이미 이 플랜을 이용 중이에요. 다른 플랜은 플랜 화면에서 골라 주세요.'); break; }
        if (curPlanId && curPlanId !== pl.id && !ck.agreeChange) { toast('플랜 변경 확인에 체크해 주세요.'); break; }
        applyPlan(ck.planId);
        S.checkout = null;
        toast('미리보기 완료 — 실제 결제는 일어나지 않았어요. 이 기기에서 ' + pl.name + ' 이용권을 테스트로 열었어요.');
        navigate('#/my');
        break;
      }
      case 'fb-star': {
        S.fbUi.stars = parseInt(el.getAttribute('data-v'), 10) || 0;
        S.fbUi.submitted = false;
        render();
        break;
      }
      case 'fb-cat': {
        S.fbUi.cat = el.getAttribute('data-v') || FB_CATS[0];
        render();
        break;
      }
      case 'fb-submit': {
        var fbInp = document.getElementById('fbText');
        if (fbInp) S.fbUi.text = fbInp.value;
        if (!(S.fbUi.stars > 0)) { toast('별점을 먼저 선택해 주세요.'); break; }
        S.feedback.unshift({ id: 'f' + Date.now(), stars: S.fbUi.stars, category: S.fbUi.cat || FB_CATS[0], text: String(S.fbUi.text || '').trim(), createdAt: Date.now() });
        saveFeedback();
        S.fbUi.submitted = true;
        toast('평가해 주셔서 감사합니다! 소중한 의견을 기기에 저장했어요.');
        render();
        break;
      }
      case 'store-review': {
        var revUrl = String((S.meta && S.meta.storeReviewUrl) || '').trim();
        if (revUrl) { try { window.open(revUrl, '_blank', 'noopener'); } catch (e) {} }
        else toast('출시 후 스토어 리뷰로 연결됩니다.');
        break;
      }
      case 'open-ask-general': openAskGeneral(); break;
      case 'open-withdraw': {
        S.sheet = { kind: 'withdraw', wdText: '', wdOk: false };
        renderSheet();
        break;
      }
      case 'withdraw-confirm': {
        if (!S.sheet || S.sheet.kind !== 'withdraw' || !S.sheet.wdOk) break;
        stopAudio(); stopVoice();
        S.auth = defaultAuth(); saveAuth();
        S.settings = defaultSettings(); saveSettings();
        S.progress = defaultProgress(); saveProgress();
        S.questions = []; saveQuestions();
        S.feedback = []; saveFeedback();
        S.trial = defaultTrial(); saveTrial();
        S.srs = defaultSrs(); saveSrs();
        S.mastery = defaultMastery(); saveMastery();
        S.ach = defaultAch(); saveAch(); S.achIdx = null;
        try { localStorage.removeItem(LS.order); } catch (e) {}
        S.session = null; S.listen = null; S.checkout = null;
        S.authUi = { tab: 'login', agreeTerms: false, marketing: false, email: '' };
        S.fbUi = { stars: 0, cat: '', text: '', submitted: false };
        S.sheet = null;
        renderSheet();
        toast('회원 탈퇴가 완료됐어요 — 이 기기의 계정 정보와 데이터를 지웠어요.');
        render();
        break;
      }
    }
  }

  // 콘텐츠 보호 — 입력란·[data-allow-select]만 선택·복사 허용
  function isEditableTarget(t) {
    var ae = document.activeElement;
    if (t && t.closest && t.closest('input, textarea, [contenteditable="true"], [data-allow-select]')) return true;
    if (ae && ae.closest && ae.closest('input, textarea, [contenteditable="true"], [data-allow-select]')) return true;
    return false;
  }

  // 첫 사용자 조작(탭·키)을 기억해 두면 브라우저 자동재생 정책상 그다음부터 자동 낭독이 허용된다
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (evt) {
    document.addEventListener(evt, function () {
      autoReadState.unlocked = true;
      if (autoReadState.blocked) autoReadState.blocked = false;
    }, { passive: true, capture: true });
  });

  // 로그인·회원가입 뒤 이동 — 대문에서 들어온 경우엔 대문으로 되돌아가지 않고 홈으로 보낸다
  function afterAuthLand() {
    var top = S.nav.stack.length ? S.nav.stack[S.nav.stack.length - 1] : null;
    if (top === '#/welcome') { S.nav.stack = []; navigate('#/', { push: false }); return; }
    if (S.nav.stack.length) goBack(); else navigate('#/my');
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el) return;
    if (el.disabled) return;
    handleAct(el.getAttribute('data-act'), el, ev);
  });

  document.addEventListener('contextmenu', function (ev) {
    if (!isEditableTarget(ev.target)) ev.preventDefault();
  });
  document.addEventListener('copy', function (ev) {
    if (!isEditableTarget(ev.target)) ev.preventDefault();
  });
  document.addEventListener('cut', function (ev) {
    if (!isEditableTarget(ev.target)) ev.preventDefault();
  });
  document.addEventListener('dragstart', function (ev) {
    if (!isEditableTarget(ev.target)) ev.preventDefault();
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    if (S.sheet && S.sheet.kind === 'myox-edit' && (t.id === 'myoxSubject' || t.id === 'myoxUnit' || t.id === 'myoxConcept')) { myoxSheetSync(t.id); return; }
    var k = t.getAttribute('data-chk');
    if (!k) return;
    if (S.route.name === 'auth') {
      if (k === 'agreeTerms') {
        S.authUi.agreeTerms = !!t.checked;
      } else if (k === 'marketing') {
        S.authUi.marketing = !!t.checked;
      }
    } else if (S.route.name === 'checkout' && S.checkout) {
      if (k === 'agreeWithdraw') S.checkout.agreeWithdraw = !!t.checked;
      if (k === 'agreeOrder') S.checkout.agreeOrder = !!t.checked;
      if (k === 'agreeChange') S.checkout.agreeChange = !!t.checked;
      var pb = document.getElementById('payBtn');
      var curCkId = hasPlan() ? S.settings.plan : '';
      var sameCk = !!curCkId && S.checkout.planId === curCkId;
      if (pb) pb.disabled = !(S.checkout.agreeWithdraw && S.checkout.agreeOrder) || sameCk || (!!curCkId && !sameCk && !S.checkout.agreeChange);
    }
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'ansInput' && S.session) S.session.draft = t.value;
    if (t.id === 'askInput' && S.sheet && S.sheet.data) S.sheet.data.text = t.value;
    if (t.id === 'fbText') S.fbUi.text = t.value;
    if (t.id === 'authEmail' && S.route.name === 'auth') S.authUi.email = t.value;
    if (t.id === 'authPw' && S.route.name === 'auth') S.authUi.pw = t.value;
    if (t.id === 'goalCustomInput' || t.id === 'goalSheetInput') {
      var gpv = document.getElementById('goalPreview');
      if (gpv) gpv.textContent = goalPaceText(t.value);
    }
    if (S.sheet && S.sheet.kind === 'myox-edit' && S.sheet.data) {
      if (t.id === 'myoxQ') S.sheet.data.q = t.value;
      if (t.id === 'myoxE') S.sheet.data.e = t.value;
    }
    if (t.id === 'withdrawConfirm' && S.sheet && S.sheet.kind === 'withdraw') {
      S.sheet.wdText = t.value;
      S.sheet.wdOk = t.value.trim() === '탈퇴';
      var wb = document.getElementById('withdrawConfirmBtn');
      if (wb) wb.disabled = !S.sheet.wdOk;
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && ev.target && ev.target.id === 'ansInput') {
      ev.preventDefault();
      submitInput();
    }
    if (ev.key === 'Escape' && S.sheet) closeSheet();
    // 접근성 — role="button" div(진단 시트 과목 행 등)도 Enter·Space 로 누르기
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.closest) {
      var kbEl = ev.target.closest('[data-act][role="button"]');
      if (kbEl && kbEl.tagName !== 'BUTTON' && kbEl.tagName !== 'A') { ev.preventDefault(); kbEl.click(); }
    }
    var mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key) {
      var k = String(ev.key).toLowerCase();
      if (k === 's' || k === 'p' || k === 'u') { ev.preventDefault(); return; }
      if (k === 'c' && !isEditableTarget(ev.target)) { ev.preventDefault(); return; }
    }
  });

  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('scroll', function () {
    var screen = document.querySelector('#app .screen');
    if (screen) screen.classList.toggle('scrolled', window.scrollY > 6);
  }, { passive: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && (S.route.name === 'study' || S.route.name === 'listen')) requestWake();
  });

  // 무료 문제 자정 리셋 카운트다운 · 학습 알람 시각 확인 (30초마다)
  setInterval(function () {
    var fr = document.getElementById('freeRemain');
    if (fr && S.settings && S.route && S.route.name === 'settings') fr.textContent = freeRemainText();
    checkAlarm();
  }, 30000);

  // ───────────────────────────────────────────────────── 부트
  function boot() {
    // 신규 고객 체험 모드 판정 — ?demo=customer · sessionStorage(owl_demo_customer=1) · window.__OWL_CUSTOMER_DEMO === true
    // 일반 주소(?demo=customer 없음)로 열면 세션 플래그를 지워 체험 모드가 절대 남지 않는다.
    try {
      var qd = queryDemoCustomer();
      var wd = window.__OWL_CUSTOMER_DEMO === true;
      var sd = sessionStorage.getItem(DEMO_SESSION_KEY) === '1';
      if (qd) { try { sessionStorage.setItem(DEMO_SESSION_KEY, '1'); } catch (e) {} sd = true; }
      else if (!wd) { try { sessionStorage.removeItem(DEMO_SESSION_KEY); } catch (e) {} sd = false; }
      _demoEntry = qd ? 'query' : wd ? 'window' : sd ? 'session' : '';
      _demoActive = !!(qd || wd || sd);
    } catch (e) { _demoActive = false; _demoEntry = ''; }
    Promise.all([
      fetch('data/exam.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('시험 데이터를 불러오지 못했어요 (' + r.status + ')'); return r.json(); }),
      fetch('data/audio/index.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('음성 목록을 불러오지 못했어요 (' + r.status + ')'); return r.json(); }),
      fetch('data/neighbors.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      // 📊 학업성취도 경량 개념 인덱스 (빌드 산출 data/ach-index.json · 15~40KB) — 문항 원문(12~19MB) 없이 홈에서 즉시 계산. 없으면 null → 과목 데이터 폴백
      fetch('data/ach-index.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      S.meta = res[0];
      var aj = res[1];
      var nb = res[2];
      var achDoc = res[3] || null;
      S.neighbors = (nb && Array.isArray(nb.groups) && nb.items) ? nb : { groups: [], items: {} };
      var ex = S.meta.examId;
      var pfx = demoMode() ? DEMO_LS_PREFIX : LS_PREFIX;
      LS.progress = pfx + ex + '_progress';
      LS.settings = pfx + ex + '_settings';
      LS.questions = pfx + ex + '_questions';
      LS.auth = pfx + ex + '_auth';
      LS.feedback = pfx + ex + '_feedback';
      LS.trial = pfx + ex + '_trial';
      LS.srs = pfx + ex + '_srs';
      LS.welcome = pfx + ex + '_welcome_seen';
      LS.essence = pfx + ex + '_essence';
      LS.order = pfx + ex + '_order';
      LS.mastery = pfx + ex + '_mastery';
      LS.ach = pfx + ex + '_ach';
      document.title = S.meta.appTitle || document.title;
      document.body.dataset.exam = ex;
      document.body.classList.add('owl-protected');

      S.progress = Object.assign(defaultProgress(), loadStore(LS.progress, {}));
      S.settings = Object.assign(defaultSettings(), loadStore(LS.settings, {}));
      S.questions = loadStore(LS.questions, []);
      S.auth = Object.assign(defaultAuth(), loadStore(LS.auth, {}));
      S.feedback = loadStore(LS.feedback, []);
      if (!Array.isArray(S.feedback)) S.feedback = [];
      S.trial = Object.assign(defaultTrial(), loadStore(LS.trial, {}));
      S.srs = loadStore(LS.srs, {});
      if (!S.srs || typeof S.srs !== 'object' || Array.isArray(S.srs)) S.srs = {};
      S.mastery = loadStore(LS.mastery, {});
      if (!S.mastery || typeof S.mastery !== 'object' || Array.isArray(S.mastery)) S.mastery = {};
      S.ach = loadStore(LS.ach, defaultAch());
      if (!S.ach || typeof S.ach !== 'object' || Array.isArray(S.ach)) S.ach = defaultAch();
      if (!S.ach.c || typeof S.ach.c !== 'object' || Array.isArray(S.ach.c)) S.ach.c = {};
      achSeedFromMastery();
      S.myox = loadMyoxStore();
      S.hidden = loadHiddenStore();
      if (!Array.isArray(S.questions)) S.questions = [];
      if (!S.progress.counts) S.progress.counts = {};
      if (!S.progress.where) S.progress.where = {};
      if (!S.progress.wrong) S.progress.wrong = {};
      if (!S.progress.daily) S.progress.daily = {};
      if (!S.progress.subj || typeof S.progress.subj !== 'object') S.progress.subj = {};
      if (!S.settings.gender) S.settings.gender = 'female';
      if (!S.settings.rate) S.settings.rate = featInt('defaultRate', 1.0);
      if (!S.settings.goal) S.settings.goal = featInt('goalDefault', 20);
      if (!S.settings.plan) S.settings.plan = 'free';
      if (typeof S.settings.autoRead !== 'boolean') S.settings.autoRead = true;
      if (typeof S.settings.autoNext !== 'boolean') S.settings.autoNext = true;
      if (!EXPLAIN_MODE_LABEL[S.settings.explainReadMode]) S.settings.explainReadMode = 'always';
      if (typeof S.settings.alarmOn !== 'boolean') S.settings.alarmOn = false;
      if (!/^\d{2}:\d{2}$/.test(String(S.settings.alarmTime || ''))) S.settings.alarmTime = '08:00';
      if (typeof S.settings.alarmLastDate !== 'string') S.settings.alarmLastDate = '';
      if (typeof S.settings.planCanceled !== 'boolean') S.settings.planCanceled = false;
      if (typeof S.settings.essenceMode !== 'boolean') S.settings.essenceMode = false;
      if (!STUDY_MODES[S.settings.studyMode]) S.settings.studyMode = S.settings.essenceMode ? 'essence' : 'all';
      S.settings.essenceMode = (S.settings.studyMode !== 'all');
      if (!studyThemeOption(S.settings.studyTheme)) S.settings.studyTheme = 'shorts';
      if (S.settings.orderMode !== 'seq' && S.settings.orderMode !== 'random') S.settings.orderMode = 'random';
      if (typeof S.settings.masterMode !== 'boolean') S.settings.masterMode = true;
      if (!S.settings.types || typeof S.settings.types !== 'object' || Array.isArray(S.settings.types)) S.settings.types = { ox: true, calc: true, short: true };
      TYPE_KEYS.forEach(function (k) { if (typeof S.settings.types[k] !== 'boolean') S.settings.types[k] = true; });
      (function () {
        var av = availTypesForCounts(examCounts());
        if (av.length && !av.some(function (k) { return S.settings.types[k]; })) {
          TYPE_KEYS.forEach(function (k) { S.settings.types[k] = true; });
          saveSettings();
        }
      })();
      // 오답노트 · 망각곡선 복습 유형 필터 상태 복원 (없거나 이 시험에서 허용하지 않는 유형이면 'all')
      S.settings.wrongType = rvClampSel(S.settings.wrongType);
      S.settings.reviewType = rvClampSel(S.settings.reviewType);
      S.settings.goal = clampGoal(S.settings.goal);
      loadEssenceCache();
      S.achIdx = achIdxFromDoc(achDoc);   // 빌드 개념 인덱스로 즉시 성취도 준비 — 기존 사용자(엑기스 캐시) '계산 중…' 멈춤 수정
      // 2026-12-24 복구: 예전 코드는 마이크 오류(not-allowed 등)가 나면 settings.voice 를 몰래 false 로 저장했다.
      // 사용자가 직접 설정에서 끈 것(voiceUserOff)이 아니면 한 번 되돌려 버튼이 다시 살아나게 한다.
      if (S.settings.voice === false && !S.settings.voiceUserOff) { S.settings.voice = true; saveSettings(); }
      if (typeof S.settings.listenSi !== 'number' || typeof S.settings.listenUi !== 'number') {
        var pick = defaultListenUnit();
        S.settings.listenSi = pick ? pick.si : 0;
        S.settings.listenUi = pick ? pick.ui : 0;
      }

      S.audioBase = aj.base || (S.meta.audio && S.meta.audio.base) || '';
      S.audio = aj.codes || {};
      initAudio();
      S.subjectsRound = (S.meta.rounds[0] || { name: '1차' }).name;
      S.route = parseHash(location.hash || '#/');
      if (S.route.name === 'subject') S.subjectsRound = subjectRoundOf(S.route.params.si) || S.subjectsRound;
      // 첫 방문(로그인·맛보기·홈 진입 기록 없음)이면 #/ 대신 대문(#/welcome)을 먼저 연다
      // 신규 고객 체험 모드에서는 welcome_seen 과 무관하게 항상 대문부터 시작한다
      if (S.route.name === 'home' && (demoMode() || !welcomeSeen())) {
        S.route = mkRoute('welcome', {}, '#/welcome');
        try { history.replaceState(null, '', '#/welcome'); } catch (e) {}
      } else if (S.route.name !== 'welcome') {
        markWelcomeSeen();
      }
      if (demoMode()) ensureDemoBar();
      render();
    }).catch(function (err) {
      console.error(err);
      document.getElementById('app').innerHTML = '<div class="screen narrow"><div class="loading">앱을 불러오지 못했어요.<br>' + esc((err && err.message) || '') + '</div></div>';
    });
  }

  // 검증·결제 연동용 훅 (읽기 전용 상태 노출 + 유료화 플러그인 제어)
  window.__OWL = {
    route: function () { return S.route; },
    state: function () { return { progress: S.progress, settings: S.settings, meta: S.meta, questions: S.questions, auth: S.auth, feedback: S.feedback, trial: S.trial, srs: S.srs, mastery: S.mastery, ach: S.ach, checkout: S.checkout, keys: { progress: LS.progress, settings: LS.settings, questions: LS.questions, auth: LS.auth, feedback: LS.feedback, trial: LS.trial, srs: LS.srs, welcome: LS.welcome, order: LS.order, mastery: LS.mastery, ach: LS.ach } }; },
    welcome: function () { return { seen: welcomeSeen(), key: LS.welcome, route: S.route.name }; },
    demo: function () { return { active: demoMode(), entry: _demoEntry, sessionKey: DEMO_SESSION_KEY, prefix: DEMO_LS_PREFIX, bar: !!document.getElementById('demoBar'), keys: { progress: LS.progress, settings: LS.settings, auth: LS.auth, trial: LS.trial, welcome: LS.welcome } }; },
    demoReset: function () { resetDemoState(); return true; },
    autoRead: function () { return { on: !!(S.settings && S.settings.autoRead), key: autoReadState.key, blocked: !!autoReadState.blocked, unlocked: !!autoReadState.unlocked }; },
    autoNext: function () { return { on: !!(S.settings && S.settings.autoNext), mode: (S.settings && S.settings.autoNext) ? 'next' : 'repeat', pending: !!autoNextState.timer, repeatPending: !!(autoNextState.timer && autoNextState.repeat), repeat: !!autoNextState.repeat, dueAt: autoNextState.dueAt, explainDone: !!autoNextState.explainDone, skipped: !!autoNextState.skipped }; },
    explainMode: function () { return explainReadMode(); },
    explainToggle: function () { return explainToggleInfo(explainReadMode()); },
    auth: function () { return S.auth; },
    checkout: function () { return S.checkout; },
    trial: function () { return S.trial; },
    srs: function () { return S.srs; },
    srsCounts: function () { return srsCounts(); },
    srsDue: function () { return srsDueList().map(function (x) { return { id: x.id, m: x.m }; }); },
    srsStep: function (prev, ok, day) { return srsNext(prev, ok, day); },
    srsChipText: function (m) { return srsChipText(m); },
    mastery: function () { return S.mastery; },
    masterMode: function () { return masterOn(); },
    setMasterMode: function (on) { S.settings.masterMode = !!on; saveSettings(); render(); return masterOn(); },
    masterOf: function (cid) { return (S.mastery && S.mastery[cid]) || null; },
    masterOnItem: function (it) { return masteryOnItem(it); },
    masteryDue: function () { return masteryDueList().map(function (x) { return { cid: x.cid, conceptName: x.conceptName, nextDueAt: x.m.nextDueAt, lastQid: x.m.lastQid }; }); },
    readiness: function () { return readinessInfo(); },
    achievement: function () { return achInfo(); },
    achDiagRound: function (round) { return achDiagRoundData(round || ''); },
    achDiagSubject: function (si) { return achDiagSubjectData(si); },
    ach: function () { return S.ach; },
    rxPreview: function () { return buildPrescriptionEntries(15); },
    weakAudioPreview: function () { return buildWeakAudioEntries(); },
    coachDiag: function (entries) { return coachDiag(entries); },
    coachTrapKey: function (it) { return coachTrapKey(it); },
    coachPreview: function () {
      var en = wrongCoachEntries();
      if (!en.length) return { total: 0, diag: null, weak10Ids: [] };
      var d = coachDiag(en);
      return { total: d.total, diag: d, weak10Ids: buildWeak10Entries(10).entries.map(function (x) { return x.it.id; }) };
    },
    askInfo: function () { return { email: askSupportEmail(), lastMailto: S.askLastMailto || '', lastBlock: S.askLastBlock || '', visibility: askVisOf() }; },
    refreshAch: function () { refreshAchDom(); return achInfo(); },
    audioEl: function () { return A.el; },
    audioCur: function () { return A.cur; },
    session: function () { return S.session; },
    listen: function () { return S.listen; },
    lecture: function () {
      var L = S.lecture;
      if (!L) return null;
      var cur = lectureCur();
      var info = cur ? audioInfo(cur.it) : null;
      return { idx: L.idx, total: L.items.length, phase: L.phase, playing: !!L.playing, paused: !!L.paused, loading: !!L.loading, blocked: !!L.blocked,
        explain: lectureExplainOn(), say: L.say || '', sayVia: L.sayVia || '', explainNote: L.explainNote || '', mode: L.mode || studyMode(),
        id: cur ? cur.it.id : null, a: cur ? cur.it.a : null, hasE: !!(info && info.e), hasQ: !!(info && info.q),
        silenceMs: LECTURE_SILENCE_MS, answerHoldMs: LECTURE_ANSWER_HOLD_MS, answerPreEMs: LECTURE_ANSWER_PRE_E_MS, timerDueAt: L.timerDueAt || 0 };
    },
    lectureStart: function () { lectureBegin(); return true; },
    lectureToggle: function () { lectureToggle(); return true; },
    lectureNext: function () { lectureNext(null); return true; },
    lectureJump: function (id) {
      var L = S.lecture; if (!L || !L.items.length) return false;
      for (var i = 0; i < L.items.length; i++) { if (L.items[i].it.id === id) { lectureStart(i); return true; } }
      return false;
    },
    setLectureExplain: function (on) { lectureSetExplain(on); return lectureExplainOn(); },
    setLectureSilenceMs: function (ms) { LECTURE_SILENCE_MS = Math.max(0, Number(ms) || 0); return LECTURE_SILENCE_MS; },
    studyLecture: function () {
      return { on: !!SLEC.on, phase: SLEC.phase, explain: studyLectureEffectiveExplain(), silenceMs: LECTURE_SILENCE_MS, answerHoldMs: LECTURE_ANSWER_HOLD_MS,
        say: SLEC.say || '', sayVia: SLEC.sayVia || '', blocked: !!SLEC.blocked, timerDueAt: SLEC.timerDueAt || 0,
        prev: SLEC.prev ? { studyMode: SLEC.prev.studyMode, essenceMode: SLEC.prev.essenceMode, masterMode: SLEC.prev.masterMode } : null,
        masterMode: masterOn(), studyMode: studyMode(), queueLeft: (S.session && S.session.queue) ? S.session.queue.length : 0,
        answered: !!(S.session && S.session.answered), ok: S.session ? S.session.ok : null };
    },
    studyLectureOn: function () { studyLectureSet(true); return !!SLEC.on; },
    studyLectureOff: function () { studyLectureSet(false); return !!SLEC.on; },
    studyLectureToggle: function () { studyLectureToggle(); return !!SLEC.on; },
    setStudyLectureSilenceMs: function (ms) { LECTURE_SILENCE_MS = Math.max(0, Number(ms) || 0); return LECTURE_SILENCE_MS; },
    lectureCommonAnswerUrl: function (it) { return lectureCommonAnswerUrl(it); },
    difficulty: function () { return { mode: diffMode(), label: diffLabel(diffMode()), on: diffOn(), keys: DIFF_KEYS.slice() }; },
    diffVisible: function (it) { return diffVisible(it); },
    difficultyPool: function () {
      var q = (S.session && S.session.queue) || [], c = { easy: 0, medium: 0, hard: 0, none: 0 };
      for (var i = 0; i < q.length; i++) { var k = diffKeyOf(q[i] && q[i].it && q[i].it.difficulty); c[k || 'none'] += 1; }
      return { total: q.length, counts: c, mode: diffMode() };
    },
    setDifficulty: function (v) { return setDifficultyMode(v); },
    stack: function () { return S.nav.stack.slice(); },
    audioInfo: function (it) { return audioInfo(it); },
    parseVoice: function (s) { return parseVoice(s); },
    studyTheme: function () { return studyTheme(); },
    studyThemes: function () { return studyThemeOptions(); },
    orderMode: function () { return orderMode(); },
    orderState: function () { return loadOrderState(); },
    nextUnitAfter: function (si, ui) { return nextUnitAfter(si, ui); },
    setStudyTheme: function (v) { if (studyThemeOption(v)) { S.settings.studyTheme = v; applyAppTheme(v); } saveSettings(); render(); return studyTheme(); },
    studySheetOpen: function () { return !!S.studySheetOpen; },
    neighbors: function () { return S.neighbors; },
    neighborFor: function (it) { return neighborFor(it); },
    neighborHtmlFor: function (it) { return neighborHTML(it); },
    explainParts: function (it) { return explainParts(it); },
    explainHtmlFor: function (it, ok) { return explainHTML({ ok: ok !== false, msg: '', requeued: {} }, it); },
    numHi: function (s) { return numHi(s); },
    numHiCount: function (s) { return numHiCount(s); },
    exKwHi: function (s, o) { return exKwHi(s, o); },
    exKwRules: function () { return EX_KW_RULES.map(function (r) { return { k: r.k, p: r.p, src: r.re.source, able: !!r.able }; }); },
    paywall: function () { return { enabled: paywallEnabled(), limit: paywallLimit(), blocked: paywallBlocked(), plan: S.settings.plan, hasPlan: hasPlan(), expired: planExpired(), expiresAt: S.settings.planExpiresAt || '', canceled: !!S.settings.planCanceled, demo: demoMode() }; },
    setPaywall: function (on) { if (S.meta && S.meta.paywall) { S.meta.paywall.enabled = !!on; render(); } return paywallBlocked(); },
    unlock: function (planId) { applyPlan(planId || 'monthly'); render(); return S.settings.plan; },
    lock: function () { S.settings.plan = 'free'; S.settings.planExpiresAt = ''; S.settings.planCanceled = false; S.settings.planStartedYMD = ''; saveSettings(); render(); return S.settings.plan; },
    planExpiryFor: function (planId, day) { return planExpiryFor(planId, day); },
    freeRemain: function () { return freeRemainText(); },
    goalPace: function (v) { return goalPaceText(v); },
    essence: function () {
      var e = S.essence;
      var mk = essenceModeKey();
      var bm = (e.byMode && e.byMode[mk]) || {};
      return {
        on: essenceOn(), ready: !!e.ready, failed: !!e.failed, mode: studyMode(),
        honestNote: essenceHonestNote(),
        diffRooms: { essence: (essenceModeBucket('essence') || {}).diffRooms || 0, master: (essenceModeBucket('master') || {}).diffRooms || 0 },
        ratio: essenceRatio(), minStars: essenceMinStars(), minCover: essenceMinCover(),
        total: e.ready ? (bm.total != null ? bm.total : null) : null, all: (S.meta && S.meta.total) || 0,
        totals: { essence: essenceModeTotal('essence'), master: essenceModeTotal('master'), all: (S.meta && S.meta.total) || 0 },
        unitsTotal: bm.unitsTotal || 0, unitsCovered: bm.unitsCovered || 0, minPerUnit: bm.minPerUnit != null ? bm.minPerUnit : null,
        bySubject: bm.bySubject || {},
        byId: bm.byId || {},
      };
    },
    essenceIds: function (si) { var bm = essenceModeBucket(essenceModeKey()); return (bm && bm.byId[si]) ? Object.keys(bm.byId[si]) : []; },
    subjectPay: function (si) { return S.subjects[si] || null; },
    myox: function () { return { items: myoxExamItems(), all: S.myox || [], play: S.myoxPlay }; },
    hidden: function () { return S.hidden || {}; },
    hiddenIds: function () { return Object.keys(S.hidden || {}); },
    myoxKeys: function () { return { myox: MYOX_KEY, hidden: HIDDEN_KEY }; },
    shortAllowed: function (si) { return subjectAllowsShort(si); },
    types: function () {
      var t = typePrefs();
      return { prefs: t, ox: t.ox, calc: t.calc, short: t.short, avail: availTypesForCounts(examCounts()), examCounts: examCounts(),
        visibleTotal: visibleTotal(), visibleEssenceTotal: S.essence.ready ? essenceVisibleTotal() : null };
    },
    visibleTotals: function (si) {
      var su = S.meta.subjects[si];
      return { subject: visibleSubjectTotal(su), units: su.units.map(function (u) { return visibleUnitTotal(si, u); }) };
    },
    essenceDepth: function (it) { return essenceDepth(it); },
    essenceScore: function (it) { return essenceScore(it); },
    essenceRevised: function (it) { return essenceRevised(it); },
    essenceRecency: function (it) { return essenceRecency(it); },
    setEssence: function (on) {
      S.settings.studyMode = on ? 'essence' : 'all';
      S.settings.essenceMode = !!on;
      saveSettings(); if (on) ensureEssenceReady(); render(); return !!on;
    },
    studyMode: function () { return studyMode(); },
    setStudyMode: function (m) {
      if (!STUDY_MODES[m]) m = 'all';
      S.settings.studyMode = m;
      S.settings.essenceMode = (m !== 'all');
      saveSettings(); if (m !== 'all') ensureEssenceReady(); render(); return studyMode();
    },
    checkAlarm: function () { return checkAlarm(); },
    jumpTo: function (id) {
      var s = S.session;
      if (!s) return false;
      for (var i = 0; i < s.queue.length; i++) {
        if (s.queue[i].it.id === id) {
          var rest = s.queue.splice(0, i);
          s.queue = s.queue.concat(rest);
          resetExplainState();
          stopAudio(); stopVoice();
          S.playingKind = null; S.voiceMsg = '';
          autoReadState.key = null;
          s.answered = false; s.ok = null; s.msg = ''; s.given = ''; s.draft = ''; s.hints = {};
          S.explainPanelOpen = false;
          render();
          return true;
        }
      }
      return false;
    },
  };

  boot();
})();
