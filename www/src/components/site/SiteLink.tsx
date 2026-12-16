import Link from 'next/link';
import type { ComponentProps } from 'react';

/**
 * Navigate with the App Router on demand. Viewport changes can expose hundreds
 * of sidebar links, leaving WebKit to cancel their requests on navigation.
 */
export function SiteLink(props: ComponentProps<typeof Link>) {
  return <Link prefetch={false} {...props} />;
}
