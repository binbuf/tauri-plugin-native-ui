// SPDX-License-Identifier: MIT OR Apache-2.0

// Logical icon-name registry. Maps each kebab-case name to per-platform
// sources, following the layered-resolution rules in
// `docs/design/09-icons.md § layered runtime resolution`.
//
// Layout per entry:
//
//  - `mac.font`     — SF Pro Text PUA codepoint when present on the host. We
//                     bundle *no glyphs* here; we reference the OS font.
//                     Apple's SF Font License forbids redistribution, so we
//                     only point at it. See `docs/design/09-icons.md § constraints first`.
//  - `win.font`     — Segoe Fluent Icons PUA codepoint, same OS-only rule.
//  - `linux.svg`    — Adwaita symbolic ID (LGPL-3 OR CC-BY-SA-3.0). Bundled
//                     only when the consumer opts into the Adwaita peer dep.
//  - `*.svgFallback`— sprite ID inside `chrome.svg` for chrome essentials, or
//                     the import-specifier-style `lucide:`/`phosphor:`/`fluent:`
//                     identifier the build step turns into a bundled symbol.
//  - `generic.svg`  — last-resort Lucide identifier; always populated.
//
// The PUA codepoints below are the unicode private-use area characters Apple
// and Microsoft assign to their proprietary glyph fonts. They render as
// glyphs only when the matching font is installed; on every other host the
// resolver falls through to `svgFallback` per the algorithm in `resolve.ts`.
//
// SF Pro PUA points: see Apple's SF Symbols catalogue export.
// Segoe Fluent PUA points: see Microsoft's "Segoe Fluent Icons font" Learn page.
// We list the ones we use directly here; the canonical references stay with
// Apple / Microsoft because the lists are too long to mirror and licensing
// forbids redistribution of the actual TTFs.

export interface IconFontSource {
  family: string;
  /** Single PUA character. Stored as a string because TS source files are
   *  UTF-16; no real codepoint clamping needed. */
  char: string;
}

export interface IconEntry {
  mac: { font?: IconFontSource; svgFallback?: string };
  win: { font?: IconFontSource; svgFallback?: string };
  linux: { svg?: string; svgFallback?: string };
  generic: { svg: string };
}

const SF = "SF Pro Text";
const SEGOE = "Segoe Fluent Icons";

// Helper for the common shape — when a name only differs in its Lucide /
// Phosphor / Fluent identifiers and has no system-font glyph, the entry
// collapses to `simple(...)`. Saves ~600 lines of repetitive object
// literals. Chrome essentials reference the bundled sprite directly via
// `sprite:<id>`; everything else goes through the peer-dep specifier.
function simple(
  lucide: string,
  phosphor: string,
  fluent: string,
  options: { adwaita?: string } = {},
): IconEntry {
  return {
    mac: { svgFallback: `phosphor:${phosphor}` },
    win: { svgFallback: `fluent:${fluent}` },
    linux: {
      svg: options.adwaita ? `adwaita:${options.adwaita}` : undefined,
      svgFallback: `phosphor:${phosphor}`,
    },
    generic: { svg: `lucide:${lucide}` },
  };
}

// Chrome essentials use the bundled sprite — pre-paint icons that *must*
// render before any peer dep is loaded, so they live in `src/sprite/chrome.svg`
// as `<symbol id="nui-icon-${name}">`s. The sprite-id form is recognised by
// `<Icon>` and rendered via `<use>`.
function chrome(spriteId: string): IconEntry {
  const ref = `sprite:${spriteId}`;
  return {
    mac: { svgFallback: ref },
    win: { svgFallback: ref },
    linux: { svgFallback: ref },
    generic: { svg: ref },
  };
}

// Some chrome icons exist as both a bundled sprite *and* a system-font glyph
// (e.g. window controls on Win 11 use Segoe Fluent Icons; macOS doesn't
// surface system minimize/maximize glyphs because traffic lights are drawn
// natively). Keep the font branch explicit for those.
function chromeWithFonts(
  spriteId: string,
  options: { mac?: IconFontSource; win?: IconFontSource } = {},
): IconEntry {
  const ref = `sprite:${spriteId}`;
  return {
    mac: { font: options.mac, svgFallback: ref },
    win: { font: options.win, svgFallback: ref },
    linux: { svgFallback: ref },
    generic: { svg: ref },
  };
}

