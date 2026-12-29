import { analyticsEnvironment } from './privacy';

/** The inputs to {@link shouldCaptureAnalytics}. */
export type CaptureConfig = {
  token?: string;
  captureLocal?: boolean;
  host?: string;
};

/**
 * Whether `host` is a loopback host (`localhost`, `127.0.0.1`, `::1`, with or
 * without a port).
 */
export function isLocalAnalyticsHost(host: unknown): boolean {
  return typeof host === 'string' && analyticsEnvironment(host) === 'local';
}

/**
 * Only the production domains and explicitly enabled loopback hosts qualify.
 * Each sender must also check the privacy signals available to it.
 */
export function shouldCaptureAnalytics({
  token,
  captureLocal = false,
  host,
}: CaptureConfig): boolean {
  if (!token?.trim()) return false;
  const environment = analyticsEnvironment(host);
  return (
    environment === 'production' || (environment === 'local' && captureLocal)
  );
}
