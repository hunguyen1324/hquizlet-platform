// Convert one page at a time: the server accepts JPEG and PNG.
export async function mangaUploadImage(file: File): Promise<File> {
  if (!/\.webp$/i.test(file.name)) return file;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw Error("Không chuyển được ảnh WebP sang PNG.");
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(Error("Không chuyển được ảnh WebP sang PNG.")), "image/png");
    });
    if (blob.size > 12 * 1024 * 1024) throw Error(file.name + ": ảnh PNG sau chuyển đổi vượt 12 MiB.");
    return new File([blob], file.name.replace(/\.webp$/i, ".png"), { type: "image/png" });
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
