'use client';

import { useEffect } from 'react';
import { track } from '../../lib/analytics/client';
import {
  analyticsEvents,
  type DocsFramework,
  type QuickstartAction,
} from '../../lib/analytics/events';

/** Count each explicit path choice once per quickstart visit, without tracking the workbench player. */
export function QuickstartActions({ sdk }: { sdk: DocsFramework }) {
  useEffect(() => {
    const seen = new Set<QuickstartAction>();
    const record = (action: QuickstartAction) => {
      if (seen.has(action)) return;
      seen.add(action);
      track(analyticsEvents.quickstartAction, { framework: sdk, action });
    };
    const controller = new AbortController();
    const { signal } = controller;
    const video = document.querySelector(
      `video[poster="/video/docs/quickstart-chat-${sdk}-poster.png"]`,
    );
    video?.addEventListener('play', () => record('video_play'), { signal });
    video?.addEventListener('ended', () => record('video_end'), { signal });
    document.addEventListener(
      'click',
      (event) => {
        if (!(event.target instanceof Element)) return;
        const href = event.target.closest('a')?.getAttribute('href');
        if (href === `/quickstart/${sdk}.zip`) record('starter_click');
        if (href === '#explore-it-in-the-workbench') record('workbench_click');
        if (href === '#build-with-your-agent') record('agent_click');
        if (href === '#use-a-real-model') record('live_setup_click');
        if (href === '#before-we-start') record('manual_click');
      },
      { signal },
    );
    return () => controller.abort();
  }, [sdk]);
  return null;
}
