# RepoTown Hosted Authentication 1.0

## Editor's Draft, 17 December 2026

- **Short name:** repotown-hosted-auth
- **Document type:** repository specification / request for comments
- **Implementation:** `src/runtime/serve.mjs` and `src/hosted.mjs`
- **Editors:** RepoTown contributors
- **Feedback:** repository issues and pull requests

## Abstract

This specification defines an opt-in hosted deployment profile for RepoTown.
It authenticates a browser user through the GitHub App OAuth authorization
code flow or device authorization grant, authorizes a verified numeric GitHub user ID against an operator
allowlist, and establishes an opaque server-side session. The profile does
not expose local GitHub CLI credentials, live writes or presenter controls.

## Status of This Document

This is a project Editor's Draft, organized in the style of a W3C
specification and using IETF BCP 14 requirement terminology. It is neither
a W3C Recommendation nor an IETF RFC, has not been submitted to either
organization, and makes no certification, endorsement or interoperability
claim. "RFC" here means a request for contributor comments.

## Table of Contents

1. Conformance
2. Scope and threat model
3. Configuration and trust boundaries
4. HTTP interface
5. Authorization protocol
6. Session lifecycle
7. Security and resource controls
8. Privacy and audit
9. Deployment and incident response
10. Conformance verification
11. References

## 1. Conformance

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHOULD**,
**SHOULD NOT**, and **MAY** in this document are to be interpreted as
described in BCP 14 [RFC2119] [RFC8174] when, and only when, they appear in
all capitals.

A *server* is one RepoTown process implementing this protocol. A
*deployment* includes the server, TLS proxy, host, secret distribution,
logging and network policy. A conforming server alone is not sufficient
to establish production deployment conformance.

Text in Sections 1 and 3-9 is normative unless explicitly marked
informative. Sections 2 and 10-11 are informative.

## 2. Scope and threat model

Assets are GitHub App credentials, transient authorization codes/tokens,
browser sessions, admission policy and availability of the hosted game.
Untrusted inputs include request targets, headers, cookies, browser data,
GitHub responses, repository contents and usernames.

The design addresses login CSRF, code interception, callback replay,
session fixation, cross-origin logout, Host-header confusion, basic
script injection/framing, credential leakage and bounded application
resource exhaustion. It assumes a trustworthy GitHub deployment, operating
system, runtime, application source, operator and TLS termination.

Excluded are malicious authorized users, compromised browsers/hosts/GitHub,
volumetric denial of service, distributed session consistency, automated
organization/team entitlement or SSO/MFA assurance, and recall of
previously downloaded content. This profile serves a simulation, not
private repository data.

Device approval authenticates the initiating browser. It does not prove that
the person entering the code controls that browser. Device-code relay and
social engineering remain risks even with origin and tab binding. Use the
web flow where policy requires redirect-based browser continuity.

## 3. Configuration and trust boundaries

**CFG-1.** A server MUST enter hosted mode only through explicit configuration
(`--hosted`, or a trusted programmatic `hosted` option). Without it, existing
local loopback behavior MUST remain unchanged.

**CFG-2.** Hosted mode MUST reject shared multiplayer, room mode and every
live-city capability, including read, write and presenter tasks. It MUST NOT
start GitHub CLI polling, workflow compilation, cloud tasks, multiplayer
listeners or presenter listeners.

**CFG-3.** The operator MUST provide a public origin through `--hosted-url`.
It MUST be an HTTPS origin with no credentials, non-root path, query,
fragment or port zero. Authentication redirects and cookie security MUST
derive from that configured origin, never request forwarding headers.

**CFG-4.** The sole HTTP exception is local development using an HTTP
`localhost`, `127.0.0.1` or `[::1]` origin AND a loopback listener address.
Deployments MUST NOT use this exception for production.

**CFG-5.** The server MUST require nonempty `GITHUB_CLIENT_ID` and
`REPOTOWN_ALLOWED_USER_IDS`. The latter MUST be
a comma-separated list of at most 1,000 positive, JavaScript-safe integer
GitHub user IDs. Empty entries, wildcards and usernames MUST be rejected.
The operator MUST verify IDs on the configured GitHub deployment.

**CFG-6.** GitHub endpoints MUST be operator-configured HTTPS endpoints.
The default is `https://github.com` with `https://api.github.com`.
`GH_HOST` takes precedence over `GITHUB_SERVER_URL`. Other origins use
`/api/v3` for REST, except dedicated `*.ghe.com` deployments, which use
their corresponding `https://api.*.ghe.com` origin. Per-request input
MUST NOT choose these endpoints.

