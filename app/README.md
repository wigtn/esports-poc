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
