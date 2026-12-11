# 득근이

친구들과 하나의 운동방에서 운동 기록을 공유하고 이야기를 나누는 모바일 중심 웹앱입니다. 별도 앱 설치 없이 PC와 모바일 브라우저에서 사용할 수 있습니다.

- 서비스: https://deukgeuni.vercel.app
- 저장소: https://github.com/jaeeeee90/deukgeuni

## 서비스 소개

득근이는 개인 운동 기록을 친구들과 같은 운동방에 모으는 서비스입니다. 각자의 세트 기록, 운동방 채팅, 친구 관계와 운동 통계를 한곳에서 관리하며, 같은 운동을 계속 이어 가는 과정을 공유할 수 있습니다.

## 개발 배경

기존 운동 기록은 개인 앱 안에 머무르는 경우가 많습니다. 득근이는 친구들과 함께 운동한 기록과 대화를 하나의 운동방에 남기고, 개인 기록과 그룹 활동을 함께 돌아볼 수 있도록 만드는 데서 출발했습니다.

## 주요 기능

- 이메일 회원가입·로그인 및 세션 복원
- Supabase Anonymous Sign-ins를 이용한 닉네임 기반 체험 로그인
- 운동방 생성·수정·삭제 및 초대 링크 참여
- 친구 검색, 친구 요청·수락·취소·삭제 및 친구 목록 관리
- 친구를 운동방에 초대하고 참여 상태 확인
- 운동 종목과 날짜별 운동 기록 관리
- 세트별 무게·횟수·시간·거리 기록 및 수정·삭제
- 같은 운동방 회원 간 운동 기록 공유
- 운동방 실시간 채팅
- 개인 운동 통계와 그룹 운동 통계
- AI 운동 친구 김가상 참여와 가상 운동 활동 표시
- 채팅·세트 기록과 연계한 GPT 응답 및 AI 운동 리포트
- 화면별 새로고침 버튼과 모바일 Pull-to-Refresh
- 창 포커스·온라인 복귀·화면 복귀 시 데이터 새로고침
- 마지막 화면·선택한 운동방·채팅 상태 복원
- 운동방, 친구 요청, 채팅, AI 이벤트의 Realtime 동기화
- Pretendard 기반 모바일 UI

체험 로그인은 실제 Supabase Auth 익명 계정을 만듭니다. 로그아웃하거나 브라우저 데이터를 삭제하면 같은 익명 계정으로 다시 접근하기 어려울 수 있습니다. 익명 계정을 장기간 보존할지와 정리 정책은 Supabase Auth 운영 설정에서 별도로 결정해야 합니다.

## AI 운동 친구 김가상

김가상은 득근이 서비스 안에서 운동방에 참여하는 읽기 전용 가상 운동 친구입니다. Hermes는 이 서비스를 개발하는 데 사용한 외부 AI 에이전트이고, 김가상은 사용자가 운동방에서 만나는 서비스 기능이므로 서로 다른 개념입니다.

### 운동방 참여와 가상 기록

- 방장이 운동방에서 김가상 참여를 켜면 `room_ai_friends.enabled_since`에 참여 시점이 저장됩니다.
- 화면에는 김가상이 읽기 전용 멤버로 표시됩니다.
- 김가상의 세트는 실제 사용자의 세트에서 파생해 화면에 표시되는 가상 세트입니다.
- 가상 세트는 실제 사용자 `workout_sets`에 기록되지 않으며, 개인·그룹 통계의 원본 기록에도 포함하지 않습니다.
- AI가 생성한 메시지와 가상 세트의 처리 상태는 `room_ai_events`에 기록합니다.

### GPT 호출 구조

현재 실행 경로는 Google Gemini가 아니라 OpenAI Responses API입니다.

```text
브라우저
  → Supabase Auth 세션 확인
  → Supabase Edge Function: deukgeuni-ai
  → Supabase Auth / RPC / PostgreSQL 검증
  → OpenAI Responses API
  → 결과 검증
  → Supabase에 AI 메시지·이벤트·리포트 저장
  → 브라우저 Realtime 갱신
```

- Edge Function 파일: `supabase/functions/deukgeuni-ai/index.ts`
- GPT 모델 기본값: `gpt-4.1-mini`
- 호출 API: OpenAI `v1/responses`
- 채팅·세트 이벤트: 사용자가 보낸 메시지 또는 본인 세트의 ID만 요청으로 전달합니다.
- 개인·그룹 리포트: 세부 운동 행을 브라우저에서 직접 OpenAI로 보내지 않고, 서버 RPC가 권한 범위 안에서 집계한 사실을 Edge Function이 전달합니다.
- 모델 응답은 JSON Schema 형식으로 요청하고, 메시지 길이·운동 수치·리포트 항목을 서버에서 다시 검증합니다.
- 운동명과 채팅 내용은 데이터로 취급하며 모델 지시로 해석하지 않도록 프롬프트에서 구분합니다.
- 의료적 처방이나 자세 평가를 생성하지 않도록 요청합니다.

