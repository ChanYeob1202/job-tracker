# IDEAS

날것의 아이디어 백로그. 여기서 골라서 `job-tracker-web/CLAUDE.md`의 `## next move`로 승격 → 구현.

형식: 한 줄로 적고, 필요하면 아래에 메모. 상태 태그 — `[raw]` 미검토 / `[deferred]` 나중에 / `[next]` 곧 착수.

---

## Features

- `[raw]` **Badge / ranking으로 지원 독려** — 계속 지원하도록 동기부여하는 게이미피케이션.
  - 방향 후보: streak(연속 지원일), 주간 지원 수 목표, 마일스톤 뱃지(첫 지원/10개/첫 인터뷰/첫 오퍼), response rate 기반 등급.
  - 데이터는 대부분 이미 있음(`applied_at`, `status`). Statsbar와 연결 가능.
  - 구직은 길고 지치는 과정이라 "동기 유지"가 핵심 문제 → 앱 차별점이 될 수 있음.

- `[next]` **Favorite 버튼** — job row에 별 토글. **DB는 이미 준비 완료** — `"Jobs".is_favorite BOOLEAN NOT NULL DEFAULT false` 적용됨(2026-07-16, 기존 43행 전부 false). 남은 건 API + FE.
  - 남은 작업: ① `jobs.ts`의 `UPDATABLE_FIELDS`에 `is_favorite` 추가 (없으면 PATCH가 필드를 버리고 `400 No valid fields`) ② `types/job.ts`에 `is_favorite: boolean` ③ JobTable에 별 렌더 (JobTable은 자체 하드코딩 COLUMNS라 컬럼이 저절로 안 뜸).
  - 주의: PATCH 핸들러엔 POST와 달리 `fields[k] !== ""` 필터가 없음 → FE에서 문자열 `"true"` 말고 실제 boolean 보낼 것.
  - 결정 포인트: **optimistic vs pessimistic UI** — 별을 먼저 칠하고 실패 시 롤백(즉각적, 롤백 코드 필요) vs 서버 응답 후 칠하기(단순, 느리게 느껴짐). 유저가 직접 구현 예정, Claude는 리뷰.

- `[deferred]` **Adzuna job search 연동** — 2026-09-02 보류 확정. 트래커 코어(지원 관리)와 논리 어긋남 + 인터뷰 가치 얕음. 사이드바에서 "Job Search"·"Saved Jobs" 메뉴 제거함(Dashboard + Settings만 남김). 발견 문제는 리스팅 import가 아니라 원클릭 캡처가 올바른 해법 → 백로그. 외부 job aggregator API로 여러 사이트 잡을 앱 안에서 검색 → 저장.
  - 타겟 = **미국/해외(영어권) 잡**. Adzuna는 한국 미지원(국가코드 `kr` 없음)이라 한국 잡용 아님. US/UK/CA 등은 커버리지·품질 충분(71k+ 회사, 월 ~178k 신규).
  - 구조: 프론트 검색창 → `GET /search` (Express 프록시) → `services/adzuna.ts`가 Adzuna 호출 + 응답을 Jobs 스키마로 매핑 → 결과 표시 → "저장" 시 기존 Jobs insert(`source="adzuna"`).
  - 키는 백엔드 전용(`ADZUNA_APP_ID`/`ADZUNA_APP_KEY`, `NEXT_PUBLIC_*` 금지). 매핑: `company.display_name→company`, `title→role`, `redirect_url→website`, `location.display_name→location`, `salary_min→salary`, `created→applied_at`.
  - 확장: 저장 키워드로 cron 자동 수집 → 새 매칭 잡 이메일 알림. LinkedIn 공식 API는 job search/notification 불가(파트너 전용)라 대안으로 채택.

