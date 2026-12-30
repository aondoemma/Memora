# Memora Firestore Security Specification

## Data Invariants
1. **Strict Multi-Tenant Ownership**: Every document under `/users/{userId}` and its subcollections (`photos`, `photoBlobs`, `albums`) belongs exclusively to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **PII Isolation**: User emails and profile URLs live strictly under `/users/{userId}` with zero cross-user read or list access.
3. **Immutable Ownership & Timestamps**: `ownerId` / `uid` and `createdAt` cannot be modified after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
4. **Immutable Preview Blobs**: `/users/{userId}/photoBlobs/{photoId}` documents are strictly write-once (create/get/delete only, no update, no list) and capped to prevent oversized payloads (`dataUrl <= 250000`, `thumbDataUrl <= 90000`).
5. **Bounded Collections & Strict Schemas**: `tags` list is capped at 15 items; `albumIds` is capped at 30 items; every string and document ID has strict length and regex bounds; shadow/extra fields are rejected on create and update.
6. **Verified Identity**: All writes require `request.auth.token.email_verified == true`.
7. **Master Gate**: Subcollection single-doc writes verify parent profile ownership via `exists(/databases/$(database)/documents/users/$(userId))`.

## The "Dirty Dozen" Attack Payloads (all MUST return PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `GET /users/userA`.
2. **Unverified email write**: User with `email_verified: false` attempts `CREATE /users/userA`.
3. **Shadow field injection on profile**: `CREATE /users/userA` with `{ ..., isAdmin: true }`.
4. **Identity spoofing on photo**: User A attempts `CREATE /users/userA/photos/p1` with `ownerId: "userB"`.
5. **Invalid document ID poisoning**: `CREATE /users/userA/photos/bad$id!...` with non-alphanumeric or >128 char ID.
6. **Fake client timestamp**: `CREATE /users/userA/albums/a1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
7. **Immutable owner mutation**: `UPDATE /users/userA/photos/p1` changing `ownerId` to `"userB"`.
8. **Unbounded tags DoS**: `UPDATE /users/userA/photos/p1` with `tags` array containing 50 strings.
9. **Oversized blob injection**: `CREATE /users/userA/photoBlobs/p1` with `dataUrl` exceeding 250,000 bytes.
10. **Blob mutation attempt**: `UPDATE /users/userA/photoBlobs/p1` modifying `dataUrl`.
11. **Non-JPEG blob MIME smuggling**: `CREATE /users/userA/photoBlobs/p1` with `dataUrl: "data:text/html;base64,..."`.
12. **Unscoped list query**: User B attempts `LIST /users/userA/photos` without matching `uid`.
