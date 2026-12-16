import { SiteLink as Link } from './SiteLink';
import type { ReactNode } from 'react';
import { GitHubStarButton } from './GitHubStarButton';
import { DEMO_URL, type Sdk } from './links';
import { MobileMenu } from './MobileMenu';
import { NavLink } from './NavLink';
import { SdkLink } from './SdkLink';
import { SearchButton } from './SearchButton';
import styles from './Header.module.css';

/**
 * The site header: logo, main navigation, search trigger, GitHub stars and
 * quick start link, with a fullscreen menu below 768px. Ports the Angular
 * `www-header`.
 *
 * @param props.sdk - The SDK the docs and quick start links point to. Omit it
 *   to follow the reader's saved preference (Angular by default).
 * @param props.docsMenu - The docs menu shown in the mobile menu's docs tab.
 * @param props.apiMenu - The API menu shown in the mobile menu's api tab.
 */
export function Header({
  sdk,
  docsMenu,
  apiMenu,
}: {
  sdk?: Sdk;
  docsMenu?: ReactNode;
  apiMenu?: ReactNode;
}) {
  const active = styles.active;

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <div className={styles.left}>
          <Link href="/">
            <img src="/image/logo/word-mark.svg" alt="hashbrown" height={24} />
          </Link>
        </div>
        <div className={styles.right}>
          <nav aria-label="Main">
            <ul>
              <li>
                <SdkLink to="docs" sdk={sdk} activeClassName={active}>
                  Docs
                </SdkLink>
              </li>
              <li>
                <NavLink href="/api" activeClassName={active}>
                  API
                </NavLink>
              </li>
              <li>
                <a
                  href={DEMO_URL}
                  target="_blank"
                  rel="noopener"
                  aria-label="Demo (opens in a new tab)"
                >
                  Demo
                </a>
              </li>
              <li>
                <NavLink href="/blog" activeClassName={active}>
                  Blog
                </NavLink>
              </li>
              <li>
                <SearchButton />
              </li>
              <li>
                <GitHubStarButton />
              </li>
              <li>
                <SdkLink
                  to="quick-start"
                  sdk={sdk}
                  className={styles.quickStart}
                >
                  Quick start
                </SdkLink>
              </li>
            </ul>
          </nav>
        </div>
        <div className={styles.menu}>
          <MobileMenu sdk={sdk} docsMenu={docsMenu} apiMenu={apiMenu} />
        </div>
      </div>
    </header>
  );
}
