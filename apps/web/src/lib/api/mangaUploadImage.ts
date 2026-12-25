// Server natively accepts JPEG, PNG, and WebP (RIFF VP8/VP8L/VP8X).
// Pass WebP through directly to avoid inflating 200 KiB manga pages into multi-MiB PNGs.
export async function mangaUploadImage(file: File): Promise<File> {
  return file;
}
