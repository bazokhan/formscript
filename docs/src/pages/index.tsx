import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import {FORMSCRIPT_APP_ORIGIN} from '@site/src/siteConstants';

import styles from './index.module.css';

const highlights = [
  {
    title: 'Versioned JSON',
    body: 'Exports use a stable schema version so you can validate, diff, and ship forms like any other artifact.',
  },
  {
    title: 'Visual editor',
    body: 'Structure sections and fields, wire conditions and props, and keep the contract obvious while you work.',
  },
  {
    title: 'Multi-runtime preview',
    body: 'Compare Vanilla, Formik, and React Hook Form renderers against the same configuration before you embed.',
  },
];

export default function Home(): JSX.Element {
  const {siteConfig} = useDocusaurusContext();
  const logoUrl = useBaseUrl('/img/formscript-icon.svg');
  return (
    <Layout title={siteConfig.title} description={siteConfig.tagline}>
      <main className={styles.landing}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroGlow} aria-hidden />
          <div className="container">
            <img
              className={styles.heroLogo}
              src={logoUrl}
              alt=""
              width={80}
              height={80}
              decoding="async"
            />
            <p className={styles.heroEyebrow}>Documentation</p>
            <Heading as="h1" id="hero-title" className={styles.heroTitle}>
              {siteConfig.title}
            </Heading>
            <p className={styles.heroLead}>{siteConfig.tagline}</p>
            <div className={styles.heroActions}>
              <Link className={styles.btnPrimary} to="/intro">
                Read the docs
              </Link>
              <a
                className={styles.btnGhost}
                href={FORMSCRIPT_APP_ORIGIN}
                target="_blank"
                rel="noopener noreferrer">
                Open the app
              </a>
            </div>
          </div>
        </section>

        <section className={styles.gridSection} aria-label="Highlights">
          <div className="container">
            <div className={styles.cardGrid}>
              {highlights.map((item) => (
                <article key={item.title} className={styles.card}>
                  <Heading as="h2" className={styles.cardTitle}>
                    {item.title}
                  </Heading>
                  <p className={styles.cardBody}>{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.bottom}>
          <div className="container">
            <div className={styles.bottomInner}>
              <div>
                <Heading as="h2" className={styles.bottomTitle}>
                  Run the doc site
                </Heading>
                <p className={styles.bottomText}>
                  From the <code className={styles.inlineCode}>docs/</code> folder:{' '}
                  <code className={styles.inlineCode}>npm install</code> then{' '}
                  <code className={styles.inlineCode}>npm run start</code>. URLs are set in{' '}
                  <code className={styles.inlineCode}>src/siteConstants.ts</code> (doc site and Vite
                  app origins).
                </p>
              </div>
              <Link className={styles.btnSecondary} to="/getting-started/installation">
                Installation
              </Link>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
