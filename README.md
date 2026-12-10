# 득근이

친구들과 하나의 운동방에서 운동을 기록하고 이야기를 나누는 모바일 중심 웹앱입니다. 별도 앱 설치 없이 PC와 모바일 브라우저에서 이용할 수 있습니다.

- 서비스: https://deukgeuni.vercel.app
- 저장소: https://github.com/jaeeeee90/deukgeuni

## 개발 배경

함께 운동하는 친구들과 각자의 운동 기록도 한곳에 남길 수 없을까 하는 생각에서 시작했습니다. 개인 기록을 남기는 데 그치지 않고, 같은 운동방에서 운동 과정과 기록을 함께 쌓는 것을 목표로 합니다.

## 주요 기능

- 이메일 회원가입·로그인과 닉네임 기반 체험 로그인
- 운동방 생성·관리, 초대 링크 및 친구 초대를 통한 참여
- 운동 종목 선택과 세트별 무게·횟수·시간·거리 기록
- 운동방 회원과 운동 기록 공유, 운동방 채팅
- 친구 검색·요청·수락과 친구 목록 관리
- 개인 및 그룹 운동 통계
- 가상 운동 친구 김가상 참여와 파생 운동 기록 표시

김가상은 실제 회원의 운동 기록을 바탕으로 표시되는 가상 운동 친구입니다. 서비스를 개발할 때 사용한 AI 에이전트 Hermes와는 별개이며, 현재 서비스의 Gemini 연동 또는 LLM 기반 대화 기능을 뜻하지 않습니다.

체험 로그인은 Supabase의 익명 인증을 사용합니다. 익명 계정도 서버에 생성되며, 로그아웃하거나 브라우저 데이터를 삭제하면 같은 계정으로 다시 접근하기 어려울 수 있습니다.

## 기술 구성

- 프론트엔드: React 19, Vite 8, JavaScript, CSS
- 백엔드 서비스: Supabase Auth, PostgreSQL, Realtime
- 배포: Vercel
- 소스 및 버전 관리: Git, GitHub
- 개발 지원: Hermes AI 에이전트

## 시스템 아키텍처

```text
개발: 기획·검토 ↔ Hermes → 소스코드 → GitHub → Vercel

사용자 브라우저 ── 웹앱 제공 ── Vercel
사용자 브라우저 ↔ Supabase Auth / PostgreSQL / Realtime
```

브라우저의 웹앱이 Supabase와 직접 인증·데이터·실시간 이벤트를 주고받습니다. 데이터 접근 권한은 데이터베이스의 RLS(Row Level Security, 행 단위 접근 제어)와 SQL 함수에서 관리합니다. Vercel이 모든 데이터 요청을 중계하는 구조는 아닙니다.

## AI 에이전트와의 개발 방식

발표자가 서비스 방향과 필요한 기능을 결정하고, Hermes와 요구사항·기술 대안을 논의했습니다. Hermes는 코드 작성, 테스트, 오류 수정과 배포 작업을 지원하고, 개발자는 직접 사용하며 결과를 확인했습니다.

전체 세부 기능을 처음부터 확정하기보다 기능 단위로 다음 과정을 반복했습니다.

```text
기능 논의 → 구현 내용을 담은 프롬프트 작성 → 구현 및 테스트 → 직접 작동 검증
                          ↑                            │
                          └──── 문제 수정·재검증 ─────┘
기능 완성 → 다음 기능 선정
```

이 개발 과정의 AI 활용과 앱 안의 김가상 기능은 구분합니다.

## 로컬 설치 및 실행

### 1. 준비

- Node.js 22.13 이상인 22.x 또는 Node.js 24 이상과 npm
- 본인 소유의 별도 Supabase 프로젝트
- Git

Node.js 버전 조건은 현재 Supabase SDK·Vite·ESLint의 요구사항을 함께 고려한 기준입니다.

```bash
git clone https://github.com/jaeeeee90/deukgeuni.git
cd deukgeuni
npm ci
cp .env.example .env.local
```

Windows PowerShell에서는 마지막 명령 대신 다음을 사용합니다.

```powershell
Copy-Item .env.example .env.local
```

### 2. 환경변수 설정

`.env.local`에 자신의 Supabase 프로젝트 설정을 입력합니다. 아래 값은 형식 안내용이며 실제 접속 정보가 아닙니다.

