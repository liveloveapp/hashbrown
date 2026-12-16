import { expect, test, vi } from 'vitest';
import { externalizeQuickJsWasm } from '../src/tools/workbench-wasm';

test('extracts the embedded QuickJS binary without executing the module', () => {
  const loader =
    'async function init(){ return decode(`\\0asm\\x01\\0\\0\\0`); }';
  const emit = vi.fn(() => 'asset');

  const result = externalizeQuickJsWasm(loader, emit);

  expect(emit).toHaveBeenCalledWith(
    new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]),
  );
  expect(result).toContain('import.meta.ROLLUP_FILE_URL_asset');
  expect(result).not.toContain('decode(');
});

test('rejects missing or invalid WebAssembly rather than publishing a broken runtime', () => {
  const loader = 'async function init(){ return decode(`\\0asmBAD`); }';

  const extract = () => externalizeQuickJsWasm(loader, () => 'asset');

  expect(extract).toThrow(/QuickJS/);
});
