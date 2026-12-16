import {
  ExtractorLogLevel,
  type ExtractorMessage,
} from '@microsoft/api-extractor';
import { join, relative, sep } from 'node:path';

/** Keep the same source-scoped diagnostic policy in SDK and website reports. */
export function recordPrivateCoreDiagnostic(
  message: ExtractorMessage,
  root: string,
  diagnostics: string[],
): void {
  if (!message.sourceFilePath) return;
  const file = relative(join(root, 'packages/core/src'), message.sourceFilePath)
    .split(sep)
    .join('/');
  const name =
    message.properties.exportName ??
    /^The symbol "([^"]+)"/.exec(message.text)?.[1];
  if (name && isPrivateCoreDiagnostic(message.messageId, name, file)) {
    diagnostics.push(message.formatMessageWithLocation(root));
    // Marking a diagnostic handled alone still counts it as an error.
    message.logLevel = ExtractorLogLevel.None;
  }
}

/**
 * Classify package-private implementation details separately from broken
 * public references. Keep the list local to the declaring file so a leak in
 * another signature, or a new missing export, still raises a warning.
 */
export function isPrivateCoreDiagnostic(
  rule: string,
  name: string,
  file: string,
): boolean {
  if (rule === 'ae-internal-missing-underscore') return name.startsWith('ɵ');
  if (rule !== 'ae-forgotten-export') return false;
  if (file === 'schema/base.ts') {
    return (
      /^(Hashbrown|String|Literal|Number|Boolean|Integer|Object|Array|AnyOf|Node|Enum|Null)TypeInternals$/.test(
        name,
      ) ||
      [
        'FromJsonAstInput',
        'NumberConstraints',
        'HashbrownTypeCtor',
        'SchemaForUnion',
        'internal',
        'NodeResult',
      ].includes(name)
    );
  }
  // The two Prompt API adapters define their own local session shapes.
  if (
    /^transport\/experimental-(chrome|edge)-local-transport\.ts$/.test(file)
  ) {
    return /^(LanguageModel(Session|AvailabilityStatus)|(Edge)?LanguageModelCreateOptions)(_2)?$/.test(
      name,
    );
  }
  return false;
}