- `[next]` **Follow-up 큐 — 남은 작업** — 큐 UI·Open job 메뉴는 완료. 아래가 남은 것.
  - ① **Mark as followed up** (핵심) — `last_followed_up_at = now` → 14일 타이머 리셋, 큐에서 빠짐. "Follow Up" 버튼(이메일 열기)과 분리: LinkedIn/전화로 팔로업해도 체크 가능해야 함.
    - **결정: optimistic update** (2026-10-06) — `last_followed_up_at`은 high-risk 데이터가 아님(틀려도 다시 누르면 됨, 되돌릴 수 없는 손실 X) → 즉각 반응 우선.
      - 흐름: `setRows`로 해당 row의 `last_followed_up_at`을 먼저 now로 교체 → 큐가 `rows`에서 파생되므로 카드 자동 이탈 → API 실패 시 이전 값으로 롤백 + 에러 표시.
      - 대비: Delete는 되돌릴 수 없는 작업이라 같은 기준으로 판단하면 pessimistic(confirm + 서버 응답 후 제거)이 맞음.
      - 유저가 직접 구현, Claude는 리뷰.
  - ② **Delete + confirm** — 바로 삭제 X, 반드시 confirm 단계 거침.
    - `JobForm`에 Delete 버튼 추가 → Table/Follow-up 어디서 연 폼이든 동일하게 적용.
    - 카드 메뉴의 Delete는 UI만 있고 핸들러 미연결 → 같은 confirm 흐름으로 연결.
    - 결정 포인트: `window.confirm` vs 커스텀 모달.
  - ③ `[raw]` **연락처(contact) 컬럼** (2026-10-04) — Follow Up 버튼으로 이메일 쓸 때 받는 사람 정보가 없음 → `"Jobs"`에 연락처 저장.
    - 후보 필드: `contact_name`, `contact_email` (+ 필요시 `contact_linkedin`). nullable 마이그레이션.
    - 연결: `UPDATABLE_FIELDS`/POST 허용 필드, `types/job.ts`, `JobForm` 입력. Follow Up 버튼은 `contact_email` 있으면 `mailto:` 프리필, 없으면 "연락처 추가" 유도.
    - 결정 포인트: 컬럼 vs 별도 `contacts` 테이블(job당 여러 명, 리크루터 재사용) — MVP는 컬럼, 다대다 필요해지면 테이블.
  - ④ `[raw]` **오래된 overdue 정리 프롬프트** (2026-10-06) — overdue가 오래된 카드(예: 30일+)는 빨간 경고를 계속 띄우는 대신 행동 유도: "Mark as followed up / Stop tracking" 버튼. (overdue 문구 자체는 이미 "Still waiting? · N days ago")
    - 이유: 몇 달 지난 overdue가 쌓이면 큐가 경고판이 되고 무시됨(alarm fatigue). 구직자 불안 자극 X.
    - 구현: `followUpInfo`의 overdue 분기에서 임계값 넘으면 별도 상태(`"stale"` 등) 추가. Stop tracking(스키마 필요)과 묶어서 진행.
  - ⑤ `[raw]` **Follow-up 큐 섹션 숨기기 버튼** (2026-10-06) — 대시보드의 Follow-up 카드 영역 자체를 접기/숨기기. 팔로업 기능을 안 쓰거나 잠깐 치워두고 싶은 유저용.
    - 개별 job의 Stop tracking(`follow_up_disabled`)과는 별개: 이건 job 데이터는 그대로 두고 **섹션 표시 여부만** 바꾸는 UI 설정.
    - 저장 위치: MVP는 `localStorage`(기기별) → 계정 단위로 유지하려면 `users`/`user_settings` 컬럼 (아래 "알림 시점 커스터마이즈"와 같은 settings 저장소 공유).
    - UX: 완전 숨김 vs 접기(헤더+개수 배지만 남김) — 접기가 overdue 존재를 잊지 않게 해줘서 더 안전.
  - 나중(스키마 필요): Snooze(`snoozed_until`; `last_followed_up_at`을 미래로 넣는 꼼수는 필드 의미 오염), Stop tracking(`follow_up_disabled`), 팔로업 히스토리(별도 테이블).

- `[raw]` **Job type(Full-time / Part-time) + 급여 단위(Hourly / Salary)** (2026-10-24) — JobForm에 고용 형태 선택 + 급여가 시급인지 연봉인지 구분.
  - 현재: `salary`는 자유 텍스트 `string` 하나(`types/job.ts`, `JobForm`, `JobTable` 인라인 편집) → "$25"가 시급인지 연봉인지 알 수 없음, 정렬/비교 불가.
  - 후보 스키마: `job_type` (`full_time` | `part_time` [+ `contract`/`internship`?]), `pay_type` (`hourly` | `yearly`), `pay_amount NUMERIC` — 전부 nullable 마이그레이션.
  - 연결: POST 허용 필드 + `UPDATABLE_FIELDS`, `types/job.ts`, `JobForm` 입력(segmented toggle/select), `JobTable` 표시(예: `$25/hr`, `$80k/yr`, job type 배지).
  - 결정 포인트: ① 기존 `salary` 문자열 유지 vs 숫자 컬럼으로 이전(기존 데이터 마이그레이션 방법) ② 값 제한을 Postgres `CHECK`/enum vs 앱 레벨 검증(Zod 도입 계기 가능) ③ part-time 선택 시 hourly를 기본값으로 연동할지 ④ 범위(min/max) 지원 여부.

