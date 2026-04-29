import type { TrayIconBitmap } from "@native-ui/tauri";

export async function decodeTrayIcon(
  url: string,
  size = 64,
): Promise<TrayIconBitmap> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tray icon decode: 2d context unavailable");
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  return { rgba: Array.from(data), width: size, height: size };
}
