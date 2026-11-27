'use client';

/**
 * Browser / Web Notifications helper for Chrome, Edge, Firefox & Safari.
 * Uses Service Worker notifications when registered so clicks reliably focus or open
 * the Archemist Internal OS tab even when the user is working in another app or tab.
 */

export type WebNotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface WebNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  requireInteraction?: boolean;
  dedupeKey?: string;
}

const SW_PATH = '/sw.js';
const PERM_EVENT = 'archemist_web_notif_permission_changed';

export function isWebNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getWebNotificationPermission(): WebNotificationPermissionState {
  if (!isWebNotificationSupported()) return 'unsupported';
  return window.Notification.permission;
}

let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerStudioServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegisterPromise) {
    swRegisterPromise = navigator.serviceWorker
      .register(SW_PATH, { scope: '/' })
      .catch(() => null);
  }
  return swRegisterPromise;
}

function dispatchPermissionEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PERM_EVENT));
  }
}

export function subscribeWebNotificationPermissionChange(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(PERM_EVENT, callback);
  return () => window.removeEventListener(PERM_EVENT, callback);
}

export async function requestWebNotificationPermission(): Promise<WebNotificationPermissionState> {
  if (!isWebNotificationSupported()) return 'unsupported';

  try {
    await registerStudioServiceWorker();
    const result = await window.Notification.requestPermission();
    dispatchPermissionEvent();

    if (result === 'granted') {
      try {
        localStorage.setItem('archemist_web_push_enabled', 'true');
      } catch {
        // ignore storage restrictions
      }
      await sendWebNotification({
        title: 'Internal Tool Desktop Alerts Enabled',
        body: 'Chrome/Edge popups are now active for 5-min Overtime check-ins, @mentions, tasks & CEO updates.',
        url: '/dashboard',
        tag: 'archemist-welcome-alert',
      });
    }
    return result;
  } catch {
    return getWebNotificationPermission();
  }
}

function hasAlreadySentDedupe(dedupeKey?: string): boolean {
  if (!dedupeKey || typeof window === 'undefined') return false;
  try {
    const key = `archemist_web_notif_seen_${dedupeKey}`;
    if (localStorage.getItem(key)) return true;
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  return false;
}

export async function sendWebNotification(payload: WebNotificationPayload): Promise<boolean> {
  if (!isWebNotificationSupported()) return false;
  if (window.Notification.permission !== 'granted') return false;
  if (hasAlreadySentDedupe(payload.dedupeKey)) return false;

  const targetUrl = payload.url || '/dashboard';

  try {
    if ('serviceWorker' in navigator) {
      const reg = await registerStudioServiceWorker();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(payload.title, {
          body: payload.body,
          tag: payload.tag || payload.dedupeKey || `archemist-${Date.now()}`,
          requireInteraction: Boolean(payload.requireInteraction),
          icon: '/globe.svg',
          badge: '/globe.svg',
          data: { url: targetUrl },
        });
        return true;
      }
    }
  } catch {
    // fallback cleanly to standard Notification constructor below
  }

  try {
    const notice = new window.Notification(payload.title, {
      body: payload.body,
      tag: payload.tag || payload.dedupeKey,
      requireInteraction: Boolean(payload.requireInteraction),
      icon: '/globe.svg',
    });
    notice.onclick = () => {
      try {
        window.focus();
        if (targetUrl && window.location.pathname !== targetUrl) {
          window.location.assign(targetUrl);
        }
      } finally {
        notice.close();
      }
    };
    return true;
  } catch {
    return false;
  }
}