**CFG-7.** Production deployments MUST use a dedicated HTTPS origin and
an edge proxy that preserves its public Host. The internal HTTP listener
MUST be inaccessible to untrusted networks. The server MUST reject
unrecognized Host authorities and MUST NOT trust forwarding headers
for authentication, scheme, origin or rate-limit identity.

**CFG-8.** `--hosted-auth` MUST select exactly one flow: `web` (default)
or `device`. Web mode MUST require a nonempty `GITHUB_CLIENT_SECRET`.
Device mode MUST NOT send a client secret and MUST use a GitHub App with
device authorization enabled. A failure MUST NOT switch flows.

## 4. HTTP interface

The fixed base path is `/.repotown/auth/`. No route supports a caller-chosen
post-login redirect or return URL. A request body is not required or accepted.

| Route | Method | Successful response | Unauthenticated/error behavior |
| --- | --- | --- | --- |
| `login` (web) | GET | 303 to configured GitHub authorization endpoint; state cookie | 429/503 for exhausted admission |
| `callback` (web) | GET | 303 to `/`; new session and cleared state cookie | 400 invalid/denied flow; 403 unauthorized ID; 502 upstream failure; 429/503 exhausted admission |
| `login.js` | GET | 200 sign-in module, no game code | Public in both modes |
| `login.json` | GET | 200 public `verification` URL in device mode, `null` in web mode | No user or grant data |
| `device-login.js` (device) | GET | 200 device controls module, no game code | Not served in web mode |
| `login` (device) | POST | 200 JSON user code, tab nonce, interval and lifetime; state cookie | 403 wrong Origin; 429/503 admission; 502 provider failure |
| `poll` (device) | POST | 202 with Retry-After while waiting; 204 with session on success | 400 invalid binding; 403 denial; 410 expiry/cancellation; 429/503 admission; 502 provider failure |
| `cancel` (device) | POST | 204 discard pending grant and clear state | 400 invalid binding; 403 wrong Origin; 410 expired; 429/503 admission |
| `session` | GET | 200 JSON `{"user":{"id":42,"login":"octocat"}}` | 401 JSON `{"user":null}` |
| `logout` | POST | 303 to `/`; both cookies cleared | 403 unless Origin exactly matches public origin |

**HTTP-1.** Incorrect methods MUST receive 405 with `Allow`; unknown
authentication paths MUST receive 404. Positive Content-Length or any
Transfer-Encoding MUST receive 413 and connection closure. Targets longer
than 4,096 JavaScript string code units MUST receive 414. Targets MUST be
origin-form paths beginning with one slash, not two.

**HTTP-2.** All game content, including scripts, worker source, examples
and images, MUST require an unexpired authenticated session. Without one,
the server MUST return 401 with a sign-in page (no body for HEAD), not game
content. Authenticated static requests MUST still enforce the reviewed
file allowlist, path validation and symlink containment. Authentication
MUST NOT enable any otherwise unavailable file/API.
The `preview.json` module containing game settings and the signed-in login
is game content, not part of the public sign-in page.

**HTTP-3.** Hosted application responses MUST carry `Cache-Control:
no-store`. The deployment MUST NOT bypass the gate with public static
serving, CDN caching or shared response caches.

## 5. Authorization protocol

OAUTH-1 through OAUTH-5 describe web mode. Both modes MUST enforce the
same token validation, upstream bounds, verified identity, numeric admission
policy and session rotation. The device grant replaces browser redirects,
not the identity check.

**OAUTH-1.** Login MUST generate independent 32-byte cryptographically
random state and PKCE verifier values encoded as unpadded base64url.
The server MUST retain the verifier with state, with a ten-minute lifetime.
The browser MUST receive state only in an HttpOnly, SameSite=Lax,
host-only, root-path cookie and in the GitHub authorization URL.

**OAUTH-2.** The authorization request MUST include the configured client
ID, exact callback URI, state, SHA-256 base64url `code_challenge` and
`code_challenge_method=S256`. It MUST NOT request repository scopes or
send the client secret/verifier to the browser. App permissions MUST be
provisioned minimally for identity-only use.

**OAUTH-3.** The callback MUST match a stored, unexpired state AND the
browser's state cookie. Missing/wrong/cross-browser/replayed state MUST
fail without exchanging a code. A valid flow MUST be consumed before any
upstream request, including denial/error outcomes. A success callback MUST
contain exactly one state and one nonempty code of at most 1,024 code units.

**OAUTH-4.** User denial MUST be explicit, clear state and require a new
flow. Upstream error descriptions MUST NOT be reflected to the browser.

