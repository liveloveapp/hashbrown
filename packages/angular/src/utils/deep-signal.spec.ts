import { isSignal, signal } from '@angular/core';
import { toDeepSignal } from './deep-signal';

test('creates deep signals for plain objects', () => {
  const sig = signal({ m: { s: 't' } });
  const deepSig = toDeepSignal(sig);

  expect(sig).not.toBe(deepSig);

  expect(isSignal(deepSig)).toBe(true);
  expect(deepSig()).toEqual({ m: { s: 't' } });

  expect(isSignal(deepSig.m)).toBe(true);
  expect(deepSig.m()).toEqual({ s: 't' });

  expect(isSignal(deepSig.m.s)).toBe(true);
  expect(deepSig.m.s()).toBe('t');
});

test('creates deep signals for custom class instances', () => {
  class User {
    constructor(readonly firstName: string) {}
  }

  class UserState {
    constructor(readonly user: User) {}
  }

  const sig = signal(new UserState(new User('John')));
  const deepSig = toDeepSignal(sig);

  expect(sig).not.toBe(deepSig);

  expect(isSignal(deepSig)).toBe(true);
  expect(deepSig()).toEqual({ user: { firstName: 'John' } });

  expect(isSignal(deepSig.user)).toBe(true);
  expect(deepSig.user()).toEqual({ firstName: 'John' });

  expect(isSignal(deepSig.user.firstName)).toBe(true);
  expect(deepSig.user.firstName()).toBe('John');
});

test('preserves custom class prototypes when reconciling changed instances', () => {
  class User {
    constructor(readonly firstName: string) {}
  }

  class UserState {
    constructor(
      readonly user: User,
      readonly version: number,
    ) {}
  }

  const sig = signal(new UserState(new User('John'), 1));
  const deepSig = toDeepSignal(sig);
  const firstUser = deepSig.user();

  sig.set(new UserState(new User('John'), 2));

  expect(deepSig()).toBeInstanceOf(UserState);
  expect(deepSig().user).toBeInstanceOf(User);
  expect(deepSig().user).toBe(firstUser);
  expect(deepSig().version).toBe(2);
});

test('allows lazy initialization', () => {
  const sig = signal(undefined as unknown as { m: { s: 't' } });
  const deepSig = toDeepSignal(sig);

  sig.set({ m: { s: 't' } });

  expect(deepSig()).toEqual({ m: { s: 't' } });
  expect(deepSig.m()).toEqual({ s: 't' });
  expect(deepSig.m.s()).toBe('t');
});

/** Read a dynamic property and verify the proxy exposes it as a signal. */
function childSignal(parent: object, key: string) {
  const child: unknown = Reflect.get(parent, key);
  if (!isSignal(child)) throw new Error(`Expected a signal for ${key}`);
  return child;
}

test('creates a deep signal when value is a union of objects', () => {
  const sig = signal({ m: { s: 't' } } as { s: 'asdf' } | { m: { s: string } });
  const deepSig = toDeepSignal(sig);

  expect('m' in deepSig).toBe(true);
  expect(childSignal(deepSig, 'm')()).toEqual({ s: 't' });
  expect(childSignal(childSignal(deepSig, 'm'), 's')()).toBe('t');

  sig.set({ s: 'asdf' });

  expect('m' in deepSig).toBe(false);
  expect('s' in deepSig).toBe(true);
  expect(childSignal(deepSig, 's')()).toBe('asdf');

  sig.set({ m: { s: 'ngrx' } });

  expect('s' in deepSig).toBe(false);
  expect('m' in deepSig).toBe(true);
  expect(childSignal(deepSig, 'm')()).toEqual({ s: 'ngrx' });
  expect(childSignal(childSignal(deepSig, 'm'), 's')()).toBe('ngrx');
});

test('does not affect signals with primitives as values', () => {
  const num = signal(0);
  const str = signal('str');
  const bool = signal(true);

  const deepNum = toDeepSignal(num);
  const deepStr = toDeepSignal(str);
  const deepBool = toDeepSignal(bool);

  expect(isSignal(deepNum)).toBe(true);
  expect(deepNum()).toBe(num());

  expect(isSignal(deepStr)).toBe(true);
  expect(deepStr()).toBe(str());

  expect(isSignal(deepBool)).toBe(true);
  expect(deepBool()).toBe(bool());
});