```dotenv
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

- URL은 Supabase 프로젝트 주소, 키는 브라우저용 Publishable key입니다.
- `VITE_` 변수는 프론트엔드에 포함됩니다. `service_role`, Secret key, 개인 토큰을 넣으면 안 됩니다.
- `.env`와 `.env.*`는 `.gitignore`에서 제외하며, `.env.example`만 예외로 Git에서 관리합니다. 커밋 전 실제 환경변수 파일이 포함되지 않았는지 확인합니다.
- 변수 변경 후 개발 서버를 다시 시작합니다.

### 3. Supabase 준비

운영 서비스가 아닌 새 개발용 Supabase 프로젝트에서 준비합니다.

1. SQL Editor에서 `supabase/migrations/`의 001~012 SQL 파일을 파일명 번호순으로 적용합니다. 실제 이름은 중간 번호를 포함한 저장소 파일 목록을 기준으로 합니다.
2. 이메일 인증을 사용하도록 설정합니다. 이메일 확인을 켠 경우 확인 메일 처리와 로컬 개발 주소의 인증 리디렉션 설정도 필요합니다.
3. 체험 로그인을 사용하려면 Anonymous Sign-ins를 활성화합니다.
4. Realtime publication에 필요한 테이블이 포함되는지 확인합니다. 채팅·가상 친구·운동방에 대한 publication 설정은 해당 migration에 들어 있습니다.

migration에는 테이블뿐 아니라 프로필 생성 트리거, RLS 정책과 RPC(SQL 함수)도 포함됩니다. 테이블만 수동으로 만들면 기능이 정상 동작하지 않을 수 있습니다. 기존 데이터베이스에 001부터 재실행하거나 초기화하지 마세요.

저장소에는 운영 사용자 데이터나 데이터베이스 덤프를 제공하지 않습니다. 새 개발 환경에서는 본인의 테스트 계정과 기록을 사용합니다.

`supabase/functions/deukgeuni-ai/`에는 과거 Gemini 연동 코드가 남아 있지만 현재 프론트엔드의 필수 실행 경로가 아닙니다. 이 코드를 현재 제공 기능으로 소개하지 않으며, 기본 설치에 Gemini API 키 설정이나 해당 Edge Function 배포는 필요하지 않습니다.

### 4. 실행

```bash
npm run dev
```

터미널에 표시되는 주소를 엽니다. 기본 주소는 `http://localhost:5173`이며 포트가 사용 중이면 달라질 수 있습니다.

환경변수가 없으면 설정 안내 화면이 표시됩니다. URL·Publishable key를 입력하는 것만으로 로그인·운동 기록 기능이 준비되는 것은 아니며 위 데이터베이스·인증 설정도 필요합니다.

### 5. 검증 및 빌드

```bash
npm run lint
npm run build
npm run preview
```

빌드 결과는 `dist/`에 생성됩니다. `preview`는 로컬 빌드 확인용이며 운영 배포 명령이 아닙니다.

설치·빌드가 성공해도 실제 데이터 기능 검증은 별도 개발용 Supabase에서 수행해야 합니다.

## 프로젝트 구조

```text
public/                  앱 아이콘과 정적 자산
src/
  components/            공통 UI
  features/
    auth/                사용자 인증과 체험 로그인
    rooms/               운동방 관리
    workouts/            운동 종목과 기록
    friends/             친구와 운동방 초대
    invitations/         초대 링크 처리
    chat/                운동방 채팅
    statistics/          개인·그룹 운동 통계
    ai/                  김가상 표시와 참여 상태
  lib/                   Supabase 클라이언트
  pages/                 주요 화면
  data/                  로컬 예시 데이터
supabase/
  migrations/            데이터베이스 구조·정책·함수
  functions/             과거 연동 코드와 관련 테스트
  tests/                 데이터베이스 관련 테스트
  verification/          SQL 검증 자료
docs/                    개발 설계·작업 문서
.env.example             클라이언트 환경변수 형식
```

## 공개 저장소 이용 시 주의

비밀번호·서버용 비밀키·실제 사용자 기록·개인정보가 포함된 사진과 발표자료를 커밋하지 않습니다. 로컬 발표 준비 파일은 앱 실행에 필요하지 않습니다.

## 라이선스

현재 저장소에 별도 LICENSE 파일은 없습니다. 저장소가 공개되어 있다는 사실만으로 재배포·수정·상업적 이용에 대한 포괄적인 허락이 부여되지는 않습니다. 외부 라이브러리와 자산은 각각의 라이선스를 확인해야 합니다.