**OAUTH-5.** The server MUST POST the code, client ID, secret, verifier
and exact callback URI in a form body to `/login/oauth/access_token`.
It MUST request JSON and reject non-success HTTP responses, redirects,
malformed/oversized JSON, missing/empty tokens, provider errors or
non-bearer token types. Each upstream request MUST have a ten-second
timeout and a 65,536-byte decoded response-body limit.

**OAUTH-6.** The server MUST use the resulting bearer token only for the
configured REST `/user` identity lookup. The identity MUST include a
positive safe-integer `id` and an ASCII GitHub-compatible `login` of
one to 39 characters, starting with an alphanumeric character and otherwise
containing only alphanumerics/hyphens.

**OAUTH-7.** The verified numeric ID MUST be present in the operator
allowlist before any new session is created. Displayed usernames MUST NOT
be authorization keys. Forbidden IDs MUST receive 403 and no session.
GitHub tokens, refresh tokens and response bodies MUST NOT be returned to
the browser, persisted or reused after this authentication.

**OAUTH-8.** A successful callback MUST rotate the browser's session
identifier, invalidate its previous session and redirect only to `/`.
Every failed flow MUST leave the browser without a newly created session.

Informative sequence:

```mermaid
sequenceDiagram
  participant B as Browser
  participant T as RepoTown
  participant G as Configured GitHub
  B->>T: GET / (no session)
  T-->>B: 401 sign-in page
  B->>T: GET auth/login
  T-->>B: state cookie + 303 authorize (state, S256 challenge)
  B->>G: Top-level authorization navigation
  G-->>B: Callback code and state
  B->>T: GET auth/callback (code, state, cookie)
  T->>T: Validate and consume browser-bound state
  T->>G: POST token exchange (secret, verifier)
  G-->>T: User access token
  T->>G: GET /user with bearer token
  G-->>T: Verified numeric ID and login
  T->>T: Enforce ID allowlist; discard GitHub tokens
  T-->>B: New session cookie + 303 /
  B->>T: GET / with session cookie
  T-->>B: Authenticated simulation
```

### Device authorization (RFC 8628)

**DEVICE-1.** Login, poll and cancellation MUST be same-origin POSTs with
an exact public Origin. The server MUST POST only `client_id` to the
configured GitHub `/login/device/code` endpoint. It MUST require a nonempty
bounded device code, an eight-character uppercase alphanumeric user code
with a central hyphen, the exact configured `/login/device` verification
URI and a positive lifetime. Only the user code, an independent random
tab nonce, polling interval and remaining lifetime MAY appear in login JSON.
The UI MUST warn against sharing or approving unsolicited codes and clear
the displayed code when its lifetime ends, independent of polling delays.

**DEVICE-2.** The server MUST bind the device code to a fresh 32-byte random
HttpOnly state cookie and an independent 32-byte random `X-RepoTown-Tab`
nonce held in page memory. Poll and cancel MUST validate both. Device state
MUST expire by the earlier of the provider deadline and 900 seconds. A
replacement login, cancellation or logout MUST invalidate the previous
pending grant identified by the cookie. The callback route MUST be disabled.

**DEVICE-3.** The server MUST enforce the provider interval (default five
seconds) before polling and allow at most one outstanding exchange per
grant. It MUST POST `client_id`, `device_code` and the grant type
`urn:ietf:params:oauth:grant-type:device_code` as form fields to the
configured `/login/oauth/access_token`. Only `authorization_pending` and
`slow_down` may continue the exchange. `slow_down` MUST increase subsequent
intervals by at least five seconds and honor any longer provider interval.
Denial, expiry, malformed responses and upstream failures MUST terminate
the exchange. The server MUST recheck grant validity after asynchronous
work and consume the grant on success. A successful poll MUST return 204
and the browser MUST navigate to `/` without any credentials in the URL.

## 6. Session lifecycle

**SESSION-1.** Session identifiers MUST use 32 cryptographically random
bytes encoded as unpadded base64url. The browser MUST receive only this
opaque identifier; identity and expiry MUST remain server-side.

**SESSION-2.** For HTTPS, state and session cookies MUST be named
`__Host-repotown-oauth` and `__Host-repotown-session` and carry `Secure`,
`HttpOnly`, `SameSite=Lax` and `Path=/`, without Domain. State Max-Age
MUST be 600 seconds for web or the remaining grant lifetime (at most 900
seconds) for device; session Max-Age MUST be 28,800 seconds. Development
HTTP MUST omit Secure and the `__Host-` prefix, but retain other controls.

