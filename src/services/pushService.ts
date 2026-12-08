import { apiFetch } from '../lib/api.ts';

export interface DesktopPushState {
  supported: boolean;
  serverEnabled: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  subscriptionCount: number;
}

export function isDesktopPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  if (existing) return existing;
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

export async function getActiveBrowserPushEndpoint(): Promise<string | null> {
  if (!isDesktopPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!reg) return null;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function getDesktopPushState(): Promise<DesktopPushState> {
  if (!isDesktopPushSupported()) {
    return {
      supported: false,
      serverEnabled: false,
      permission: 'unsupported',
      subscribed: false,
      subscriptionCount: 0,
    };
  }

  const permission = Notification.permission;
  const endpoint = await getActiveBrowserPushEndpoint();

  try {
    const query = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : '';
    const res = await apiFetch(`/api/push/status${query}`);
    if (!res.ok) {
      return {
        supported: true,
        serverEnabled: false,
        permission,
        subscribed: false,
        subscriptionCount: 0,
      };
    }
    const data = await res.json();
    return {
      supported: true,
      serverEnabled: Boolean(data.enabled),
      permission,
      subscribed: Boolean(data.subscribed && endpoint && permission === 'granted'),
      subscriptionCount: Number(data.subscriptionCount || 0),
    };
  } catch {
    return {
      supported: true,
      serverEnabled: false,
      permission,
      subscribed: false,
      subscriptionCount: 0,
    };
  }
}

export async function enableDesktopPush(): Promise<DesktopPushState> {
  if (!isDesktopPushSupported()) {
    throw new Error('Desktop notifications are not supported by this browser.');
  }

  const keyRes = await apiFetch('/api/push/vapid-public-key');
  const keyData = await keyRes.json().catch(() => ({}));
  if (!keyRes.ok || !keyData.enabled || !keyData.publicKey) {
    throw new Error('Desktop push notifications are not configured on the server.');
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Browser notification permission is blocked. Allow notifications in your browser site settings.'
        : 'Notification permission was dismissed.'
    );
  }

  const registration = await getServiceWorkerRegistration();
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey) as BufferSource,
    });
  }

  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!subscription.endpoint || !p256dh || !auth) {
    throw new Error('Browser failed to generate valid push encryption keys.');
  }

  const saveRes = await apiFetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: subscription.endpoint,
      keys: { p256dh, auth },
      userAgent: navigator.userAgent,
    }),
  });
  const saveData = await saveRes.json().catch(() => ({}));
  if (!saveRes.ok) {
    throw new Error(saveData.error || 'Failed to save push subscription.');
  }

  return getDesktopPushState();
}

export async function disableDesktopPush(): Promise<DesktopPushState> {
  if (!isDesktopPushSupported()) {
    return getDesktopPushState();
  }

  const endpoint = await getActiveBrowserPushEndpoint();
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
  } catch {
    // ignore local unsubscribe failure
  }

  await apiFetch('/api/push/unsubscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(endpoint ? { endpoint } : {}),
  }).catch(() => {});

  return getDesktopPushState();
}

export async function sendTestDesktopPush(): Promise<{ sent: number }> {
  const res = await apiFetch('/api/push/test', {
    method: 'POST',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to send test notification.');
  }
  return { sent: Number(data.sent || 0) };
}

export async function cleanupDesktopPushOnLogout(): Promise<string | null> {
  const endpoint = await getActiveBrowserPushEndpoint();
  if (!endpoint) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
  } catch {
    // ignore
  }
  return endpoint;
}
