import { string } from './base';
import { custom, type CustomType, type ValidationContext } from './custom';

function validateUuid(value: string, ctx: ValidationContext) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value))
    ctx.addIssue({ message: 'Expected a hyphenated UUID.' });
}

/** A hyphenated hexadecimal UUID. Preserves letter case and accepts any version.
 * @public
 */
export function uuid(description: string): CustomType<string, string, string> {
  return custom({
    schema: string(description, { format: 'uuid' }),
    restore: 'automatic',
    validate: validateUuid,
  });
}

const instant =
  /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function validateInstant(value: string, ctx: ValidationContext) {
  const match = instant.exec(value);
  const date = new Date(0);
  if (match)
    date.setUTCFullYear(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
    );
  if (!match || date.toISOString().slice(0, 10) !== value.slice(0, 10))
    ctx.addIssue({
      message:
        'Expected a valid timestamp with a time zone and at most millisecond precision.',
    });
}

const toDate = (value: string) => new Date(value);

/** An ISO instant with seconds, at most three fractional digits and an explicit Z or offset.
 * @public
 */
export function dateTime(
  description: string,
): CustomType<string, string, Date> {
  return custom({
    schema: string(description, { format: 'date-time' }),
    restore: 'automatic',
    validate: validateInstant,
    transform: toDate,
  });
}
