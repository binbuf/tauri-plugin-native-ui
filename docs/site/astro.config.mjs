// SPDX-License-Identifier: MIT OR Apache-2.0

import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

// https://astro.build/config
export default defineConfig({
  site: "https://tauri-plugin-native-ui.dev",
  integrations: [
    starlight({
      title: "tauri-plugin-native-ui",
      description:
        "OS-flavored shadcn for Tauri 2: native window chrome (titlebar, traffic lights, vibrancy, declarative menus and tray) plus a tokens-driven design system with React 18.3+/19 adapter.",
      social: {
        github: "https://github.com/binbuf/tauri-plugin-native-ui",
      },
      editLink: {
        baseUrl:
          "https://github.com/binbuf/tauri-plugin-native-ui/edit/main/docs/site/",
      },
      sidebar: [
        {
          label: "Getting started",
          items: [
            { label: "Install", slug: "start/install" },
            { label: "Quick start", slug: "start/quick-start" },
          ],
        },
        {
          label: "Chrome",
          items: [
            { label: "Modes", slug: "chrome/modes" },
            { label: "Titlebar", slug: "chrome/titlebar" },
            { label: "Backdrop", slug: "chrome/backdrop" },
          ],
        },
        {
          label: "Menu & tray",
          items: [
            { label: "Menu", slug: "menu-and-tray/menu" },
            { label: "Tray", slug: "menu-and-tray/tray" },
          ],
        },
        {
          label: "Theming",
          items: [
            { label: "Tokens", slug: "theming/tokens" },
            { label: "Subscriptions", slug: "theming/subscriptions" },
            { label: "Platform skins", slug: "theming/platform-skins" },
          ],
        },
        {
          label: "Icons",
          items: [
            { label: "Registry", slug: "icons/registry" },
            { label: "Runtime resolution", slug: "icons/runtime-resolution" },
          ],
        },
        {
          label: "Platform notes",
          items: [
            { label: "macOS", slug: "platform/macos" },
            { label: "Windows", slug: "platform/windows" },
            { label: "Linux", slug: "platform/linux" },
          ],
        },
        {
          label: "API reference",
          autogenerate: { directory: "api" },
        },
        {
          label: "Recipes",
          autogenerate: { directory: "recipes" },
        },
        {
          label: "Contributing",
          autogenerate: { directory: "contributing" },
        },
      ],
    }),
  ],
});
