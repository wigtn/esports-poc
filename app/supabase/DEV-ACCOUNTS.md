# 개발용 시험 계정

| 이메일 | 역할 | user_id |
|---|---|---|
| player@ulsan.test | player | (만들 때 정해짐) |
| coach@ulsan.test | coach | (만들 때 정해짐) |
| admin@ulsan.test | admin | (만들 때 정해짐) |

- 비밀번호는 `.env.local`의 `DEV_TEST_PASSWORD`에만 있다(git에 안 올라감).
- 로그인 화면의 "선수/코치/관리자로 들어가기"는 `DEV_LOGIN=1`이고 운영 빌드가 아닐 때만 보인다.
- **12/8 전달 전에 지운다:** `delete from auth.users where email like '%@ulsan.test';` (profiles는 함께 지워지고, 메모·연습 목록 작성자는 "삭제된 사용자"가 된다)

- 만들기: `node --env-file=.env.local scripts/seed-dev-accounts.mjs`
- 프로젝트: `ezgvmbsuvaarturclaml` (도쿄 ap-northeast-1, 11/28 옮김). 이전 시드니 프로젝트 `wgsrrcdafcvnktrfitov`는 쓰지 않는다.
- 시험하며 생긴 것: `invitee@ulsan.test` 계정, 데이터 버전 0.4(샘플 복사)와 실패 기록 0.5. 전달 전에 함께 지운다.
