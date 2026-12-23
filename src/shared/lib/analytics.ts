import { publicEnv } from '@/shared/config';

export type AnalyticsConsent = 'granted' | 'denied';
type EventParams = Readonly<Record<string, string>>;
type QueuedEvent = Readonly<{ name: string; params: EventParams }>;

declare global {
  interface Window {
    dataLayer?: IArguments[];
  }
}

export const analyticsConsentStorageKey = 'analytics-consent';
const consentChangeEvent = 'let:analytics-consent';
const measurementId = publicEnv.NEXT_PUBLIC_GA_ID;

/** Used when storage is unavailable, so the visitor is still asked only once per page load. */
let consentForThisPage: AnalyticsConsent | undefined;
let isLoaded = false;
let isMuted = false;
let queue: readonly QueuedEvent[] = [];
let sharedParams: EventParams = {};

/** Analytics exists only when a GA4 id is configured. Without one, nothing is asked or sent. */
export const isAnalyticsConfigured = measurementId !== undefined;

type GtagValue = string | Date | EventParams;

const gtag: (...command: readonly GtagValue[]) => void = function () {
  window.dataLayer = window.dataLayer ?? [];
  // gtag.js reads `arguments` objects and ignores plain arrays.
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
};

export function readAnalyticsConsent(): AnalyticsConsent | undefined {
  try {
    const stored = localStorage.getItem(analyticsConsentStorageKey);
    return stored === 'granted' || stored === 'denied' ? stored : consentForThisPage;
  } catch {
    // Storage can be unavailable (private mode).
    return consentForThisPage;
  }
}

function load(id: string): void {
  if (isLoaded) return;
  isLoaded = true;
  gtag('js', new Date());
  gtag('config', id);
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.append(script);
}

// GA4 sets its cookies on the highest domain it can, and only that domain can remove them.
function expireCookie(name: string): void {
  const expired = `${name}=; Max-Age=0; Path=/`;
  document.cookie = expired;
  const labels = window.location.hostname.split('.');
  labels.forEach((_, index) => {
    document.cookie = `${expired}; Domain=${labels.slice(index).join('.')}`;
  });
}

// `ga-disable-<id>` is the switch gtag.js checks before it sends anything.
function stop(): void {
  queue = [];
  if (measurementId === undefined) return;
  Reflect.set(window, `ga-disable-${measurementId}`, true);
  for (const cookie of document.cookie.split('; ')) {
    const [name = ''] = cookie.split('=');
    if (name.startsWith('_ga')) expireCookie(name);
  }
}

/** Call once per page load. Starts GA4 for a visitor who agreed earlier. */
export function resumeAnalytics(): void {
  if (measurementId === undefined || readAnalyticsConsent() !== 'granted') return;
  Reflect.set(window, `ga-disable-${measurementId}`, false);
  load(measurementId);
  queue.forEach(({ name, params }) => gtag('event', name, params));
  queue = [];
}

export function saveAnalyticsConsent(consent: AnalyticsConsent): void {
  consentForThisPage = consent;
  try {
    localStorage.setItem(analyticsConsentStorageKey, consent);
  } catch {
    // The choice then lasts for this page load only.
  }
  if (consent === 'granted') resumeAnalytics();
  else stop();
  window.dispatchEvent(new Event(consentChangeEvent));
}

export function onAnalyticsConsentChange(onChange: () => void): () => void {
  window.addEventListener(consentChangeEvent, onChange);
  return () => window.removeEventListener(consentChangeEvent, onChange);
}

/** Holds events until the visitor decides. Sends them on "accept", drops them on "decline". */
export function trackEvent(name: string, params: EventParams = {}): void {
  if (measurementId === undefined || isMuted || readAnalyticsConsent() === 'denied') return;
  const event = { name, params: { ...sharedParams, ...params } };
  if (isLoaded) gtag('event', event.name, event.params);
  else queue = [...queue, event];
}

/** Adds these params to every later event of this page load. */
export function setSharedEventParams(params: EventParams): void {
  sharedParams = { ...sharedParams, ...params };
}

/** Leaves the rest of this page load out of analytics, for previews and QA. */
export function muteAnalytics(): void {
  isMuted = true;
  queue = [];
}
