# basic-ftp dependency security

FunkSpace resolves `basic-ftp` through two Lighthouse CI development dependency
paths. Both use the upstream release **6.2.6**, which includes the 6.2.4 fix for
Dependabot alert #159. [GitHub advisory](https://github.com/advisories/GHSA-5pm8-86m8-9m6r)
· [Upstream 6.2.6 release](https://github.com/patrickjuchli/basic-ftp/releases/tag/v6.2.6)

| Path from `@lhci/cli`                                                           | Resolution                                                                                                            |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `proxy-agent@6.5.0` → `pac-proxy-agent@7.2.0` → `get-uri@6.0.5`                 | Keep the CommonJS owner and override its FTP dependency to `6.2.6`. The client retains the methods used by `get-uri`. |
| `lighthouse` → `puppeteer-core` → `proxy-agent@8.0.1` → `pac-proxy-agent@9.0.1` | Select `get-uri@8.0.2`, which declares a compatible `basic-ftp` 6 range, and resolve it to `6.2.6`.                   |

By default, version 6 keeps passive data transfers on the FTP control connection's
host.
[Upstream get-uri changelog](https://github.com/TooTallNate/proxy-agents/blob/get-uri%408.0.2/packages/get-uri/CHANGELOG.md)

After a frozen installation, run `node scripts/test-basic-ftp-security.mjs`.
It verifies both owners' resolved versions, ordinary Unix and DOS listings,
bounded parser behavior, and the FTP fallback with a mocked client. It makes no
network requests. Run Lighthouse CI for changes to this dependency graph.

## Retired 5.x backport

The previous local patch applied the upstream Unix and DOS parser fix for
GHSA-c475-qrg2-pj4r to `basic-ftp@5.3.1`. The released dependencies include
that fix, so the local patch is retired. The historical source and acceptance
record retain the original evidence.
[Backport source](https://github.com/DitmarF/funkspace-app/blob/3ccc77f54bc61a776dba85195f3b7a40cd286530/patches/basic-ftp%405.3.1.patch)
· [Acceptance record](../docs/tasks/fs-6.3-acceptance-findings.md)
