import { Footer } from '../components/site/Footer';
import { Header } from '../components/site/Header';
import { SdkLink } from '../components/site/SdkLink';
import { SiteLink } from '../components/site/SiteLink';
import styles from './not-found.module.css';

/** Keep navigation and framework-aware recovery links on missing routes. */
export default function NotFound() {
  return (
    <div className={styles.page}>
      <Header />
      <main className={styles.content}>
        <p className={styles.status}>404</p>
        <h1>Page not found</h1>
        <p>
          This link may be out of date. Try the docs or search for a page by
          name.
        </p>
        <div className={styles.actions}>
          <SdkLink to="docs" className="hb-btn primary">
            Browse docs
          </SdkLink>
          <SiteLink href="/" className="hb-btn">
            Back home
          </SiteLink>
        </div>
      </main>
      <Footer />
    </div>
  );
}
