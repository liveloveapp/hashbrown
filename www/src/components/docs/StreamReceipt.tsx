'use client';

import { useEffect } from 'react';
import { track } from '../../lib/analytics/client';
import {
  analyticsEvents,
  type DocsFramework,
} from '../../lib/analytics/events';
import { takeReceipt } from '../../lib/analytics/receipt';

/** Record only the explicit local quickstart handoff, never an ordinary docs visit. */
export function StreamReceipt({ sdk }: { sdk: DocsFramework }) {
  useEffect(() => {
    const digest = takeReceipt(sdk);
    if (digest)
      track(analyticsEvents.quickstartReceipt, {
        framework: sdk,
        stream_receipt: digest,
      });
  }, [sdk]);
  return null;
}
