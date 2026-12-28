---
title: "Sentry 에러를 AI가 자동으로 수정하는 파이프라인 설계하기"
meta_title: ""
description: "Sentry 에러 발생부터 Claude Code의 분석, PR 생성까지 이어지는 파이프라인의 구조와 설계 이유를 정리한 기록."
date: 2026-06-19T09:00:00Z
image: "/images/posts/sentry-claude.png"
categories: ["학습"]
tags: ["Sentry", "Claude Code", "Webhook", "자동화"]
draft: false
---

서비스를 운영하다 보면 Sentry 알림을 확인하고, 스택트레이스로 원인을 찾고, 코드를 고쳐 PR을 올리는 일을 반복하게 된다. 단순하지만 손이 많이 가는 일이다. 이 과정을 Claude Code에 맡기면 어떨까 하는 생각에서 설계를 시작했다.

이 글에서는 **Sentry 에러 발생 → 자동 분석 → PR 생성**으로 이어지는 파이프라인을 만든 과정을 정리했다. 세부 구현보다는 구조를 선택한 이유를 중심으로 적었다.

### 기존 대응 과정

기존에는 에러에 이렇게 대응했다.

stage 환경에서 프론트엔드 에러가 발생하면 Sentry가 Slack 채널(`#코인_오류_front_end_stage`)로 알림을 보낸다. 채널에는 `ReferenceError`, `TypeError` 같은 에러가 시간순으로 쌓인다.

