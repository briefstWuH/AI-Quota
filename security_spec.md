# Security Specification — Kontingent-Monitor

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: `/users/{userId}` contains `email` and `displayName` and is strictly readable/writable only by `request.auth.uid == userId` with `request.auth.token.email_verified == true`. No cross-user reads or blanket `isSignedIn()` reads exist anywhere.
2. **Master Gate Relational Sync**: Documents under `/users/{userId}/quotas/{quotaId}` can only exist if parent `/users/{userId}` exists (`existsAfter` on create, `exists` on update/delete) and `userId == request.auth.uid`.
3. **Track Allowlist**: `quotaId` and `trackId` must strictly match one of `claude`, `codex`, `antigravity_gemini`, `antigravity_claude`, and `quotaId == incoming().trackId`.
4. **Immutable Ownership & Creation Timestamps**: `ownerId`, `trackId`, and `createdAt` can never change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Bounded Numeric & String Values**: `remaining5h`/`remaining7d` in `[0, 100]`, `warnThreshold5h`/`warnThreshold7d` in `[1, 95]`, `resetAt5h`/`resetAt7d` valid epoch milliseconds in `[1700000000000, 4102444800000]`, `planLabel` 1..64 chars, `displayName` 1..120 chars, `email` 3..254 chars.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/uid_alice/quotas/claude` with `auth = null`.
2. **Cross-user PII read**: `GET /users/uid_alice` authenticated as `uid_bob`.
3. **Cross-user quota list**: `LIST /users/uid_alice/quotas` authenticated as `uid_bob`.
4. **Unverified email write**: `CREATE /users/uid_alice` with `auth.token.email_verified = false`.
5. **Identity spoofing on create**: `CREATE /users/uid_alice/quotas/claude` with `{ "ownerId": "uid_bob", ... }`.
6. **Shadow / ghost field injection**: `UPDATE /users/uid_alice/quotas/claude` adding `{ "isAdmin": true }`.
7. **Out-of-bounds percentage poisoning**: `UPDATE /users/uid_alice/quotas/claude` with `{ "remaining5h": 999 }`.
8. **Invalid threshold poisoning**: `UPDATE /users/uid_alice/quotas/claude` with `{ "warnThreshold7d": 0 }`.
9. **Arbitrary track ID / ID poisoning**: `CREATE /users/uid_alice/quotas/evil_track_123` with invalid `trackId`.
10. **Immutable field tampering**: `UPDATE /users/uid_alice/quotas/claude` modifying `createdAt` or `trackId`.
11. **Client-forged server timestamp**: `UPDATE /users/uid_alice/quotas/claude` with `updatedAt != request.time`.
12. **Orphaned subcollection write**: `CREATE /users/uid_new/quotas/claude` without parent `/users/uid_new` existing in DB or same batch.

## 3. Red Team Audit Checklist
- Global catch-all default deny `match /{document=**} { allow read, write: if false; }` present at top.
- `isValidUserProfile` and `isValidQuotaTrack` wrap every `create` and `update`.
- Every `allow update` uses explicit Action-Based `affectedKeys().hasOnly(...)` allowlists.
- Every `string` check enforces `.size()` bounds matching `firebase-blueprint.json`.
- `allow list` on `quotas` explicitly checks `isOwner(userId) && resource.data.ownerId == request.auth.uid`.
