# 🦉 춘자네 기출문제 OX교실 — 사람 목소리 오디오 호스팅 (owl-ox-audio)

통합 OX 묶음 플레이어가 불러 쓰는 `edge-tts` 사람 목소리 오디오 스프라이트(GitHub Pages 무료 호스팅).

- 여성: `ko-KR-SunHiNeural` (pitch -5Hz) · 남성: `ko-KR-HyunsuMultilingualNeural` (pitch -2Hz) — 편안한 아나운서 톤(2026-12-21 확정)
- 인코딩: 24kHz 모노 AAC 16kbps `.m4a` (+faststart, 구간 탐색용)
- 각 시험 폴더의 `index.json`: 문항 ID별 `{ "s": 과목번호, "q": [시작초, 끝초], "e": [시작초, 끝초], "qm": [...], "em": [...] }`
  + `files: {female:[...], male:[...]}` (과목번호 순 파일 이름)
  - `q`/`e` = 여성 스프라이트 구간, `qm`/`em` = 남성 스프라이트 구간 (2026-12-22 추가 — 남성 낭독은 길이가 달라 구간이 따로다)
  - 남성 재생 시 `qm`/`em` 이 없으면 `q`/`e` 로 폴백한다(구버전 호환)

## 시험 목록

| 시험 | 폴더 | 문항 | 과목×성별 파일 | index.json |
|---|---|---:|---:|---|
| 주택관리사보 (1차·2차) | `jutaek/` | 1,536 | 10 | https://sunsigbag96-beep.github.io/owl-ox-audio/jutaek/index.json |
| 주택관리사보 심화 신설단원 (`/52`) | `jutaekdeep/` | 775 | 10 | https://sunsigbag96-beep.github.io/owl-ox-audio/jutaekdeep/index.json |
| 요양보호사 | `yoyang/` | 470 | 8 | https://sunsigbag96-beep.github.io/owl-ox-audio/yoyang/index.json |
| 공인중개사 (1차·2차, 신설 570 포함) | `junggae/` | 1,146 | 12 | https://sunsigbag96-beep.github.io/owl-ox-audio/junggae/index.json |
| 주택관리사보 전수대조 합본 — 미보유 배치 1~5차(완료): 주택관리관계법규 795 + 회계원리 690 + 공동주택관리실무 1,055 + 공동주택시설개론 1,102 + 민법 2,474 (2026-12-23) | `jutaekfull/` | 6,116 | 28 | https://sunsigbag96-beep.github.io/owl-ox-audio/jutaekfull/index.json |
| 주택관리사보 기본 묶음 옛 토막 548문항 — 옆개념(e[1]) 복원 재합성 (2026-12-23) | `jutaekfix548/` | 548 | 10 | https://sunsigbag96-beep.github.io/owl-ox-audio/jutaekfix548/index.json |
| 주택관리사보 1차 변환 O/X 418문항 — 단답→O/X 검수·단원 재배치 완료분 (2026-12-25) | `jutaekr1ox418/` | 418 | 6 | https://sunsigbag96-beep.github.io/owl-ox-audio/jutaekr1ox418/index.json |
| 주택관리사보 민법(s2) 2,603문항 — **황금 기준 명품 해설** 재녹음(핵심 풀이+보충 비교만, 출처·근거·함정 제외) (2026-12-26) | `jutaekcivil/` | 2,603 | 12 | https://sunsigbag96-beep.github.io/owl-ox-audio/jutaekcivil/index.json |
| 공인중개사 전수대조 합본 — 미보유 배치(배치 1: 부동산세법 567 완료 · 2026-12-24) | `junggaefull/` | 567 | 4 | https://sunsigbag96-beep.github.io/owl-ox-audio/junggaefull/index.json |
| 공인중개사 2차 변환 O/X 622문항 — 단답→O/X 변환·reviewFlag 2건 법령 대조 확정 (2026-12-25) | `junggaerox622/` | 622 | 12 | https://sunsigbag96-beep.github.io/owl-ox-audio/junggaerox622/index.json |