**SESSION-3.** Server-side idle expiry MUST be 30 minutes and absolute
expiry MUST be eight hours. Authenticated requests MAY extend idle activity
but MUST NOT extend absolute expiry. A stale cookie MUST NOT restore an
expired session. Each successful login MUST create a separate session;
signing out one browser MUST NOT invalidate unrelated browsers' sessions.

**SESSION-4.** Logout MUST require POST and an Origin header exactly
matching the public origin. Missing, null and foreign origins MUST fail.
Successful logout MUST delete the server session, remove any pending
flow named by its cookie, clear both cookies and return 303 to `/`.
This operation MUST NOT be represented as GitHub logout or grant revocation.

**SESSION-5.** Session and pending-flow state MUST be bounded in process
memory and cleared on shutdown. Server shutdown MUST abort outstanding
GitHub requests; a closed response/shutdown MUST NOT create a session.
Restarting MUST invalidate all previous sessions and pending flows.

## 7. Security and resource controls

**SEC-1.** A hosted server MUST send the following CSP directives:

```text
default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: https://avatars.githubusercontent.com;
connect-src 'self' <configured-GitHub-API-origin>; worker-src 'self';
font-src 'self'; base-uri 'none'; object-src 'none';
frame-ancestors 'none'; form-action 'self'
```

Inline styles are an explicit compatibility exception for the engine.
Inline scripts, evaluated code, Blob workers, remote scripts and framing
MUST NOT be enabled. Reviewed source MUST remain the only game-code source.

**SEC-2.** Responses MUST send `X-Content-Type-Options: nosniff`,
`X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`,
`Cross-Origin-Resource-Policy: same-origin`, and a Permissions-Policy
disabling camera, microphone, geolocation, payment and USB.
Referrer-Policy MUST be `same-origin`, with `no-referrer` on callback
processing. HTTPS deployments MUST send HSTS with a one-year max-age.
The server MUST NOT emit permissive CORS credentials/origin headers.

**SEC-3.** Login and callback requests MUST share one-minute fixed-window
limits of 30 per direct socket peer and 120 per server. Device poll and
cancel MUST share separate limits of 300 per peer and 1,200 per server
per minute. Rejected requests
MUST receive 429 and a positive Retry-After. At most 10,000 rate buckets,
1,000 pending flows, 10,000 sessions and 20 concurrent upstream exchanges
MAY exist. Exhausted capacity MUST fail with 503, not silently evict an
active session. Admission MUST recheck the session cap after asynchronous
upstream work. Expired entries MAY be reclaimed before admission.

**SEC-4.** The HTTP server MUST use a 15-second request timeout,
ten-second header timeout, five-second keepalive timeout, a 100-header
application parsing cap and at most 100 requests per socket. The edge
MUST independently enforce header size/count, body, connection and
slow-client limits. Node's application header-count cap truncates parsed
headers; it is not a substitute for edge rejection of oversized headers.

**SEC-5.** Upstream failures MUST fail closed with sanitized 502 responses.
Authentication secrets MUST NOT be interpolated into errors or query
strings. No failure MAY yield success-shaped identity/session data.

## 8. Privacy and audit

**PRIV-1.** After authentication, server session state MUST retain only
the verified numeric ID, validated login and lifecycle metadata. It MUST
NOT retain GitHub user response bodies, access tokens or refresh tokens.
Browser storage MUST NOT contain GitHub credentials or session tokens
outside their HttpOnly cookies.

**PRIV-2.** The server MUST emit structured audit events with UTC timestamps
for successful authentication (`auth.success`), unauthorized IDs
(`auth.forbidden`), explicit logout (`session.logout`), observed expired
session access (`session.expired`) and thrown request failures
(`request.denied`, with status). User-related events MAY include numeric
`userId`, not usernames. Expiry reclamation need not produce one event
per silently reclaimed entry. Unauthenticated page rendering and session
probes need not generate audit records.

**PRIV-3.** Logs, diagnostics and error responses MUST NOT include OAuth
codes, state/verifiers, cookies, bearer tokens, refresh tokens or secrets.
Hosted request-error logs MUST omit query strings. Deployment access logs,
traces and APM MUST redact sensitive headers/bodies and callback queries.
Audit identifiers MUST be access-controlled and retention-managed as
personal data.

**PRIV-4.** Sign-out and session expiry MUST NOT be described as deleting
browser saves, retracting downloaded content or revoking a GitHub grant.

**PRIV-5.** Audit records MUST identify the selected auth flow and record
device starts, explicit cancellation, denial, observed expiry and slowdown.
An audit-only random `attemptId` links events on a bound device grant.
Records MUST NOT include user codes, device codes or tab nonces. Deployments
MUST exclude `X-RepoTown-Tab` from proxy and APM capture.

