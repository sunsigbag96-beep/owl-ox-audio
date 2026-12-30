/* 주택관리사보 2차 주관식 기출카드 (jutaek_2cha) — 바닐라 JS 단일 파일 앱
   v2: 제17~29회 13개년 408문항 + 시험 모드(랜덤·글쓰기·마이크 STT) + 학업성취도·오답노트·마스터 취약 큐 */
(function () {
  'use strict';
  var LS_KEY = 'jutaek2cha.state.v1';
  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');

  var D = null;          // { meta, cards }
  var byId = {};
  var queue = [];        // 현재 학습 동선 (카드 id 배열)
  var ui = {
    view: 'home',        // home | list | review | info | study | exam | ach
    prevView: 'home',
    idx: 0,
    tab: 1,
    hideKey: true,
    revealed: {},
    listLimit: 60,
    examSetup: true,
    achMoreIssues: false,
    settingsOpen: false,
    resetStep: 0,
    subject: '',       // '내 과목' 큰 카드 → 과목 안쪽 화면
    diag: ''           // 부족 진단 시트 (과목명)
  };
  var P = {
    done: {},
    review: {},
    lastId: null,
    filters: { subject: 'all', round: 'all', star: 'all', flag: 'all', status: 'all' },
    stats: {},          // id -> { n, cb, tb, lastOk, lastAcc, lastAt }
    wrong: {},          // id -> { n, lastAt }
    exam: null,         // 진행/완료 시험 세션
    history: [],        // 최근 모의고사 결과
    examCfg: { subject: 'all', size: 10, priority: false },
    theme: '1',         // 1 딥 아주르 · 2 딥 펀 그린 · 3 흑백 미니멀
    audio: { gender: 'female', rate: 1, autoNext: false }
  };
  var AUDIO = null;     // data/audio.json — { items: { cardId: { female: sec, male: sec } } }
  var audio = { el: null, playing: false, cardId: null, gender: null, resumeAt: 0, autoResume: false, err: false, failToasted: false };
  var THEMES = [
    { id: '1', name: '1번 · 딥 아주르', desc: '로열 블루 딥 톤', meta: '#1D4695' },
    { id: '2', name: '2번 · 딥 펀 그린', desc: '세이지 그린 딥 톤', meta: '#2D5624' },
    { id: '3', name: '3번 · 흑백 미니멀', desc: '흰 바탕 · 진회색 글씨', meta: '#F7F8FA' }
  ];
  var RATES = [0.8, 1, 1.25, 1.5];
  var micState = { listening: false, rec: null, label: null };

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
        // 내부 검수용 필터(원문 미확보·확인 메모)는 UI에서 제거 — 이전 저장값은 전체로 되돌림
        if (P.filters.flag !== 'all' && P.filters.flag !== 'changed') P.filters.flag = 'all';
      }
      if (o && o.stats && typeof o.stats === 'object') P.stats = o.stats;
      if (o && o.wrong && typeof o.wrong === 'object') P.wrong = o.wrong;
      if (o && o.exam && typeof o.exam === 'object') P.exam = o.exam;
      if (o && Array.isArray(o.history)) P.history = o.history;
      if (o && o.examCfg && typeof o.examCfg === 'object') {
        ['subject', 'size', 'priority'].forEach(function (k) {
          if (o.examCfg[k] != null) P.examCfg[k] = o.examCfg[k];
        });
      }
      if (o && (o.theme === '1' || o.theme === '2' || o.theme === '3')) P.theme = o.theme;
      if (o && o.audio && typeof o.audio === 'object') {
        if (o.audio.gender === 'female' || o.audio.gender === 'male') P.audio.gender = o.audio.gender;
        var rr = Number(o.audio.rate);
        if (RATES.indexOf(rr) >= 0) P.audio.rate = rr;
        if (typeof o.audio.autoNext === 'boolean') P.audio.autoNext = o.audio.autoNext;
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
  function subjShort(s) { return s === '주택관리관계법규' ? '관계법규' : '관리실무'; }
  function scoreOf(c) {
    var m = /([\d.]+)\s*점/.exec((c.req && c.req.score) || '');
    return m ? m[1] + '점' : '';
  }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove('show'); }, 2000);
  }
  function flagChips(c) {
    var out = '';
    if (c.flags.indexOf('changed') >= 0) out += '<span class="chip amber">⚠ 개정된 문제</span>';
    return out;
  }
  function statusMark(c) {
    if (P.done[c.id]) return '<span class="mark done" title="암기 완료">✓</span>';
    if (P.review[c.id] || P.wrong[c.id]) return '<span class="mark review" title="다시 볼 것·오답">!</span>';
    return '<span class="mark">·</span>';
  }
  function fmtDate(ms) {
    var d = new Date(ms || Date.now());
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function fmtDuration(ms) {
    var s = Math.max(0, Math.round((ms || 0) / 1000));
    var m = Math.floor(s / 60);
    return m ? (m + '분 ' + (s % 60) + '초') : (s + '초');
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ───────────── 필터 ───────────── */
  function filtered() {
    var f = P.filters;
    return D.cards.filter(function (c) {
      if (f.subject !== 'all' && c.subject !== f.subject) return false;
      if (f.round !== 'all' && String(c.round) !== String(f.round)) return false;
      if (f.star !== 'all' && String(c.star) !== String(f.star)) return false;
      if (f.flag === 'changed' && c.flags.indexOf('changed') < 0) return false;
      if (f.status === 'review' && !(P.review[c.id] || P.wrong[c.id])) return false;
      if (f.status === 'done' && !P.done[c.id]) return false;
      if (f.status === 'todo' && (P.done[c.id] || P.review[c.id])) return false;
      return true;
    });
  }
  function reviewUnion() {
    return D.cards.filter(function (c) { return P.review[c.id] || P.wrong[c.id]; });
  }
  function filterCountText() {
    var n = filtered().length;
    return '이 범위 <b>' + n + '</b> / ' + D.meta.count + '문항';
  }

  function filterHtml(withFlag) {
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
      { v: 'changed', t: '⚠ 개정된 문제', n: m.stats.changed, cls: 'amber' }
    ];
    var statusOpts = [
      { v: 'all', t: '전체' },
      { v: 'todo', t: '안 본 카드' },
      { v: 'review', t: '다시 볼 것·오답', n: reviewUnion().length },
      { v: 'done', t: '암기 완료', n: Object.keys(P.done).length, cls: 'mint' }
    ];
    return '' +
      '<div class="fg"><div class="fg-label">과목</div>' + pills('subject', subj) + '</div>' +
      '<div class="fg"><div class="fg-label">회차 (제' + m.rounds[0] + '~' + m.rounds[m.rounds.length - 1] + '회 · ' + m.roundYears[String(m.rounds[0])] + '~' + m.roundYears[String(m.rounds[m.rounds.length - 1])] + ' · ' + m.rounds.length + '개년)</div>' + pills('round', rounds) + '</div>' +
      '<div class="fg"><div class="fg-label">기출 빈출도 (' + m.rounds.length + '개년 반복 출제 회차)</div>' + pills('star', starOpts) + '</div>' +
      (withFlag === false ? '' : '<div class="fg"><div class="fg-label">문제 표시</div>' + pills('flag', flagOpts) + '</div>') +
      '<div class="fg"><div class="fg-label">학습 상태</div>' + pills('status', statusOpts) + '</div>';
  }

  /* ───────────── 🎨 테마 3종 (1 딥 아주르 · 2 딥 펀 그린 · 3 흑백 미니멀) ───────────── */
  function applyTheme() {
    var th = (P.theme === '2' || P.theme === '3') ? P.theme : '1';
    document.documentElement.setAttribute('data-app-theme', th);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) {
      for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === th) m.setAttribute('content', THEMES[i].meta);
    }
  }

  /* ───────────── 🎧 음성 재생 (4단계 명품 음성 · 제20~29회 320장 × 여/남 640 m4a · 온디맨드 스트리밍 — 제17~19회 88장은 미녹음) ───────────── */
  function audioInfo(id) { return (AUDIO && AUDIO.items && AUDIO.items[id]) || null; }
  function hasAudio(id) { return !!audioInfo(id); }
  function audioPackLabel() {
    var n = (AUDIO && AUDIO.count) || 0, f = (AUDIO && AUDIO.files) || 0;
    var ts = (AUDIO && AUDIO.totalSec) || {};
    var tot = (Number(ts.female) || 0) + (Number(ts.male) || 0);
    var hh = Math.floor(tot / 3600), mm = Math.floor((tot % 3600) / 60);
    return '카드 ' + n + '장 · 여/남 ' + f + '개 음성' + (tot ? ' (' + hh + '시간 ' + mm + '분)' : '') + (AUDIO && AUDIO.rounds ? ' · ' + AUDIO.rounds : '');
  }
  function audioDur(id, gender) {
    var it = audioInfo(id);
    if (!it) return 0;
    return Number(it[gender] || it.female || 0) || 0;
  }
  function audioUrl(id, gender) { return 'audio/' + gender + '/' + id + '.m4a'; }
  function fmtAudioTime(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function rateLabel(r) { r = Number(r); return (r === 1 ? '1.0' : String(r)) + 'x'; }

  function ensureAudioEl() {
    if (audio.el) return audio.el;
    var el = new Audio();
    el.preload = 'none';
    el.addEventListener('timeupdate', function () { syncAudioUI(); });
    el.addEventListener('loadedmetadata', onAudioMeta);
    el.addEventListener('ended', onAudioEnded);
    el.addEventListener('error', onAudioError);
    el.addEventListener('play', function () { audio.playing = true; syncAudioUI(); });
    el.addEventListener('pause', function () { if (!el.ended) { audio.playing = false; syncAudioUI(); } });
    audio.el = el;
    return el;
  }
  function onAudioMeta() {
    var el = audio.el;
    if (!el) return;
    var r = Number(P.audio.rate) || 1;
    try { el.defaultPlaybackRate = r; el.playbackRate = r; } catch (e) { /* ignore */ }
    if (audio.resumeAt > 0) {
      var d = isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      var t = d > 0.6 ? Math.min(audio.resumeAt, d - 0.3) : 0;
      try { if (t > 0) el.currentTime = t; } catch (e) { /* ignore */ }
    }
    audio.resumeAt = 0;
    if (audio.autoResume) {
      audio.autoResume = false;
      audio.playing = true;
      try { var pr = el.play(); if (pr && pr.catch) pr.catch(function () { audio.playing = false; syncAudioUI(); }); } catch (e) { /* ignore */ }
    }
    syncAudioUI();
  }
  function onAudioEnded() {
    audio.playing = false;
    if (P.audio.autoNext && ui.view === 'study' && ui.idx < queue.length - 1) {
      move(1);
      var nc = currentCard();
      if (nc && hasAudio(nc.id)) { playCurrentAudio(); return; }
    }
    syncAudioUI();
  }
  function onAudioError() {
    if (!audio.cardId || !audio.el || !audio.el.getAttribute('src')) return;
    audio.playing = false; audio.err = true;
    syncAudioUI();
    if (!audio.failToasted) { audio.failToasted = true; toast('음성을 불러오지 못했습니다 — 연결을 확인해 주세요'); }
  }
  function playCurrentAudio() {
    var c = currentCard();
    if (!c || !hasAudio(c.id)) return;
    var g = P.audio.gender === 'male' ? 'male' : 'female';
    var el = ensureAudioEl();
    var needNew = (audio.cardId !== c.id || audio.gender !== g || !el.getAttribute('src'));
    if (needNew) {
      audio.cardId = c.id; audio.gender = g; audio.err = false; audio.resumeAt = 0; audio.autoResume = false; audio.failToasted = false;
      el.src = audioUrl(c.id, g);
      try { el.load(); } catch (e) { /* ignore */ }
    }
    var r = Number(P.audio.rate) || 1;
    try { el.defaultPlaybackRate = r; el.playbackRate = r; } catch (e) { /* ignore */ }
    audio.playing = true;
    var p = null;
    try { p = el.play(); } catch (e) { p = null; }
    if (p && p.then) {
      p.then(function () {
        if (audio.cardId === c.id) { audio.playing = true; syncAudioUI(); }
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        audio.playing = false; syncAudioUI();
        if (err && err.name === 'NotAllowedError') toast('재생 버튼을 한 번 더 눌러 주세요');
        else if (!audio.failToasted) { audio.failToasted = true; toast('음성을 재생할 수 없습니다 — 연결을 확인해 주세요'); }
      });
    }
    syncAudioUI();
  }
  function pauseAudio() {
    if (audio.el) { try { audio.el.pause(); } catch (e) { /* ignore */ } }
    audio.playing = false;
    syncAudioUI();
  }
  function stopAudioSrc() {
    var el = audio.el;
    if (el) {
      try { el.pause(); } catch (e) { /* ignore */ }
      try { el.removeAttribute('src'); el.load(); } catch (e) { /* ignore */ }
    }
    audio.playing = false; audio.cardId = null; audio.gender = null; audio.resumeAt = 0; audio.autoResume = false; audio.err = false;
  }
  function setAudioGender(g, rerender) {
    if (g !== 'female' && g !== 'male') return;
    var prev = P.audio.gender;
    P.audio.gender = g;
    saveState();
    var c = currentCard();
    if (prev !== g && audio.cardId && c && audio.cardId === c.id && audio.el && audio.el.getAttribute('src')) {
      var wasPlaying = audio.playing;
      var pos = audio.el.currentTime || 0;
      audio.gender = g; audio.resumeAt = pos; audio.autoResume = wasPlaying; audio.err = false;
      audio.playing = wasPlaying;
      try { audio.el.src = audioUrl(audio.cardId, g); audio.el.load(); } catch (e) { /* ignore */ }
    }
    if (rerender) renderKeepScroll(); else syncAudioUI();
  }
  function setAudioRate(v) {
    v = Number(v);
    if (RATES.indexOf(v) < 0) return;
    P.audio.rate = v;
    saveState();
    if (audio.el) { try { audio.el.defaultPlaybackRate = v; audio.el.playbackRate = v; } catch (e) { /* ignore */ } }
    if (ui.settingsOpen) renderKeepScroll(); else syncAudioUI();
  }
  function toggleAutoNext() {
    P.audio.autoNext = !P.audio.autoNext;
    saveState();
    if (ui.settingsOpen) renderKeepScroll(); else syncAudioUI();
  }
  function syncAudioUI() {
    var bar = document.getElementById('audiobar');
    if (!bar || bar.classList.contains('disabled')) return;
    var c = currentCard();
    if (!c || !hasAudio(c.id)) return;
    var g = P.audio.gender === 'male' ? 'male' : 'female';
    var total = audioDur(c.id, g);
    var cur = 0, dur = total;
    if (audio.el && audio.cardId === c.id && audio.gender === g && audio.el.getAttribute('src')) {
      if (isFinite(audio.el.duration) && audio.el.duration > 0) dur = audio.el.duration;
      cur = audio.el.currentTime || 0;
    }
    var pct = dur > 0 ? Math.max(0, Math.min(100, cur / dur * 100)) : 0;
    var playingNow = audio.playing && audio.cardId === c.id;
    bar.classList.toggle('playing', playingNow);
    bar.setAttribute('data-state', playingNow ? 'playing' : ((audio.cardId === c.id && audio.el && audio.el.getAttribute('src')) ? 'paused' : 'idle'));
    bar.setAttribute('data-card', c.id);
    bar.setAttribute('data-gender', g);
    bar.setAttribute('data-cur', cur.toFixed(2));
    bar.setAttribute('data-dur', dur.toFixed(2));
    bar.setAttribute('data-rate', String((audio.el && audio.el.playbackRate) || P.audio.rate));
    var pb = bar.querySelector('[data-act="audio-toggle"]');
    if (pb) {
      pb.classList.toggle('playing', playingNow);
      pb.innerHTML = playingNow ? '⏸ <span>일시정지</span>' : '▶ <span>듣기</span>';
      pb.setAttribute('aria-label', playingNow ? '음성 일시정지' : '음성 듣기');
    }
    var fill = bar.querySelector('.ab-fill'); if (fill) fill.style.width = pct.toFixed(1) + '%';
    var tm = bar.querySelector('.ab-time'); if (tm) tm.textContent = dur > 0 ? '-' + fmtAudioTime(Math.max(0, dur - cur)) : '--:--';
    var els = bar.querySelector('.ab-elapsed'); if (els) els.textContent = fmtAudioTime(cur) + ' / ' + fmtAudioTime(dur);
    var wrap = bar.querySelector('.ab-progwrap'); if (wrap) wrap.setAttribute('aria-valuenow', String(Math.round(cur)));
    var gs = bar.querySelectorAll('[data-act="audio-gender"]');
    for (var i = 0; i < gs.length; i++) { var gon = gs[i].getAttribute('data-v') === g; gs[i].classList.toggle('on', gon); gs[i].setAttribute('aria-pressed', gon ? 'true' : 'false'); }
    var rs = bar.querySelectorAll('[data-act="audio-rate"]');
    for (var j = 0; j < rs.length; j++) { var ron = Number(rs[j].getAttribute('data-v')) === Number(P.audio.rate); rs[j].classList.toggle('on', ron); rs[j].setAttribute('aria-pressed', ron ? 'true' : 'false'); }
    var ab = bar.querySelector('[data-act="audio-autonext"]');
    if (ab) {
      ab.classList.toggle('on', !!P.audio.autoNext);
      ab.setAttribute('aria-pressed', P.audio.autoNext ? 'true' : 'false');
      var st = ab.querySelector('.ab-auto-state'); if (st) st.textContent = P.audio.autoNext ? 'ON' : 'OFF';
    }
  }
  function syncAudioOnRender() {
    if (ui.view !== 'study') {
      if (audio.cardId || audio.playing) stopAudioSrc();
      return;
    }
    var c = currentCard();
    if (!c) return;
    if (audio.cardId && audio.cardId !== c.id) {
      var wasPlaying = audio.playing;
      stopAudioSrc();
      if (wasPlaying && hasAudio(c.id)) { playCurrentAudio(); return; }
    } else if (audio.cardId && audio.gender && audio.gender !== P.audio.gender && hasAudio(c.id)) {
      var wasP2 = audio.playing, pos2 = audio.el ? (audio.el.currentTime || 0) : 0;
      audio.gender = P.audio.gender; audio.resumeAt = pos2; audio.autoResume = wasP2; audio.playing = wasP2;
      try { audio.el.src = audioUrl(audio.cardId, P.audio.gender); audio.el.load(); } catch (e) { /* ignore */ }
    }
    syncAudioUI();
  }

  /* ───────────── 공통 상단/하단 ───────────── */
  function appbarHtml() {
    return '<header class="appbar">' +
      '<div class="brand"><img src="icons/icon-192.png" alt="부엉이 에듀">' +
      '<div><b>주택관리사보 2차 주관식</b><span>부엉이 에듀 · 기출카드 ' + D.meta.count + '</span></div></div>' +
      '<div class="appbar-right"><span class="ver">v2 · ' + esc(D.meta.buildHash || '') + '</span>' +
        '<button class="setbtn" data-act="settings-open" aria-label="설정 열기">⚙️ 설정</button></div>' +
      '</header>';
  }
  function tabFor() {
    if (ui.view === 'list') return 'list';
    if (ui.view === 'exam') return 'exam';
    if (ui.view === 'ach' || ui.view === 'review') return 'ach';
    if (ui.view === 'info') return 'info';
    if (ui.view === 'study' && ui.prevView === 'exam') return 'exam';
    if (ui.view === 'subject') return 'home';
    return 'home';
  }
  function tabbarHtml() {
    var active = tabFor();
    var rc = Object.keys(P.review).length;
    function tb(k, label, svg, badge) {
      return '<button class="' + (active === k ? 'on' : '') + '" data-act="nav" data-v="' + k + '" aria-label="' + label + '">' +
        svg + '<span>' + label + '</span>' + (badge ? '<span class="nbadge">' + badge + '</span>' : '') + '</button>';
    }
    var icHome = '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>';
    var icCards = '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="15" rx="2.5"/><path d="M7 3h11a2.5 2.5 0 0 1 2.5 2.5V18"/><path d="M6.5 11h7M6.5 14.5h7M6.5 18h4"/></svg>';
    var icExam = '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5V3h6v1.5"/><path d="M8.5 12.5l2.3 2.3 4.2-4.5"/><path d="M8.5 18h7"/></svg>';
    var icAch = '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M7 20v-7"/><path d="M12 20V6"/><path d="M17 20v-10"/></svg>';
    var icInfo = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/></svg>';
    return '<nav class="tabbar" aria-label="주요 메뉴">' +
      tb('home', '홈', icHome) +
      tb('list', '카드', icCards) +
      tb('exam', '시험', icExam) +
      tb('ach', '성취도', icAch, rc ? rc : 0) +
      tb('info', '안내', icInfo) +
      '</nav>';
  }

  /* ───────────── 학업성취도 집계 ───────────── */
  function cardMastery(c) {
    var s = P.stats[c.id];
    if (!s || !s.n) return 0;
    if (s.lastOk) return 100;
    return Math.max(0, Math.min(100, Math.round((s.lastAcc || 0) * 100)));
  }
  function groupAgg(cards) {
    var n = cards.length, msum = 0, cb = 0, tb = 0, att = 0, mas = 0, wr = 0;
    cards.forEach(function (c) {
      msum += cardMastery(c);
      var s = P.stats[c.id];
      if (s && s.n) { att++; cb += s.cb || 0; tb += s.tb || 0; }
      if (s && s.lastOk) mas++;
      if (P.wrong[c.id]) wr++;
    });
    return {
      n: n, mastery: n ? Math.round(msum / n) : 0,
      acc: tb ? Math.round(cb / tb * 100) : 0,
      attempted: att, mastered: mas, wrong: wr, cb: cb, tb: tb
    };
  }
  function overallAgg() { return groupAgg(D.cards); }
  function wrongList() {
    return D.cards.filter(function (c) { return !!P.wrong[c.id]; })
      .sort(function (a, b) {
        var wa = (P.wrong[a.id] && P.wrong[a.id].n) || 0, wb = (P.wrong[b.id] && P.wrong[b.id].n) || 0;
        if (wb !== wa) return wb - wa;
        return (a.round - b.round) || (a.qno - b.qno);
      });
  }

  /* ───────────── 홈 ───────────── */
  /* ───────────── 🦉 '내 과목' 큰 카드 홈 · 과목 안쪽 화면 · 부족 진단 (2026-12-29 확정 원칙 · 1호 패밀리룩) ───────────── */
  function j2RangeLabel() {
    var r = D.meta.rounds || [];
    return '제' + r[0] + '~' + r[r.length - 1] + '회 · ' + r.length + '개 회차';
  }
  function subjCards(s) { return D.cards.filter(function (c) { return c.subject === s; }); }
  function subjEssenceN(s) { var n = 0; subjCards(s).forEach(function (c) { if (c.star === 3) n++; }); return n; }
  function subjRoundsN(s) { var seen = {}; subjCards(s).forEach(function (c) { seen[c.round] = 1; }); return Object.keys(seen).length; }
  function subjAudioBadge(s) {
    var cs = subjCards(s), wa = 0;
    cs.forEach(function (c) { if (hasAudio(c.id)) wa++; });
    if (cs.length && wa >= cs.length) return '<span class="badge audio">🎧 음성 완비</span>';
    if (wa > 0) return '<span class="badge audio">🎧 ' + wa + '장</span>';
    return '<span class="badge plain">🎧 준비 중</span>';
  }
  function subjAgg(s) { return groupAgg(subjCards(s)); }
  function cKw(c) { return c.issueKey || c.issueLabel || ''; }
  function coordRound(i) { return (i % 4) + 1; }
  function bigCardHtml(s, i) {
    var cs = subjCards(s), g = subjAgg(s), pct = g.mastery;
    return '<div class="subj-card" data-tone="t' + ((i % 4) + 1) + '" data-si="' + esc(s) + '">' +
      '<button type="button" class="subj-main" data-act="open-subject" data-s="' + esc(s) + '" aria-label="' + esc(s) + ' 과목 안으로 — 회차·빈출도·학습 상태 고르기">' +
        '<div class="subj-top"><span class="subj-name">' + esc(s) + '</span>' + subjAudioBadge(s) + '</div>' +
        '<div class="subj-meta"><span>' + subjRoundsN(s) + '회차</span><span>·</span>' +
          '<span class="ess-meta">🔥 엑기스 ' + subjEssenceN(s) + '장</span><span>·</span><span>전체 ' + cs.length + '장</span></div>' +
      '</button>' +
      '<button type="button" class="subj-bar subj-bar-diag" data-act="open-diag" data-s="' + esc(s) + '" aria-label="' + esc(s) + ' 성취도 ' + pct + '% — 부족 진단 보기">' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div><span class="pct">' + pct + '%</span><span class="sbd-hint">부족 진단 ›</span>' +
      '</button></div>';
  }
  function mySubjectsHtml() {
    var ss = (D.meta.subjects || []).filter(function (s) { return subjCards(s).length > 0; });
    var ess = 0; ss.forEach(function (s) { ess += subjEssenceN(s); });
    return '<section class="section" id="mySubjects">' +
      '<div class="sec-title"><h2><i>◆</i>내 과목 <small>' + ss.length + '과목 · 🔥 엑기스 ' + ess + '장</small></h2>' +
        '<button type="button" class="sec-link" data-act="nav" data-v="list">전체 보기 ›</button></div>' +
      '<div class="round-block"><div class="round-head"><span class="round-pill">2차</span><span class="round-name">2차 시험</span>' +
        '<span class="round-date">' + esc(j2RangeLabel()) + '</span></div>' +
      '<div class="subj-list">' + ss.map(bigCardHtml).join('') + '</div></div>' +
    '</section>';
  }
  function subjPills(key, opts) {
    var f = P.filters;
    return '<div class="pills">' + opts.map(function (o) {
      return '<button class="pill ' + (o.cls || '') + (String(f[key]) === String(o.v) ? ' on' : '') +
        '" data-act="filter" data-f="' + key + '" data-v="' + esc(o.v) + '">' + o.t +
        (o.n != null ? ' <em>' + o.n + '</em>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function subjectFilterHtml() {
    var s = P.filters.subject, cs = subjCards(s), m = D.meta;
    var rds = {}, sd = {}, st = { all: cs.length, todo: 0, review: 0, done: 0 };
    cs.forEach(function (c) {
      rds[c.round] = (rds[c.round] || 0) + 1;
      sd[c.star] = (sd[c.star] || 0) + 1;
      if (P.done[c.id]) st.done++;
      else if (P.review[c.id] || P.wrong[c.id]) st.review++;
      else st.todo++;
    });
    var rounds = [{ v: 'all', t: '전체', n: cs.length }].concat(m.rounds.filter(function (r) { return rds[r]; }).map(function (r) {
      return { v: r, t: r + '회', n: rds[r] };
    }));
    var starOpts = [{ v: 'all', t: '전체', n: cs.length }, { v: '3', t: '★★★', n: sd[3] || 0 }, { v: '2', t: '★★', n: sd[2] || 0 }, { v: '1', t: '★', n: sd[1] || 0 }];
    var statusOpts = [
      { v: 'all', t: '전체' }, { v: 'todo', t: '안 본 카드', n: st.todo },
      { v: 'review', t: '다시 볼 것·오답', n: st.review }, { v: 'done', t: '암기 완료', n: st.done, cls: 'mint' }
    ];
    return '' +
      '<div class="fg"><div class="fg-label">회차 (' + esc(j2RangeLabel()) + ' · ' + m.roundYears[String(m.rounds[0])] + '~' + m.roundYears[String(m.rounds[m.rounds.length - 1])] + ')</div>' + subjPills('round', rounds) + '</div>' +
      '<div class="fg"><div class="fg-label">기출 빈출도 (' + m.rounds.length + '개년 반복 출제 회차)</div>' + subjPills('star', starOpts) + '</div>' +
      '<div class="fg"><div class="fg-label">학습 상태</div>' + subjPills('status', statusOpts) + '</div>';
  }
  function subjectViewHtml() {
    var s = ui.subject || D.meta.subjects[0];
    var cs = subjCards(s), g = subjAgg(s), list = filtered();
    var shown = list.slice(0, ui.listLimit);
    var doneN = 0; cs.forEach(function (c) { if (P.done[c.id]) doneN++; });
    var body = shown.map(rowHtml).join('');
    var more = list.length > shown.length
      ? '<button class="row" style="justify-content:center" data-act="more"><div class="rt">더 보기 (' + (list.length - shown.length) + '장 남음)</div></button>'
      : '';
    return appbarHtml() +
      '<div class="page subject-page">' +
      '<div class="subj-backrow"><button class="iconbtn" data-act="subj-home" aria-label="홈으로 뒤로">←</button>' +
        '<div class="sb-title"><b>' + esc(s) + '</b><span>' + subjRoundsN(s) + '회차 · 🔥 엑기스 ' + subjEssenceN(s) + '장 · 전체 ' + cs.length + '장</span></div>' +
        subjAudioBadge(s) + '</div>' +
      '<div class="subj-card subj-card-hero" data-tone="t' + coordRound(D.meta.subjects.indexOf(s)) + '">' +
        '<button type="button" class="subj-main" data-act="open-diag" data-s="' + esc(s) + '">' +
          '<div class="subj-top"><span class="subj-name">성취도 ' + g.mastery + '%</span><span class="badge plain">' + (g.attempted ? '푼 카드 ' + g.attempted + ' / ' + cs.length : '아직 시험 전') + '</span></div>' +
          '<div class="subj-meta"><span>정답률 ' + g.acc + '%</span><span>·</span><span>마스터 ' + g.mastered + '</span><span>·</span><span>오답 ' + g.wrong + '</span><span>·</span><span>암기 완료 ' + doneN + '</span></div>' +
        '</button>' +
        '<button type="button" class="subj-bar subj-bar-diag" data-act="open-diag" data-s="' + esc(s) + '" aria-label="' + esc(s) + ' 부족 진단 보기">' +
          '<div class="bar"><i style="width:' + g.mastery + '%"></i></div><span class="pct">' + g.mastery + '%</span><span class="sbd-hint">부족 진단 ›</span></button>' +
      '</div>' +
      '<div class="sec-title"><h2><i>◆</i>이 과목 범위 고르기</h2><small>이 범위 <b>' + list.length + '</b> / ' + cs.length + '장</small></div>' +
      subjectFilterHtml() +
      '<button class="cta" style="margin-top:12px" data-act="start-filtered"><span class="play">▶</span>' +
        '<span class="cta-t"><b>이 범위로 학습 시작</b><span>' + list.length + '장 · 카드 3장씩 넘기며 암기</span></span><span class="arr">→</span></button>' +
      '<div class="listbar" style="margin-top:14px"><div class="cnt">목록 <b>' + list.length + '</b>장</div>' +
        '<button class="pill" data-act="reset-filter">필터 초기화</button></div>' +
      (list.length ? body + more :
        '<div class="empty"><div class="e-ico">🦉</div><b>조건에 맞는 카드가 없습니다</b><p>필터를 초기화하거나 다른 범위를 골라 보세요.</p>' +
        '<button class="cta" data-act="reset-filter"><span class="cta-t"><b>필터 초기화</b></span></button></div>') +
      '</div>' + tabbarHtml();
  }
  function diagSheetHtml() {
    var s = ui.diag, cs = subjCards(s), g = subjAgg(s);
    var byR = {}, byK = {};
    cs.forEach(function (c) {
      (byR[c.round] = byR[c.round] || []).push(c);
      var k = cKw(c) || '(미분류)';
      (byK[k] = byK[k] || []).push(c);
    });
    var rRows = Object.keys(byR).map(function (r) {
      return { v: r, n: byR[r].length, g: groupAgg(byR[r]) };
    }).sort(function (a, b) { return (a.g.mastery - b.g.mastery) || (Number(a.v) - Number(b.v)); }).slice(0, 5);
    var kRows = Object.keys(byK).map(function (k) {
      return { v: k, n: byK[k].length, g: groupAgg(byK[k]) };
    }).sort(function (a, b) { return (a.g.mastery - b.g.mastery) || (b.n - a.n); }).slice(0, 5);
    function row(nm, sub, pct, kind, val) {
      return '<div class="diag-row"><span class="dr-n">' + nm + '<small>' + sub + '</small></span>' +
        '<span class="dr-p">' + pct + '%</span>' +
        '<button class="dr-go" data-act="diag-study" data-kind="' + kind + '" data-v="' + esc(val) + '">바로 풀기 →</button></div>';
    }
    var doneN = 0, todoN = 0, revN = 0;
    cs.forEach(function (c) {
      if (P.done[c.id]) doneN++;
      if (P.review[c.id]) revN++;
      if (!P.done[c.id] && !P.review[c.id] && !P.wrong[c.id] && !(P.stats[c.id] && P.stats[c.id].n)) todoN++;
    });
    var tried = g.attempted > 0;
    return '<div class="diag-backdrop" data-act="diag-close"></div>' +
      '<aside class="diag-sheet" role="dialog" aria-modal="true" aria-label="' + esc(s) + ' 부족 진단">' +
        '<div class="set-head"><h2>🩺 ' + esc(s) + ' 부족 진단 · ' + g.mastery + '%</h2>' +
          '<button class="iconbtn" data-act="diag-close" aria-label="부족 진단 닫기">✕</button></div>' +
        '<div class="set-body">' +
        '<div class="diag-sub">푼 카드 <b>' + g.attempted + '</b> / ' + cs.length + ' · 정답률 <b>' + g.acc + '%</b> · 마스터 <b>' + g.mastered + '</b> · 오답 <b>' + g.wrong + '</b> · 암기 완료 <b>' + doneN + '</b> · 다시 볼 것 <b>' + revN + '</b> · 안 본 카드 <b>' + todoN + '</b><br>' +
          (tried ? '성취도 낮은 순으로 보여 드려요. 누르면 그 범위만 바로 학습합니다.' : '아직 시험 기록이 없어 모두 0%로 보입니다 — 먼저 풀어 보세요.') + '</div>' +
        '<div class="diag-sec"><h3>◆ 부족한 회차 TOP 5</h3>' +
          rRows.map(function (x) { return row('제' + x.v + '회', x.n + '장 · 푼 카드 ' + x.g.attempted, x.g.mastery, 'round', x.v); }).join('') + '</div>' +
        '<div class="diag-sec"><h3>◆ 부족한 핵심 논점 TOP 5</h3>' +
          kRows.map(function (x) { return row(esc(x.v), x.n + '장 · 푼 카드 ' + x.g.attempted, x.g.mastery, 'kw', x.v); }).join('') + '</div>' +
        '<div class="diag-sec"><h3>◆ 이 과목 바로 가기</h3>' +
          '<button class="btn2" style="width:100%" data-act="diag-study" data-kind="all" data-v="' + esc(s) + '">이 과목 전체 학습 ▶</button>' +
          '<p class="diag-fine">성취도는 시험 모드·암기 완료 결과 기준 · 푼 카드가 없으면 0% · 실제 시험 점수를 보장하지 않는 참고 지표입니다.</p>' +
        '</div>' +
        '</div>' +
      '</aside>';
  }

  /* ───────────── 홈 ───────────── */
  function homeHtml() {
    var m = D.meta, total = m.count;
    var doneN = Object.keys(P.done).length;
    var reviewN = Object.keys(P.review).length;
    var pct = Math.round(doneN / total * 100);
    var ag = overallAgg();
    var last = P.lastId && byId[P.lastId] ? byId[P.lastId] : null;
    var startLabel = last ? '이어서 학습' : '학습 시작';
    var startSub = last
      ? ('지난 카드 · 제' + last.round + '회 ' + last.qno + '번')
      : '제' + D.cards[0].round + '회 ' + D.cards[0].qno + '번부터 · 카드 3장씩 암기';
    var audioFiles = (AUDIO && AUDIO.files) || 640;
    return appbarHtml() +
      '<div class="page home-bigcard">' +
      '<section class="hero hero-compact">' +
        '<div class="hero-top"><div class="hero-owl"><img src="icons/icon-192.png" alt="부엉이"></div>' +
          '<div><div class="hero-kicker">부엉이 에듀 · 주택관리사보 2차</div><div class="hero-title">단답형 주관식 기출 학습 카드</div></div></div>' +
        '<h1>문제 → 쟁점·조문 → 답안 뼈대 <small>전수 ' + total + '장</small></h1>' +
        '<div class="chips">' +
          '<span class="chip gold">전수 ' + total + '장</span>' +
          '<span class="chip">' + esc(j2RangeLabel()) + '</span>' +
          '<span class="chip">🎧 여/남 ' + audioFiles + '개 음성</span>' +
          '<span class="chip ' + (m.stats.changed ? 'amber' : '') + '">개정된 문제 ' + m.stats.changed + '건</span>' +
          '<span class="chip">법령 ' + esc(m.lawVerifiedAt) + ' 기준</span>' +
        '</div>' +
        '<div class="progress-box">' +
          '<div class="ring" style="--p:' + pct + '"><b>' + pct + '<small>%</small></b><span>암기 완료</span></div>' +
          '<div class="progress-info">' +
            '<div class="t"><span>암기 완료</span><span><b>' + doneN + '</b> / ' + total + '</span></div>' +
            '<div class="pbar"><i style="width:' + pct + '%"></i></div>' +
            '<div class="s"><span>다시 볼 것 <b>' + reviewN + '</b></span><span>남은 카드 <b>' + (total - doneN) + '</b></span><span>학업성취도 <b>' + ag.mastery + '%</b></span></div>' +
          '</div>' +
        '</div>' +
        '<button class="cta" data-act="start">' +
          '<span class="play">▶</span>' +
          '<span class="cta-t"><b>' + startLabel + '</b><span>' + esc(startSub) + '</span></span>' +
          '<span class="arr">→</span>' +
        '</button>' +
      '</section>' +

      mySubjectsHtml() +

      '<section class="section">' +
        '<button class="cta alt" data-act="nav" data-v="exam">' +
          '<span class="play">🎯</span>' +
          '<span class="cta-t"><b>시험 모드 — 랜덤 실전 테스트</b><span>랜덤 10·20·전체 · 글/마이크 채점</span></span>' +
          '<span class="arr">→</span>' +
        '</button>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>학업성취도 · 오답노트</h2><small>시험 모드 결과 자동 반영</small></div>' +
        '<button class="ach-mini" data-act="nav" data-v="ach">' +
          '<div class="am-top"><b>학업성취도</b><span class="am-pct">' + ag.mastery + '<small>%</small></span></div>' +
          '<div class="pbar"><i style="width:' + ag.mastery + '%"></i></div>' +
          '<div class="am-sub"><span>푼 문항 <b>' + ag.attempted + '</b>/' + total + '</span><span>정답률 <b>' + ag.acc + '%</b></span><span>마스터 <b>' + ag.mastered + '</b></span><span>오답노트 <b>' + ag.wrong + '</b></span></div>' +
        '</button>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>한눈에 보기</h2><small>Q-Net 공개 기출 · law.go.kr 대조</small></div>' +
        '<div class="statgrid">' +
          '<button class="stat" data-act="nav" data-v="list"><b>' + total + '<small>장</small></b><span>기출 카드 전수 (제' + m.rounds[0] + '~' + m.rounds[m.rounds.length - 1] + '회 ' + m.rounds.length + '개년)</span></button>' +
          '<button class="stat" data-act="filter-go" data-f="flag" data-v="changed"><b>' + m.stats.changed + '<small>건</small></b><span>개정된 문제 — 시험 시점 법령 재확인</span></button>' +
          '<button class="stat" data-act="filter-go" data-f="star" data-v="3"><b>' + m.starDist['3'] + '<small>장</small></b><span>★★★ 5개 회차 이상 반복 핵심 논점</span></button>' +
          '<button class="stat" data-act="nav" data-v="info"><b>' + total + '<small>/' + total + '</small></b><span>공식 최종정답·현행 법령 대조 완료</span></button>' +
        '</div>' +
        '<p class="notice-line">출처: ' + esc(m.source) + ' · 법령 대조 ' + esc(m.lawVerifiedAt) + ' (law.go.kr 현행 원문, 제17~22회 12/29 · 제23~29회 12/28). 기출 당시 공식 정답을 그대로 보존하되, 현행 조문이 바뀐 카드는 배지로 표시했습니다.</p>' +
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
          '<span class="chip gold">' + stars(c.star) + ' ' + c.repeatRounds + '회차</span>' +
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
    var list = D.cards.filter(function (c) { return P.review[c.id] || P.wrong[c.id]; });
    var body = list.map(rowHtml).join('');
    return appbarHtml() +
      '<div class="page">' +
      '<div class="listbar"><div class="cnt">다시 볼 것 <b>' + list.length + '</b>장</div>' +
        (list.length ? '<button class="pill" data-act="start-review">다시 볼 것 전체 학습 ▶</button>' : '') + '</div>' +
      (list.length ? body :
        '<div class="empty"><div class="e-ico">🔁</div><b>다시 볼 것으로 표시한 카드가 없습니다</b>' +
        '<p>학습 화면 아래 <b>다시 볼 것</b> 버튼을 누르거나, 시험 모드에서 틀리면 여기에 모입니다.<br>기록은 이 기기에만 저장됩니다.</p>' +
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
    var v = m.validation || {};
    return appbarHtml() +
      '<div class="page">' +
      '<section class="section" style="margin-top:6px">' +
        '<div class="sec-title"><h2><i>◆</i>출처와 사용법</h2><small>v2 · ' + esc(m.buildHash || '') + '</small></div>' +
        '<div class="infocard"><h3>📚 기출 출처</h3>' +
          '<p>' + esc(m.source) + '</p>' +
          '<p style="margin-top:6px">제17~29회(2014~2026) 주관식 <b>408문항 전수</b> — 과목별 204 · 204, 회차별 제17회 24문항 · 제18~29회 32문항(제17회 2014 ~ 제29회 2026). 🎧 음성은 제20~29회 320장(여/남 640개) 수록, 제17~19회 88문항은 미녹음.</p></div>' +
        '<div class="infocard"><h3>🃏 학습 모드 — 카드 3종 구성</h3>' +
          '<ul><li><b>카드 1</b> 문제 원문 · 회차 · 과목 · 배점 · 기출 빈출도(★~★★★) · 13개년 반복 출제 이력</li>' +
          '<li><b>카드 2</b> 핵심 쟁점 · 비교 포인트 · 근거 조문 law.go.kr 원문 직결 · 개정된 문제 배지</li>' +
          '<li><b>카드 3</b> 모범 답안 뼈대(핵심 키워드 가리기/보기) · 채점 체크포인트 · 함정</li></ul></div>' +
        '<div class="infocard"><h3>🎯 시험 모드 — 랜덤 출제 · 글쓰기/마이크 채점</h3>' +
          '<ul><li><b>랜덤 출제</b>: 10문항 · 20문항 · 전체, 과목(전체/관계법규/실무) 선택. <b>오답·미암기 우선(마스터 모드)</b>를 켜면 틀렸거나 아직 익히지 않은 문항부터 냅니다.</li>' +
          '<li><b>글로 쓰기</b>: 빈칸마다 입력 → 자동 채점. 띄어쓰기·쉼표·단위(cm/센티미터, ㎡/제곱미터, %/퍼센트 등)·한글 수사(육십=60)·인정 답안을 반영하고, 틀린 칸만 빨갛게 표시하며 정답을 비교해 줍니다.</li>' +
          '<li><b>말로 답하기</b>: 각 빈칸의 🎤 버튼 → 한국어 음성인식(Web Speech API) 결과가 입력창에 들어가고, 확인·수정한 뒤 채점합니다. 음성인식을 지원하지 않거나 마이크 권한이 거부되면 글로 입력하라는 안내가 나옵니다.</li>' +
          '<li><b>연동</b>: 시험 채점 결과는 학업성취도(%)·오답노트·취약 큐에 자동으로 쌓이고, 틀린 문항은 ‘다시 볼 것’에도 들어갑니다.</li></ul></div>' +
        '<div class="infocard"><h3>⚖️ 법령 대조</h3>' +
          '<p>기준일 <b>' + esc(m.lawVerifiedAt) + '</b> · 국가법령정보센터(law.go.kr) 현행 원문(본문·별표 PDF 포함). ' + esc(m.lawVerifiedNote || '') + '</p>' +
          '<ul><li>공식 최종정답·현행 법령 대조: <b>' + m.count + ' / ' + m.count + '</b> 문항 완료 (기준일 ' + esc(m.lawVerifiedAt) + ' · law.go.kr 현행 원문)</li>' +
          '<li>개정된 문제: <b>' + m.stats.changed + '건</b> — 기출 당시 정답은 보존, 현행 조문과 다름을 카드에 표시</li>' +
          '<li>13개년 반복 논점: <b>' + m.stats.issues + '개</b> 논점 중 <b>' + m.stats.repeatIssues + '개</b>가 2개 회차 이상 반복</li></ul>' +
          '<p style="margin-top:8px;color:#ffcf9a">⚠ 기출 당시 공식 정답을 그대로 담았습니다. 시험 시점의 현행 법령·교재로 바뀐 조문을 반드시 재확인하세요.</p></div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>⚠ 개정된 문제 ' + changed.length + '건</h2><small>누르면 카드로 이동</small></div>' +
        '<div class="idlist">' + changed.map(function (c) { return infoRow(c, '제' + c.round + '회 ' + c.qno + '번 · ' + c.subject); }).join('') + '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>검증 수치</h2><small>2026-12-29 자동 검증</small></div>' +
        '<div class="infocard"><ul>' +
          '<li>문항 원문 ↔ Q-Net 문제지 PDF: <b>' + esc(v.questionMatch || '-') + '</b></li>' +
          '<li>공식 최종정답 원문 보존: <b>' + esc(v.answerRawMatch || '-') + '</b></li>' +
          '<li>답안 뼈대에 모든 빈칸 정답 포함: <b>' + esc(v.answerSentenceContainsAll || '-') + '</b></li>' +
          '<li>카드 구조(논점≥3 · 비교≥1 · 채점≥2 · 함정≥1): <b>' + esc(v.structureOk || '-') + '</b></li>' +
          '<li>빈칸 수: <b>' + m.stats.blanks + '개</b> (인정 답안 확장 ' + m.stats.multiAccept + '칸)</li>' +
        '</ul></div>' +
        '<div class="infocard"><h3>💾 학습 기록 저장</h3>' +
          '<p><b>암기 완료</b>·<b>다시 볼 것</b>·마지막으로 본 카드와 <b>시험 기록·학업성취도·오답노트</b>가 이 브라우저(localStorage)에만 저장됩니다. 서버로 보내지 않으며, 브라우저 저장소를 지우면 함께 지워집니다.</p></div>' +
        '<div class="infocard"><h3>🦉 부엉이 에듀</h3>' +
          '<p>주택관리사보 1차 OX 문제집과 같은 계열의 로열 블루 테마입니다. 이 앱은 2차 주관식 전용 학습 카드 + 시험 모드로, 인터넷 연결이 없어도 한 번 연 뒤에는 오프라인으로도 열립니다(음성인식은 브라우저 서비스 사용).</p></div>' +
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
        '<span class="ra">' + esc(h.answer) + '</span><span class="rs">' + (cur ? '이 카드' : esc(subjShort(h.subject || ''))) + '</span></li>';
    }).join('');
    return '<div class="seclabel">카드 1 · 문제 원문</div>' +
      '<div class="qorig">' + esc(c.question) + '</div>' +
      '<div class="reqblock">' +
        '<div class="reqrow"><span class="k">근거 법령</span><span class="v">' + esc(String(c.req.statute || c.issueKey).replace(/\s*[—\-–]\s*원문 미확보.*$/, '')) + '</span></div>' +
        '<div class="reqrow"><span class="k">발문</span><span class="v">' + esc(c.req.askLine) + '</span></div>' +
        '<div class="reqrow"><span class="k">배점</span><span class="v">' + esc(c.req.score) + '</span></div>' +
        '<div class="blanklist">' + b + '</div>' +
      '</div>' +
      '<div class="repeatbox">' +
        '<div class="rb-t">기출 빈출도 <b>' + esc(starText(c)) + '</b> · <b>' + c.repeatItems + '문항</b> 출제 <span class="rb-10y">13개년 제17~29회</span></div>' +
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
      alert = '<div class="alert amber"><b>⚠ 개정된 문제 — 현행 조문과 다름</b><p>' + esc(c.verification) + '</p></div>';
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
    }).join('') : '<div class="noquote">공식 최종정답과 핵심 개념 중심으로 정리한 카드입니다.</div>';

    var verify = (alert || flags.indexOf('unverified') >= 0) ? '' : '<div class="verify"><b>검증</b> · ' + esc(c.verification) + '</div>';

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
    var st = P.stats[c.id];
    var statLine = (st && st.n)
      ? '<div class="study-stat">시험 기록 <b>' + st.n + '회</b> · 최근 ' + (st.lastOk ? '완전 정답' : '정답률 ' + Math.round((st.lastAcc || 0) * 100) + '%')
        + (P.wrong[c.id] ? ' · <span class="ws-wrong">오답노트 ' + P.wrong[c.id].n + '회</span>' : '') + '</div>'
      : '';

    return '<div class="seclabel">카드 3 · 모범 답안 뼈대 · 채점 포인트</div>' +
      head + keyBlock +
      '<div class="ansbox"><div class="ansline">' + sentenceHtml(c) + '</div>' + raw + '</div>' +
      statLine +
      '<h4 class="h4 mint">✓ 채점 체크포인트 <small>' + c.c3.scoring.length + '개</small></h4>' +
      '<ul class="pts scoring">' + scoring + '</ul>' +
      '<h4 class="h4 amber">! 함정 주의 <small>' + c.c3.traps.length + '개</small></h4>' +
      '<ul class="pts traps">' + traps + '</ul>';
  }

  function audioHtml(c) {
    if (!hasAudio(c.id)) {
      // audio.json 은 정상 로드됐지만 이 카드만 아직 녹음 전(제17~19회 88장) — 네트워크 오류 문구와 구분한다
      if (AUDIO && AUDIO.items) {
        return '<div class="audiobar disabled" id="audiobar" data-state="none">' +
          '<span class="ab-na-ico">🎧</span>' +
          '<span class="ab-na"><b>아직 음성이 없습니다</b><small>이 카드는 아직 녹음 전입니다 — 카드 3종으로 학습해 주세요</small></span>' +
          '</div>';
      }
      return '<div class="audiobar disabled" id="audiobar" data-state="none">' +
        '<span class="ab-na-ico">🔇</span>' +
        '<span class="ab-na"><b>음성 목록을 불러오지 못했습니다</b><small>인터넷에 연결한 뒤 새로고침하면 음성이 나타납니다</small></span>' +
        '</div>';
    }
    var g = P.audio.gender === 'male' ? 'male' : 'female';
    var rate = Number(P.audio.rate) || 1;
    var dur = audioDur(c.id, g);
    var playing = audio.playing && audio.cardId === c.id;
    var autoOn = !!P.audio.autoNext;
    var ratesHtml = RATES.map(function (r) {
      return '<button class="' + (r === rate ? 'on' : '') + '" data-act="audio-rate" data-v="' + r + '" aria-pressed="' + (r === rate ? 'true' : 'false') + '">' + rateLabel(r) + '</button>';
    }).join('');
    return '<div class="audiobar' + (playing ? ' playing' : '') + '" id="audiobar" data-audio-id="' + esc(c.id) + '" data-state="' + (playing ? 'playing' : 'idle') + '">' +
      '<div class="ab-main">' +
        '<button class="ab-play' + (playing ? ' playing' : '') + '" data-act="audio-toggle" aria-label="' + (playing ? '음성 일시정지' : '음성 듣기') + '">' + (playing ? '⏸ <span>일시정지</span>' : '▶ <span>듣기</span>') + '</button>' +
        '<div class="ab-mid">' +
          '<div class="ab-line"><b class="ab-title">🎧 4단계 명품 음성</b><span class="ab-time">-' + fmtAudioTime(dur) + '</span></div>' +
          '<div class="ab-progwrap" data-act="audio-seek" role="slider" aria-label="음성 진행 위치" aria-valuemin="0" aria-valuemax="' + Math.round(dur) + '" aria-valuenow="0">' +
            '<div class="ab-prog"><i class="ab-fill"></i></div>' +
          '</div>' +
          '<div class="ab-elapsed">0:00 / ' + fmtAudioTime(dur) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="ab-opts">' +
        '<div class="seg" role="group" aria-label="목소리"><button class="' + (g === 'female' ? 'on' : '') + '" data-act="audio-gender" data-v="female" aria-pressed="' + (g === 'female' ? 'true' : 'false') + '">여</button><button class="' + (g === 'male' ? 'on' : '') + '" data-act="audio-gender" data-v="male" aria-pressed="' + (g === 'male' ? 'true' : 'false') + '">남</button></div>' +
        '<div class="seg" role="group" aria-label="배속">' + ratesHtml + '</div>' +
        '<button class="ab-auto' + (autoOn ? ' on' : '') + '" data-act="audio-autonext" aria-pressed="' + (autoOn ? 'true' : 'false') + '" aria-label="다음 카드 자동 이동">↻ 자동 이동 <span class="ab-auto-state">' + (autoOn ? 'ON' : 'OFF') + '</span></button>' +
      '</div>' +
      '</div>';
  }

  function settingsHtml() {
    var th = (P.theme === '2' || P.theme === '3') ? P.theme : '1';
    var g = P.audio.gender === 'male' ? 'male' : 'female';
    var rate = Number(P.audio.rate) || 1;
    var nDone = Object.keys(P.done).length, nRev = Object.keys(P.review).length, nWrong = Object.keys(P.wrong).length, nHist = (P.history || []).length;
    var themeOpts = THEMES.map(function (t) {
      return '<button class="theme-opt' + (th === t.id ? ' on' : '') + '" data-act="set-theme" data-v="' + t.id + '" aria-pressed="' + (th === t.id ? 'true' : 'false') + '">' +
        '<span class="tp-swatch tp' + t.id + '"><i></i><i></i><i></i></span>' +
        '<span class="tp-t"><b>' + t.name + '</b><small>' + t.desc + '</small></span>' +
        '<span class="tp-check">✓</span></button>';
    }).join('');
    var rateBtns = RATES.map(function (r) {
      return '<button class="' + (r === rate ? 'on' : '') + '" data-act="set-rate" data-v="' + r + '" aria-pressed="' + (r === rate ? 'true' : 'false') + '">' + rateLabel(r) + '</button>';
    }).join('');
    var resetBlock = ui.resetStep === 1
      ? '<div class="reset-confirm"><p>정말 학습 진도를 모두 지울까요? 암기 완료 ' + nDone + '장 · 다시 볼 것 ' + nRev + '장 · 시험 기록 ' + nHist + '회 · 오답노트 ' + nWrong + '장이 지워지고 되돌릴 수 없습니다.</p>' +
        '<div class="two-btn"><button class="btn-danger solid" data-act="reset-confirm">모두 지우기</button><button class="btn2" data-act="reset-cancel">취소</button></div></div>'
      : '<button class="btn-danger" data-act="reset-step1">학습 진도 초기화</button>';
    return '<div class="settings-backdrop" data-act="settings-close"></div>' +
      '<aside class="settings-sheet" role="dialog" aria-modal="true" aria-labelledby="setTitle">' +
        '<div class="set-head"><h2 id="setTitle">⚙️ 설정</h2><button class="iconbtn" data-act="settings-close" aria-label="설정 닫기">✕</button></div>' +
        '<div class="set-body">' +
          '<section class="set-sec"><div class="set-label">앱 테마<small>탭 한 번으로 앱 전체 색이 바뀌고 자동 저장됩니다</small></div>' +
            '<div class="theme-opts" role="group" aria-label="앱 테마">' + themeOpts + '</div></section>' +
          '<section class="set-sec"><div class="set-label">음성 기본 설정<small>' + audioPackLabel() + '</small></div>' +
            '<div class="set-row"><b>기본 목소리</b><div class="seg" role="group" aria-label="기본 목소리"><button class="' + (g === 'female' ? 'on' : '') + '" data-act="set-gender" data-v="female" aria-pressed="' + (g === 'female' ? 'true' : 'false') + '">여</button><button class="' + (g === 'male' ? 'on' : '') + '" data-act="set-gender" data-v="male" aria-pressed="' + (g === 'male' ? 'true' : 'false') + '">남</button></div></div>' +
            '<div class="set-row"><b>기본 배속</b><div class="seg" role="group" aria-label="기본 배속">' + rateBtns + '</div></div>' +
            '<button class="switchrow' + (P.audio.autoNext ? ' on' : '') + '" data-act="toggle-autonext" aria-pressed="' + (P.audio.autoNext ? 'true' : 'false') + '"><span class="sw-t"><b>다음 카드 자동재생</b><span>음성이 끝나면 다음 카드로 넘어가 저절로 이어서 재생합니다</span></span><span class="sw"><i></i></span></button>' +
          '</section>' +
          '<section class="set-sec"><div class="set-label">학습 진도 초기화<small>암기 완료 · 다시 볼 것 · 시험 기록 · 오답노트가 모두 지워집니다 (테마·음성 설정은 유지)</small></div>' + resetBlock + '</section>' +
          '<p class="set-foot">학습 기록은 이 기기에만 저장됩니다 · v2 · ' + esc(D && D.meta ? D.meta.buildHash || '' : '') + '</p>' +
        '</div>' +
      '</aside>';
  }

  function studyHtml() {
    var c = currentCard();
    if (!c) return '';
    var n = queue.length, pos = ui.idx + 1;
    var pct = Math.round(pos / n * 100);
    var isDone = !!P.done[c.id], isRev = !!(P.review[c.id] || P.wrong[c.id]);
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
          '<button class="iconbtn gear" data-act="settings-open" aria-label="설정 열기">⚙️</button>' +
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
        audioHtml(c) +
        '<section class="panel" role="tabpanel">' + body + '</section>' +
      '</div>' +
      '<div class="actionbar">' +
        '<button class="act nav" data-act="prev" ' + (ui.idx <= 0 ? 'disabled' : '') + ' aria-label="이전 카드">◀</button>' +
        '<button class="act review ' + (isRev ? 'on' : '') + '" data-act="review">' + (isRev ? '! 다시 볼 것 ✓' : '다시 볼 것') + '</button>' +
        '<button class="act done ' + (isDone ? 'on' : '') + '" data-act="done">' + (isDone ? '✓ 암기 완료' : '암기 완료') + '</button>' +
        '<button class="act nav" data-act="next" ' + (ui.idx >= n - 1 ? 'disabled' : '') + ' aria-label="다음 카드">▶</button>' +
      '</div>';
  }

  /* ═════════════ 시험 모드 ═════════════ */
  function examCfg() {
    if (!P.examCfg) P.examCfg = { subject: 'all', size: 10, priority: false };
    return P.examCfg;
  }
  function poolFor(subject) {
    return D.cards.filter(function (c) { return subject === 'all' || c.subject === subject; });
  }
  function isMastered(c) {
    var s = P.stats[c.id];
    return (s && s.lastOk) || P.done[c.id];
  }
  function buildExamIds(size, subject, priorityOn) {
    var pool = poolFor(subject);
    var bySize = size === 'all' || size === '전체' ? pool.length : Math.min(Number(size) || 10, pool.length);
    if (priorityOn) {
      var t0 = [], t1 = [], t2 = [];
      pool.forEach(function (c) {
        if (P.wrong[c.id]) t0.push(c);
        else if (!isMastered(c)) t1.push(c);
        else t2.push(c);
      });
      return shuffle(t0).concat(shuffle(t1), shuffle(t2)).slice(0, bySize).map(function (c) { return c.id; });
    }
    return shuffle(pool).slice(0, bySize).map(function (c) { return c.id; });
  }
  function startExam(opts) {
    var cfg = examCfg();
    var subject = opts && opts.subject != null ? opts.subject : cfg.subject;
    var size = opts && opts.size != null ? opts.size : cfg.size;
    var priority = opts && opts.priority != null ? opts.priority : cfg.priority;
    var ids = (opts && opts.ids) ? opts.ids.slice() : buildExamIds(size, subject, priority);
    if (!ids.length) { toast('출제할 문항이 없습니다'); return; }
    var label = (opts && opts.label) ? opts.label
      : ((subject === 'all' ? '전체' : (subject === '주택관리관계법규' ? '관계법규' : '관리실무')) +
         ' · ' + (size === 'all' || size === '전체' ? '전체 ' + ids.length + '문항' : ids.length + '문항') +
         (priority ? ' · 오답·미암기 우선' : ' · 랜덤'));
    P.exam = {
      ids: ids, idx: 0, subject: subject, size: size, priority: !!priority, label: label,
      answers: {}, graded: {}, startedAt: Date.now(), finished: false, summary: null
    };
    ui.view = 'exam'; ui.examSetup = false;
    saveState();
    render();
  }

  /* ── 채점 정규화 ── */
  var UNIT_WORDS = '센티미터|밀리미터|킬로미터|제곱미터|세제곱미터|평방미터|입방미터|퍼센트|프로센트|섭씨|화씨|데시벨|헥토파스칼|킬로파스칼|메가파스칼|킬로와트시|킬로와트|메가와트|암페어|볼트|와트|암페아|룩스|톤|개월|시간|세대|년|월|일|분|초|층|개|명|원|점|회|배|cm|mm|km|kg|mg|㎡|㎥|m2|m3|m²|m³|㎜|㎞|㎏|ℓ|hz|kw|kwh|mw|kpa|mpa|pa|ppm|lx|db|cm|mm|km|v|a|w|l|t|h|s|%|℃|°c';
  var UNIT_RE = new RegExp('(\\d)\\s*(?:' + UNIT_WORDS + ')(?![가-힣a-z])', 'gi');
  var KO_DIGIT = { '영': 0, '공': 0, '일': 1, '이': 2, '삼': 3, '사': 4, '오': 5, '육': 6, '칠': 7, '팔': 8, '구': 9 };
  var KO_UNIT = { '십': 10, '백': 100, '천': 1000, '만': 10000, '억': 100000000 };

  function normForCompare(s) {
    if (s == null) return '';
    var t = String(s);
    try { t = t.normalize('NFKC'); } catch (e) { /* ignore */ }
    t = t.toLowerCase();
    t = t.replace(UNIT_RE, '$1');
    t = t.replace(/\/\s*(?:h|hr|hour|시간)\b/g, '');
    t = t.replace(/[\s,.'"“”‘’`()\[\]{}]/g, '');
    t = t.replace(/[·ㆍ∙]/g, '');
    t = t.replace(/[+]+$/, '');
    return t;
  }
  function koNumVal(s) {
    if (!s || !/^[영공일이삼사오육칠팔구십백천만억]+$/.test(s)) return null;
    var total = 0, section = 0, digit = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (KO_DIGIT[ch] != null) { digit = KO_DIGIT[ch]; }
      else if (KO_UNIT[ch] != null) {
        var u = KO_UNIT[ch];
        if (u >= 10000) { section = (section + digit) * u; total += section; section = 0; digit = 0; }
        else { section += (digit || 1) * u; digit = 0; }
      } else { return null; }
    }
    return total + section + digit;
  }
  function numberValue(str) {
    var s = normForCompare(str);
    if (!s) return null;
    if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    var mixed = /^(-?[\d.]+)?([영공일이삼사오육칠팔구십백천만억]+)$/.exec(s);
    if (mixed) {
      var lead = mixed[1] ? parseFloat(mixed[1]) : 1;
      var kv = koNumVal(mixed[2]);
      if (kv != null) return lead * kv;
    }
    var k2 = koNumVal(s);
    if (k2 != null) return k2;
    return null;
  }
  function blankCorrect(input, accept) {
    var inp = normForCompare(input);
    if (!inp) return false;
    var arr = (accept && accept.length) ? accept : [];
    for (var i = 0; i < arr.length; i++) {
      if (normForCompare(arr[i]) === inp) return true;
    }
    var iv = numberValue(inp);
    if (iv != null) {
      for (var j = 0; j < arr.length; j++) {
        var av = numberValue(arr[j]);
        if (av != null && Math.abs(iv - av) < 1e-9) return true;
      }
    }
    return false;
  }
  function gradeCard(c, answerMap) {
    var detail = {}, correct = 0, total = 0;
    (c.req.blanks || []).forEach(function (b) {
      total++;
      var v = (answerMap && answerMap[b.blank]) || '';
      var ok = blankCorrect(v, b.accept || [b.answer]);
      detail[b.blank] = ok;
      if (ok) correct++;
    });
    return { ok: total > 0 && correct === total, correct: correct, total: total, detail: detail };
  }
  function recordAttempt(c, res) {
    var s = P.stats[c.id] || { n: 0, cb: 0, tb: 0, lastOk: false, lastAcc: 0, lastAt: 0 };
    s.n++; s.cb += res.correct; s.tb += res.total;
    s.lastOk = res.ok; s.lastAcc = res.total ? res.correct / res.total : 0; s.lastAt = Date.now();
    P.stats[c.id] = s;
    if (res.ok) {
      delete P.wrong[c.id];
      if (P.review[c.id]) delete P.review[c.id];
    } else {
      P.wrong[c.id] = { n: ((P.wrong[c.id] && P.wrong[c.id].n) || 0) + 1, lastAt: Date.now() };
      P.review[c.id] = true;
    }
  }
  function finishExam() {
    var ex = P.exam;
    ex.finished = true;
    var ok = 0, partial = 0, cb = 0, tb = 0;
    ex.ids.forEach(function (id) {
      var g = ex.graded[id];
      if (!g) return;
      if (g.ok) ok++; else if (g.correct > 0) partial++;
      cb += g.correct; tb += g.total;
    });
    ex.summary = { ok: ok, partial: partial, cb: cb, tb: tb, secs: Math.round((Date.now() - ex.startedAt) / 1000) };
    P.history = (P.history || []).concat([{
      at: Date.now(), size: ex.ids.length, subject: ex.subject, label: ex.label,
      priority: !!ex.priority, ok: ok, partial: partial, cb: cb, tb: tb
    }]);
    if (P.history.length > 20) P.history = P.history.slice(-20);
    saveState();
  }
  function summaryOf(ex) {
    if (ex.summary) return ex.summary;
    var ok = 0, partial = 0, cb = 0, tb = 0;
    ex.ids.forEach(function (id) {
      var g = ex.graded[id];
      if (!g) return;
      if (g.ok) ok++; else if (g.correct > 0) partial++;
      cb += g.correct; tb += g.total;
    });
    return { ok: ok, partial: partial, cb: cb, tb: tb, secs: 0 };
  }

  function examSetupHtml() {
    var cfg = examCfg();
    var scopeN = poolFor(cfg.subject).length;
    var ag = overallAgg();
    var ex = P.exam;
    var sizes = [
      { v: '10', t: '10문항' }, { v: '20', t: '20문항' }, { v: 'all', t: '전체 (' + scopeN + ')' }
    ];
    function pills(k, opts) {
      return '<div class="pills">' + opts.map(function (o) {
        return '<button class="pill ' + (String(cfg[k]) === String(o.v) ? 'on' : '') + '" data-act="ex-cfg" data-k="' + k + '" data-v="' + esc(o.v) + '">' + o.t + '</button>';
      }).join('') + '</div>';
    }
    var subjOpts = [
      { v: 'all', t: '전체', n: D.meta.count },
      { v: '주택관리관계법규', t: '주택관리관계법규', n: D.meta.subjectDist['주택관리관계법규'] },
      { v: '공동주택관리실무', t: '공동주택관리실무', n: D.meta.subjectDist['공동주택관리실무'] }
    ];
    var subjHtml = '<div class="pills">' + subjOpts.map(function (o) {
      return '<button class="pill ' + (String(cfg.subject) === String(o.v) ? 'on' : '') + '" data-act="ex-cfg" data-k="subject" data-v="' + esc(o.v) + '">' + o.t + ' <em>' + o.n + '</em></button>';
    }).join('') + '</div>';
    var wantN = (cfg.size === 'all' ? scopeN : Math.min(Number(cfg.size) || 10, scopeN));
    var wrongN = Object.keys(P.wrong).length;
    var hist = (P.history || []).slice(-3).reverse();

    return appbarHtml() +
      '<div class="page">' +
      '<section class="ex-hero">' +
        '<div class="ex-kicker">🎯 시험 모드 · 랜덤 출제</div>' +
        '<h1>묻고, 글로 쓰거나<br>말로 답한다</h1>' +
        '<div class="sub">13개년 ' + D.meta.count + '문항에서 무작위로 뽑아 실전처럼 테스트합니다. 빈칸마다 직접 입력하거나 🎤 마이크로 말하면 자동으로 채점합니다.</div>' +
        '<div class="chips">' +
          '<span class="chip gold">문항 ' + D.meta.count + '</span>' +
          '<span class="chip">빈칸 ' + D.meta.stats.blanks + '</span>' +
          '<span class="chip">오답노트 ' + wrongN + '</span>' +
          '<span class="chip">학업성취도 ' + ag.mastery + '%</span>' +
        '</div>' +
      '</section>' +

      (ex ? (
        '<section class="section">' +
          '<div class="ex-resume-card">' +
            '<b>' + (ex.finished ? '방금 본 시험 결과' : '진행 중인 시험이 있어요') + '</b>' +
            '<span>' + esc(ex.label) + ' · ' + (ex.finished ? '결과 보기' : (Math.min(ex.idx + 1, ex.ids.length)) + ' / ' + ex.ids.length + ' 문항') + '</span>' +
            '<div class="ex-resume-btns">' +
              '<button class="cta alt" data-act="ex-resume"><span class="play">▶</span><span class="cta-t"><b>' + (ex.finished ? '결과 다시 보기' : '이어서 풀기') + '</b><span>' + esc(ex.label) + '</span></span><span class="arr">→</span></button>' +
            '</div>' +
            (!ex.finished ? '<button class="linkbtn" data-act="ex-abandon">이 시험 버리고 새로 시작</button>' : '') +
          '</div>' +
        '</section>'
      ) : '') +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>출제 설정</h2><small>시험마다 새로 섞습니다</small></div>' +
        '<div class="fg"><div class="fg-label">과목</div>' + subjHtml + '</div>' +
        '<div class="fg"><div class="fg-label">문항 수 (랜덤)</div>' + pills('size', sizes) + '</div>' +
        '<div class="fg"><div class="fg-label">마스터 모드</div>' +
          '<button class="switchrow ' + (cfg.priority ? 'on' : '') + '" data-act="ex-toggle-priority" aria-pressed="' + (cfg.priority ? 'true' : 'false') + '">' +
            '<span class="sw-t"><b>오답·미암기 우선</b><span>틀렸거나 아직 익히지 않은 문항부터 출제 · 현재 오답노트 ' + wrongN + '장</span></span>' +
            '<span class="sw"><i></i></span>' +
          '</button>' +
        '</div>' +
        '<div class="ex-summary">이번 시험: <b>' + esc(cfg.subject === 'all' ? '전체 ' + D.meta.count + '문항' : (cfg.subject === '주택관리관계법규' ? '주택관리관계법규' : '공동주택관리실무') + ' ' + scopeN + '문항') + '</b> 중 <b>' + wantN + '문항</b> 랜덤 · 오답·미암기 우선 <b>' + (cfg.priority ? '켬' : '끔') + '</b></div>' +
        '<button class="cta" data-act="ex-start">' +
          '<span class="play">▶</span>' +
          '<span class="cta-t"><b>시험 시작</b><span>' + wantN + '문항 랜덤 출제 · 글쓰기/마이크 자동 채점</span></span>' +
          '<span class="arr">→</span>' +
        '</button>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>어떻게 채점하나요?</h2><small>빈칸별 자동 채점</small></div>' +
        '<div class="infocard"><ul>' +
          '<li><b>글로 쓰기</b> — 빈칸에 입력. 띄어쓰기·쉼표·단위(<code>60cm</code>=<code>60센티미터</code>=<code>60</code>, <code>50%</code>=<code>50퍼센트</code>)·한글 수사(<code>육십</code>=<code>60</code>)를 맞춰 채점.</li>' +
          '<li><b>말로 답하기</b> — 빈칸의 <b>🎤</b> 버튼을 누르고 말하면 인식된 글자가 입력창에 들어옵니다. 확인·수정 후 <b>채점하기</b>.</li>' +
          '<li>틀린 칸은 빨갛게 표시되고 <b>정답·인정 답안</b>을 나란히 보여 줍니다. 맞힌 칸은 초록색.</li>' +
          '<li>음성 인식을 지원하지 않는 브라우저이거나 마이크 권한이 거부되면 <b>글로 입력하라는 안내</b>가 나옵니다.</li>' +
        '</ul></div>' +
      '</section>' +

      (hist.length ? (
        '<section class="section">' +
          '<div class="sec-title"><h2><i>◆</i>최근 모의고사</h2><small>최근 ' + hist.length + '회</small></div>' +
          '<div class="hist-list">' + hist.map(function (h) {
            var pct = h.tb ? Math.round(h.cb / h.tb * 100) : 0;
            return '<div class="hist-row"><span class="hr-d">' + fmtDate(h.at) + '</span><span class="hr-l">' + esc(h.label) + '</span><span class="hr-s">' + h.ok + '/' + h.size + ' 완전정답 · ' + pct + '%</span></div>';
          }).join('') + '</div>' +
        '</section>'
      ) : '') +
      '</div>' + tabbarHtml();
  }

  function examRunHtml() {
    var ex = P.exam;
    var c = byId[ex.ids[ex.idx]];
    if (!c) return examResultHtml();
    var g = ex.graded[c.id] || null;
    var ansMap = ex.answers[c.id] || {};
    var n = ex.ids.length, pos = ex.idx + 1;
    var pct = Math.round(pos / n * 100);
    var sc = scoreOf(c);
    var gradedCount = Object.keys(ex.graded).length;

    var blanksHtml = (c.req.blanks || []).map(function (b, i) {
      var label = b.blank === '단답' ? '답' : b.blank;
      var val = ansMap[b.blank] || '';
      var ok = g ? !!g.detail[b.blank] : null;
      var alts = (b.accept || []).slice(1);
      var fb = '';
      if (g) {
        if (ok) {
          fb = '<div class="ex-fb ok"><b>✓ 정답</b>' + (val ? ' <span class="mine">내 답: ' + esc(val) + '</span>' : '') + '</div>';
        } else {
          fb = '<div class="ex-fb bad"><b>✗ 오답</b> · 정답: <b class="ans">' + esc(b.answer) + '</b>' +
            (alts.length ? ' <span class="alts">인정 답안: ' + esc(alts.join(', ')) + '</span>' : '') +
            ' <span class="mine">내 답: ' + esc(val || '(비움)') + '</span></div>';
        }
      }
      return '<div class="ex-b ' + (g ? (ok ? 'ok' : 'bad') : '') + '" data-exb="' + esc(b.blank) + '">' +
        '<div class="ex-b-head"><span class="bk">' + esc(label) + '</span><span class="ask">' + esc(b.ask || '') + '</span>' +
        '<span class="ex-b-note">' + esc(b.note || '') + '</span></div>' +
        '<div class="ex-b-row">' +
          '<input class="ex-input" type="text" data-act="ex-in" data-b="' + esc(b.blank) + '" value="' + esc(val) + '"' +
            ' placeholder="' + (b.ask === '숫자' || b.ask === '금액' ? '숫자로 입력' : '답을 입력하세요') + '"' +
            (b.ask === '숫자' || b.ask === '금액' ? ' inputmode="decimal"' : '') +
            ' autocomplete="off" autocapitalize="off" spellcheck="false" ' + (g ? 'disabled ' : '') + '>' +
          '<button class="micbtn" data-act="mic" data-b="' + esc(b.blank) + '"' + (g ? ' disabled' : '') + ' aria-label="' + esc(label) + ' 칸 마이크로 답하기" title="마이크로 말하기">🎤</button>' +
        '</div>' +
        fb +
      '</div>';
    }).join('');

    var gradeLine = '';
    if (g) {
      var cls = g.ok ? 'ok' : (g.correct > 0 ? 'part' : 'bad');
      var word = g.ok ? '완전 정답! 🎉' : (g.correct > 0 ? '부분 정답' : '오답');
      gradeLine = '<div class="ex-grade-line ' + cls + '">이 문항: <b>' + g.total + '칸 중 ' + g.correct + '칸 정답</b> — ' + word + '</div>';
    }

    var bar = g
      ? '<div class="actionbar ex-bar two">' +
          '<button class="act" data-act="ex-card">해설 카드</button>' +
          '<button class="act next" data-act="ex-next">' + (ex.idx >= n - 1 ? '결과 보기 →' : '다음 문항 →') + '</button>' +
        '</div>'
      : '<div class="actionbar ex-bar one">' +
          '<button class="act submit" data-act="ex-submit">채점하기</button>' +
        '</div>';

    return '<div class="study-head ex-head">' +
        '<div class="sh-row">' +
          '<button class="iconbtn" data-act="ex-exit" aria-label="시험 나가기">←</button>' +
          '<div class="sh-title">' +
            '<span class="chip gold">시험 모드</span>' +
            '<span class="chip ' + subjCls(c.subject) + '">' + esc(subjShort(c.subject)) + '</span>' +
            '<span class="chip">제' + c.round + '회 ' + c.qno + '번</span>' +
          '</div>' +
          '<div class="sh-count"><b>' + pos + '</b> / ' + n + '</div>' +
          '<button class="iconbtn gear" data-act="settings-open" aria-label="설정 열기">⚙️</button>' +
        '</div>' +
        '<div class="headbar"><i style="width:' + pct + '%"></i></div>' +
      '</div>' +
      '<div class="study-body ex-body">' +
        '<div class="meta-row">' +
          '<span class="chip">제' + c.round + '회 · ' + c.year + '</span>' +
          '<span class="chip">' + c.qno + '번</span>' +
          (sc ? '<span class="chip">배점 ' + sc + '</span>' : '') +
          '<span class="chip gold">' + stars(c.star) + ' ' + c.repeatRounds + '회차</span>' +
          flagChips(c) +
        '</div>' +
        '<div class="issue-label">' + esc(c.titleKey) + '</div>' +
        '<div class="qorig ex-qorig">' + esc(c.question) + '</div>' +
        '<div class="ex-answer-title">✍️ 빈칸 답 입력 <small>라벨(ㄱ·ㄴ·ㄷ) 순서대로 · 🎤 마이크로 말해도 됩니다</small></div>' +
        '<div class="ex-blanks">' + blanksHtml + '</div>' +
        '<div class="mic-note" id="mic-note" role="status" aria-live="polite"></div>' +
        gradeLine +
        (g && c.flags.indexOf('changed') >= 0 ? '<div class="ex-flag-note amber">⚠ 이 문항은 개정된 문제입니다 — 기출 당시 정답 기준으로 채점했어요. 카드 2에서 현행 조문을 확인하세요.</div>' : '') +
        '<div class="ex-progress-note">채점 완료 ' + gradedCount + ' / ' + n + '문항</div>' +
      '</div>' + bar;
  }

  function examResultHtml() {
    var ex = P.exam;
    if (!ex) return examSetupHtml();
    var s = ex.summary || summaryOf(ex);
    var n = ex.ids.length;
    var pct = s.tb ? Math.round(s.cb / s.tb * 100) : 0;
    var accPct = n ? Math.round(s.ok / n * 100) : 0;
    var rows = ex.ids.map(function (id) {
      var c = byId[id]; if (!c) return '';
      var g = ex.graded[id];
      var cls = !g ? 'none' : (g.ok ? 'ok' : (g.correct > 0 ? 'part' : 'bad'));
      var word = !g ? '미응시' : (g.ok ? '완전 정답' : (g.correct > 0 ? '부분 ' + g.correct + '/' + g.total : '오답'));
      var mine = (ex.answers[id] || {});
      var mineTxt = (c.req.blanks || []).map(function (b) {
        var v = mine[b.blank] || '';
        if (!g) return '';
        return (b.blank === '단답' ? '' : b.blank + ' ') + '[' + (v || '비움') + ']' + (g.detail[b.blank] ? '✓' : '✗');
      }).filter(Boolean).join(' ');
      var ansTxt = (c.req.blanks || []).map(function (b) { return (b.blank === '단답' ? '' : b.blank + ' ') + b.answer; }).join(' / ');
      return '<button class="ex-res-row ' + cls + '" data-act="open-all" data-id="' + esc(c.id) + '">' +
        '<div class="err-top"><span class="chip">제' + c.round + '회 ' + c.qno + '번</span>' +
          '<span class="chip ' + subjCls(c.subject) + '">' + esc(subjShort(c.subject)) + '</span>' +
          '<span class="ex-res-tag ' + cls + '">' + word + '</span></div>' +
        '<div class="err-title">' + esc(c.title) + '</div>' +
        (g ? '<div class="err-ans">정답: <b>' + esc(ansTxt) + '</b>' + (mineTxt ? ' · 내 답: ' + esc(mineTxt) : '') + '</div>' : '') +
      '</button>';
    }).join('');
    var wrongN = ex.ids.filter(function (id) { return ex.graded[id] && !ex.graded[id].ok; }).length;

    return appbarHtml() +
      '<div class="page">' +
      '<section class="ex-res-hero ' + (s.ok === n ? 'perfect' : '') + '">' +
        '<div class="ex-res-kicker">모의고사 결과 · ' + esc(ex.label) + '</div>' +
        '<div class="ex-score"><b>' + s.ok + '</b><span>/ ' + n + '문항 완전정답</span></div>' +
        '<div class="pbar"><i style="width:' + accPct + '%"></i></div>' +
        '<div class="ex-res-sub">맞힌 빈칸 <b>' + s.cb + ' / ' + s.tb + '</b> · 정답률 <b>' + pct + '%</b>' + (s.partial ? ' · 부분 정답 <b>' + s.partial + '</b>문항' : '') + ' · ' + fmtDuration(s.secs * 1000) + '</div>' +
        '<div class="chips">' +
          '<span class="chip ' + (s.ok === n ? 'mint' : 'gold') + '">' + (s.ok === n ? '전 문항 만점! 🎉' : '틀린 문항 ' + wrongN + '개') + '</span>' +
          '<span class="chip">오답은 오답노트·취약 큐에 자동 적재</span>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>문항별 결과</h2><small>누르면 학습 카드로 이동</small></div>' +
        '<div class="ex-res-list">' + rows + '</div>' +
      '</section>' +

      '<section class="section ex-res-actions">' +
        (wrongN ? '<button class="cta" data-act="ex-wrong-study"><span class="play">▶</span><span class="cta-t"><b>틀린 문항 다시 학습</b><span>' + wrongN + '문항 · 카드 3종으로 복습</span></span><span class="arr">→</span></button>' : '') +
        '<button class="cta alt" data-act="ex-wrong-exam" ' + (wrongN ? '' : 'disabled') + '><span class="play">🔁</span><span class="cta-t"><b>틀린 문항으로 한 번 더 시험</b><span>취약 큐 — 같은 문항 재도전</span></span><span class="arr">→</span></button>' +
        '<div class="two-btn">' +
          '<button class="btn2" data-act="ex-new">새 시험 보기</button>' +
          '<button class="btn2" data-act="nav" data-v="ach">학업성취도 보기</button>' +
        '</div>' +
      '</section>' +
      '</div>' + tabbarHtml();
  }

  /* ── 마이크 (Web Speech API) ── */
  function srCtor() { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }
  function micNote(html, cls) {
    var el = document.getElementById('mic-note');
    if (!el) return;
    el.className = 'mic-note' + (cls ? ' ' + cls : '');
    el.innerHTML = html;
  }
  function errmapMic(code) {
    if (code === 'not-allowed' || code === 'service-not-allowed') return '마이크 권한이 거부됐어요. 브라우저 주소창의 마이크 권한을 허용하거나 <b>글로 입력</b>해 주세요.';
    if (code === 'no-speech') return '목소리가 들리지 않았어요. 🎤 버튼을 다시 누르고 말씀해 주세요.';
    if (code === 'audio-capture') return '마이크를 찾을 수 없어요. 마이크 연결을 확인하거나 <b>글로 입력</b>해 주세요.';
    if (code === 'network') return '음성 인식 서비스에 연결하지 못했어요. <b>글로 입력</b>해 주세요.';
    if (code === 'language-not-supported') return '이 브라우저는 한국어 음성 인식을 지원하지 않아요. <b>글로 입력</b>해 주세요.';
    if (code === 'aborted') return '';
    return '음성 인식에 문제가 생겼어요(' + esc(code) + '). <b>글로 입력</b>해 주세요.';
  }
  function stopMicUI() {
    var on = document.querySelectorAll('.micbtn.on');
    for (var i = 0; i < on.length; i++) on[i].classList.remove('on');
    micState.listening = false;
  }
  function startMic(btn, label) {
    var ex = P.exam;
    if (!ex || ex.finished) return;
    var c = byId[ex.ids[ex.idx]];
    if (!c || ex.graded[c.id]) return;
    if (micState.listening && micState.rec) {
      try { micState.rec.stop(); } catch (e) { /* ignore */ }
    }
    var SR = srCtor();
    if (!SR) {
      micNote('이 브라우저는 음성 인식을 지원하지 않아요. <b>글로 입력</b>해 주세요. (Chrome·삼성인터넷 최신 버전에서 사용 가능)', 'warn');
      toast('음성 인식 미지원 — 글로 입력해 주세요');
      return;
    }
    var rec;
    try { rec = new SR(); } catch (e) {
      micNote('음성 인식을 시작하지 못했어요. <b>글로 입력</b>해 주세요.', 'warn');
      return;
    }
    rec.lang = 'ko-KR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    micState.rec = rec;
    micState.listening = true;
    micState.label = label;
    var box = btn.closest ? btn.closest('.ex-b') : null;
    var input = box ? box.querySelector('.ex-input') : null;
    var gotFinal = false;

    rec.onstart = function () {
      btn.classList.add('on');
      micNote('🎙️ 듣는 중… <b>' + esc(label === '단답' ? '답' : label) + '</b> 칸의 답을 말씀하세요.', 'live');
    };
    rec.onresult = function (ev) {
      var txt = '', isFinal = false;
      try {
        for (var i = ev.resultIndex || 0; i < ev.results.length; i++) {
          var r = ev.results[i];
          txt += r[0] ? r[0].transcript : '';
          if (r.isFinal) isFinal = true;
        }
      } catch (e) { /* ignore */ }
      txt = String(txt || '').trim();
      if (input && txt) {
        input.value = txt;
        if (!P.exam.answers[c.id]) P.exam.answers[c.id] = {};
        P.exam.answers[c.id][label] = txt;
        saveState();
      }
      if (isFinal && txt) {
        gotFinal = true;
        micNote('인식된 글자: <b>“' + esc(txt) + '”</b> — 확인·수정한 뒤 <b>채점하기</b>를 누르세요.', 'ok');
      } else if (txt) {
        micNote('🎙️ 듣는 중… “' + esc(txt) + '”', 'live');
      }
    };
    rec.onerror = function (ev) {
      var msg = errmapMic(ev && ev.error);
      if (msg) micNote(msg, 'warn');
    };
    rec.onend = function () {
      btn.classList.remove('on');
      micState.listening = false;
      micState.rec = null;
      if (gotFinal && input) { try { input.focus(); } catch (e) { /* ignore */ } }
    };
    try {
      rec.start();
      btn.classList.add('on');
      micNote('🎙️ 마이크를 준비하는 중…', 'live');
    } catch (e) {
      micState.listening = false;
      micNote('음성 인식을 시작하지 못했어요. <b>글로 입력</b>해 주세요.', 'warn');
    }
  }

  /* ───────────── 학업성취도 화면 ───────────── */
  function barRow(title, sub, pct, right, extra, cls) {
    pct = Math.max(0, Math.min(100, pct || 0));
    return '<div class="ach-row ' + (cls || '') + '">' +
      '<div class="ar-top"><b>' + esc(title) + '</b><span>' + esc(sub || '') + '</span></div>' +
      '<div class="ach-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="ar-sub"><span>' + (right || '') + '</span>' + (extra ? '<span>' + extra + '</span>' : '') + '</div>' +
    '</div>';
  }
  function achHtml() {
    var ag = overallAgg();
    var wrongCards = wrongList();
    var reviewN = Object.keys(P.review).length;
    var doneN = Object.keys(P.done).length;
    var bySubject = D.meta.subjects.map(function (s) {
      var cards = D.cards.filter(function (c) { return c.subject === s; });
      return { s: s, g: groupAgg(cards) };
    });
    var byRound = D.meta.rounds.map(function (r) {
      var cards = D.cards.filter(function (c) { return c.round === r; });
      return { r: r, g: groupAgg(cards) };
    });
    var issueCards = {};
    D.cards.forEach(function (c) {
      (issueCards[c.issueKey] = issueCards[c.issueKey] || []).push(c);
    });
    var rep = D.meta.repeatIssues || [];
    var singles = (D.meta.issues || []).filter(function (i) { return i.nRounds < 2; });
    var issueRows = rep.map(function (i) {
      var g = groupAgg(issueCards[i.key] || []);
      return barRow(i.label, i.nRounds + '개 회차 · ' + i.count + '문항',
        g.mastery, '숙달 <b>' + g.mastery + '%</b> · 정답률 <b>' + g.acc + '%</b>',
        '푼 ' + g.attempted + '/' + g.n + ' · 마스터 ' + g.mastered + (g.wrong ? ' · <span class="ws-wrong">오답 ' + g.wrong + '</span>' : ''), g.wrong ? 'has-wrong' : '');
    }).join('');
    var singleRows = singles.map(function (i) {
      var g = groupAgg(issueCards[i.key] || []);
      return barRow(i.label, i.nRounds + '개 회차 · ' + i.count + '문항',
        g.mastery, '숙달 <b>' + g.mastery + '%</b> · 정답률 <b>' + g.acc + '%</b>',
        '푼 ' + g.attempted + '/' + g.n, g.wrong ? 'has-wrong' : '');
    }).join('');
    var wrongRows = wrongCards.map(rowHtml).join('');
    var reviewOnly = D.cards.filter(function (c) { return P.review[c.id] && !P.wrong[c.id]; });
    var reviewOnlyRows = reviewOnly.map(rowHtml).join('');

    return appbarHtml() +
      '<div class="page">' +
      '<section class="ach-hero">' +
        '<div class="ach-kicker">📊 학업성취도 · 오답노트 · 마스터 모드</div>' +
        '<div class="progress-box">' +
          '<div class="ring" style="--p:' + ag.mastery + '"><b>' + ag.mastery + '<small>%</small></b><span>숙달도</span></div>' +
          '<div class="progress-info">' +
            '<div class="t"><span>전체 ' + D.meta.count + '문항 숙달도</span><span><b>' + ag.mastery + '</b>%</span></div>' +
            '<div class="pbar"><i style="width:' + ag.mastery + '%"></i></div>' +
            '<div class="s"><span>푼 문항 <b>' + ag.attempted + '</b>/' + D.meta.count + '</span><span>정답률 <b>' + ag.acc + '%</b></span><span>마스터 <b>' + ag.mastered + '</b></span><span>오답 <b>' + ag.wrong + '</b></span></div>' +
          '</div>' +
        '</div>' +
        '<div class="ach-note">시험 모드 채점이 이 기기에 자동으로 쌓입니다. 숙달도는 문항별 최근 정답 상태, 정답률은 지금까지 푼 빈칸 기준입니다. 암기 완료(학습 모드) ' + doneN + '/' + D.meta.count + ' · 다시 볼 것 ' + reviewN + '장.</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>과목별</h2><small>숙달도 · 정답률</small></div>' +
        bySubject.map(function (x) {
          return barRow(x.s === '주택관리관계법규' ? '주택관리관계법규' : '공동주택관리실무', x.g.n + '문항',
            x.g.mastery, '숙달 <b>' + x.g.mastery + '%</b> · 정답률 <b>' + x.g.acc + '%</b>',
            '푼 ' + x.g.attempted + '/' + x.g.n + ' · 마스터 ' + x.g.mastered + (x.g.wrong ? ' · <span class="ws-wrong">오답 ' + x.g.wrong + '</span>' : ''), x.g.wrong ? 'has-wrong' : '');
        }).join('') +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>회차별 (제17~29회 · 2014~2026)</h2><small>13개년</small></div>' +
        '<div class="ach-list">' + byRound.map(function (x) {
          return barRow('제' + x.r + '회', D.meta.roundYears[String(x.r)] + '년 · ' + x.g.n + '문항',
            x.g.mastery, '숙달 <b>' + x.g.mastery + '%</b> · 정답률 <b>' + x.g.acc + '%</b>',
            '푼 ' + x.g.attempted + '/' + x.g.n + ' · 마스터 ' + x.g.mastered + (x.g.wrong ? ' · <span class="ws-wrong">오답 ' + x.g.wrong + '</span>' : ''), x.g.wrong ? 'has-wrong' : '');
        }).join('') + '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>핵심 논점별 (' + rep.length + '개 반복 논점)</h2><small>13개년 2회차 이상</small></div>' +
        '<div class="ach-list">' + issueRows + '</div>' +
        (singles.length ? (
          '<button class="linkbtn wide" data-act="ach-toggle-issues">' + (ui.achMoreIssues ? '단독 논점 접기 ▲' : '단독 논점 ' + singles.length + '개 더 보기 ▼') + '</button>' +
          (ui.achMoreIssues ? '<div class="ach-list" style="margin-top:10px">' + singleRows + '</div>' : '')
        ) : '') +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>오답노트 · 마스터 취약 큐</h2><small>틀린 문항 자동 적재 · ' + wrongCards.length + '장</small></div>' +
        '<div class="ach-actions">' +
          '<button class="btn2" data-act="ach-wrong-study" ' + (wrongCards.length ? '' : 'disabled') + '>오답노트 학습 ▶</button>' +
          '<button class="btn2" data-act="ach-weak-exam" ' + (wrongCards.length ? '' : 'disabled') + '>취약 큐로 시험 ▶</button>' +
        '</div>' +
        (wrongCards.length ? '<div class="wrong-list">' + wrongRows + '</div>' :
          '<div class="empty small"><div class="e-ico">🎯</div><b>아직 오답이 없습니다</b><p>시험 모드에서 틀린 문항이 여기에 자동으로 쌓이고,<br>학습 모드의 <b>다시 볼 것</b>과도 연동됩니다.</p>' +
          '<button class="cta alt" data-act="nav" data-v="exam"><span class="cta-t"><b>시험 모드로 가기</b></span></button></div>') +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>다시 볼 것 (학습 모드 표시)</h2><small>' + reviewOnly.length + '장 · 시험 오답 자동 포함</small></div>' +
        (reviewOnly.length ? '<div class="ach-actions"><button class="btn2" data-act="ach-review-study">다시 볼 것 전체 학습 ▶</button></div><div class="wrong-list">' + reviewOnlyRows + '</div>'
          : '<div class="infocard"><p>학습 모드에서 <b>다시 볼 것</b>을 누르거나 시험에서 틀리면 여기에 모입니다. 지금은 다시 볼 것·오답이 ' + (reviewUnion().length) + '장(오답노트 포함)입니다.</p>' +
            (reviewUnion().length ? '<button class="btn2" style="margin-top:8px" data-act="ach-review-study">다시 볼 것·오답 전체 학습 ▶</button>' : '') + '</div>') +
      '</section>' +

      '<section class="section">' +
        '<div class="sec-title"><h2><i>◆</i>최근 모의고사</h2><small>' + (P.history || []).length + '회 기록</small></div>' +
        ((P.history || []).length ? '<div class="hist-list">' + P.history.slice(-8).reverse().map(function (h) {
          var pct = h.tb ? Math.round(h.cb / h.tb * 100) : 0;
          return '<div class="hist-row"><span class="hr-d">' + fmtDate(h.at) + '</span><span class="hr-l">' + esc(h.label) + '</span><span class="hr-s">' + h.ok + '/' + h.size + ' 완전정답 · ' + pct + '%</span></div>';
        }).join('') + '</div>' : '<div class="infocard"><p>아직 시험 기록이 없습니다. 시험 모드에서 10문항부터 가볍게 시작해 보세요.</p></div>') +
        '<button class="linkbtn" data-act="ach-reset">시험 기록·학업성취도 초기화</button>' +
      '</section>' +
      '</div>' + tabbarHtml();
  }

  /* ───────────── 렌더 ───────────── */
  function isExamRun() {
    return ui.view === 'exam' && !ui.examSetup && P.exam && !P.exam.finished;
  }
  function viewHtml() {
    if (ui.view === 'study') return studyHtml();
    if (ui.view === 'exam') {
      if (ui.examSetup || !P.exam) return examSetupHtml();
      return P.exam.finished ? examResultHtml() : examRunHtml();
    }
    if (ui.view === 'ach') return achHtml();
    if (ui.view === 'home') return homeHtml();
    if (ui.view === 'subject') return subjectViewHtml();
    if (ui.view === 'list') return listHtml();
    if (ui.view === 'review') return reviewHtml();
    return infoHtml();
  }
  function pageHtml() {
    return viewHtml() + (ui.settingsOpen ? settingsHtml() : '') + (ui.diag ? diagSheetHtml() : '');
  }
  function render() {
    if (!D) return;
    app.classList.remove('study-mode', 'exam-mode');
    if (ui.view === 'study') app.classList.add('study-mode');
    else if (isExamRun()) app.classList.add('exam-mode');
    app.innerHTML = pageHtml();
    window.scrollTo(0, 0);
    syncAudioOnRender();
  }
  function renderKeepScroll() {
    var y = window.scrollY;
    var shEl = app.querySelector('.settings-sheet');
    var shTop = shEl ? shEl.scrollTop : 0;
    app.innerHTML = pageHtml();
    window.scrollTo(0, y);
    var sh2 = app.querySelector('.settings-sheet');
    if (sh2) sh2.scrollTop = shTop;
    settleStudyScroll();
    syncAudioOnRender();
  }

  /* ───────────── 상단 칩 줄 잘림 방지 (2026-12-29, d556ce85 유지) ─────────────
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
    if (ui.view !== 'study' && !isExamRun()) return;
    var y = window.scrollY;
    if (y > 0 && y < studyTopZone()) window.scrollTo(0, 0);
  }
  var _settleT = null;
  window.addEventListener('scroll', function () {
    if (ui.view !== 'study' && !isExamRun()) return;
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
  function openStudyIds(ids, fromView) {
    if (!ids.length) { toast('학습할 문항이 없습니다'); return; }
    queue = ids.slice();
    ui.idx = 0; ui.tab = 1; ui.hideKey = true; ui.revealed = {};
    ui.prevView = fromView || ui.view;
    ui.view = 'study';
    P.lastId = queue[0];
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

  function examCardRef() {
    var ex = P.exam;
    if (!ex) return null;
    return byId[ex.ids[ex.idx]] || null;
  }
  function examSubmit() {
    var ex = P.exam;
    if (!ex || ex.finished) return;
    var c = examCardRef();
    if (!c) return;
    if (ex.graded[c.id]) return;
    // DOM 입력값을 상태에 반영 (붙여넣기·자동완성 대비)
    var inputs = document.querySelectorAll('.ex-input');
    var map = {};
    for (var i = 0; i < inputs.length; i++) {
      var b = inputs[i].getAttribute('data-b');
      map[b] = inputs[i].value || '';
    }
    ex.answers[c.id] = map;
    var res = gradeCard(c, map);
    ex.graded[c.id] = res;
    recordAttempt(c, res);
    if (ex.idx >= ex.ids.length - 1) {
      finishExam();
      saveState();
      render();
      return;
    }
    saveState();
    renderKeepScroll();
    scrollToExamFeedback();
  }
  function scrollToExamFeedback() {
    // 채점 직후에는 방금 푼 빈칸과 채점 표시가 바로 보이도록 그 자리로 스크롤한다(질문 맨 위로 튀지 않게).
    var el = document.querySelector('.ex-b') || document.querySelector('.ex-grade-line');
    if (!el) return;
    var head = document.querySelector('.study-head');
    var hh = head ? head.getBoundingClientRect().height : 70;
    var top = el.getBoundingClientRect().top + window.scrollY - hh - 10;
    window.scrollTo(0, Math.max(0, top));
  }
  function examNext() {
    var ex = P.exam;
    if (!ex) return;
    if (ex.finished) { render(); return; }
    if (ex.idx < ex.ids.length - 1) {
      ex.idx++;
      saveState();
      render();
    }
  }

  /* ───────────── 이벤트 ───────────── */
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || !t.classList || !t.classList.contains('ex-input')) return;
    var ex = P.exam;
    if (!ex || ex.finished) return;
    var c = examCardRef();
    if (!c) return;
    if (!ex.answers[c.id]) ex.answers[c.id] = {};
    ex.answers[c.id][t.getAttribute('data-b')] = t.value;
    saveState();
  });

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act === 'ex-in') return;

    if (act === 'nav') {
      var v = t.getAttribute('data-v');
      if (v === 'exam') ui.examSetup = !(P.exam && !P.exam.finished);
      ui.settingsOpen = false; ui.resetStep = 0;
      ui.view = v;
      render();
    } else if (act === 'filter') {
      var f = t.getAttribute('data-f'), v2 = t.getAttribute('data-v');
      if (f === 'subject' || f === 'round') P.filters[f] = v2 === 'all' ? 'all' : (f === 'round' ? Number(v2) : v2);
      else P.filters[f] = v2;
      ui.listLimit = 60;
      saveState();
      renderKeepScroll();
    } else if (act === 'reset-filter') {
      P.filters = (ui.view === 'subject' && ui.subject)
        ? { subject: ui.subject, round: 'all', star: 'all', flag: 'all', status: 'all' }
        : { subject: 'all', round: 'all', star: 'all', flag: 'all', status: 'all' };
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
      var rl = D.cards.filter(function (c) { return P.review[c.id] || P.wrong[c.id]; });
      if (!rl.length) return;
      openStudyIds(rl.map(function (c) { return c.id; }), 'review');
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

    /* ── 시험 모드 ── */
    else if (act === 'ex-cfg') {
      var k = t.getAttribute('data-k'), v3 = t.getAttribute('data-v');
      var cfg = examCfg();
      if (k === 'size') cfg.size = v3 === 'all' ? 'all' : Number(v3);
      else if (k === 'priority') cfg.priority = v3 === 'true';
      else cfg[k] = v3;
      saveState();
      render();
    } else if (act === 'ex-toggle-priority') {
      var cfg2 = examCfg();
      cfg2.priority = !cfg2.priority;
      saveState();
      render();
    } else if (act === 'ex-start') {
      startExam();
    } else if (act === 'ex-resume') {
      if (P.exam) { ui.examSetup = false; ui.view = 'exam'; render(); }
    } else if (act === 'ex-abandon') {
      P.exam = null; ui.examSetup = true; saveState(); render(); toast('시험을 버리고 새로 시작합니다');
    } else if (act === 'ex-exit') {
      ui.examSetup = true; saveState(); render();
      toast('시험은 저장돼 있어요 — 이어서 풀 수 있어요');
    } else if (act === 'ex-submit') {
      examSubmit();
    } else if (act === 'ex-next') {
      examNext();
    } else if (act === 'ex-card') {
      var cex = examCardRef(); if (!cex) return;
      openStudy(cex.id, true);
    } else if (act === 'ex-new') {
      P.exam = null; ui.examSetup = true; ui.view = 'exam'; saveState(); render();
    } else if (act === 'ex-wrong-study') {
      var ex = P.exam; if (!ex) return;
      var idsW = ex.ids.filter(function (id) { return ex.graded[id] && !ex.graded[id].ok; });
      if (!idsW.length) { toast('틀린 문항이 없어요 🎉'); return; }
      openStudyIds(idsW, 'exam');
    } else if (act === 'ex-wrong-exam') {
      var ex2 = P.exam; if (!ex2) return;
      var idsW2 = ex2.ids.filter(function (id) { return ex2.graded[id] && !ex2.graded[id].ok; });
      if (!idsW2.length) { toast('틀린 문항이 없어요 🎉'); return; }
      startExam({ ids: shuffle(idsW2), subject: ex2.subject, size: idsW2.length, priority: true, label: '틀린 문항 ' + idsW2.length + '개 재도전' });
    } else if (act === 'mic') {
      startMic(t, t.getAttribute('data-b'));
    }

    /* ── '내 과목' 큰 카드 · 과목 안쪽 화면 · 부족 진단 ── */
    else if (act === 'open-subject') {
      var ss = t.getAttribute('data-s');
      if (ui.view !== 'subject') ui.prevView = ui.view;
      ui.subject = ss;
      P.filters = { subject: ss, round: 'all', star: 'all', flag: 'all', status: 'all' };
      ui.listLimit = 60;
      ui.view = 'subject';
      saveState();
      render();
    } else if (act === 'subj-home') {
      P.filters = { subject: 'all', round: 'all', star: 'all', flag: 'all', status: 'all' };
      ui.listLimit = 60;
      ui.view = 'home';
      saveState();
      render();
    } else if (act === 'open-diag') {
      ui.diag = t.getAttribute('data-s') || ui.subject;
      renderKeepScroll();
    } else if (act === 'diag-close') {
      ui.diag = '';
      renderKeepScroll();
    } else if (act === 'diag-study') {
      var dk = t.getAttribute('data-kind'), dv = t.getAttribute('data-v');
      var ds = ui.diag || ui.subject;
      var dcs = subjCards(ds);
      var dids = [];
      if (dk === 'round') dids = dcs.filter(function (c) { return String(c.round) === String(dv); }).map(function (c) { return c.id; });
      else if (dk === 'kw') dids = dcs.filter(function (c) { return (cKw(c) || '(미분류)') === dv; }).map(function (c) { return c.id; });
      else dids = dcs.map(function (c) { return c.id; });
      ui.diag = '';
      openStudyIds(dids, ui.view === 'subject' ? 'subject' : 'home');
    }

    /* ── 학업성취도 ── */
    else if (act === 'ach-toggle-issues') {
      ui.achMoreIssues = !ui.achMoreIssues;
      render();
    } else if (act === 'ach-wrong-study') {
      var wl = wrongList();
      if (!wl.length) { toast('오답노트가 비어 있어요'); return; }
      openStudyIds(shuffle(wl.map(function (c) { return c.id; })), 'ach');
    } else if (act === 'ach-weak-exam') {
      var wl2 = wrongList();
      if (!wl2.length) { toast('오답노트가 비어 있어요'); return; }
      startExam({ ids: shuffle(wl2.map(function (c) { return c.id; })), subject: 'all', size: wl2.length, priority: true, label: '취약 큐 ' + wl2.length + '문항' });
    } else if (act === 'ach-review-study') {
      var rl3 = reviewUnion();
      if (!rl3.length) { toast('다시 볼 것이 없어요'); return; }
      openStudyIds(rl3.map(function (c) { return c.id; }), 'ach');
    } else if (act === 'ach-reset') {
      if (window.confirm('시험 기록·학업성취도·오답노트를 지울까요? (암기 완료는 유지)')) {
        P.stats = {}; P.wrong = {}; P.history = []; P.exam = null;
        Object.keys(P.review).forEach(function (id) { delete P.review[id]; });
        saveState(); render(); toast('시험 기록을 초기화했습니다');
      }
    }

    /* ── ⚙️ 설정 · 🎨 테마 · 🎧 음성 ── */
    else if (act === 'settings-open') {
      ui.settingsOpen = true; ui.resetStep = 0;
      renderKeepScroll();
    } else if (act === 'settings-close') {
      ui.settingsOpen = false; ui.resetStep = 0;
      renderKeepScroll();
    } else if (act === 'set-theme') {
      var thv = t.getAttribute('data-v');
      if (thv === '1' || thv === '2' || thv === '3') {
        P.theme = thv; applyTheme(); saveState(); renderKeepScroll();
      }
    } else if (act === 'set-gender') {
      setAudioGender(t.getAttribute('data-v'), true);
    } else if (act === 'set-rate') {
      setAudioRate(t.getAttribute('data-v'));
    } else if (act === 'toggle-autonext') {
      toggleAutoNext();
    } else if (act === 'reset-step1') {
      ui.resetStep = 1; renderKeepScroll();
    } else if (act === 'reset-cancel') {
      ui.resetStep = 0; renderKeepScroll();
    } else if (act === 'reset-confirm') {
      P.done = {}; P.review = {}; P.wrong = {}; P.stats = {}; P.history = []; P.exam = null; P.lastId = null;
      saveState();
      ui.resetStep = 0; ui.settingsOpen = false;
      toast('학습 진도를 초기화했습니다');
      render();
    } else if (act === 'audio-toggle') {
      var ca = currentCard();
      if (!ca || !hasAudio(ca.id)) return;
      if (audio.playing && audio.cardId === ca.id) pauseAudio(); else playCurrentAudio();
    } else if (act === 'audio-gender') {
      setAudioGender(t.getAttribute('data-v'), false);
    } else if (act === 'audio-rate') {
      setAudioRate(t.getAttribute('data-v'));
    } else if (act === 'audio-autonext') {
      toggleAutoNext();
    } else if (act === 'audio-seek') {
      var cs = currentCard();
      if (!cs || !hasAudio(cs.id)) return;
      var el0 = audio.el;
      if (!el0 || audio.cardId !== cs.id || !el0.getAttribute('src')) return;
      var rect0 = t.getBoundingClientRect();
      var ratio0 = Math.max(0, Math.min(1, (ev.clientX - rect0.left) / (rect0.width || 1)));
      var dmax = isFinite(el0.duration) && el0.duration > 0 ? el0.duration : audioDur(cs.id, P.audio.gender);
      if (dmax > 0) { try { el0.currentTime = Math.min(Math.max(0, dmax - 0.05), ratio0 * dmax); } catch (e) { /* ignore */ } syncAudioUI(); }
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ui.diag) {
      if (ev.key === 'Escape') { ui.diag = ''; renderKeepScroll(); }
      return;
    }
    if (ui.settingsOpen) {
      if (ev.key === 'Escape') { ui.settingsOpen = false; ui.resetStep = 0; renderKeepScroll(); }
      return;
    }
    if (ui.view === 'study') {
      if (ev.key === 'ArrowLeft') move(-1);
      else if (ev.key === 'ArrowRight') move(1);
      else if (ev.key === '1' || ev.key === '2' || ev.key === '3') { ui.tab = Number(ev.key); render(); }
    } else if (isExamRun() && ev.key === 'Enter') {
      var tag = ev.target && ev.target.tagName;
      if (tag === 'BUTTON') return;
      var ex = P.exam; var c = examCardRef();
      if (!ex || !c) return;
      if (ex.graded[c.id]) examNext(); else examSubmit();
    }
  });

  /* ───────────── 시작 ───────────── */
  function boot() {
    Promise.all([
      fetch('data/cards.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      fetch('data/audio.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ])
      .then(function (arr) {
        var d = arr[0];
        AUDIO = (arr[1] && arr[1].items) ? arr[1] : null;
        D = d;
        D.cards.forEach(function (c) { byId[c.id] = c; });
        loadState();
        applyTheme();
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
