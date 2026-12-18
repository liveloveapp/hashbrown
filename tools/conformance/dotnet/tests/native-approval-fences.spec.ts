import { control, withDurableCluster } from '../harness/durable-fixture';
import { postRun, runInput } from '../harness/http-fixture';
import {
  alice,
  environment,
  prompt,
  script,
  state,
  abortSavedState,
  decisionInput,
  stage,
  observeRun,
  record,
  inspect,
  operate,
} from './fixtures/approval-scenario';

for (const boundary of [
  'before-decision-reservation',
  'decision-admitted',
  'before-dispatch-marker',
  'dispatch-marker-committed',
  'effect-persisted',
  'before-session-save',
  'after-save-before-publication',
  'publication-authorized',
  'before-publication-finalization',
])
  for (const failure of ['death', 'abort'] as const) {
    test(`protected ${failure} at ${boundary} preserves the irreversible decision fence`, async () => {
      await withDurableCluster(
        'openai',
        async ({ start }) => {
          const initial = await start();
          script(initial);
          const input = runInput(prompt);
          const pending = await postRun(initial, input, alice);
          const callback = await decisionInput(
            initial,
            input,
            pending.events,
            'approve',
          );
          await initial.stop();
          const [owner, peer] = await Promise.all([
            start({ NativeGate: boundary }),
            start(),
          ]);
          script(owner);
          script(peer);
          const observed = observeRun(owner, callback);
          try {
            await stage(owner, boundary);
            const held = await state(peer);
            const cleanupHeld =
              failure === 'abort' &&
              boundary === 'after-save-before-publication'
                ? await (async () => {
                    const response = await fetch(
                      `${owner.url}/__test/native-stage`,
                    );
                    expect(response.status).toBe(200);
                    const stage = await response.json();
                    const physical = await abortSavedState(
                      owner,
                      input.threadId,
                    );
                    record({ boundary, failure, ownerHeldStage: stage });
                    expect(physical.session.state).toBe('Saved');
                    expect(physical.session.revision).toBe(
                      held.session.revision,
                    );
                    expect(physical.session.generation).toBe(
                      held.session.generation,
                    );
                    expect(physical.session.tokenPresent).toBe(true);
                    expect(physical.session.leasePresent).toBe(true);
                    expect(stage.cleanupCompleted).toBe(0);
                    expect(stage.counts['Original.Raw.Before']).toBe(1);
                    expect(stage.counts['Original.Typed.Before']).toBe(1);
                    expect(stage.counts['Transport.Typed.Before']).toBe(1);
                    expect(stage.counts['Context.Disposed'] ?? 0).toBe(0);
                    return { stage, physical };
                  })()
                : undefined;

            record({
              boundary,
              ownerRequests: owner.requests,
              peerRequests: peer.requests,
              held,
            });
            const notStarted = [
              'before-decision-reservation',
              'decision-admitted',
              'before-dispatch-marker',
            ].includes(boundary);
            expect(held.invocations[0]).toMatchObject({
              state: notStarted
                ? 'Captured'
                : ['dispatch-marker-committed', 'effect-persisted'].includes(
                      boundary,
                    )
                  ? 'Started'
                  : 'Completed',
              dispatch_generation: notStarted
                ? null
                : held.members[0].admitted_generation,
            });
            expect(held.effects).toHaveLength(
              [
                'effect-persisted',
                'before-session-save',
                'after-save-before-publication',
                'publication-authorized',
                'before-publication-finalization',
              ].includes(boundary)
                ? 1
                : 0,
            );
            expect(owner.requests).toHaveLength(
              [
                'before-session-save',
                'after-save-before-publication',
                'publication-authorized',
                'before-publication-finalization',
              ].includes(boundary)
                ? 1
                : 0,
            );
            expect(held.members[0]).toMatchObject({
              state:
                boundary === 'before-decision-reservation'
                  ? 'Pending'
                  : [
                        'before-session-save',
                        'after-save-before-publication',
                        'publication-authorized',
                        'before-publication-finalization',
                      ].includes(boundary)
                    ? 'Settled'
                    : 'DecisionAdmitted',
              decision:
                boundary === 'before-decision-reservation' ? null : 'Approved',
            });
            if (boundary !== 'before-publication-finalization')
              expect(observed.body()).not.toContain('RUN_FINISHED');

            if (failure === 'death') await owner.stop();
            else observed.cancel();
            await observed.done;

            if (cleanupHeld) {
              let settledStage:
                | { cleanupCompleted: number; counts: Record<string, number> }
                | undefined;
              let cleanupComplete = false;
              for (let attempt = 0; attempt < 300; attempt++) {
                const response = await fetch(
                  `${owner.url}/__test/native-stage`,
                );
                expect(response.status).toBe(200);
                settledStage = await response.json();
                if (
                  settledStage?.cleanupCompleted ===
                    cleanupHeld.stage.cleanupCompleted + 1 &&
                  [
                    'Original.Raw.Before',
                    'Original.Typed.Before',
                    'Transport.Typed.Before',
                    'Original.Raw.After',
                    'Original.Typed.After',
                    'Transport.Typed.After',
                    'Context.Disposed',
                  ].every((name) => settledStage?.counts[name] === 1)
                ) {
                  cleanupComplete = true;
                  break;
                }
                await new Promise((resolve) => setTimeout(resolve, 20));
              }
              record({
                boundary,
                failure,
                ownerCleanupSettledStage: settledStage,
                cleanupComplete,
              });
              expect(cleanupComplete).toBe(true);
              const cleaned = await state(peer);
              const cleanedSession = await abortSavedState(
                peer,
                input.threadId,
              );
              expect(cleanedSession.session).toEqual({
                id: cleanupHeld.physical.session.id,
                state: 'Blocked',
                tokenPresent: false,
                tokenNull: true,
                leasePresent: false,
                leaseNull: true,
                admittedRequestNull: true,
                revision: cleanupHeld.physical.session.revision + 1,
                generation: cleanupHeld.physical.session.generation + 1,
              });
              expect(cleaned.batches).toEqual(held.batches);
              expect(cleaned.members).toEqual(held.members);
              expect(cleaned.invocations).toEqual(held.invocations);
              expect(cleaned.effects).toEqual(held.effects);
            }
            await control(peer, 'expire-native-lease');
            const retried = await postRun(peer, callback, alice);

            if (boundary === 'before-decision-reservation') {
              expect(retried.response.status).toBe(200);
              expect(peer.requests).toHaveLength(1);
              expect((await state(peer)).effects).toHaveLength(1);
            } else {
              expect(retried.response.status).toBe(
                boundary === 'after-save-before-publication' &&
                  failure === 'death'
                  ? 400
                  : 409,
              );
              expect(peer.requests).toHaveLength(0);
              const fenced = await state(peer);
              expect(fenced.effects).toEqual(held.effects);
              if (
                [
                  'publication-authorized',
                  'before-publication-finalization',
                ].includes(boundary)
              )
                expect(['Publishing', 'PublicationUnknown']).toContain(
                  fenced.session.state,
                );
              expect(fenced.members[0].decision).toBe('Approved');
              expect(fenced.members[0].admitted_generation).toBe(
                held.members[0].admitted_generation,
              );
              expect(fenced.invocations[0].dispatch_generation).toBe(
                held.invocations[0].dispatch_generation,
              );
              if (failure === 'death') {
                const inspected = await inspect(peer);
                expect(
                  (
                    await operate(peer, inspected.status, {
                      externalQuiescenceAcknowledged: false,
                    })
                  ).status,
                ).toBe(400);
                expect(
                  (
                    await operate(peer, inspected.status, {
                      expectedRevision: 0,
                    })
                  ).status,
                ).toBe(409);
                expect((await operate(peer, inspected.status)).status).toBe(
                  200,
                );
                expect((await operate(peer, inspected.status)).status).toBe(
                  409,
                );
                expect(
                  (await postRun(peer, callback, alice)).response.status,
                ).toBe(410);
                record({
                  boundary,
                  quiescence: 'owner SIGKILL and awaited exit',
                  retired: await inspect(peer),
                  requests: peer.requests,
                });
              }
            }
          } finally {
            observed.cancel();
            await observed.done;
          }
        },
        environment,
      );
    }, 60_000);
  }
