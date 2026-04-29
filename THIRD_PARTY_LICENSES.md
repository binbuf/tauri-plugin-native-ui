# Third-Party Licenses — `tauri-plugin-native-ui`

This file is part of the binary distribution. It must accompany any
`@native-ui/*` npm release and any `tauri-plugin-native-ui` crates.io
release. Do **not** alter the verbatim Apple / Microsoft / OFL clauses
without a legal review.

A more granular per-package breakdown lives in
[`packages/icons/THIRD_PARTY_LICENSES.md`](./packages/icons/THIRD_PARTY_LICENSES.md);
this file is the canonical, distribution-level summary.

---

## What we bundle

### Lucide Icons

- **License:** ISC
- **Source:** https://github.com/lucide-icons/lucide
- **Bundled in:** `@native-ui/icons` as the generic / fallback set.
  Identifiers prefixed with `lucide:`.

```
ISC License

Copyright (c) 2022, Lucide Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

### Fluent UI System Icons

- **License:** MIT
- **Source:** https://github.com/microsoft/fluentui-system-icons
- **Bundled in:** `@native-ui/icons` as the Windows-flavored SVG fallback
  used when Segoe Fluent Icons is not installed. Identifiers prefixed
  with `fluent:`. **Distinct** from the proprietary Segoe Fluent Icons
  font (see "What we do not bundle" below).

```
MIT License

Copyright (c) 2020 Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included
in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR
OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
```

### Phosphor Icons

- **License:** MIT
- **Source:** https://github.com/phosphor-icons/core
- **Bundled in:** `@native-ui/icons` as the macOS-flavored SVG fallback
  used when SF Pro Text / SF Symbols is not installed. Identifiers
  prefixed with `phosphor:`.

```
MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to
deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

### Inter Variable

- **License:** SIL Open Font License 1.1
- **Source:** https://github.com/rsms/inter
- **Bundled in:** `@native-ui/tokens` as the cross-platform fallback font
  for the Linux Adwaita skin and any host that lacks a platform system
  font. The full OFL 1.1 text is at
  https://openfontlicense.org/open-font-license-official-text/.

### Cantarell

- **License:** SIL Open Font License 1.1
- **Source:** https://gitlab.gnome.org/GNOME/cantarell-fonts
- **Bundled in:** `@native-ui/tokens` only when the `cantarell` opt-in
  preset is enabled (Linux Adwaita default font on hosts that do not
  ship it). The full OFL 1.1 text is at
  https://openfontlicense.org/open-font-license-official-text/.

### Adwaita symbolic icons

- **License:** LGPL-3.0-or-later **OR** CC-BY-SA-3.0
- **Source:** https://gitlab.gnome.org/GNOME/adwaita-icon-theme
- **Bundled in:** the Rust crate **only** when the `adwaita-icons` Cargo
  feature is enabled. Apps that ship with this feature must reproduce
  one of the two licenses (consumer's choice) alongside their binary.
  - LGPL-3.0: https://www.gnu.org/licenses/lgpl-3.0.html
  - CC-BY-SA-3.0: https://creativecommons.org/licenses/by-sa/3.0/

### Bundled chrome sprite (`@native-ui/icons` `src/sprite/chrome.svg`)

- **License:** MIT OR Apache-2.0 — same dual-license as the rest of the
  package. Authored from scratch as simple geometric primitives; **not**
  derived from any of the icon families above.

---

## What we do **not** bundle

### Apple SF Pro and SF Symbols

The `@native-ui/icons` registry references SF Pro Text PUA codepoints so
the runtime resolver can render via the OS font when present on macOS.
We do **not** bundle the SF Pro Text TTF, and we do **not** redistribute
SF Symbols glyphs — both are forbidden by Apple's licenses:

> *Apple Font License (excerpt):* "**You may not embed the Apple Font in
> any software programs or other products.** You may distribute the Apple
> Font as part of the Documentation only as it has been provided by Apple
> and only under the terms set forth in this License Agreement."

> *SF Symbols license (excerpt):* "**You may not use SF Symbols — or
> glyphs that are substantially or confusingly similar — in your app
> icons, logos, or any other trademark-related use.** Apple reserves the
> right to review and, in its sole discretion, require modification or
> discontinuance of any use of SF Symbols."

The full SF Pro EULA is shipped with the macOS SDK (`SFPro.dmg`) and on
Apple's developer fonts site: https://developer.apple.com/fonts/.

### Microsoft Segoe UI Variable / Segoe Fluent Icons

The `@native-ui/icons` registry references Segoe Fluent Icons PUA
codepoints so the runtime resolver can render via the OS font when
present on Windows 11. We do **not** bundle the Segoe Fluent Icons TTF
or the Segoe UI Variable TTF.

> *Microsoft Software License Terms — Segoe (excerpt):* "**This license
> does not grant you the right to distribute or sublicense all or part of
> the Software to any third party.** You may not modify, rent, lease,
> lend, sell, redistribute, or sublicense the Software."

The full Segoe license is shipped with the Windows SDK and is reproduced
on Microsoft's font licensing page:
https://learn.microsoft.com/typography/font-list/.

GitHub `microsoft/microsoft-ui-xaml#7055` confirms Microsoft has refused
relicense requests for Segoe Fluent Icons; the proprietary status is
permanent for the foreseeable future.

---

## Pre-commit guard

The repository's pre-commit hook rejects staged files matching
`SF*.svg`, `Segoe*.svg`, `*sf-symbol*`, or `*segoe-fluent*` to prevent
accidental redistribution of the proprietary glyphs above. See
[Risk 7 — icon licensing accidentally violated](./docs/design/14-risks.md#risk-7--icon-licensing-accidentally-violated).
