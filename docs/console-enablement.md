# Platform Console: turning it on

The Console is off everywhere until every step below is done. Nothing here has been applied to stage.

## 1. Settings by service

| Service | Setting | Value |
|---|---|---|
| Login | `HVA_LOGIN_PLATFORM_ENABLED` | `true` |
| Login | `HVA_LOGIN_PLATFORM_MASTER_KEY` | base64 of 32 random bytes, kept in Key Vault; the service refuses to start with a bad value |
| Login | `HVA_LOGIN_PLATFORM_APP_ID` | `console` (default; never `platform`) |
| Commerce | `COMMERCE_ALLOWED_APP_IDS` | `platform,console` (today `platform`) |
| Audit | `hva.audit.security.platform-reader-roles` | `platform_owner,platform_admin,auditor,support`; also add `console` to the allowed app ids |
| Portal | `CONSOLE_ENABLED` | `true` |
| Portal | `CONSOLE_LOGIN_URL`, `CONSOLE_COMMERCE_URL`, `CONSOLE_AUDIT_URL` | https base URLs of each service |
| Portal | `CONSOLE_APP_ID` / `CONSOLE_PLATFORM_APP_ID` | `quantum-quber` / `console` (defaults) |
| Portal (build) | `NEXT_PUBLIC_CONSOLE_ENABLED` | `true` to show the Quantum Quber card in the Super Admin screen |

Deploy order: Commerce and Audit first (they only accept more tokens), then Login, then the portal.

## 2. First operator

An operator is a Login user under app id `console` plus one active row in `identity.PlatformRoleAssignments`
(`platform_owner`, `platform_admin`, `billing`, `support` or `auditor`). With the Console on, a password alone never
signs in: the first sign-in shows an authenticator QR code and recovery codes.

Creating the user needs Login's own password hashing, so it must go through the Login service, not a hand-written
insert. There is no operator invite or admin API yet; until one exists, create the user with the service's normal
registration path for app id `console`, then grant the role once:

```sql
INSERT INTO [identity].[PlatformRoleAssignments] (UserId, Role, GrantedBy)
VALUES (@userId, N'platform_owner', NULL);
```

Revoke by setting `RevokedAt = SYSUTCDATETIME()`; the row stays as history.

## 3. What each role can do

| Role | Clients, users | Modules | Credits | Audit |
|---|---|---|---|---|
| platform_owner, platform_admin | read | switch | grant/adjust | read |
| billing | read | no | grant/adjust | no |
| support | read | no | no | read |
| auditor | read | no | no | read |

## 4. Rotating the old Super Admin tokens

`lib/super-admin-portals.ts` still holds two tokenized URLs for the legacy products. Rotate those tokens with the
legacy products' owners; this change does not touch them.
