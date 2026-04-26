import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distCss = resolve(__dirname, "../dist/css/index.css");

export default async function setup() {
  if (existsSync(distCss)) return;
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      resolve(__dirname, "../build.config.ts"),
    ],
    { stdio: "inherit", cwd: resolve(__dirname, "..") },
  );
  if (result.status !== 0) {
    throw new Error(`Token build failed (exit ${result.status})`);
  }
}
