import { rm } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import {
  type LiveRecoveryWorker,
  startLiveRecoveryWorker,
} from '../harness/live-recovery-fixture';
import { ownedDescriptor } from './fixtures/owned-package-host';
import { packageLiveWorker } from './fixtures/package-live-worker';

/** Wait for the owned child to exit before asking the supervisor to stop it. */
async function waitForExit(pid: number, signal: AbortSignal): Promise<void> {
  for (;;) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return;
      throw error;
    }
    await delay(20, undefined, { signal });
  }
}

test('an actual owned process crashing after readiness cannot be certified as drained by stop', async () => {
  const descriptor = ownedDescriptor(packageLiveWorker);
  let worker: LiveRecoveryWorker | undefined;

  try {
    worker = await startLiveRecoveryWorker({
      selection: descriptor.selection,
      provider: { Model: 'crash-on-request' },
      schema: 'durable_live_' + 'a'.repeat(32),
      origins: [],
      phase: 'preflight',
      remainingMs: 60_000,
      signal: new AbortController().signal,
    });

    const signal = AbortSignal.timeout(5000);
    const response = await fetch(worker.url, { signal });
    expect(await response.text()).toBe('ok');
    await waitForExit(worker.pid, signal);

    await expect(worker.stop()).rejects.toThrow('RECOVERY_WORKER_FAILED');
  } finally {
    await worker?.stop().catch(() => undefined);
    await rm(descriptor.root, { recursive: true, force: true });
  }
});
