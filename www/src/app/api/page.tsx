import type { Metadata } from 'next';
import { ApiIndex } from '../../components/api/ApiIndex';
import { readApiIndex } from '../../lib/api-reference';
import { listDotnetSymbols } from '../../lib/dotnet-reference';
import { DEFAULT_CARD_IMAGE, pageMetadata } from '../../lib/site-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'API Reference: Hashbrown',
  description:
    'Search the Hashbrown API reference for Angular, React, core TypeScript and ASP.NET Core.',
  image: DEFAULT_CARD_IMAGE,
  path: '/api',
});

/** `/api`: search and filter every symbol in the API report. */
export default function ApiIndexPage() {
  const types = listDotnetSymbols().map(({ name, slug }) => ({ name, slug }));
  return <ApiIndex report={readApiIndex()} dotnetTypes={types} />;
}
