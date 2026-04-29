// SPDX-License-Identifier: MIT OR Apache-2.0

// Typed error layer over the Rust `PluginError` Display strings. Tauri
// serializes `PluginError` as its `Display` impl (see crates/.../src/error.rs),
// so the JS side gets a string. We map known prefixes back to typed errors.

export class NativeUiError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "NativeUiError";
    this.cause = cause;
  }
}

export class PrivateApiRequiredError extends NativeUiError {
  constructor(cause?: unknown) {
    super("private API required but disabled", cause);
    this.name = "PrivateApiRequiredError";
  }
}

export class WindowNotFoundError extends NativeUiError {
  readonly window: string;

  constructor(window: string, cause?: unknown) {
    super(`window ${JSON.stringify(window)} not found`, cause);
    this.name = "WindowNotFoundError";
    this.window = window;
  }
}

export class UnsupportedError extends NativeUiError {
  constructor(detail: string, cause?: unknown) {
    super(`operation not supported on this platform: ${detail}`, cause);
    this.name = "UnsupportedError";
  }
}

export class InvalidArgumentError extends NativeUiError {
  constructor(detail: string, cause?: unknown) {
    super(`invalid argument: ${detail}`, cause);
    this.name = "InvalidArgumentError";
  }
}

export class PlatformError extends NativeUiError {
  constructor(detail: string, cause?: unknown) {
    super(`platform call failed: ${detail}`, cause);
    this.name = "PlatformError";
  }
}

// Map a raw IPC failure (string or unknown) to a typed `NativeUiError`. Used
// by the `invoke()` wrappers — see `platform.ts`, `theme.ts`.
export function mapError(raw: unknown): NativeUiError {
  const message = typeof raw === "string" ? raw : extractMessage(raw);
  if (message === "private API required but disabled") {
    return new PrivateApiRequiredError(raw);
  }
  const windowMatch = message.match(/^window "(.*)" not found$/);
  if (windowMatch?.[1] !== undefined) {
    return new WindowNotFoundError(windowMatch[1], raw);
  }
  const unsupportedMatch = message.match(/^operation not supported on this platform: (.*)$/);
  if (unsupportedMatch?.[1] !== undefined) {
    return new UnsupportedError(unsupportedMatch[1], raw);
  }
  const invalidMatch = message.match(/^invalid argument: (.*)$/);
  if (invalidMatch?.[1] !== undefined) {
    return new InvalidArgumentError(invalidMatch[1], raw);
  }
  const platformMatch = message.match(/^platform call failed: (.*)$/);
  if (platformMatch?.[1] !== undefined) {
    return new PlatformError(platformMatch[1], raw);
  }
  return new NativeUiError(message, raw);
}

function extractMessage(raw: unknown): string {
  if (raw instanceof Error) return raw.message;
  if (raw && typeof raw === "object" && "message" in raw) {
    const m = (raw as { message: unknown }).message;
    if (typeof m === "string") return m;
  }
  return String(raw);
}