`jutaekfull/` 메모(2026-12-23): 합본 6,923문항 중 기존 `jutaek`·`jutaekdeep` 에 없던 문항만 담는다. 파일이 100MB를 넘지 않도록 글자 수 기준으로 청크를 나누며, `index.json` 의 `items[id].s` 는 과목 번호가 아니라 **파일 슬롯**이다(`files[gender][slot]`). 현재 슬롯 0=`s0-female/male.m4a`(회계원리 앞 395문항), 슬롯 5=`s0b-female/male.m4a`(회계원리 뒤 295문항), 슬롯 1=`s1-female/male.m4a`(공동주택시설개론 앞 560문항), 슬롯 6=`s1b-female/male.m4a`(시설개론 가운데 531문항), 슬롯 7=`s1c-female/male.m4a`(시설개론 끝 11문항), 슬롯 2=`s2-female/male.m4a`(민법 앞 662문항), 슬롯 8=`s2b-female/male.m4a`(민법 676문항), 슬롯 9=`s2c-female/male.m4a`(민법 679문항), 슬롯 10=`s2d-female/male.m4a`(민법 끝 457문항), 슬롯 3=`s3-female/male.m4a`(관계법규 앞 405문항), 슬롯 11=`s3b-female/male.m4a`(관계법규 뒤 390문항), 슬롯 4=`s4-female/male.m4a`(공동주택관리실무 앞 451문항), 슬롯 12=`s4b-female/male.m4a`(실무 가운데 512문항), 슬롯 13=`s4c-female/male.m4a`(실무 끝 92문항). 2차(회계원리 690)·3차(공동주택관리실무 1,055)·4차(공동주택시설개론 1,102)·5차(민법 2,474문항 = 5차 최종 배치) 추가 2026-12-23 — 합본 6,923문항 전 문항 아나운서 음성(여성·남성) 완비. 청크0은 슬롯=과목번호(0..4), 추가 청크는 5부터 순서대로이며 `chunks` 필드에 슬롯↔과목 매핑을 적는다. 낭독 대본은 `gen_jutaekfull.py` 와 같고, 화면용 출처 인용("출처: … 공공누리 …")은 낭독에서 빼고 핵심 개념·변형 예시·현행 법령 기준만 읽는다.

낭독 대본: `문제. <지문>` → `정답은 오/엑스입니다. 핵심 근거. … 이웃 개념. … 기출 함정. …`
계산·단답(2026-12-22 추가): 계산 = `문제. <지문>. 주어진 값. …` → `정답은 …입니다. 공식. … 단계별 풀이. … 핵심 근거. …` · 단답 = `문제. <지문>` → `정답은 …입니다. 핵심 근거. …`

`jutaekfix548/` 메모(2026-12-23): 기존 `jutaek/`(1,536문항) 가운데 옆개념 e[1] 이 30자쯤에서 `…` 로 토막 난 채 합성돼 있던 **548문항**(회계원리 196 · 공동주택시설개론 54 · 민법 201 · 주택관리관계법규 61 · 공동주택관리실무 36)만의 복원 재합성본이다. `ox-audio_20261223d.js` 의 `owlExpandNeighbor` 와 같은 규칙으로 `…` 토막을 참조 문항 q 원문으로 되돌려(548/548, `…` 잔존 0) 같은 아나운서 톤(여성 `ko-KR-SunHiNeural` −5Hz · 남성 `ko-KR-HyunsuMultilingualNeural` −2Hz)으로 다시 읽었다. 대본은 기존 `jutaek` 과 같은 `gen_owl_audio.texts_for_item` 이고 e[1] 만 복원 원문이다(548문항 중 54문항은 토막이 문장 끝 구두점만 잘라 대본이 기존과 동일, 494문항은 대본이 길어짐 — e 대본 글자수 중앙값 +7자·최대 +76자). 파일은 `s0~s4-female.m4a` · `s0~s4-male.m4a` 10개(과목별 1파일, 슬롯=`s`=과목번호 0..4), `items[id] = {s, q, e, qm, em}` — 기존 `jutaekfull` 과 같은 형식이다. **기존 `jutaek/` 28파일과 `jutaekfull/` 6,116항목은 한 바이트도 건드리지 않았다.** 앱에서는 `jutaekfix548/index.json` 의 `items` 에 있는 id 548개만 `jutaek` 대신 이 스프라이트에서 고르면 된다(나머지 988문항은 계속 `jutaek/`).

`junggaefull/` 메모(2026-12-24): 2호 **공인중개사** muse 22:18 백업 6,973문항(253파일) 가운데 기존 `junggae/`(1,146문항, 100% 음성 보유)에 없는 **미보유 6,403문항**만 새로 읽는다. 570문항(gongin- 신설 심화: 공인중개사법령및중개실무 187 · 부동산공법 208 · 부동산공시법령 70 · 부동산세법 105)은 기존 `junggae/` 스프라이트를 그대로 재사용(이 index 에 없다). 과목은 앱과 같은 6과목 순서: 0 부동산학개론 · 1 민법 및 민사특별법 · 2 공인중개사법령 및 중개실무 · 3 부동산공법 · 4 부동산공시법령 · 5 부동산세법 (muse 의 `부동산공시법령및세법` 한 폴더는 법령근거·키워드 규칙으로 공시 914 · 세법 672 로 나눔). 청크0 = 슬롯 si(0..5), 추가 청크는 6부터 과목 순서 고정(si0 c1=6·c2=7 / si1 c1=8·c2=9 / si2 c1=10·c2=11·c3=12 / si3 c1=13·c2=14·c3=15 / si4 c1=16 / si5 c1=17). 파일 하나 50~60MiB 이하(글자수 150,000자 청크) — **배치 1(부동산세법 567문항) 완료**: `s5-female/male.m4a`(슬롯5, 404문항) · `s5b-female/male.m4a`(슬롯17, 163문항). 나머지 과목(부동산공시법령 844 → 부동산학개론 981 → 민법 1,142 → 부동산공법 1,300 → 공인중개사법령 및 중개실무 1,569)은 배치별로 이어서 추가한다. 낭독 대본은 `gen_junggaefull.py` — 기존 `junggae` gongin- 오디오와 같은 형식이며 `basis` 의 출처 인용(`출처: Q-Net …`, `공공누리 …`)은 `clean_basis()` 로 걷어내고 법령 근거만 읽는다. **기존 `jutaek*`·`junggae`·`yoyang` 폴더는 한 바이트도 건드리지 않았다.**

