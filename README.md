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

`jutaekfull/` 메모(2026-12-23): 합본 6,923문항 중 기존 `jutaek`·`jutaekdeep` 에 없던 문항만 담는다. 파일이 100MB를 넘지 않도록 글자 수 기준으로 청크를 나누며, `index.json` 의 `items[id].s` 는 과목 번호가 아니라 **파일 슬롯**이다(`files[gender][slot]`). 현재 슬롯 0=`s0-female/male.m4a`(회계원리 앞 395문항), 슬롯 5=`s0b-female/male.m4a`(회계원리 뒤 295문항), 슬롯 1=`s1-female/male.m4a`(공동주택시설개론 앞 560문항), 슬롯 6=`s1b-female/male.m4a`(시설개론 가운데 531문항), 슬롯 7=`s1c-female/male.m4a`(시설개론 끝 11문항), 슬롯 2=`s2-female/male.m4a`(민법 앞 662문항), 슬롯 8=`s2b-female/male.m4a`(민법 676문항), 슬롯 9=`s2c-female/male.m4a`(민법 679문항), 슬롯 10=`s2d-female/male.m4a`(민법 끝 457문항), 슬롯 3=`s3-female/male.m4a`(관계법규 앞 405문항), 슬롯 11=`s3b-female/male.m4a`(관계법규 뒤 390문항), 슬롯 4=`s4-female/male.m4a`(공동주택관리실무 앞 451문항), 슬롯 12=`s4b-female/male.m4a`(실무 가운데 512문항), 슬롯 13=`s4c-female/male.m4a`(실무 끝 92문항). 2차(회계원리 690)·3차(공동주택관리실무 1,055)·4차(공동주택시설개론 1,102)·5차(민법 2,474문항 = 5차 최종 배치) 추가 2026-12-23 — 합본 6,923문항 전 문항 아나운서 음성(여성·남성) 완비. 청크0은 슬롯=과목번호(0..4), 추가 청크는 5부터 순서대로이며 `chunks` 필드에 슬롯↔과목 매핑을 적는다. 낭독 대본은 `gen_jutaekfull.py` 와 같고, 화면용 출처 인용("출처: … 공공누리 …")은 낭독에서 빼고 핵심 개념·변형 예시·현행 법령 기준만 읽는다.

낭독 대본: `문제. <지문>` → `정답은 오/엑스입니다. 핵심 근거. … 이웃 개념. … 기출 함정. …`
계산·단답(2026-12-22 추가): 계산 = `문제. <지문>. 주어진 값. …` → `정답은 …입니다. 공식. … 단계별 풀이. … 핵심 근거. …` · 단답 = `문제. <지문>` → `정답은 …입니다. 핵심 근거. …`

`jutaekfix548/` 메모(2026-12-23): 기존 `jutaek/`(1,536문항) 가운데 옆개념 e[1] 이 30자쯤에서 `…` 로 토막 난 채 합성돼 있던 **548문항**(회계원리 196 · 공동주택시설개론 54 · 민법 201 · 주택관리관계법규 61 · 공동주택관리실무 36)만의 복원 재합성본이다. `ox-audio_20261223d.js` 의 `owlExpandNeighbor` 와 같은 규칙으로 `…` 토막을 참조 문항 q 원문으로 되돌려(548/548, `…` 잔존 0) 같은 아나운서 톤(여성 `ko-KR-SunHiNeural` −5Hz · 남성 `ko-KR-HyunsuMultilingualNeural` −2Hz)으로 다시 읽었다. 대본은 기존 `jutaek` 과 같은 `gen_owl_audio.texts_for_item` 이고 e[1] 만 복원 원문이다(548문항 중 54문항은 토막이 문장 끝 구두점만 잘라 대본이 기존과 동일, 494문항은 대본이 길어짐 — e 대본 글자수 중앙값 +7자·최대 +76자). 파일은 `s0~s4-female.m4a` · `s0~s4-male.m4a` 10개(과목별 1파일, 슬롯=`s`=과목번호 0..4), `items[id] = {s, q, e, qm, em}` — 기존 `jutaekfull` 과 같은 형식이다. **기존 `jutaek/` 28파일과 `jutaekfull/` 6,116항목은 한 바이트도 건드리지 않았다.** 앱에서는 `jutaekfix548/index.json` 의 `items` 에 있는 id 548개만 `jutaek` 대신 이 스프라이트에서 고르면 된다(나머지 988문항은 계속 `jutaek/`).
