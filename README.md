# ULSAN 상대 분석 (esports-poc)

철권 8 게임단 ULSAN이 경기 전에 상대 선수를 살펴보는 태블릿용 웹앱입니다. 상대가 많이 쓰는 기술, 그 기술에 대한 대응(드라구노프 기준), 기술을 더 자주 쓰는 상황, 해당 장면 영상을 보여 줍니다.

- 운영 주소: https://ulsan-analysis.vercel.app (로그인 필요, 관리자가 초대)
- 화면 세 개
  - 상대 요약 `/`: 선수마다 많이 쓰는 기술 3개, 판정·빈도·대응·가드, 더 자주 쓰는 상황
  - 기술별 분석 `/players/[선수]`: 기술 순위, 영상과 장면 목록, 대응·프레임·사용 패턴·비교·코치 메모
  - 상황별 분석 `/situations/[선수]`: 기술 × 상황 표, 칸을 누르면 그 장면 재생
- 관리 `/admin/data`(분석 데이터 올리기), `/admin/users`(초대) — 관리자만

## 폴더

```
app/                Next.js 16 앱 (이 폴더가 Vercel 프로젝트의 Root Directory)
  src/app/          화면과 API 경로
  src/components/   화면 부품 (PlayerView, SituationsView, HomeSummary, ClipPlayer …)
  src/data/         데이터 형식(schema), 검사(validate), 화면 값 계산(selectors, frames)
  fixtures/sample/  샘플 분석 데이터 JSON 8개 (is_sample: true)
  supabase/         DB 마이그레이션, 개발용 시험 계정 안내
  scripts/          샘플 데이터 만들기, 시험 계정 만들기, 영상 후보 찾기
```

## 처음 시작하기

```bash
cd app
npm install
# app/.env.local 을 만든다 (아래 표, 값은 팀 관리자에게 받기 — git에 올리지 않는다)
npm run dev          # http://localhost:3000
```

| 환경 변수 | 용도 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 주소 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase 공개 키(브라우저용) |
| `SUPABASE_SECRET_KEY` | Supabase 서버 키(서버에서만, 초대·데이터 교체) |
| `DEV_LOGIN` | `1`이면 개발 서버에서 '선수/코치/관리자로 들어가기' 단추가 보인다(운영 빌드에서는 꺼짐) |
| `DEV_TEST_PASSWORD` | 개발용 시험 계정 비밀번호 |
| `YOUTUBE_API_KEY` | `scripts/find-videos.mjs`(영상 후보 찾기)에서만 |

Vercel에 연결돼 있으면 `vercel env pull app/.env.local`로 받아도 된다.

개발용 시험 계정(선수·코치·관리자)은 `app/supabase/DEV-ACCOUNTS.md` 참고. 개발 서버에서는 `/api/auth/dev-login?role=player&next=/`로 바로 들어갈 수 있다.

## 확인

```bash
cd app
npm test             # 단위 시험 (vitest)
npm run typecheck    # 타입 검사
npm run build        # 운영 빌드
```

## 배포

- Vercel 프로젝트 `ulsan-analysis`, Root Directory `app`
- `main`에 올라가면 운영 배포, 다른 가지는 미리보기 배포

## 작업 규칙

- 화면 글자는 한국어만. 둥근 카드·그라데이션·이모지·알약 배지 쓰지 않음, 모서리는 각지게(2px 이하)
- 색: 흰 바탕, 검은색은 맨 위 띠와 영상 칸에만, 강조는 주황(#ec661a) 하나 — 대응 띠·확반·고른 것
- 화면에 선수·기술·상황 이름을 직접 쓰지 않는다. 값은 모두 `src/data/selectors.ts`와 `frames.ts`에서 데이터로 만든다
- 가드 값·확반 문구는 `frames.ts` 한 곳에서 계산한다(대응 띠와 프레임 표가 다른 말을 하지 않게)
- 화면을 바꾸면 1024·1180·1366 가로와 820 세로에서, 선수·코치 계정으로 확인한다
