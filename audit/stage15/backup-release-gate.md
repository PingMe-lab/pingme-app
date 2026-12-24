# Stage 15 release gate

Status: NOT APPROVED FOR PRODUCTION.

- Obtain an encrypted, access-restricted database backup covering application schemas and required auth data using the supported Supabase backup or dump procedure. Never commit dumps, credentials or customer data to GitHub.
- Export private Storage objects separately, including object paths and checksums; database backup alone does not contain object bytes.
- Restore into an isolated private environment, never production. Compare table counts, constraints, grants, policies, object checksums and representative authorized downloads. Keep E2E keys protected; verify client recovery separately.
- Verify legacy clients and Realtime dependencies before applying legacy-table-hardening-draft.sql. Preserve exact pre-change grants and policies privately for rollback review. Do not blindly reopen public access.
- Test current APK and web on three physical devices with synthetic accounts. Stop on wrong recipient, unauthorized access or data loss.
- Record only sanitized pass/fail evidence. Require operator approval before production changes.