test('does not affect signals with iterables as values', () => {
  const array = signal([]);
  const set = signal(new Set());
  const map = signal(new Map());
  const uintArray = signal(new Uint32Array());
  const floatArray = signal(new Float64Array());

  const deepArray = toDeepSignal(array);
  const deepSet = toDeepSignal(set);
  const deepMap = toDeepSignal(map);
  const deepUintArray = toDeepSignal(uintArray);
  const deepFloatArray = toDeepSignal(floatArray);

  expect(isSignal(deepArray)).toBe(true);
  expect(deepArray()).toBe(array());

  expect(isSignal(deepSet)).toBe(true);
  expect(deepSet()).toBe(set());

  expect(isSignal(deepMap)).toBe(true);
  expect(deepMap()).toBe(map());

  expect(isSignal(deepUintArray)).toBe(true);
  expect(deepUintArray()).toBe(uintArray());

  expect(isSignal(deepFloatArray)).toBe(true);
  expect(deepFloatArray()).toBe(floatArray());
});

test('does not affect signals with built-in object types as values', () => {
  const weakSet = signal(new WeakSet());
  const weakMap = signal(new WeakMap());
  const promise = signal(Promise.resolve(10));
  const date = signal(new Date());
  const error = signal(new Error());
  const regExp = signal(new RegExp(''));
  const arrayBuffer = signal(new ArrayBuffer(10));
  const dataView = signal(new DataView(new ArrayBuffer(10)));

  const deepWeakSet = toDeepSignal(weakSet);
  const deepWeakMap = toDeepSignal(weakMap);
  const deepPromise = toDeepSignal(promise);
  const deepDate = toDeepSignal(date);
  const deepError = toDeepSignal(error);
  const deepRegExp = toDeepSignal(regExp);
  const deepArrayBuffer = toDeepSignal(arrayBuffer);
  const deepDataView = toDeepSignal(dataView);

  expect(isSignal(deepWeakSet)).toBe(true);
  expect(deepWeakSet()).toBe(weakSet());

  expect(isSignal(deepWeakMap)).toBe(true);
  expect(deepWeakMap()).toBe(weakMap());

  expect(isSignal(deepPromise)).toBe(true);
  expect(deepPromise()).toBe(promise());

  expect(isSignal(deepDate)).toBe(true);
  expect(deepDate()).toBe(date());

  expect(isSignal(deepError)).toBe(true);
  expect(deepError()).toBe(error());

  expect(isSignal(deepRegExp)).toBe(true);
  expect(deepRegExp()).toBe(regExp());

  expect(isSignal(deepArrayBuffer)).toBe(true);
  expect(deepArrayBuffer()).toBe(arrayBuffer());

  expect(isSignal(deepDataView)).toBe(true);
  expect(deepDataView()).toBe(dataView());
});

test('does not affect signals with functions as values', () => {
  const fn1 = signal(new Function());
  const fn2 = signal(function () {
    return;
  });
  const fn3 = signal(() => {
    return;
  });

  const deepFn1 = toDeepSignal(fn1);
  const deepFn2 = toDeepSignal(fn2);
  const deepFn3 = toDeepSignal(fn3);

  expect(isSignal(deepFn1)).toBe(true);
  expect(deepFn1()).toBe(fn1());

  expect(isSignal(deepFn2)).toBe(true);
  expect(deepFn2()).toBe(fn2());

  expect(isSignal(deepFn3)).toBe(true);
  expect(deepFn3()).toBe(fn3());
});

test('does not affect signals with custom class instances that are iterables as values', () => {
  class CustomArray extends Array {}

  class CustomSet extends Set {}

  class CustomFloatArray extends Float32Array {}

  const array = signal(new CustomArray());
  const floatArray = signal(new CustomFloatArray());
  const set = signal(new CustomSet());

  const deepArray = toDeepSignal(array);
  const deepFloatArray = toDeepSignal(floatArray);
  const deepSet = toDeepSignal(set);

  expect(isSignal(deepArray)).toBe(true);
  expect(deepArray()).toBe(array());

  expect(isSignal(deepFloatArray)).toBe(true);
  expect(deepFloatArray()).toBe(floatArray());

  expect(isSignal(deepSet)).toBe(true);
  expect(deepSet()).toBe(set());
});