- `[raw]` **Interview 리마인더 (interview date + 대시보드 섹션)** (2026-10-25) — status가 `interview`면 면접 날짜를 저장하고 대시보드에서 리마인드.
  - 문제: 현재 interview job도 Follow-up 큐의 14일 타이머(`followUp.ts`, `FollowUp.tsx`의 eligible 필터는 rejected/offer만 제외)를 그대로 탐 → 면접 3일 남았는데 "Still waiting? · no update in 15 days" 같은 엉뚱한 문구 가능.
  - 흐름 후보: ① `JobForm`에서 status=interview일 때만 날짜/시간 입력 노출 ② 대시보드에 **Upcoming interviews** 섹션(Follow-up 위, 가까운 순, "Tomorrow · 2:00 PM"/"in 3 days") ③ 미래 interview 날짜가 있으면 Follow-up 큐에서 제외 → 날짜 지나면 "How did it go? / thank-you 보내기"로 큐 복귀 ④ interview인데 날짜 없으면 "Add interview date" 유도.
  - 구현 메모: 큐처럼 `rows`에서 파생(derived state) — 새 state/엔드포인트 불필요, 기존 GET/POST/PATCH(`UPDATABLE_FIELDS`)에 필드만 추가. 시간이 중요하므로 `DATE` 말고 `TIMESTAMPTZ`(UTC 저장, 브라우저에서 로컬 변환).
  - 결정 포인트(미정): **`interview_at` 단일 컬럼**(MVP, 잡당 면접 1개) vs **별도 `interviews` 테이블**(`job_id`, `round`, `scheduled_at`, `notes` — phone/technical/onsite 다회차 + 준비 메모). 위 contact 컬럼 vs 테이블과 같은 트레이드오프.
  - 확장: 면접 전날 이메일/브라우저 알림(cron), 캘린더(.ics) 내보내기.

- `[raw]` **Follow-up 알림 시점 커스터마이즈** (2026-10-05) — 마감 며칠 전부터 큐에 띄울지 유저가 직접 설정.
  - 현재: `followUp.ts`의 `FOLLOW_UP_NOTICE_DAYS = 5` 고정(due 5일 전부터 큐에 노출). 큐 필터와 안내 문구가 이 상수를 같이 씀.
  - 저장 위치: `users`에 컬럼(`follow_up_notice_days INT DEFAULT 5`) vs 별도 `user_settings` 테이블. UI는 Settings 페이지.
  - 확장 후보: 팔로업 주기(현재 14일, `followUp.ts`)도 같이 설정 가능하게.


## Account / Settings

- `[deferred]` **Delete account** — 유저가 본인 계정 삭제 (개인정보 삭제권 스토리 + 회원관리 CRUD 어필용). 배포/UX 다음 단계.
  - 결정 포인트(코드보다 이게 면접 핵심): **hard vs soft delete**(`users` DELETE vs `deleted_at` 마킹), **cascade**(user 삭제 시 그 사람의 `"Jobs"` 처리 — FK `ON DELETE CASCADE` vs 앱 레벨 트랜잭션), destructive action이라 **비밀번호 재확인** 권장.
  - 선행 확인: 현재 `"Jobs"` ↔ `users` FK 관계가 있는지부터 봐야 cascade 전략 확정 가능.
  - 학습 분담: core logic(cascade delete + 트랜잭션)은 유저가 직접 작성, Claude는 접근법 설명 + 리뷰.

## AI

- `[raw]` **URL → job form 자동 채우기** — 유저가 채용공고 URL만 붙여넣으면 AI가 페이지를 읽어 company/role/title/location/source 등 폼을 알아서 fill out.
  - 흐름 후보: URL 입력 → 백엔드가 페이지 fetch → LLM으로 구조화 추출(JSON) → 폼 프리필 → 유저가 확인/수정 후 저장.
  - 고려: 일부 사이트 로그인/JS 렌더링 필요(LinkedIn 등) → fetch 실패 케이스 처리. 추출 스키마는 Jobs 필드에 맞춤.

## UX

- `[decided]` **단일 Dashboard IA** (2026-09-02) — stats/list를 별도 페이지로 나누지 않음. Dashboard 한 페이지에 위계로: `Statsbar → Follow-up 큐 → ActionBar+JobTable`. 이유: 같은 데이터·맥락, 스탯카드→리스트 필터 인터랙션이 co-location 필요, 얇은 페이지 2개보다 응집된 1개. 두 번째 페이지는 "같은 리스트의 다른 뷰"(Kanban) 생길 때만 정당.

- `[raw]` **rejected job은 recent 파란 점 숨기기** (2026-10-09) — Applied 날짜 옆 파란 점(7일 이내 = recent)이 `status === "rejected"`인 row에도 뜸 → 끝난 지원인데 "새로운/진행 중" 신호를 줘서 헷갈림.
  - 위치: `JobTable.tsx`의 `AppliedDate` — 현재 `recent = daysSince(iso) <= 7`만 봄. status를 같이 받아서 rejected면 점(+진한 텍스트색) 끄기.
  - 결정 포인트: rejected만 끌지 vs "종료 상태"(rejected/withdrawn 등) 전체를 끌지 → 종료 상태 목록을 상수로 두면 Follow-up 큐 필터와 재사용 가능.

- `[deferred]` **Signup email-blur check** — 회원가입 시 email 입력 blur에서 async "이미 사용 중" 체크. `GET /auth/check-email` 필요. (post-MVP)

## Landing / Marketing

- `[deferred]` **Landing Feature 섹션 재작업** — 히어로는 정리 완료. Feature 섹션을 차별점(Statsbar/response rate) 중심으로 재구성. 기능 추가된 후로 미룸.