![Slack 채널에 쌓인 Sentry stage 에러 알림](https://velog.velcdn.com/images/ehgns0305/post/74d261cc-8bd9-40c6-86fd-796ecd67c18f/image.png)

알림까지는 자동이지만 그다음은 모두 수작업이다. 개발자가 Sentry 이슈 페이지에서 스택트레이스와 브레드크럼을 읽고, 원인이 되는 파일을 찾아 수정한 뒤 PR을 올린다.

![Sentry 이슈 상세 페이지의 스택트레이스와 컨텍스트](https://velog.velcdn.com/images/ehgns0305/post/6e9578a7-3818-41d4-a786-75b9a3ccbfbf/image.png)

위 이슈(`ReferenceError: dtrum is not defined`) 하나를 처리할 때도 스택트레이스(`app:///gtm.js:739:429` …), 발생 URL, 환경, 브레드크럼을 일일이 확인해야 한다. stage처럼 에러가 잦은 환경에서는 알림이 쌓이는 속도를 대응이 따라가지 못했다.

그래서 Slack 알림 이후의 반복 작업을 Claude Code가 이어받아 분석하고 PR까지 올리는 파이프라인을 만들기로 했다.

### 파이프라인 구조

처음 설계한 구조는 다음과 같다.

```markdown
Sentry → Vercel (webhook receiver) → GitHub repository_dispatch → GitHub Actions → Oracle Instance → PR
```

단계마다 추가한 이유가 있었다.

Sentry의 webhook을 받으려면 외부에서 접근할 수 있는 HTTPS endpoint가 필요하다. Vercel은 배포만 하면 HTTPS가 적용되고 서버를 관리할 필요도 없다. Oracle 인스턴스의 포트를 열고 SSL을 설정하는 것보다 빠르게 시작할 수 있어 Vercel을 선택했다.

Vercel에서 Oracle을 호출하려면 Oracle에도 공개 endpoint가 있어야 하는데, 당시 Oracle 인스턴스는 외부에 열려 있지 않았다. 그래서 연결 방향을 뒤집었다. Vercel이 GitHub에 `repository_dispatch` 이벤트를 발행하면, Oracle에서 실행 중인 GitHub Actions runner가 GitHub를 polling하다가 이벤트를 감지해 작업을 시작한다.

```
Vercel ──→ GitHub (이벤트 발행)
                  ↑
Oracle ────────── GitHub Actions runner가 polling
```

덕분에 Oracle을 외부에 열지 않고도 작업을 실행할 수 있었다. 하지만 비즈니스 로직 없이 데이터만 전달하는 단계가 늘어났다.

그래서 중간 단계를 없애고 구조를 단순하게 바꿨다.

```
Sentry → Oracle Instance → PR
```

Oracle 인스턴스가 webhook을 받아 Claude Code를 바로 실행한다. Vercel과 GitHub Actions는 필요 없다.

Claude Code CLI는 서버에서도 실행되는 프로세스라 GitHub Actions 같은 CI 환경을 거칠 이유가 없었다. webhook 수신과 Claude Code 실행을 한 서버에 모으자 중계 단계가 모두 사라졌다.

### webhook 수신과 검증

Sentry의 webhook을 받을 공개 HTTPS endpoint를 만드는 방법은 두 가지였다.

**Oracle 인스턴스의 HTTPS 포트 개방**

- nginx + Let's Encrypt SSL
- Oracle Security List와 OS 방화벽(nftables)에서 443 포트 오픈
- SSL 갱신, 포트 관리 등 운영 필요

**Cloudflare Tunnel 사용**

- 인스턴스에서 `cloudflared` 데몬 하나만 실행
- 포트 오픈, SSL 설정 불필요
- Cloudflare 의존성 추가

외부 서비스에 의존하지 않고 서버에서 모두 제어할 수 있는 첫 번째 방법을 선택했다. SSL 갱신은 certbot이 자동으로 처리하므로 운영 부담도 크지 않다.

공개 endpoint에는 주소를 아는 누구나 POST 요청을 보낼 수 있다. 요청 하나가 Claude Code 실행과 git push로 이어지기 때문에 입력 검증이 중요했다.

Sentry의 webhook은 서명(HMAC) 검증을 강제하지 않아 공유 시크릿 방식을 사용했다. 시크릿은 헤더(`x-webhook-secret`)와 쿼리 파라미터(`?secret=...`) 두 곳에서 받는다. Sentry의 Alert 연동 UI는 버전과 연동 방식에 따라 커스텀 헤더를 넣지 못할 때가 있는데, 이 경우 URL에 시크릿을 붙이면 된다. 시크릿이 일치하지 않으면 `401`을 반환한다.

연결이 느리거나 중간에 끊기면 핸들러가 계속 대기할 수 있다. 이를 막기 위해 요청 본문을 읽는 단계에 `Promise.race`로 8초 제한을 걸었다. 8초를 넘기면 `408`을 반환한다.

실패 원인에 따라 상태 코드(`401` 인증 실패, `408` 수신 지연, `400` JSON 파싱 실패)를 나눠 두어, Sentry의 전송 로그만 봐도 어디서 문제가 생겼는지 알 수 있다.

### 비동기 실행과 즉시 응답

Sentry는 일정 시간 안에 응답을 받지 못하면 webhook 전송을 실패로 처리한다. 반면 Claude Code가 코드를 분석하고 PR을 만드는 데는 몇 분이 걸릴 수 있다.

그래서 작업이 끝나기를 기다리지 않고 먼저 응답하는 **fire-and-forget** 방식을 사용했다.

```
Sentry webhook 수신
  ↓
payload 파싱 및 검증
  ↓
Claude Code를 백그라운드 프로세스로 spawn (detached)
  ↓
즉시 200 응답 반환  ← Sentry는 여기서 완료로 처리
  ↓ (비동기)
Claude가 백그라운드에서 분석 → 수정 → PR 생성
```

Node.js에서는 `child_process.spawn`에 `detached: true`를 지정하고 `proc.unref()`를 호출하면 부모 프로세스와 분리된 백그라운드 프로세스를 만들 수 있다. 핸들러에서 `runClaudeCode(issue, aiContext)`를 `await` 없이 호출하므로, Claude Code의 실행 시간과 관계없이 HTTP 응답이 바로 반환된다.

디버깅에 도움이 되도록 `200` 응답의 body에 최소한의 메타데이터를 담았다.

- `issueId` / `eventId`: 수신한 이슈와 이벤트
- 스택트레이스 프레임 개수: 컨텍스트 누락 여부 확인용
- 브레드크럼 존재 여부, `top_in_app_frame` 추출 성공 여부

PR이 만들어지기 전에도 Sentry 전송 로그에 남은 응답으로 컨텍스트가 제대로 구성됐는지 확인할 수 있다.

단점도 있다. Sentry에서는 PR 생성 여부를 알 수 없고, Claude Code의 실패도 따로 모니터링해야 한다. 그래도 구조의 단순함을 우선했다.

### AI에 전달할 컨텍스트 구성

Claude Code가 에러를 정확히 분석하도록 Sentry의 원본 payload를 그대로 넘기지 않고 구조화해 전달했다. 변환 과정은 두 단계로 나눴다.

1. `normalizeSentryPayload()`: Sentry의 중첩된 payload에서 식별 정보(이슈 ID, 이벤트 ID, 제목, URL, 환경, 프로젝트)만 추출한다.
2. `buildAiContext()`: 정규화한 이슈와 원본 payload로 Claude에 전달할 `AiDebugContext`를 만든다.

두 단계는 목적이 다르다. 식별 정보는 브랜치 이름(`fix/sentry-{issueId}`)이나 임시 파일 경로에 쓰이므로 안정성이 중요하고, 컨텍스트는 Claude가 분석에 사용하므로 정보가 충분해야 한다. 그래서 함수를 분리해 역할을 나눴다.

Sentry의 이슈/이벤트 ID는 큰 정수라서 그대로 두면 셸이나 CI 환경에서 `1.23e+15` 같은 지수 표기로 바뀔 수 있다. 그러면 브랜치 이름과 임시 파일 경로가 어긋나므로, ID를 추출할 때 문자열로 변환했다.

webhook payload는 환경과 SDK 버전에 따라 필드 구성이 다르다. 그래서 주요 필드마다 값을 찾는 순서를 정했다.

- 제목: `issue.title → event.title → event.message → 기본값`
- 프로젝트 슬러그: `webhook 슬러그 → event 슬러그 → 프로젝트 이름 → 환경 변수 → 숫자 ID`

앞의 값이 비어 있으면 다음 값을 사용하므로 필드 하나가 없어도 파이프라인이 멈추지 않는다.

정리한 정보는 `AiDebugContext` 스키마로 묶는다.

```
AiDebugContext {
  issue: { id, title, url, level, environment, project }
  event: { id, message, culprit, transaction, timestamp }
  stacktrace: {
    frames: [...],          // 최근 20개 프레임
    top_in_app_frame        // 가장 관련성 높은 in-app 프레임
  }
  breadcrumbs: {
    last_items: [...]       // 최근 20개 브레드크럼
  }
  runtime: { browser, os, device, url, user_agent }
  tags: { ... }
  ai_instructions: {        // Claude에게 직접 전달하는 지시사항
    goal, constraints, expected_output
  }
}
```

Sentry의 frames 배열은 오래된 순서로 정렬되어 있다. 이 중 최근 20개만 남기고, `in_app: true`인 마지막 프레임을 `top_in_app_frame`으로 추출한다. Claude가 node_modules나 프레임워크 내부보다 앱 코드를 먼저 살펴보도록 하기 위해서다.

브레드크럼의 `data` 필드에는 요청 헤더, 쿠키, 토큰이 들어 있을 수 있다. key 이름을 기준으로 민감한 필드를 찾아 `[REDACTED]`로 바꾼다.

### Claude Code CLI 실행 방식

서버에서 Claude Code CLI를 실행할 때는 다음 사항을 고려했다.

`--print` 모드에서 긴 프롬프트는 stdin으로 전달하는 편이 안정적이다.

```typescript
const proc = spawn(
  "claude",
  [
    "--print",
    "--dangerously-skip-permissions",
    "--allowedTools",
    "Bash,Read,Edit,Write",
  ],
  { cwd: REPO_PATH, detached: true, stdio: ["pipe", "pipe", "pipe"] },
);

proc.stdin.write(prompt);
proc.stdin.end();
```

Claude가 대상 레포의 파일을 찾고 수정할 수 있도록 cwd를 `REPO_PATH`로 지정했다.

`Bash`(git 명령어, gh CLI), `Read`(파일 읽기), `Edit`/`Write`(코드 수정)를 허용했다. 이 4가지로 분석부터 수정, 커밋, PR 생성까지 모두 처리할 수 있다. 백그라운드 프로세스가 권한 확인 단계에서 멈추지 않도록 `--dangerously-skip-permissions`를 사용하고, 대신 허용 도구를 4가지로 좁혀 위험 범위를 제한했다.

프롬프트에는 "이 에러 고쳐줘" 같은 목표만 적지 않고 작업 순서를 구체적으로 담았다.

1. `@/tmp/sentry-{issueId}.json`의 스택트레이스와 브레드크럼을 분석한다
2. 관련 소스 파일을 찾아 수정한다
3. `fix/sentry-{issueId}` 브랜치를 만든다
4. 커밋하고 푸시한다
5. `gh`로 PR을 생성한다

payload가 크면 프롬프트도 길어지므로 컨텍스트는 프롬프트에 붙이지 않고 `@경로`로 참조했다. Claude가 파일을 `Read`하는 편이 토큰 사용 면에서도 낫다.

프로세스의 `close` 이벤트가 발생하면 `/tmp/sentry-{issueId}.json` 임시 파일을 삭제하고 stdout/stderr와 종료 코드를 로그로 남긴다. 파일 삭제에 실패해도 try-catch로 처리해 나머지 작업에 영향을 주지 않는다. Claude의 출력은 길어질 수 있어 500자까지만 기록한다.

파이프라인의 마지막 단계는 `gh pr create`다. `gh pr merge`까지 실행하면 배포까지 자동화할 수 있지만, 의도적으로 **PR 생성까지만** 맡겼다.

AI의 수정은 틀릴 수 있다. 스택트레이스만 보고 근본 원인을 놓치거나 엉뚱한 파일을 고칠 수도 있다. 검토 없이 merge하면 잘못된 수정이 메인 브랜치에 들어가 또 다른 장애로 이어진다.

그래서 Claude는 에러를 분석하고 수정안을 PR로 정리하는 일까지만 담당한다. 반복 작업은 자동화하되 PR의 반영 여부는 사람이 결정한다.

### 전체 흐름

```
[Sentry] 에러 발생
    │
    │ POST /webhooks/sentry?secret=...
    ▼
[nginx] TLS termination
    │
    │ proxy_pass localhost:3000
    ▼
[Node.js - Hono]
    ├─ secret 검증
    ├─ payload 파싱
    ├─ AiDebugContext 빌드
    ├─ /tmp/sentry-{id}.json 저장
    └─ claude CLI spawn (background)
    │
    │ 즉시 200 응답
    ▼
[Sentry] 완료 처리

    (백그라운드)
    ▼
[Claude Code CLI]
    ├─ /tmp/sentry-{id}.json 분석
    ├─ KOIN_WEB_RECODE 탐색
    ├─ 코드 수정
    ├─ git checkout -b fix/sentry-{id}
    ├─ git commit & push
    └─ gh pr create
    ▼
[GitHub] PR 생성 완료
```

### 에러 처리 개선

지금까지의 구조는 에러가 정상적으로 들어오고 Claude가 한 번에 수정하는 상황을 가정한다. 실제 운영에서는 실패와 중복 요청도 처리해야 한다.

Claude가 중간에 종료되거나, 수정이 잘못되거나, push 권한 문제로 PR을 만들지 못해도 이를 바로 알 방법이 없다. 종료 코드와 출력 일부만 로그로 남기기 때문에 서버에 접속해 확인해야 한다. 성공 여부와 PR 링크, 실패 사유를 Slack이나 Sentry 이슈 코멘트로 알리는 기능이 필요하다.

Sentry는 같은 이슈의 알림을 여러 번 보낼 수 있다. 브랜치 이름이 `fix/sentry-{issueId}`로 고정돼 있어 같은 이슈가 다시 들어오면 기존 브랜치와 충돌하거나 PR을 중복으로 만들려다 실패한다. 멱등성(idempotency)을 확보하려면 처리한 이슈 ID를 기록해 중복 요청을 건너뛰거나, 브랜치와 PR이 이미 있는지 먼저 확인해야 한다.

장애로 알림이 한꺼번에 몰리면 Claude 프로세스가 제한 없이 실행되는 문제도 있다. 세 문제 모두 요청의 처리 상태를 저장하지 않아서 생긴다. 이를 해결하려면 요청마다 식별자와 상태(접수됨 / 처리 중 / 완료 / 실패)를 기록하는 저장소가 필요하다.

남은 과제를 해결하면서 서버의 에러 처리도 전체적으로 점검했다. 이 서버는 Sentry와 Claude CLI, GitHub를 연결하므로 외부 요인으로 실패할 수 있는 지점이 많다. 그래서 단계마다 실패를 어디서 중단하고, 어떤 상태로 기록하고, 누구에게 알릴지 정했다.

webhook 핸들러는 요청을 순서대로 검증하고, 실패하면 단계에 맞는 HTTP 상태 코드를 바로 반환한다.

```
POST /webhooks/sentry
  ├─ 1. 시크릿 검증         불일치 → 401
  ├─ 2. body 읽기(타임아웃)  초과  → 408
  ├─ 3. JSON 파싱           실패  → 400
  ├─ 4. issueId 추출        없음  → 400
  ├─ 5. 멱등성 체크         중복  → 200 (skipped)
  └─ 6. 처리 수락           → 200 (accepted)
```

잘못된 입력(4xx)과 서버 오류(5xx)도 구분했다. 시크릿 불일치, 깨진 JSON, issueId 누락은 다시 시도해도 결과가 같으므로 4xx로 응답해 Sentry가 불필요하게 재발송하지 않도록 했다.

서버리스(Vercel) 환경에서 요청 본문을 읽는 작업이 끝나지 않고 멈추는 문제가 가장 까다로웠다. 멈춘 Promise는 예외를 던지지 않아 try/catch로 잡을 수 없다. 그래서 `Promise.race`로 시간 제한을 걸었다.

```typescript
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${label} timed out after ${ms}ms`)),
        ms,
      ),
    ),
  ]);
}

