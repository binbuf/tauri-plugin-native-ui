# Third-Party Licenses — `@native-ui/icons`

The icon resolver references several upstream icon families by string
identifier (`lucide:search`, `phosphor:magnifying-glass-regular`,
`fluent:search_24_regular`, `adwaita:system-search-symbolic`). Consumers
install the actual packages as peer dependencies; the licensing notes below
apply to those packages and to the per-platform proprietary fonts the
resolver *points at* (but does **not** redistribute).

This file is part of the binary distribution and must accompany any release
that bundles the icons package. Do not alter the verbatim Apple / Microsoft
clauses without a legal review.

---

## Lucide Icons

- **License:** ISC
- **Source:** https://github.com/lucide-icons/lucide
- **Used as:** the package's "generic" fallback set; identifiers prefixed
  with `lucide:`.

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

---

## Fluent UI System Icons

- **License:** MIT
- **Source:** https://github.com/microsoft/fluentui-system-icons
- **Used as:** the Windows-flavored SVG fallback when Segoe Fluent Icons is
  not installed; identifiers prefixed with `fluent:`. Distinct from the
  proprietary Segoe Fluent Icons font (see "Microsoft Segoe" below).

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

---

## Phosphor Icons

- **License:** MIT
- **Source:** https://github.com/phosphor-icons/core
- **Used as:** the macOS-flavored SVG fallback when SF Pro Text / SF Symbols
  is not installed; identifiers prefixed with `phosphor:`. Phosphor's six
  weights make it the closest visual analog to SF Symbols on cross-platform
  hosts.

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

---

## Adwaita Icon Theme (optional Linux peer dep)

- **License:** LGPL-3.0-or-later OR CC-BY-SA-3.0
- **Source:** https://gitlab.gnome.org/GNOME/adwaita-icon-theme
- **Used as:** the Linux platform-flavored SVG when consumers opt into the
  Adwaita pack; identifiers prefixed with `adwaita:`. The icons package does
  **not** redistribute Adwaita symbolic SVGs by default — this is an opt-in
  peer dep per `docs/design/09-icons.md § layered runtime resolution`.

The full LGPL-3 and CC-BY-SA-3.0 texts are available at:

  - https://www.gnu.org/licenses/lgpl-3.0.html
  - https://creativecommons.org/licenses/by-sa/3.0/

Apps that bundle Adwaita symbolic icons must reproduce one of these
licenses (per the user's choice between the two) alongside the binary.

---

## Apple SF Pro and SF Symbols (referenced, **not** bundled)

The icons package references SF Pro Text PUA codepoints in `src/registry.ts`
so the resolver can render via the OS font when present on macOS. We do
**not** bundle the SF Pro Text TTF, and we do **not** redistribute SF Symbols
glyphs — both are forbidden by Apple's licenses. Verbatim:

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
Apple's developer fonts site:
https://developer.apple.com/fonts/

---

## Microsoft Segoe UI Variable / Segoe Fluent Icons (referenced, **not** bundled)

The icons package references Segoe Fluent Icons PUA codepoints in
`src/registry.ts` so the resolver can render via the OS font when present
on Windows 11. We do **not** bundle the Segoe Fluent Icons TTF.

> *Microsoft Software License Terms — Segoe (excerpt):* "**This license
> does not grant you the right to distribute or sublicense all or part of
> the Software to any third party.** You may not modify, rent, lease,
> lend, sell, redistribute, or sublicense the Software."

The full Segoe license is shipped with the Windows SDK and is reproduced
on Microsoft's font licensing page:
https://learn.microsoft.com/typography/font-list/

GitHub `microsoft/microsoft-ui-xaml#7055` confirms Microsoft has refused
relicense requests for Segoe Fluent Icons; the proprietary status is
permanent for the foreseeable future.

---

## Bundled chrome sprite (`src/sprite/chrome.svg`)

- **License:** MIT OR Apache-2.0 — the same dual-license as the rest of the
  package.
- **Authorship:** authored from scratch as simple geometric primitives
  (lines, rectangles, polylines). **Not** derived from Lucide / Phosphor /
  Fluent / SF Symbols / Segoe Fluent Icons — see the comment header at the
  top of `src/sprite/chrome.svg`.
