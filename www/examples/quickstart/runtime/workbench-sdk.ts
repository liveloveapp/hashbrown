type Framework = 'react' | 'angular';

/** Build the shared, non-sensitive SDK preference for the docs and workbench. */
export function frameworkCookie(
  framework: Framework,
  location: Pick<Location, 'hostname' | 'protocol'>,
): string {
  const domain = /(^|\.)hashbrown\.dev$/.test(location.hostname)
    ? '; Domain=hashbrown.dev'
    : '';
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  return `hb-sdk=${framework}; Path=/; Max-Age=31536000; SameSite=Lax${domain}${secure}`;
}

/** Read only a known framework, even on hosts with unrelated cookies. */
export function savedFramework(): Framework | undefined {
  try {
    const value = document.cookie.match(
      /(?:^|;\s*)hb-sdk=(react|angular)(?:;|$)/,
    )?.[1];
    return value === 'react' || value === 'angular' ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Share an explicit selection across ports and Hashbrown subdomains. */
export function rememberFramework(framework: Framework): void {
  try {
    document.cookie = frameworkCookie(framework, location);
  } catch {
    // Blocked cookies must never prevent navigation.
  }
}

/** Resolve the generic entry only. Explicit framework URLs are always authoritative. */
export function workbenchEntry(url: Pick<Location, 'search' | 'hash'>): string {
  return '/' + (savedFramework() ?? 'react') + '.html' + url.search + url.hash;
}
