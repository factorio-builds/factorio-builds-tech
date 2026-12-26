# OpenIddict instead of Duende IdentityServer

Date: 2026-12-25

## Context

`FactorioTech.Identity` logs people in through GitHub or Discord and issues the tokens that the API accepts. It used
Duende IdentityServer. Production use of Duende needs a paid license, or a Community Edition that Duende has to approve.

## Decision

Use [OpenIddict](https://documentation.openiddict.com), which is free under the Apache 2.0 license.

-   Users, roles and external logins stay in the ASP.NET Identity tables.
-   OAuth clients are still defined in `IdentityConfig`. They are copied to the database at every start, because
    OpenIddict only looks for them there. Old tokens are deleted at the same time.
-   The signing and encryption keys are created on the first start in `AppConfig.ProtectedDataDir`.
-   Access tokens are signed but not encrypted, so the API needs no key of its own.
-   There are no refresh tokens. The website never used them, and a session ends after an hour, as before.

## Consequences

-   `AppConfig.ProtectedDataDir` has to survive restarts. If the keys are lost, everyone has to log in again.
-   More than one instance of the identity server needs a shared directory, and the first start has to be done by one of
    them alone.
-   The migration drops the tables of Duende. They held sessions and keys, but no accounts.
-   There is no userinfo, introspection or revocation endpoint. Nothing called them.
