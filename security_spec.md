# BUNNY FX — Security Specification & Invariants

## 1. Data Invariants
1. **User Isolation & PII Protection**: A user profile (`/users/{userId}`) contains email and financial account settings. Only the authenticated, email-verified owner (`request.auth.uid == userId`) can read (`get`), create, or update their own profile. Listing `/users` is strictly denied.
2. **Owner Binding on Analyses**: A chart analysis (`/analyses/{analysisId}`) cannot exist without `userId == request.auth.uid`, valid bounded `timeframeReports` (max 4), and server-verified `createdAt == request.time`.
3. **Relational Integrity on Opportunities**: A trade opportunity (`/opportunities/{opportunityId}`) must belong to `request.auth.uid` AND reference an existing `/analyses/{analysisId}` document owned by the same user (`get(...).data.userId == request.auth.uid`).
4. **Terminal State Locking**: Once an opportunity transitions out of `ACTIVE` (`EXECUTED`, `DISMISSED`, `EXPIRED`), its status and financial parameters are locked. Once a journal entry transitions out of `OPEN` (`WIN`, `LOSS`, `BREAKEVEN`, `CANCELLED`), its P&L, lots, entry, and exit values are immutable; only `notes`, `lessonsLearned`, and `updatedAt` may be updated.
5. **No Ghost Fields or Oversized Strings**: Every document enforces exact `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, and `.size()` bounds on every string and array.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Any request with `request.auth == null` to `/users`, `/analyses`, `/opportunities`, or `/journalEntries`.
2. **Unverified Email Write**: Authenticated user with `email_verified == false` attempting to create `/analyses/a1`.
3. **Cross-User Profile Read (PII Leak)**: User A requesting `get` on `/users/userB` or `list` on `/users`.
4. **Identity Spoofing on Create**: User A creating `/analyses/a1` with `{ userId: "userB", ... }`.
5. **Ghost Field Shadow Injection**: Creating `/users/userA` with an extra field `{ isAdmin: true }` or `{ role: "admin" }`.
6. **Path ID Poisoning**: Creating `/analyses/${"x".repeat(250)}` or `/analyses/bad$id` with invalid characters/length.
7. **Timestamp Forgery**: Creating `/journalEntries/j1` with client-backdated `createdAt` instead of `request.time`.
8. **Orphaned Opportunity**: Creating `/opportunities/o1` referencing a non-existent `analysisId` or an `analysisId` owned by `userB`.
9. **Terminal State Bypass (Opportunity)**: Updating `/opportunities/o1` from `DISMISSED` back to `ACTIVE` or altering `entryPrice` after creation.
10. **Closed Journal Outcome Tampering**: Updating `realizedPnL` or `status` on a `/journalEntries/j1` document whose existing `status` is `WIN`.
11. **Oversized Array / String Exhaustion**: Creating `/opportunities/o1` with 25 `smcFactors` or a 10KB `conditionalTrigger`.
12. **Unfiltered Collection List**: Querying `/analyses`, `/opportunities`, or `/journalEntries` without a `where("userId", "==", request.auth.uid)` filter.