### 인증과 권한

- 브라우저는 유효한 Supabase Auth 세션이 없으면 Edge Function을 호출하지 않습니다.
- Edge Function은 전달받은 Bearer 토큰을 Supabase Auth에 확인한 뒤 사용자 ID를 얻습니다.
- 방 이벤트의 서버 RPC는 해당 사용자가 삭제되지 않은 운동방의 active member인지 확인합니다.
- 그룹 리포트는 해당 방의 active member 기록만 집계합니다.
- 일반 authenticated 사용자는 AI 메시지나 AI 이벤트를 직접 INSERT할 수 없습니다. AI 결과 기록은 service role을 사용하는 Edge Function의 RPC 경로에서만 작성합니다.
- RLS와 `SECURITY DEFINER` RPC가 최종 권한 경계이며, 클라이언트의 화면 차단은 보조 수단입니다.

### 오류·재시도·사용량 관리

- 로그인 세션이 만료되면 브라우저가 세션 갱신을 한 번 시도한 뒤 호출합니다.
- 네트워크 오류와 5xx 응답은 제한된 횟수로 재시도하고, 요청 시간 제한을 둡니다.
- AI 응답 실패 시 이벤트 lease를 해제하거나 만료시켜 재시도할 수 있습니다.
- 같은 이벤트의 중복 처리를 막기 위해 `kind`와 `source_id`를 사용합니다.
- 방 이벤트는 방 단위 분당 12회, 사용자 단위 분당 12회·일일 200회 제한을 둡니다.
- 개인·그룹 리포트는 사용자 단위 시간당 5회 시도 제한, 진행 중 요청 잠금과 fingerprint 기반 캐시를 사용합니다.
- 입력 본문 크기, 메시지 길이, 모델 출력 토큰 수를 제한합니다.
- OpenAI 오류는 인증 실패·모델 오류·한도 초과·시간 초과 등 안전한 코드로 변환해 사용자에게 보여 줍니다.

## 기술 스택

- React 19
- Vite 8
- JavaScript, CSS
- `@supabase/supabase-js`
- Supabase Auth, PostgreSQL, Realtime, Edge Functions
- OpenAI Responses API
- Vercel
- Git, GitHub
- Hermes AI 에이전트

## 시스템 아키텍처

```text
사용자 브라우저
  ├─ Vercel 정적 웹앱
  ├─ Supabase Auth
  ├─ Supabase REST / RPC / Realtime
  └─ Supabase Edge Function: deukgeuni-ai
          ├─ Supabase Auth 사용자 검증
          ├─ service_role RPC
          └─ OpenAI Responses API
```

브라우저는 `VITE_*` 설정으로 Supabase에 직접 연결합니다. Vercel이 일반 데이터 요청을 모두 중계하는 구조는 아닙니다. OpenAI API 키와 Supabase 관리자 키는 Edge Function의 서버 환경변수에서만 사용합니다.

## AI 에이전트를 활용한 개발 방식

Hermes는 요구사항 정리, 코드 작성, 테스트·Lint·Build 실행, 오류 분석, 배포 점검을 지원하는 개발 에이전트로 사용했습니다. 서비스 안의 김가상과 Hermes를 같은 기능으로 소개하지 않습니다.

기능 단위로 다음 과정을 반복했습니다.

```text
요구사항 정리
  → 구현 범위 결정
  → 코드·SQL 작성
  → 테스트·Lint·Build
  → 실제 브라우저·권한·배포 검증
  → 문제 수정과 재검증
```

최종 판단은 개발자가 실제 브라우저와 운영 환경에서 확인한 결과를 기준으로 합니다.

## 로컬 설치 및 실행

### 준비물

- Node.js 22.x 또는 24.x 이상
- npm
- Git
- 개발자가 직접 만든 Supabase 프로젝트
- AI 기능을 사용할 경우 본인의 OpenAI API 프로젝트와 API 키

OpenAI API 사용에는 ChatGPT 개인 구독이나 Codex 로그인 정보가 필요하지 않습니다. OpenAI API Platform에서 별도의 API 프로젝트와 API 키를 준비해야 합니다.

### 설치

```bash
git clone https://github.com/jaeeeee90/deukgeuni.git
cd deukgeuni
npm ci
cp .env.example .env.local
npm run dev
```

