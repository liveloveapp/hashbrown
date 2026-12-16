import ts from 'typescript';

/**
 * Unpack the single-file Emscripten loader at build time. The binary string
 * encodes one byte per UTF-16 code unit, using Emscripten’s
 * binary string encoding. Validate the binary before replacing the decoder in its async function.
 */
export function externalizeQuickJsWasm(
  source: string,
  emit: (bytes: Uint8Array<ArrayBuffer>) => string,
): string {
  const file = ts.createSourceFile(
    'loader.mjs',
    source,
    ts.ScriptTarget.Latest,
  );
  function findDecoder(node: ts.Node): ts.CallExpression | undefined {
    if (ts.isCallExpression(node) && node.arguments.length === 1) {
      const [arg] = node.arguments;
      if (ts.isStringLiteralLike(arg) && arg.text.startsWith('\0asm'))
        return node;
    }
    return ts.forEachChild(node, findDecoder);
  }

  const decoder = findDecoder(file);
  const literal = decoder?.arguments[0];
  if (!decoder || !literal || !ts.isStringLiteralLike(literal)) {
    throw new Error('Expected an embedded QuickJS WebAssembly module');
  }
  const bytes = new Uint8Array(literal.text.length);
  for (let i = 0; i < bytes.length; i++) {
    const unit = literal.text.charCodeAt(i);
    bytes[i] = (~unit >> 8) & unit;
  }
  if (!WebAssembly.validate(bytes))
    throw new Error('Invalid QuickJS WebAssembly module');
  const reference = emit(bytes);
  const load = `new Uint8Array(await (await fetch(import.meta.ROLLUP_FILE_URL_${reference})).arrayBuffer())`;
  return (
    source.slice(0, decoder.getStart(file)) + load + source.slice(decoder.end)
  );
}