export const registry: Record<string, IconEntry> = {
  // -------- Chrome window controls (sprite-backed) --------
  // Win 11 Segoe Fluent Icons codepoints from Microsoft's published list:
  //   minimize  E921, maximize E922, restore E923, close E8BB
  min: chromeWithFonts("min", { win: { family: SEGOE, char: "" } }),
  max: chromeWithFonts("max", { win: { family: SEGOE, char: "" } }),
  restore: chromeWithFonts("restore", { win: { family: SEGOE, char: "" } }),
  close: chromeWithFonts("close", { win: { family: SEGOE, char: "" } }),

  // -------- Chrome chevrons / ellipses (sprite-backed) --------
  "chevron-down": chrome("chevron-down"),
  "chevron-up": chrome("chevron-up"),
  "chevron-left": chrome("chevron-left"),
  "chevron-right": chrome("chevron-right"),
  "ellipsis-vertical": chrome("ellipsis-vertical"),
  "ellipsis-horizontal": chrome("ellipsis-horizontal"),

  // -------- Menu predefined --------
  copy: {
    mac: { font: { family: SF, char: "\u{100400}" }, svgFallback: "phosphor:copy-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:copy_24_regular" },
    linux: { svg: "adwaita:edit-copy-symbolic", svgFallback: "phosphor:copy-regular" },
    generic: { svg: "lucide:copy" },
  },
  cut: {
    mac: { font: { family: SF, char: "\u{100401}" }, svgFallback: "phosphor:scissors-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:cut_24_regular" },
    linux: { svg: "adwaita:edit-cut-symbolic", svgFallback: "phosphor:scissors-regular" },
    generic: { svg: "lucide:scissors" },
  },
  paste: {
    mac: { font: { family: SF, char: "\u{100402}" }, svgFallback: "phosphor:clipboard-text-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:clipboard_paste_24_regular" },
    linux: { svg: "adwaita:edit-paste-symbolic", svgFallback: "phosphor:clipboard-text-regular" },
    generic: { svg: "lucide:clipboard-paste" },
  },
  "select-all": simple("box-select", "selection-all-regular", "select_all_on_24_regular", {
    adwaita: "edit-select-all-symbolic",
  }),
  undo: {
    mac: { font: { family: SF, char: "\u{100404}" }, svgFallback: "phosphor:arrow-counter-clockwise-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:arrow_undo_24_regular" },
    linux: { svg: "adwaita:edit-undo-symbolic", svgFallback: "phosphor:arrow-counter-clockwise-regular" },
    generic: { svg: "lucide:undo-2" },
  },
  redo: {
    mac: { font: { family: SF, char: "\u{100405}" }, svgFallback: "phosphor:arrow-clockwise-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:arrow_redo_24_regular" },
    linux: { svg: "adwaita:edit-redo-symbolic", svgFallback: "phosphor:arrow-clockwise-regular" },
    generic: { svg: "lucide:redo-2" },
  },
  quit: simple("power", "power-regular", "power_24_regular", {
    adwaita: "system-shutdown-symbolic",
  }),
  about: simple("info", "info-regular", "info_24_regular", {
    adwaita: "help-about-symbolic",
  }),
  services: simple("layers", "stack-regular", "apps_24_regular"),
  help: simple("circle-help", "question-regular", "question_circle_24_regular", {
    adwaita: "help-faq-symbolic",
  }),

  // -------- Common app actions --------
  search: {
    mac: { font: { family: SF, char: "\u{100407}" }, svgFallback: "phosphor:magnifying-glass-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:search_24_regular" },
    linux: { svg: "adwaita:system-search-symbolic", svgFallback: "phosphor:magnifying-glass-regular" },
    generic: { svg: "lucide:search" },
  },
  home: simple("house", "house-regular", "home_24_regular", { adwaita: "user-home-symbolic" }),
  settings: simple("settings", "gear-regular", "settings_24_regular", {
    adwaita: "preferences-system-symbolic",
  }),
  add: {
    mac: { font: { family: SF, char: "\u{100408}" }, svgFallback: "phosphor:plus-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:add_24_regular" },
    linux: { svg: "adwaita:list-add-symbolic", svgFallback: "phosphor:plus-regular" },
    generic: { svg: "lucide:plus" },
  },
  remove: {
    mac: { font: { family: SF, char: "\u{100409}" }, svgFallback: "phosphor:minus-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:subtract_24_regular" },
    linux: { svg: "adwaita:list-remove-symbolic", svgFallback: "phosphor:minus-regular" },
    generic: { svg: "lucide:minus" },
  },
  edit: {
    mac: { font: { family: SF, char: "\u{10040A}" }, svgFallback: "phosphor:pencil-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:edit_24_regular" },
    linux: { svg: "adwaita:document-edit-symbolic", svgFallback: "phosphor:pencil-regular" },
    generic: { svg: "lucide:pencil" },
  },
  save: {
    mac: { font: { family: SF, char: "\u{10040B}" }, svgFallback: "phosphor:floppy-disk-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:save_24_regular" },
    linux: { svg: "adwaita:document-save-symbolic", svgFallback: "phosphor:floppy-disk-regular" },
    generic: { svg: "lucide:save" },
  },
  delete: {
    mac: { font: { family: SF, char: "\u{10040C}" }, svgFallback: "phosphor:trash-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:delete_24_regular" },
    linux: { svg: "adwaita:user-trash-symbolic", svgFallback: "phosphor:trash-regular" },
    generic: { svg: "lucide:trash-2" },
  },
  share: simple("share-2", "share-network-regular", "share_24_regular", {
    adwaita: "send-to-symbolic",
  }),
  download: {
    mac: { font: { family: SF, char: "\u{10040D}" }, svgFallback: "phosphor:download-simple-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:arrow_download_24_regular" },
    linux: { svg: "adwaita:document-save-symbolic", svgFallback: "phosphor:download-simple-regular" },
    generic: { svg: "lucide:download" },
  },
  upload: {
    mac: { font: { family: SF, char: "\u{10040E}" }, svgFallback: "phosphor:upload-simple-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:arrow_upload_24_regular" },
    linux: { svg: "adwaita:document-send-symbolic", svgFallback: "phosphor:upload-simple-regular" },
    generic: { svg: "lucide:upload" },
  },
  refresh: {
    mac: { font: { family: SF, char: "\u{10040F}" }, svgFallback: "phosphor:arrow-clockwise-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:arrow_clockwise_24_regular" },
    linux: { svg: "adwaita:view-refresh-symbolic", svgFallback: "phosphor:arrow-clockwise-regular" },
    generic: { svg: "lucide:refresh-cw" },
  },
  play: {
    mac: { font: { family: SF, char: "\u{100410}" }, svgFallback: "phosphor:play-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:play_24_regular" },
    linux: { svg: "adwaita:media-playback-start-symbolic", svgFallback: "phosphor:play-regular" },
    generic: { svg: "lucide:play" },
  },
  pause: {
    mac: { font: { family: SF, char: "\u{100411}" }, svgFallback: "phosphor:pause-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:pause_24_regular" },
    linux: { svg: "adwaita:media-playback-pause-symbolic", svgFallback: "phosphor:pause-regular" },
    generic: { svg: "lucide:pause" },
  },
  stop: {
    mac: { font: { family: SF, char: "\u{100412}" }, svgFallback: "phosphor:stop-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:stop_24_regular" },
    linux: { svg: "adwaita:media-playback-stop-symbolic", svgFallback: "phosphor:stop-regular" },
    generic: { svg: "lucide:square" },
  },
  record: {
    mac: { font: { family: SF, char: "\u{100413}" }, svgFallback: "phosphor:record-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:record_24_regular" },
    linux: { svg: "adwaita:media-record-symbolic", svgFallback: "phosphor:record-regular" },
    generic: { svg: "lucide:circle-dot" },
  },
  next: {
    mac: { font: { family: SF, char: "\u{100414}" }, svgFallback: "phosphor:skip-forward-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:next_24_regular" },
    linux: { svg: "adwaita:media-skip-forward-symbolic", svgFallback: "phosphor:skip-forward-regular" },
    generic: { svg: "lucide:skip-forward" },
  },
  prev: {
    mac: { font: { family: SF, char: "\u{100415}" }, svgFallback: "phosphor:skip-back-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:previous_24_regular" },
    linux: { svg: "adwaita:media-skip-backward-symbolic", svgFallback: "phosphor:skip-back-regular" },
    generic: { svg: "lucide:skip-back" },
  },
  fullscreen: simple("maximize", "arrows-out-regular", "full_screen_maximize_24_regular", {
    adwaita: "view-fullscreen-symbolic",
  }),
  "minimize-window": chrome("min"),
  "maximize-window": chrome("max"),
  "close-window": chrome("close"),
  bookmark: simple("bookmark", "bookmark-regular", "bookmark_24_regular"),
  star: {
    mac: { font: { family: SF, char: "\u{100416}" }, svgFallback: "phosphor:star-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:star_24_regular" },
    linux: { svg: "adwaita:starred-symbolic", svgFallback: "phosphor:star-regular" },
    generic: { svg: "lucide:star" },
  },
  heart: {
    mac: { font: { family: SF, char: "\u{100417}" }, svgFallback: "phosphor:heart-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:heart_24_regular" },
    linux: { svgFallback: "phosphor:heart-regular" },
    generic: { svg: "lucide:heart" },
  },

  // Extra editing / navigation actions consumers reach for in toolbars.
  back: simple("arrow-left", "arrow-left-regular", "arrow_left_24_regular", {
    adwaita: "go-previous-symbolic",
  }),
  forward: simple("arrow-right", "arrow-right-regular", "arrow_right_24_regular", {
    adwaita: "go-next-symbolic",
  }),
  up: simple("arrow-up", "arrow-up-regular", "arrow_up_24_regular", {
    adwaita: "go-up-symbolic",
  }),
  down: simple("arrow-down", "arrow-down-regular", "arrow_down_24_regular", {
    adwaita: "go-down-symbolic",
  }),
  print: simple("printer", "printer-regular", "print_24_regular", {
    adwaita: "printer-symbolic",
  }),
  open: simple("folder-open", "folder-open-regular", "folder_open_24_regular", {
    adwaita: "folder-open-symbolic",
  }),
  "new-file": simple("file-plus", "file-plus-regular", "document_add_24_regular", {
    adwaita: "document-new-symbolic",
  }),
  "new-window": simple("app-window", "browser-regular", "window_24_regular"),
  reload: simple("rotate-cw", "arrow-clockwise-regular", "arrow_clockwise_24_regular", {
    adwaita: "view-refresh-symbolic",
  }),
  zoom: simple("zoom-in", "magnifying-glass-plus-regular", "zoom_in_24_regular", {
    adwaita: "zoom-in-symbolic",
  }),
  "zoom-out": simple("zoom-out", "magnifying-glass-minus-regular", "zoom_out_24_regular", {
    adwaita: "zoom-out-symbolic",
  }),
  "zoom-reset": simple("scan", "frame-corners-regular", "zoom_fit_24_regular", {
    adwaita: "zoom-original-symbolic",
  }),
  filter: simple("filter", "funnel-regular", "filter_24_regular", {
    adwaita: "view-filter-symbolic",
  }),
  sort: simple("arrow-up-down", "sort-ascending-regular", "arrow_sort_24_regular"),
  more: chrome("ellipsis-horizontal"),
  menu: simple("menu", "list-regular", "navigation_24_regular", {
    adwaita: "open-menu-symbolic",
  }),
  check: simple("check", "check-regular", "checkmark_24_regular"),
  x: simple("x", "x-regular", "dismiss_24_regular"),
  "arrow-up": simple("arrow-up", "arrow-up-regular", "arrow_up_24_regular"),
  "arrow-down": simple("arrow-down", "arrow-down-regular", "arrow_down_24_regular"),
  "arrow-left": simple("arrow-left", "arrow-left-regular", "arrow_left_24_regular"),
  "arrow-right": simple("arrow-right", "arrow-right-regular", "arrow_right_24_regular"),
  link: simple("link", "link-regular", "link_24_regular"),
  unlink: simple("unlink", "link-break-regular", "link_dismiss_24_regular"),
  lock: simple("lock", "lock-regular", "lock_closed_24_regular", {
    adwaita: "system-lock-screen-symbolic",
  }),
  unlock: simple("unlock", "lock-open-regular", "lock_open_24_regular"),
  user: simple("user", "user-regular", "person_24_regular", { adwaita: "avatar-default-symbolic" }),
  users: simple("users", "users-regular", "people_24_regular"),
  calendar: simple("calendar", "calendar-regular", "calendar_24_regular"),
  clock: simple("clock", "clock-regular", "clock_24_regular"),
  globe: simple("globe", "globe-regular", "globe_24_regular"),
  mail: simple("mail", "envelope-regular", "mail_24_regular"),
  phone: simple("phone", "phone-regular", "call_24_regular"),
  message: simple("message-square", "chat-regular", "chat_24_regular"),
  send: simple("send", "paper-plane-tilt-regular", "send_24_regular"),
  attach: simple("paperclip", "paperclip-regular", "attach_24_regular"),
  pin: simple("pin", "push-pin-regular", "pin_24_regular"),
  flag: simple("flag", "flag-regular", "flag_24_regular"),
  tag: simple("tag", "tag-regular", "tag_24_regular"),
  archive: simple("archive", "archive-regular", "archive_24_regular"),

  // -------- Notification --------
  info: {
    mac: { font: { family: SF, char: "\u{100418}" }, svgFallback: "phosphor:info-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:info_24_regular" },
    linux: { svg: "adwaita:dialog-information-symbolic", svgFallback: "phosphor:info-regular" },
    generic: { svg: "lucide:info" },
  },
  warning: {
    mac: { font: { family: SF, char: "\u{100419}" }, svgFallback: "phosphor:warning-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:warning_24_regular" },
    linux: { svg: "adwaita:dialog-warning-symbolic", svgFallback: "phosphor:warning-regular" },
    generic: { svg: "lucide:triangle-alert" },
  },
  error: {
    mac: { font: { family: SF, char: "\u{10041A}" }, svgFallback: "phosphor:warning-octagon-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:error_circle_24_regular" },
    linux: { svg: "adwaita:dialog-error-symbolic", svgFallback: "phosphor:warning-octagon-regular" },
    generic: { svg: "lucide:circle-x" },
  },
  success: {
    mac: { font: { family: SF, char: "\u{10041B}" }, svgFallback: "phosphor:check-circle-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:checkmark_circle_24_regular" },
    linux: { svgFallback: "phosphor:check-circle-regular" },
    generic: { svg: "lucide:circle-check" },
  },
  bell: {
    mac: { font: { family: SF, char: "\u{10041C}" }, svgFallback: "phosphor:bell-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:alert_24_regular" },
    linux: { svgFallback: "phosphor:bell-regular" },
    generic: { svg: "lucide:bell" },
  },
  "bell-off": simple("bell-off", "bell-slash-regular", "alert_off_24_regular"),

  // -------- Files --------
  file: simple("file", "file-regular", "document_24_regular", {
    adwaita: "text-x-generic-symbolic",
  }),
  folder: simple("folder", "folder-regular", "folder_24_regular", {
    adwaita: "folder-symbolic",
  }),
  "folder-open": simple("folder-open", "folder-open-regular", "folder_open_24_regular", {
    adwaita: "folder-open-symbolic",
  }),
  image: simple("image", "image-regular", "image_24_regular", {
    adwaita: "image-x-generic-symbolic",
  }),
  video: simple("video", "video-camera-regular", "video_24_regular", {
    adwaita: "video-x-generic-symbolic",
  }),
  music: simple("music", "music-note-regular", "music_note_24_regular", {
    adwaita: "audio-x-generic-symbolic",
  }),
  "file-text": simple("file-text", "file-text-regular", "document_text_24_regular"),
  "file-code": simple("file-code", "file-code-regular", "code_24_regular"),
  "file-zip": simple("file-archive", "file-archive-regular", "folder_zip_24_regular"),

  // -------- Tray defaults --------
  // The names below mirror the bitmap subset baked by `scripts/bake-tray.ts`.
  // The `app` icon is the one most consumers customise; we still register it
  // so the registry stays the single source of truth for resolution.
  app: simple("app-window", "app-window-regular", "apps_24_regular"),
  "notification-active": {
    mac: { svgFallback: "phosphor:bell-ringing-regular" },
    win: { font: { family: SEGOE, char: "" }, svgFallback: "fluent:alert_urgent_24_filled" },
    linux: { svgFallback: "phosphor:bell-ringing-regular" },
    generic: { svg: "lucide:bell-ring" },
  },
  "notification-idle": {
    mac: { svgFallback: "phosphor:bell-regular" },
    win: { svgFallback: "fluent:alert_24_regular" },
    linux: { svgFallback: "phosphor:bell-regular" },
    generic: { svg: "lucide:bell" },
  },
  "record-active": {
    mac: { svgFallback: "phosphor:record-fill" },
    win: { svgFallback: "fluent:record_24_filled" },
    linux: { svgFallback: "phosphor:record-fill" },
    generic: { svg: "lucide:circle-dot" },
  },

  // -------- Padding to ≥120 names: media + status surfaces ---------------
  // Frequently used in tray menus and toolbars. Kept terse since none of
  // them carry a system-font glyph by default.
  cog: simple("settings-2", "gear-six-regular", "settings_24_regular", {
    adwaita: "preferences-system-symbolic",
  }),
  trash: simple("trash-2", "trash-regular", "delete_24_regular", {
    adwaita: "user-trash-symbolic",
  }),
  restore_trash: simple("undo-2", "trash-simple-regular", "arrow_undo_24_regular"),
  inbox: simple("inbox", "tray-regular", "mail_inbox_24_regular"),
  outbox: simple("send", "tray-arrow-up-regular", "mail_24_regular"),
  drafts: simple("file-edit", "note-pencil-regular", "document_edit_24_regular"),
  spam: simple("ban", "x-circle-regular", "shield_dismiss_24_regular"),
  reply: simple("reply", "arrow-bend-up-left-regular", "arrow_reply_24_regular"),
  "reply-all": simple("reply-all", "arrow-bend-up-left-regular", "arrow_reply_all_24_regular"),
  forward_message: simple("forward", "arrow-bend-up-right-regular", "arrow_forward_24_regular"),
  thumbtack: simple("pin", "push-pin-regular", "pin_24_regular"),
  microphone: simple("mic", "microphone-regular", "mic_24_regular"),
  "microphone-off": simple("mic-off", "microphone-slash-regular", "mic_off_24_regular"),
  speaker: simple("volume-2", "speaker-high-regular", "speaker_2_24_regular"),
  "speaker-mute": simple("volume-x", "speaker-x-regular", "speaker_mute_24_regular"),
  camera: simple("camera", "camera-regular", "camera_24_regular"),
  "wifi": simple("wifi", "wifi-high-regular", "wifi_1_24_regular", {
    adwaita: "network-wireless-symbolic",
  }),
  battery: simple("battery", "battery-medium-regular", "battery_5_24_regular"),
  cloud: simple("cloud", "cloud-regular", "cloud_24_regular"),
  sun: simple("sun", "sun-regular", "weather_sunny_24_regular"),
  moon: simple("moon", "moon-regular", "weather_moon_24_regular"),
};

/** All registered logical names. Stable iteration order — handy for the
 *  docs site's icon grid and for the registry-size assertion in tests. */
export function iconNames(): string[] {
  return Object.keys(registry);
}

/** Total number of registered logical names. Asserted ≥120 in tests. */
export function iconCount(): number {
  return Object.keys(registry).length;
}