Windows PowerShell에서는 환경변수 파일 복사에 다음을 사용할 수 있습니다.

```powershell
Copy-Item .env.example .env.local
```

기본 개발 주소는 `http://localhost:5173`입니다.

## 환경변수

### 프론트엔드 공개 설정

`.env.local`과 Vercel의 Preview·Production 환경에 다음 두 이름을 설정합니다.

```dotenv
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

- `VITE_SUPABASE_URL`: 본인 Supabase 프로젝트 URL
- `VITE_SUPABASE_PUBLISHABLE_KEY`: 브라우저에서 사용 가능한 Publishable key
- `VITE_` 값은 빌드 결과에 포함될 수 있으므로 비밀값을 넣지 않습니다.
- `service_role`, Secret key, DB 비밀번호, OpenAI 키를 `VITE_` 변수에 넣지 않습니다.

`.env.example`에는 이름과 가상의 예시값만 관리합니다. 실제 `.env.local`은 커밋하지 않습니다.

### Edge Function 서버 전용 설정

`supabase/functions/deukgeuni-ai/index.ts`가 사용하는 서버 환경변수입니다.

- `OPENAI_API_KEY`: OpenAI API 키
- `OPENAI_MODEL`: 선택 설정. 없으면 `gpt-4.1-mini` 사용
- `AI_ENABLED`: 선택 설정. `false`이면 AI 요청을 비활성화
- `SUPABASE_URL`: Supabase가 Edge Function에 제공하는 프로젝트 URL
- `SUPABASE_ANON_KEY` 또는 `SUPABASE_PUBLISHABLE_KEY`: 사용자 JWT 확인용 공개 키
- `SUPABASE_SERVICE_ROLE_KEY`: RPC와 AI 결과 기록에 사용하는 관리자 키

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`는 Supabase Edge Functions의 기본 프로젝트 환경변수로 제공됩니다. `OPENAI_API_KEY`는 Supabase Dashboard의 Edge Functions Secrets에 본인의 키로 등록합니다.

```bash
npx supabase secrets set OPENAI_API_KEY=your-openai-api-key --project-ref your-project-ref
```

실제 키는 셸 기록, README, 로그, GitHub에 남기지 않습니다. 키를 ChatGPT·Codex·Vercel 공개 프론트 설정과 공유하지 않습니다.

## Supabase 설정

운영 프로젝트가 아닌 새 Supabase 프로젝트에서 처음 구성하는 절차입니다.

### 1. 프로젝트 연결과 migration

```bash
npx supabase login
npx supabase link --project-ref your-project-ref
npx supabase db push
```

현재 저장소 migration은 `001`부터 `014`까지이며, 파일명 순서대로 새 개발용 데이터베이스에 적용합니다. 테이블뿐 아니라 Auth 프로필 트리거, RLS 정책, RPC, 채팅·AI 테이블과 함수가 포함됩니다.

기존 운영 데이터베이스에 001부터 다시 실행하거나 초기화하지 마세요. 이미 적용된 프로젝트는 `npx supabase migration list --remote`로 이력을 확인하고, 백업·migration 상태를 검토한 뒤 필요한 신규 migration만 적용합니다.

### 2. Auth 설정

Supabase Dashboard에서 다음을 설정합니다.

- Email provider와 이메일 확인 정책
- 로컬 개발 주소 및 배포 주소의 Site URL·Redirect URL
- 체험 로그인을 사용할 경우 Anonymous Sign-ins

익명 인증은 `signInAnonymously({ options: { data: { display_name } } })`를 사용하고, 기존 `auth.users` 프로필 생성 경로를 재사용합니다.

### 3. Realtime publication

운영 프로젝트에서 다음 9개 테이블의 Realtime publication 등록을 확인했습니다.

- `rooms`
- `room_members`
- `workout_entries`
- `workout_sets`
- `workout_attendance`
- `friendships`
- `room_messages`
- `room_ai_friends`
- `room_ai_events`

현재 저장소 migration에는 `room_messages`, `room_ai_friends`, `room_ai_events`, `rooms`의 publication 등록 SQL이 명시되어 있습니다. 운영에서 확인된 9개 전체 publication 설정이 migration 파일 하나로 완전히 재현되는 상태는 아니므로, 새 프로젝트에서는 Supabase Dashboard의 Database → Publications에서 위 9개를 확인하고 누락된 테이블을 추가해야 합니다. 이 수동 설정은 기존 migration 파일을 수정하지 않고 별도로 관리합니다.

Realtime이 데이터 권한을 대신하지는 않습니다. 테이블 RLS와 구독 범위를 함께 설정해야 합니다.

## OpenAI API와 Edge Function 배포