raw = await withTimeout(c.req.text(), BODY_READ_TIMEOUT_MS, "body-read"); // 8초
```

응답이 없으면 실패했는지조차 알기 어렵다. 시간 제한을 두면 이런 상황을 명시적인 에러(`408`)로 처리할 수 있다.

Sentry webhook은 재시도되거나 중복 발송될 수 있다. 하나의 에러에 PR이 여러 개 생기지 않도록 `issueId`별 처리 상태를 파일에 기록하고, 상태가 `processing`이나 `completed`면 건너뛴다.

```typescript
const existing = processedStore.get(issue.issueId);
if (existing?.status === "processing" || existing?.status === "completed") {
  return c.json({ ok: true, status: "skipped", ... }); // 중복은 정상 응답으로 흡수
}
```

상태는 `processing → completed | failed`로 관리하며, 파일을 저장할 때 두 가지를 고려했다.

- **원자적 쓰기:** 임시 파일에 쓴 뒤 `rename`으로 교체해, 저장 중 프로세스가 종료돼도 파일이 깨지지 않는다.
- **쓰기 순서 보장:** 여러 요청이 같은 파일을 덮어쓰지 않도록 `writeChain` Promise로 순차 처리한다.

```typescript
const tmp = `${path}.tmp`;
writeFileSync(tmp, JSON.stringify(store, null, 2));
renameSync(tmp, path); // 원자적 교체
```

Claude Code를 실행하는 데는 몇 분이 걸리므로, webhook에는 먼저 응답하고 실제 작업은 detached 프로세스로 분리했다.

```typescript
await processedStore.markProcessing(issue.issueId);
runClaudeCode(issue, aiContext); // await 하지 않음 — fire and forget
return c.json({ ok: true, accepted: true, issueId: issue.issueId, ... });
```

응답을 보낸 뒤 발생한 실패는 HTTP로 알릴 수 없다. 그래서 결과를 상태 저장소와 Sentry 코멘트에 남긴다.

```typescript
proc.on("close", (code) => {
  if (code === 0) {
    processedStore.markCompleted(issueId, prUrl);
    postIssueComment(issueId, `🤖 수정 PR을 생성했습니다: ${prUrl}`);
  } else {
    processedStore.markFailed(issueId, `exit code ${code}`);
    postIssueComment(issueId, `⚠️ 자동 수정에 실패했습니다 (exit ${code}).`);
  }
});
```

성공 여부가 Sentry 이슈 코멘트로 남기 때문에 개발자는 이슈 화면에서 바로 결과를 확인할 수 있다.

Sentry 코멘트는 부가 기능이므로 API 호출에 실패해도 전체 작업에 영향을 주지 않아야 한다. 그래서 알림 과정에서 발생한 에러는 다시 던지지 않고 로그로만 남겼다.

```typescript
if (!env.SENTRY_API_TOKEN) {
  logger.warn("토큰 없음, 코멘트 스킵");
  return; // 토큰 없어도 throw 안 함
}
try {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    logger.warn(...);
    return;
  }
} catch (err) {
  logger.warn("Failed to post Sentry comment", ...); // 실패해도 warn만
}
```

외부 API 호출에도 `AbortSignal.timeout(10_000)`으로 시간 제한을 걸어, 응답이 늦어져도 백그라운드 프로세스가 계속 대기하지 않도록 했다.

이번 작업에서 적용한 원칙은 다섯 가지다.

1. **단계별 중단:** 실패한 지점에 맞는 상태 코드로 바로 응답 (4xx와 5xx 구분)
2. **시간 제한:** 무응답을 명시적인 에러로 변환 (`Promise.race`, `AbortSignal.timeout`)
3. **중복 방지:** 재시도나 중복 발송으로 들어온 요청 무시
4. **결과 알림:** 응답 이후의 성공과 실패를 Sentry 코멘트로 전달
5. **부가 기능 분리:** 알림에 실패해도 로그만 남기고 작업 계속

남은 과제 가운데 실패 알림과 중복 요청은 상태 저장소와 코멘트로 해결했다. 같은 이슈가 동시에 실행되는 문제도 중복 검사로 막을 수 있다. 다만 서로 다른 이슈가 한꺼번에 들어올 때 필요한 큐는 더 보완해야 한다.

### 마무리

이번 설계에서는 **불필요한 중간 단계를 줄이는 일**이 가장 중요했다. 처음에는 Vercel과 GitHub Actions를 거치는 5단계 구조였지만, webhook 수신과 Claude 실행을 한곳에 모으니 Oracle 인스턴스 하나로 충분했다. HTTPS 구성, 비동기 실행, 컨텍스트 구성, CLI 실행 방식도 이 구조를 바탕으로 장단점을 비교해 정했다.

> 코드는 [dooohun/koin-sentry-webhook](https://github.com/dooohun/koin-sentry-webhook)에서 확인할 수 있다.
