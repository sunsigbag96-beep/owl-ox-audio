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

낭독 대본: `문제. <지문>` → `정답은 오/엑스입니다. 핵심 근거. … 이웃 개념. … 기출 함정. …`
계산·단답(2026-12-22 추가): 계산 = `문제. <지문>. 주어진 값. …` → `정답은 …입니다. 공식. … 단계별 풀이. … 핵심 근거. …` · 단답 = `문제. <지문>` → `정답은 …입니다. 핵심 근거. …`
