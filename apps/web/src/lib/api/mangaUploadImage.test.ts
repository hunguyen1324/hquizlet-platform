import { expect, it } from 'vitest';
import { mangaUploadImage } from './mangaUploadImage';

it('passes JPEG through without decoding', async () => {
  const file = new File(['jpeg'], 'page.jpg', { type: 'image/jpeg' });
  expect(await mangaUploadImage(file)).toBe(file);
});

it('passes WebP through natively without inflating to PNG', async () => {
  const file = new File(['webp'], '1.WEBP', { type: 'image/webp' });
  expect(await mangaUploadImage(file)).toBe(file);
});