**PRIV-6.** Hosted OTLP/gRPC export MUST be opt-in. Request spans and
metrics MUST use bounded route labels, methods, statuses, flow and event
names, never raw URLs, headers, bodies, identities or exception text.
Audit lines MAY include a generated trace ID for correlation. Export MUST
use TLS outside IP loopback and MUST NOT participate in admission decisions.
The runtime MUST export directly using Node built-ins without a separate
SDK installation. At most 1,024 spans MAY queue for the next batch; exports
MUST have a three-second deadline and report dropped spans or failed exports
without collector response text. Best-effort telemetry MUST NOT replace
durable deployment audit storage.

## 9. Deployment and incident response

**OPS-1.** A conforming deployment MUST run one server process. This
profile does not define shared sessions/rate limits or multi-instance
failover; sticky sessions alone do not provide shared revocation.

**OPS-2.** The operator MUST provision secrets outside source/CLI arguments,
use a supported Node runtime and least-privilege service account, restrict
filesystem writes/egress, terminate TLS at the trusted edge and monitor
upstream failures, 429/503 rates and authentication denials.

**OPS-3.** Immediate access removal MUST update the numeric allowlist
and restart the server, invalidating all local sessions. Secret rotation
MUST rotate at GitHub/secret distribution and restart the process. A
deployment MUST NOT claim immediate GitHub-grant revocation propagation:
this profile processes no revocation webhooks and makes no subsequent
token-validity checks.

**OPS-4.** Deployments requiring distributed revocation, mandatory
organization/team membership, verified enterprise SSO/MFA claims,
tamper-evident audit storage, compliance certification or protection of
sensitive/private repository data MUST supply a separately designed
and reviewed extension. This implementation MUST NOT be advertised as
providing those properties.

## 10. Conformance verification

The repository's deterministic tests use synthetic credentials, fake
GitHub responses and loopback listeners. They do not authorize a real app
or perform live GitHub writes.

| Evidence | Covered behavior |
| --- | --- |
| `test/hosted.test.mjs` | Configuration rejection, capability isolation, protected assets/APIs, Host checks, headers, state/cookie binding, PKCE, one-time code flow, identity-only output, session rotation, ID authorization, expiry, logout Origin/methods, request bounds, throttling and upstream failures |
| `test/hosted.test.mjs` (device and telemetry) | Origin, cookie and tab binding, provider endpoints, polling and slowdown, cancellation races, expiry, failures, local OTLP/gRPC export and redaction |
| `test/hosted.browser.test.mjs` | Real Chrome sign-in with synthetic web and device authorization, session cookies, WebGL UI under CSP and browser form sign-out |
| `test/serve.test.mjs` | Existing loopback/simulation/live/presenter behavior remains separate |
| `.github/scripts/runtime-bundle.test.mjs` | Released archive includes imported server modules and remains runnable |

Run:

```sh
node scripts/build.mjs
node --test test/hosted.test.mjs test/hosted.browser.test.mjs test/serve.test.mjs .github/scripts/runtime-bundle.test.mjs
```

Browser tests explicitly report a skip when Chrome/Chromium is unavailable.
Passing these checks does not constitute a penetration test, exhaustive
proof of every limit, proxy validation, a real GitHub Enterprise compatibility
test or compliance certification. Production edge configuration, TLS,
secret delivery and audit retention require separate operator verification.

## 11. References

- [RFC2119] [Key words for use in RFCs to Indicate Requirement Levels](https://www.rfc-editor.org/rfc/rfc2119).
- [RFC8174] [Ambiguity of Uppercase vs Lowercase in RFC 2119 Key Words](https://www.rfc-editor.org/rfc/rfc8174).
- [RFC6749] [The OAuth 2.0 Authorization Framework](https://www.rfc-editor.org/rfc/rfc6749).
- [RFC7636] [Proof Key for Code Exchange by OAuth Public Clients](https://www.rfc-editor.org/rfc/rfc7636).
- [RFC8628] [OAuth 2.0 Device Authorization Grant](https://www.rfc-editor.org/rfc/rfc8628).
- [OpenTelemetry Protocol](https://opentelemetry.io/docs/specs/otlp/).
- [RFC9700] [Best Current Practice for OAuth 2.0 Security](https://www.rfc-editor.org/rfc/rfc9700).
- [GitHub App user access tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app).
- [Content Security Policy Level 3](https://www.w3.org/TR/CSP3/).
- [RepoTown deployment manual](city.md#hosted-github-app-sign-in).
