import { afterEach, expect, it, vi } from 'vitest';
import { mangaUploadImage } from './mangaUploadImage';
afterEach(() => vi.unstubAllGlobals());
it('passes JPEG through without decoding', async () => {
  const file = new File(['jpeg'], 'page.jpg');
  expect(await mangaUploadImage(file)).toBe(file);
});
it('converts WebP to PNG at original dimensions and releases its bitmap', async () => {
  const bitmap = { width: 100, height: 200, close: vi.fn() };
  const drawImage = vi.fn();
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toBlob: (cb: (blob: Blob) => void, type: string) => {
    expect([canvas.width, canvas.height]).toEqual([100, 200]);
    expect(type).toBe('image/png');
    cb(new Blob(['png'], { type }));
  } };
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
  vi.stubGlobal('document', { createElement: () => canvas });
  const result = await mangaUploadImage(new File(['webp'], '1.WEBP'));
  expect(result.name).toBe('1.png');
  expect(result.type).toBe('image/png');
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
  expect(bitmap.close).toHaveBeenCalled();
  expect(canvas.width).toBe(0);
});
it('releases the bitmap when conversion fails', async () => {
  const bitmap = { width: 100, height: 200, close: vi.fn() };
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  await expect(mangaUploadImage(new File(['webp'], '1.webp'))).rejects.toThrow();
  expect(bitmap.close).toHaveBeenCalled();
});