test('does not affect signals with custom class instances that extend built-in object types as values', () => {
  class CustomWeakMap extends WeakMap {}

  class CustomError extends Error {}

  class CustomArrayBuffer extends ArrayBuffer {}

  const weakMap = signal(new CustomWeakMap());
  const error = signal(new CustomError());
  const arrayBuffer = signal(new CustomArrayBuffer(10));

  const deepWeakMap = toDeepSignal(weakMap);
  const deepError = toDeepSignal(error);
  const deepArrayBuffer = toDeepSignal(arrayBuffer);

  expect(isSignal(deepWeakMap)).toBe(true);
  expect(deepWeakMap()).toBe(weakMap());

  expect(isSignal(deepError)).toBe(true);
  expect(deepError()).toBe(error());

  expect(isSignal(deepArrayBuffer)).toBe(true);
  expect(deepArrayBuffer()).toBe(arrayBuffer());
});

// Additional tests for Hashbrown streaming scenarios
test('works with streaming data scenarios', () => {
  // Simulate streaming data where properties are gradually populated
  const state = signal<{
    user?: { name?: string; age?: number };
    messages?: string[];
  }>({});

  const deepState = toDeepSignal(state);

  // Initially empty
  expect(deepState()).toEqual({});

  // First chunk of data arrives
  state.update(() => ({
    user: { name: 'John' },
  }));

  expect(deepState.user?.()).toEqual({ name: 'John' });
  expect(childSignal(childSignal(deepState, 'user'), 'name')()).toBe('John');

  // More data arrives
  state.update((s) => ({
    ...s,
    user: {
      ...s.user,
      age: 30,
    },
  }));

  expect(deepState.user?.()).toEqual({ name: 'John', age: 30 });
  expect(childSignal(childSignal(deepState, 'user'), 'age')()).toBe(30);

  // Additional property added
  state.update((s) => ({
    ...s,
    messages: ['Hello', 'World'],
  }));

  expect(deepState.messages?.()).toEqual(['Hello', 'World']);
});

test('reuses unchanged nested object references across updates', () => {
  const state = signal({
    user: { name: 'Ada', profile: { title: 'Engineer' } },
    status: 'idle',
  });
  const deepState = toDeepSignal(state);
  const firstUser = deepState.user();
  const firstProfile = deepState.user.profile();

  state.set({
    user: { name: 'Ada', profile: { title: 'Engineer' } },
    status: 'loading',
  });

  expect(deepState.user()).toBe(firstUser);
  expect(deepState.user.profile()).toBe(firstProfile);
  expect(deepState()).toEqual({
    user: { name: 'Ada', profile: { title: 'Engineer' } },
    status: 'loading',
  });
});

test('reuses unchanged nested array references when siblings change', () => {
  const state = signal({
    groups: [
      { id: 'a', items: ['one'] },
      { id: 'b', items: ['two'] },
    ],
  });
  const deepState = toDeepSignal(state);
  const firstGroup = deepState().groups[0];
  const firstItems = deepState().groups[0].items;

  state.set({
    groups: [
      { id: 'a', items: ['one'] },
      { id: 'b', items: ['two', 'three'] },
    ],
  });

  expect(deepState().groups[0]).toBe(firstGroup);
  expect(deepState().groups[0].items).toBe(firstItems);
  expect(deepState().groups[1]).not.toBe(state().groups[1]);
});

test('reuses the root reference when the next value is structurally equal', () => {
  const state = signal({ result: { value: 1 } });
  const deepState = toDeepSignal(state);
  const firstValue = deepState();

  state.set({ result: { value: 1 } });

  expect(deepState()).toBe(firstValue);
});

test('handles nested structured output from LLMs', () => {
  // Simulate a structured output resource value
  const messages = signal([
    {
      role: 'assistant',
      content: {
        result: {
          prediction: 'positive',
          confidence: 0.95,
          details: {
            categories: ['tech', 'ai'],
            metadata: {
              timestamp: '2024-01-01',
              version: '1.0',
            },
          },
        },
      },
    },
  ]);

  const deepMessages = toDeepSignal(messages);
  const lastMessage = deepMessages()[0];

  expect(lastMessage.content.result.prediction).toBe('positive');
  expect(lastMessage.content.result.confidence).toBe(0.95);
  expect(lastMessage.content.result.details.categories).toEqual(['tech', 'ai']);
  expect(lastMessage.content.result.details.metadata.timestamp).toBe(
    '2024-01-01',
  );
});
