import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';

/**
 * CLIENT-PWA-2: the three calls of NTF-10's subscription API (`PushSubscriptionController`). The server answers 503 `PUSH_NOT_CONFIGURED`
 * to the first when it has no VAPID keys, and 400 `PUSH_ENDPOINT_NOT_ALLOWED` to the second for a push service it does not trust.
 */

/** `GET /notifications/push/public-key`: the VAPID public key (base64url), the `applicationServerKey` of a subscription. */
export async function fetchPushPublicKey(): Promise<string> {
  const response = await apiClient.get<ApiResponse<{ publicKey: string }>>(
    '/notifications/push/public-key',
  );
  return response.data.data.publicKey;
}

/** `PUT /notifications/push-subscriptions`: idempotent by endpoint; a device already registered to someone else moves to the caller. */
export async function registerPushSubscription(
  subscription: PushSubscription,
  locale: 'en' | 'vi',
): Promise<void> {
  const json = subscription.toJSON();
  await apiClient.put('/notifications/push-subscriptions', {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
    locale,
  });
}

/** `DELETE /notifications/push-subscriptions?endpoint=`: removes only the caller's row; idempotent. */
export async function unregisterPushSubscription(endpoint: string): Promise<void> {
  await apiClient.delete('/notifications/push-subscriptions', { params: { endpoint } });
}

/** A base64url string (the VAPID key) as the bytes `pushManager.subscribe` wants. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob((base64Url + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
