import { inject } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';

declare const __VERCEL_OBSERVABILITY_CONFIG__: string;
declare const __VERCEL_DEPLOYMENT__: boolean;

export function startMonitoring() {
  if (!import.meta.env.PROD) return;

  const hostedOnVercel = __VERCEL_DEPLOYMENT__ || location.hostname.endsWith('.vercel.app');
  if (!hostedOnVercel) return;

  // The SDKs use the Vercel project's same-origin routes, including configured intake routes.
  inject({ mode: 'production' }, __VERCEL_OBSERVABILITY_CONFIG__);
  injectSpeedInsights({}, __VERCEL_OBSERVABILITY_CONFIG__);
}
