# Upstream

Vendored from [e2e-inc/e2e](https://github.com/e2e-inc/e2e/tree/d53602a843f36d69c08d918ad0d5ffecd0ecc6ae/skills/e2e) at commit `d53602a843f36d69c08d918ad0d5ffecd0ecc6ae`.

Apache License 2.0. The full license is in `LICENSE`, copied from the upstream root.

This copy is ours. The nine files from upstream's `skills/e2e/` (`SKILL.md` and `references/`) are byte-for-byte unchanged. `LICENSE` and this file are local additions.

The skill drives the `e2e` test runner and its MCP server. This repo does not depend on `e2e` yet: the skill's `setup` reference covers adding `e2e.config.ts` and the packages, and those packages are a dependency change that needs owner sign-off.

## Take upstream fixes

1. Fetch the proposed upstream revision into a separate checkout.
2. Compare its `skills/e2e/` and root `LICENSE` with this pinned revision.
3. Review the diff before replacing the upstream files here. Preserve the local additions.
4. Record the new full commit here and in `PROVENANCE.md`.
5. Run `pnpm turbo run check test build`.
