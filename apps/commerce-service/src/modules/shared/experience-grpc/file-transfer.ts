import type { CreateAssetUploadResponse } from '@app/contracts';

/** A file of our own storage, by a link of Experience. */
export async function receiveFile(
  url: string,
  timeoutMs: number,
): Promise<Buffer> {
  const response = await transfer(url, timeoutMs);
  return Buffer.from(await response.arrayBuffer());
}

/** To the link `AssetFiles.createUpload` gave. */
export async function sendFile(
  {
    uploadUrl,
    headers,
  }: Pick<CreateAssetUploadResponse, 'uploadUrl' | 'headers'>,
  file: Buffer,
  timeoutMs: number,
): Promise<void> {
  await transfer(uploadUrl, timeoutMs, {
    method: 'PUT',
    headers: { ...headers },
    body: new Uint8Array(file),
  });
}

async function transfer(
  url: string,
  timeoutMs: number,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`The storage answered ${response.status}`);
  }
  return response;
}
