# ULSAN 상대 분석 앱

처음이면 저장소 맨 위 `README.md`부터 읽는다. 기획서(PRD)·화면 명세·데이터 전달 형식 문서는 공개 저장소에 두지 않고 팀 내부에서 관리한다.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 형식·참조 검사 단위 시험
node scripts/make-sample.mjs   # 샘플 데이터 8개 다시 만들기
```

- `src/data/schema.ts`: JSON 8개 형식(형식 버전 1). 업로드 검사와 화면 읽기가 같이 씀
- `src/data/validate.ts`: 형식 검사, 파일 간 참조 검사 9가지, 경고(읽지 않은 필드·채움 비율)
- `src/data/selectors.ts`: 화면 값은 전부 여기서 데이터로 만든다. 화면 코드에 선수·기술·상황 이름을 쓰지 않는다
- `fixtures/sample/`: 샘플 데이터(`is_sample: true`). Phase 3 전까지 `/api/data/active`가 이것을 준다

## 영상 후보 찾기

```bash
YOUTUBE_API_KEY=... node scripts/find-videos.mjs [분석 데이터의 players.json]
```

유튜브 공식 API로 분석 대상 선수의 대회 영상 후보를 찾아 `out/video-candidates.csv`로 만든다. 영상 파일은 내려받지 않는다. 앱 안 재생 가능 여부가 같이 나오므로, 막힌 영상은 분석 쪽에 넘기기 전에 거른다.

## 리플레이 기록을 분석 데이터로 바꾸기

엔지니어가 보낸 리플레이 추출 엑셀(경기 1개 = 파일 1개)을 앱 데이터 JSON 8개로 바꾼다. 실제 선수 데이터라 출력 폴더는 저장소 밖에 두고, 관리자 화면(데이터 올리기)으로 올린다.

```bash
python3 scripts/replay_to_app.py --replays <리플레이 폴더> --out <출력 폴더> --frames <주축기술_1차후보.xlsx> --version 0.2-replay
REAL_DATA_DIR=<출력 폴더> npx vitest run src/data/selectors.test.ts   # 형식·참조 검사
```

- 다시 변환해 올릴 때는 `--version`에 새 값을 준다(예: `0.1-replay` 다음은 `0.2-replay`). 같은 버전은 업로드에서 거부된다.
- 변환 요약(코드 커밋, 실제로 읽은 입력 파일의 해시, 설정, 결과 수, 출력 해시)은 `<출력 폴더>.summary.json`에 남는다. 업로드 폴더에는 넣지 않는다.
- 요약 경로가 입력·출력 파일과 겹치거나 출력 폴더가 리플레이 폴더와 같으면 아무것도 쓰지 않고 멈춘다. 이미 있는 요약은 `--overwrite-summary`를 줄 때만 덮어쓴다.
- 스크립트 시험: `python3 scripts/test_replay_to_app.py` (가짜 엑셀로 돈다)
- openpyxl이 필요하다. 지금은 로하이(브라이언) 한 명만 분석하고, 다른 선수는 `data_note`(예: "리플레이 9경기 · 데이터 부족")만 넣는다.
- `meta.notice`에 "엔지니어 확인 전" 안내가 들어가 홈·선수·상황별 화면 상단에 보인다.
- 벽은 리플레이에 위치 정보가 없어 제공하지 않고, 상대 행동은 추정 정의라 이번에는 뺀다. 계산 기준은 스크립트 첫 주석에 있다.