Supabase CLI가 설치된 환경에서 본인 프로젝트를 연결한 뒤 실행합니다.

```bash
npx supabase link --project-ref your-project-ref
npx supabase secrets set OPENAI_API_KEY=your-openai-api-key --project-ref your-project-ref
npx supabase functions deploy deukgeuni-ai --project-ref your-project-ref
```

배포 후 프론트엔드는 `supabase.functions.invoke('deukgeuni-ai', { body })`로 호출합니다. 브라우저에서 OpenAI API를 직접 호출하지 않으므로 OpenAI 키를 프론트 번들에 넣지 않습니다.

## Vercel 배포

로컬 실행에는 Vercel 계정이 필요하지 않습니다. 운영 배포를 직접 구성할 때만 본인의 Vercel 계정과 프로젝트를 사용합니다.

1. GitHub 저장소를 본인 Vercel 프로젝트에 연결합니다.
2. Framework Preset은 Vite를 사용합니다.
3. Build Command는 `npm run build`입니다.
4. Output Directory는 `dist`입니다.
5. Production·Preview 환경에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`를 등록합니다.
6. Edge Function 비밀키는 Vercel 공개 환경변수가 아니라 Supabase Edge Function Secrets에 등록합니다.
7. 배포 후 정식 주소에서 설정 화면, 인증, 운동방과 통계 화면을 확인합니다.

Vercel 토큰이나 운영자의 Vercel 프로젝트 권한을 저장소에 제공하지 않습니다.

## 프로젝트 구조

```text
public/                         아이콘·웹폰트 등 정적 자산
src/
  components/                   공통 UI
  features/auth/                이메일·익명 인증
  features/rooms/               운동방과 Realtime 읽기 동기화
  features/workouts/            운동 종목·세트·참여 상태
  features/friends/             친구·운동방 초대
  features/invitations/         초대 링크 처리
  features/chat/                운동방 채팅
  features/statistics/          개인·그룹 통계와 AI 리포트
  features/ai/                  김가상·AI 요청·가상 세트
  hooks/                        세션 상태·새로고침·스크롤 복원
  lib/                          Supabase 클라이언트
  pages/                        홈·친구·통계·설정 화면
supabase/
  migrations/                   001~014 데이터베이스 구조·RLS·RPC
  functions/deukgeuni-ai/       OpenAI 연동 Edge Function과 테스트
  tests/                        데이터베이스 테스트
  verification/                 SQL 검증 자료
docs/                           개발 설계 문서
.env.example                    공개 가능한 프론트 환경변수 형식
```

## 테스트 및 빌드

```bash
npm ci
npm run lint
npm run build
```

AI Edge Function 순수 로직 테스트와 Supabase 관련 Node 테스트 파일은 `supabase/functions/`와 `supabase/tests/`에 있습니다. 실제 사용자 간 권한·Realtime 검증은 별도의 테스트 계정과 개발용 데이터베이스에서 수행해야 하며, 단순 Lint·Build 통과만으로 운영 RLS 검증을 의미하지 않습니다.

## 보안 및 데이터 보호

- 공개 저장소에는 비밀번호, OpenAI API 키, Supabase service_role·Secret key, DB 비밀번호, OAuth 토큰을 커밋하지 않습니다.
- Supabase Publishable key와 프로젝트 URL은 브라우저용 설정이지만, RLS가 올바르게 설정된 경우에만 공개 환경에서 사용합니다.
- 사용자 운동 기록과 친구 관계의 접근 제어는 Supabase RLS와 RPC에서 수행합니다.
- AI RPC와 AI 결과 INSERT는 일반 클라이언트에 열지 않고 Edge Function의 service role 경로로 제한합니다.
- GPT 요청에는 서버가 권한 범위 안에서 집계한 운동 사실만 전달하며, 모델이 개인정보나 입력 데이터의 지시를 되풀이하지 않도록 제한합니다.
- 공개 저장소에는 운영 사용자 데이터, DB 덤프, 실제 환경변수 파일, 개인정보가 포함된 이미지를 포함하지 않습니다.
- 테스트 fixture와 예시 이름이 실제 인물·계정과 연결되지 않도록 확인합니다.
- 저장소 공개와 오픈소스 라이선스 부여는 별개입니다. 현재 별도 `LICENSE` 파일은 없습니다.

## 라이선스

현재 저장소에 별도 `LICENSE` 파일은 없습니다. 저장소가 공개되어 있다는 사실만으로 소스의 재배포·수정·상업적 이용에 대한 포괄적인 허락이 부여되지는 않습니다. 외부 라이브러리·웹폰트·이미지 자산은 각각의 라이선스를 확인해야 합니다.