`jutaekr1ox418/` 메모(2026-12-25): 주택관리사보 **1차 3과목(회계원리 100 · 공동주택시설개론 209 · 민법 109)의 단답형 418문항을 O/X로 변환**한 문항(검수·`reviewFlag` 확정·단원 재배치 완료본, `work/short-to-ox/jutaek-r1/s0_ox·s1_ox·s2_ox.json`)만의 새 아나운서 스프라이트다. 앱 합류 후 이 418문항의 `aud` 는 `jutaekr1ox418` 이며, 기존 `jutaekfull/`·`jutaek/` 에 있던 옛 단답형 418문항 항목은 더 이상 쓰지 않는다. 파일은 `s0~s2-female.m4a` · `s0~s2-male.m4a` 6개(과목별 1파일, 슬롯=`s`=과목번호 0..2), `items[id]` = 변환 문항 id(`…-short-NNN-ox`), `{s, q, e, qm, em}` 형식은 `jutaekfull` 과 같다. 낭독 대본은 `gen_jutaekfull.texts_for_item`(OX) 그대로 — e[1] 의 출처 인용은 빼고 핵심 개념·변형 예시·현행 법령 기준만 읽는다. **기존 `jutaek*`·`junggae*`·`yoyang` 폴더는 한 바이트도 건드리지 않았다.**

`junggaerox622/` 메모(2026-12-25): 2호 공인중개사 **2차 단답형 622문항을 O/X로 변환**한 문항(부동산학개론 73 · 민법 및 민사특별법 54 · 공인중개사법령 및 중개실무 137 · 부동산공법 173 · 부동산공시법령 104 · 부동산세법 81, `work/short-to-ox/junggae/s0_ox~s5_ox.json`, `reviewFlag` 2건 법령 대조 후 해소)만의 새 아나운서 스프라이트다. 파일은 `s0~s5-female.m4a` · `s0~s5-male.m4a` 12개(과목별 1파일, 슬롯=`s`=과목번호 0..5), `items[id]` = 변환 문항 id(`…-short-NNN-ox`), `{s, q, e, qm, em}` 형식은 `jutaekr1ox418`·`jutaekfull` 과 같다. 낭독 대본은 `gen_jutaekfull.texts_for_item`(OX) 그대로 — e[1] 의 출처 인용은 빼고 핵심 개념·변형 예시·현행 법령 기준만 읽는다. 총 120.3MiB(여 501.8분 · 남 498.9분). **기존 `jutaek*`·`junggae*`·`yoyang` 폴더는 한 바이트도 건드리지 않았다.**

`jutaekcivil/` 메모(2026-12-26): 1호 주택관리사보 **민법(s2) 2,603문항(OX 2,524·계산 79)**의 해설 음성을 **확정 황금 기준**으로 전면 재녹음한 스프라이트다(2026-12-25 최종 기준). 낭독 대본은 `gen_jutaekcivil.py` — 문제 세그먼트는 기존과 같고(문제. <지문>, 계산은 주어진 값 포함), 해설은 **정답 + ① 핵심 풀이(e[0]) + ② 보충·비교(e[1]의 핵심 개념 본문)**만 읽는다. **`변형 예시: …`·`근거: …`·`출처/Q-Net/공공누리`·함정 포인트(e[2])·법령 공포번호 괄호는 읽지 않는다**(화면 전용). 음성은 기존 고정 설정 그대로 여성 `ko-KR-SunHiNeural` −5Hz · 남성 `ko-KR-HyunsuMultilingualNeural` −2Hz(24kHz 모노 AAC 16kbps, faststart). 파일은 s2~s2f(청크 6, 슬롯 0..5 = `files[gender][slot]`, 과목 공통) female/male 12개 — 총 550,204,539 B(여 268.1MB·37.75h / 남 280.6MB·38.45h). `index.json` items[id] = {s: 슬롯, q/e: 여성 구간, qm/em: 남성 구간}. 음량은 ffmpeg EBU R128(`ebur128=peak=true`) 실측 뒤 loudnorm 2패스와 같은 선형 게인(목표 I=−16 LUFS, TP≤−1.5 dBFS)을 적용해 실측 여 −16.3~−16.6 LUFS · 남 −17.1~−17.6 LUFS(기존 jutaekfull 민법 −17.0 / −18.6). 앱에서는 민법 2,603문항의 `aud` 를 `jutaekcivil` 로 바꿔 이 스프라이트를 읽는다. **기존 `jutaek*`·`junggae*`·`yoyang` 폴더는 한 바이트도 건드리지 않았다.**
