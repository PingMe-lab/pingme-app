# PingMe — Master Context

24 December 2026 | Stage 14 | Development only

## Baseline
- Web baseline 23.7.4; Android APK 23.0.13 (audit reports).
- Verified main: 0de36c66d65bcdc18df9dab0c3bddac8f6eaee06.
- Stage 14 branch starts from main, not from the separate audit or PWA branches.
- Source of continuity: owner-held internal audit reports 1–13. Sensitive findings and customer information are intentionally omitted from this public repository document.

## Invariants
Preserve existing authentication, PKCE S256, encryption and key management, PIN identity, device transfer, role separation, message destination and retry semantics, private storage, existing features and PWA icon. Never infer server authorization from UI visibility. No production database changes, destructive operations, merge or production deployment without review and release gates. Keep separate PWA work and deferred migrations isolated.

## Stage 14 acceptance criteria
1. Message chevron: incoming/outgoing, private/group, all media types; open existing action menu for exact message; preserve permissions and avoid covering content or controls.
2. Guided signup: separate login and password recovery; email/password, confirmation, email verification, six-digit PIN, enter app. Only current action enabled, completed steps marked, prevent duplicate submissions, recover from errors, test delayed email, resend, offline and browser return. Preserve PKCE and Android return semantics.
3. Payment admin: distinguish current account details from order-time snapshot; authorized server-side editing only; preserve original transaction data; any historical correction requires reason, timestamp and actor; test ordinary user and information admin denial and consistency across payment flows.

## Release gates
Run existing regression suite and targeted tests using synthetic accounts. Verify real-device behavior on three phones, message destinations, notifications, offline retry and account transfer. Preserve backups and test recovery before any deferred migration. Do not claim full security or independent certification. Record test evidence and unresolved risks. No secrets or private audit details in public commits.

## Current status
Baseline branch revisions verified on GitHub. Stage 14 implementation and tests pending. Production deployment and database not verified in this session. No production changes authorized by this document.

## Stage 15 — release readiness (24 December 2026)
- Stage 14 reference commit: 7a4f5319e30c9f807eda3aec1525259627d74ae3. All six push workflows completed successfully (51538821255, 51538821673, 51538821272, 51538821307, 51538821376, 51538821371).
- Stage 15 index.html blob matches the tested Stage 14 application. Candidate label proposed: 23.8.0-UJI; runtime version not yet changed.
- Owner reports local database archives readable and storage copies completed. Full recovery remains unverified; keep private backup files outside GitHub.
- Physical three-device tests and complete recovery remain open. Payment correction SQL and group migration must not be applied to production until separately reviewed and approved. No production deployment.

### Stage 15 automated candidate checkpoint
- Web display label 23.8.0-UJI applied; APK not rebuilt.
- Commit b07c4c82b88aa7ec289b4bf2e96acd53556f8472: all seven push workflows successful (51594701975, 51594701950, 51594701993, 51594702011, 51594701972, 51594701952, 51594701956).
- Automated checkpoint passed; physical device testing, isolated preview configuration and complete recovery remain open. No production release approval.
