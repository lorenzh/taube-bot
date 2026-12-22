import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORKSPACE_ROOT } from './workspace';

const web = join(WORKSPACE_ROOT, 'apps/web');
const publicDir = join(web, 'public');
const manifestPath = '/manifest.webmanifest';
const icons = [
  ['/icons/taube-bot-192.png', 192, 'any'],
  ['/icons/taube-bot-512.png', 512, 'any'],
  ['/icons/taube-bot-maskable-512.png', 512, 'maskable'],
] as const;

describe('Taube Bot installation', () => {
  it('links the manifest and home screen icon from every app route', () => {
    const index = readFileSync(join(web, 'src/index.html'), 'utf8');

    expect(index).toContain(`rel="manifest" href="${manifestPath}"`);
    expect(index).toMatch(/rel="apple-touch-icon"[^>]*href="\/icons\/apple-touch-icon.png"/);
    expect(index).toMatch(/rel="icon"[^>]*href="\/icons\/taube-bot-32.png"/);
    (['/icons/taube-bot-badge-96.png', 96], expect(index).toContain('name="theme-color"'));
  });

  it('launches standalone at the root with regular and maskable launcher icons', async () => {
    const manifest: unknown = await Bun.file(join(publicDir, manifestPath)).json();

    expect(manifest).toMatchObject({
      name: 'Taube Bot',
      short_name: 'Taube Bot',
      id: '/',
      scope: '/',
      start_url: '/',
      display: 'standalone',
      theme_color: expect.any(String),
      background_color: expect.any(String),
      icons: expect.arrayContaining(
        icons.map(([src, size, purpose]) => ({
          src,
          sizes: `${size}x${size}`,
          purpose,
          type: 'image/png',
        })),
      ),
    });
  });

  it.each([
    ...icons.map(([src, size]) => [src, size] as const),
    ['/icons/apple-touch-icon.png', 180],
    ['/icons/taube-bot-32.png', 32],
    ['/icons/taube-bot-badge-96.png', 96],
  ] as const)('ships %s as a square PNG of the declared size', (src, size) => {
    const file = readFileSync(join(publicDir, src));

    expect(file.toString('hex', 0, 8)).toBe('89504e470d0a1a0a');
    expect(file.readUInt32BE(16)).toBe(size);
    expect(file.readUInt32BE(20)).toBe(size);
    if (src.includes('-badge-')) expect(file[25]).toBe(6); // RGBA
  });

  it('prefetches the manifest and icons with the app shell', async () => {
    const config: unknown = await Bun.file(join(web, 'ngsw-config.json')).json();

    expect(config).toMatchObject({
      assetGroups: expect.arrayContaining([
        expect.objectContaining({
          name: 'shell',
          installMode: 'prefetch',
          resources: { files: expect.arrayContaining([manifestPath, '/icons/**', '/favicon.ico']) },
        }),
      ]),
    });
  });
});
