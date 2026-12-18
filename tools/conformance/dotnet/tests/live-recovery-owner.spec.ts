import { rm } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { startLiveRecoveryWorker } from '../harness/live-recovery-fixture';
import { ownedDescriptor } from './fixtures/owned-package-host';
import { packageLiveWorker } from './fixtures/package-live-worker';

test('an actual owned process crashing after readiness cannot be certified as drained by stop', async () => {
  const descriptor = ownedDescriptor(packageLiveWorker);
  const controller = new AbortController();
  try {
    const worker = await startLiveRecoveryWorker({
      selection: descriptor.selection,
      provider: { Model: 'crash-on-request' },
      schema: 'durable_live_' + 'a'.repeat(32),
      origins: [],
      phase: 'preflight',
      remainingMs: 60_000,
      signal: controller.signal,
    });

    try {
      const signal = AbortSignal.timeout(5000);
      const response = await fetch(worker.url, { signal });
      expect(await response.text()).toBe('crashing');
      // Observe the unexpected exit before stop can request termination.
      for (;;) {
        try {
          process.kill(worker.pid, 0);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
          break;
        }
        await delay(20, undefined, { signal });
      }

      await expect(worker.stop()).rejects.toThrow('RECOVERY_WORKER_FAILED');
    } finally {
      await worker.stop().catch(() => undefined);
    }
  } finally {
    controller.abort();
    await rm(descriptor.root, { recursive: true, force: true });
  }
});
