import { S3AssetStorage } from './s3-asset-storage';

const storage = new S3AssetStorage({
  endpoint: 'http://garage:3900',
  publicEndpoint: 'https://files.example.test',
  region: 'garage',
  bucket: 'memora',
  accessKeyId: 'key',
  secretAccessKey: 'secret',
});

describe('S3AssetStorage links', () => {
  it('signs the type and the size of an upload, on the public host', async () => {
    const { url } = await storage.presignUpload(
      'assets/image/2026/a.jpg',
      { mimeType: 'image/jpeg', sizeBytes: 1000 },
      900,
    );
    const link = new URL(url);
    expect(link.origin).toBe('https://files.example.test');
    expect(link.pathname).toBe('/memora/assets/image/2026/a.jpg');
    expect(link.searchParams.get('X-Amz-SignedHeaders')).toBe(
      'content-length;content-type;host',
    );
    expect(link.searchParams.get('X-Amz-Expires')).toBe('900');
  });

  it('opens a file with its own type and name', async () => {
    const { url } = await storage.presignRead(
      'k',
      { mimeType: 'image/jpeg', fileName: "Nhẫn 'An'.jpg" },
      600,
    );
    const query = new URL(url).searchParams;
    expect(query.get('response-content-type')).toBe('image/jpeg');
    expect(query.get('response-content-disposition')).toBe(
      "inline; filename*=UTF-8''Nh%E1%BA%ABn%20%27An%27.jpg",
    );
  });

  it('gives the same link for the same signing moment', async () => {
    const signedAt = new Date('2026-12-28T09:00:00.000Z');
    const link = () =>
      storage.presignRead(
        'k',
        { mimeType: 'model/gltf-binary', fileName: 'ring.glb' },
        7200,
        signedAt,
      );
    const first = await link();
    expect(first.expiresAt).toEqual(new Date('2026-12-28T11:00:00.000Z'));
    expect((await link()).url).toBe(first.url);
  });
});
