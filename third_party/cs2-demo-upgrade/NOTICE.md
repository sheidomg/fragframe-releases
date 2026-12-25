# cs2-demo-upgrade 1.1.1

Copyright (C) 2026 ChetdeJong. GPL-3.0-or-later, see [LICENSE](LICENSE).
Source: https://github.com/ChetdeJong/cs2-demo-upgrade (tag v1.1.1, commit 3c4568868122ac334cc67587cee2edd28063e0e7).

Converts CS2 demos recorded with 1.39.4.8 – 1.41.4.1 to the 1.41.5.5 format. FragFrame runs it as a separate program
before recording or previewing an old demo. The original demo is not changed.

`cs2-demo-upgrade.exe` is built from the unmodified source in `cs2-demo-upgrade-1.1.1-source.tar.gz`:

    set RUSTFLAGS=-C target-feature=+crt-static
    cargo build --release --locked -p cs2-demo-upgrade

Schemas, asset paths and animation graph data in the source belong to Valve. FragFrame and cs2-demo-upgrade are not
affiliated with Valve.
