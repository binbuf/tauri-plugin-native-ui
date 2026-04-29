import { describe, expect, it } from "vitest";
import {
  InvalidArgumentError,
  NativeUiError,
  PlatformError,
  PrivateApiRequiredError,
  UnsupportedError,
  WindowNotFoundError,
  mapError,
} from "../src/errors";

describe("mapError", () => {
  it("maps the private-API string to PrivateApiRequiredError", () => {
    const err = mapError("private API required but disabled");
    expect(err).toBeInstanceOf(PrivateApiRequiredError);
    expect(err.cause).toBe("private API required but disabled");
  });

  it("maps the WindowNotFound string and extracts the window name", () => {
    const err = mapError('window "main" not found');
    expect(err).toBeInstanceOf(WindowNotFoundError);
    expect((err as WindowNotFoundError).window).toBe("main");
  });

  it("maps Unsupported / InvalidArgument / Platform prefixes", () => {
    expect(mapError("operation not supported on this platform: vibrancy")).toBeInstanceOf(
      UnsupportedError,
    );
    expect(mapError("invalid argument: rect.x")).toBeInstanceOf(InvalidArgumentError);
    expect(mapError("platform call failed: dwm hresult 0x80004005")).toBeInstanceOf(
      PlatformError,
    );
  });

  it("falls back to NativeUiError for unrecognized strings", () => {
    const err = mapError("totally unknown failure");
    expect(err).toBeInstanceOf(NativeUiError);
    expect(err).not.toBeInstanceOf(PrivateApiRequiredError);
    expect(err.message).toBe("totally unknown failure");
  });

  it("extracts message from Error-shaped objects", () => {
    const err = mapError(new Error("boom"));
    expect(err).toBeInstanceOf(NativeUiError);
    expect(err.message).toBe("boom");
  });
});
