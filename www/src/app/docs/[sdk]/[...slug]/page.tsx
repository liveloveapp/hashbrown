import { QuickstartActions } from '../../../../components/docs/QuickstartActions';
import { StreamReceipt } from '../../../../components/docs/StreamReceipt';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { renderDocsMarkdown } from '../../../../components/docs-markdown';
import { MarkdownPage } from '../../../../components/markdown/MarkdownPage';
import { listDocs, readDoc, type Sdk, SDKS } from '../../../../lib/content';
import { pageMetadata } from '../../../../lib/site-metadata';

type Params = { sdk: string; slug: string[] };

const isSdk = (value: string): value is Sdk =>
  (SDKS as readonly string[]).includes(value);

/** Pre-render every docs page for both SDKs. */
export function generateStaticParams(): Params[] {
  return SDKS.flatMap((sdk) => listDocs(sdk).map((slug) => ({ sdk, slug })));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { sdk, slug } = await params;
  const doc = isSdk(sdk) ? readDoc(sdk, slug) : undefined;
  return doc
    ? pageMetadata({
        title: doc.title,
        description: doc.description,
        image: `/og/docs/${sdk}/${slug.join('/')}`,
        path: `/docs/${sdk}/${slug.join('/')}`,
      })
    : {};
}

/** A docs page rendered from the existing markdown. */
export default async function DocsPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { sdk, slug } = await params;
  if (!isSdk(sdk)) {
    notFound();
  }
  const doc = readDoc(sdk, slug);
  if (!doc) {
    notFound();
  }
  const { content, headings } = await renderDocsMarkdown(
    doc.body,
    sdk,
    `${sdk}/${slug.join('/')}`,
  );
  return (
    <MarkdownPage headings={headings}>
      {content}
      {slug.join('/') === 'start/quick' && <QuickstartActions sdk={sdk} />}
      {slug.join('/') === 'concept/ai-basics' && (
        <StreamReceipt key={sdk} sdk={sdk} />
      )}
    </MarkdownPage>
  );
}
