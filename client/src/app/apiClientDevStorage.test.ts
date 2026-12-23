import type { AxiosAdapter } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { createAuthenticatedClient } from './apiClient';

const active = vi.hoisted(() => ({ value: true }));

vi.mock('@/shared/lib/devStorageUrl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/devStorageUrl')>()),
  devStorageProxyActive: () => active.value,
}));

/** A client whose adapter answers with `data` and never touches the network. */
function clientAnswering(data: unknown) {
  const client = createAuthenticatedClient('/api');
  const adapter: AxiosAdapter = (config) =>
    Promise.resolve({ data, status: 200, statusText: 'OK', headers: {}, config });
  client.defaults.adapter = adapter;
  return client;
}

describe('apiClient: object-store URLs on a phone (dev)', () => {
  const answer = { data: { uploadUrl: 'http://localhost:9000/sc-media-private/incoming/a?X-Amz-Signature=s', mediaId: 'm1' } };

  it('points them at the Vite proxy when the page is not on localhost', async () => {
    active.value = true;
    const response = await clientAnswering(answer).get('/media/x');
    expect(response.data).toEqual({ data: { uploadUrl: '/dev-storage/sc-media-private/incoming/a?X-Amz-Signature=s', mediaId: 'm1' } });
  });

  it('leaves them alone on localhost', async () => {
    active.value = false;
    const response = await clientAnswering(answer).get('/media/x');
    expect(response.data).toEqual(answer);
  });
});
