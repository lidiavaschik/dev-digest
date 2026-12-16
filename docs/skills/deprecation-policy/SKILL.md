---
name: deprecation-policy
description: Use when a PR removes or replaces a route, response field, query/body parameter or exported function; require a deprecation step before removal (marked deprecated, announced, a replacement available, a sunset date) and flag a removal that skips it.
type: rubric
---
# Deprecation Policy

Removing something clients use is allowed — but only after it was deprecated.
A removal is safe when the thing was (1) marked deprecated, (2) given a working
replacement, and (3) announced with a sunset date that has passed.

## Deprecating correctly — expect these in the PR
- **HTTP**: the old route/field still works and responds with `Deprecation: true`
  and `Sunset: <date>` headers (RFC 8594), plus a `Link` to the replacement.
- **Code**: a `@deprecated` JSDoc tag naming the replacement and the removal version.
- **Docs**: a CHANGELOG / API-docs entry with the replacement and the sunset date.
- **Contract**: the OpenAPI operation or schema property has `deprecated: true`.

## Flag
- **CRITICAL** — a public route, field, parameter or export removed with no
  evidence it was deprecated before (no `@deprecated`, no headers, no changelog).
- **WARNING** — deprecated without a replacement, or without a sunset date; a
  removal before the announced sunset date.
- **SUGGESTION** — a deprecation that is not mentioned in the changelog.

## Examples

❌ **Bad** — removed in one step:
```diff
- app.get('/v1/invoices', listInvoicesV1)
```
→ CRITICAL: "GET /v1/invoices removed without a deprecation period. Keep it,
mark it deprecated with Deprecation/Sunset headers, and remove it after the sunset date."

✅ **Good** — deprecated first, removal scheduled:
```diff
  app.get('/v1/invoices', (req, reply) => {
+   reply.header('Deprecation', 'true');
+   reply.header('Sunset', 'Wed, 01 Apr 2027 00:00:00 GMT');
+   reply.header('Link', '</v2/invoices>; rel="successor-version"');
    return listInvoicesV1(req, reply);
  });
+ app.get('/v2/invoices', listInvoicesV2);
```

❌ **Bad** — an export deleted:
```diff
- export function formatPrice(cents: number): string
```

✅ **Good** — kept as a deprecated alias:
```diff
+ /** @deprecated Use `formatMoney` — removed in 3.0.0. */
  export function formatPrice(cents: number): string { return formatMoney(cents); }
```
