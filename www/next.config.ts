import type { NextConfig } from 'next';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');

// Reported as the collectorVersion: the deployed commit, or `www-dev` locally.
const version = `www-${(process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) || 'dev'}`;

const nextConfig: NextConfig = {
  // Keep framework-provided routing IDs. Prebuilt deployments without an ID
  // need versioned asset URLs. Vercel caps custom IDs at 32 characters.
  deploymentId:
    process.env.NEXT_DEPLOYMENT_ID ||
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 32),
  // The website collector reports this as its collectorVersion.
  env: { NEXT_PUBLIC_WWW_VERSION: version },
  // Workspace packages (and the monorepo tracing root) live outside www.
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
  // The collection route checks website content ids against the docs and
  // blog markdown and the API reference JSON at request time; `repoRoot()`
  // finds them through nx.json.
  outputFileTracingIncludes: {
    '/_/growth/collect/v1/*': [
      '../nx.json',
      './content/docs/**/*.md',
      './content/blog/**/*.md',
      './content/reference/**/*.json',
    ],
  },
  // The repo keeps its own AGENTS.md; don't let `next dev` write copies here.
  agentRules: false,
  // PostHog is proxied first-party under /_/ingest; its API paths end in a
  // slash, which Next would otherwise redirect away.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      {
        source: '/_/ingest/static/:path*',
        destination: 'https://us-assets.i.posthog.com/static/:path*',
      },
      {
        source: '/_/ingest/:path*',
        destination: 'https://us.i.posthog.com/:path*',
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/_/ingest/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'POST, OPTIONS' },
          {
            key: 'Access-Control-Allow-Headers',
            value: 'Content-Type, Authorization',
          },
          { key: 'Access-Control-Max-Age', value: '86400' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // Keep only aliases here. When content moves, update the final target
      // directly so external links never have to follow a chain.
      {
        source: '/api/core/Chat.Internal',
        destination: '/api/core/Chat',
        statusCode: 301 as const,
      },
      {
        source: '/workshops',
        destination: '/docs/angular/start/workbench',
        statusCode: 301 as const,
      },
      ...['react', 'angular'].flatMap((sdk) => {
        const workshop = `/workshops/${sdk}-generative-ui-engineering`;
        return [
          [`/${sdk}`, 'start/intro'],
          [`/examples/${sdk}/ui-chat`, 'recipes/ui-chatbot'],
          [workshop, 'start/quick'],
          // Both workshop pages linked to the React child slug.
          [`${workshop}/react-generative-ui-engineering`, 'start/quick'],
          ...[
            ['recipes/magic-text', 'recipes/prose'],
            ['platform/writer', 'start/platforms'],
            ['platform/collection', 'start/platforms'],
            ['components', 'concept/components'],
          ].flatMap(([old, current]) =>
            ['', '.md'].map((extension) => [
              `/docs/${sdk}/${old}${extension}`,
              current,
            ]),
          ),
        ].map(([source, path]) => ({
          source,
          destination: `/docs/${sdk}/${path}`,
          statusCode: 301 as const,
        }));
      }),
      // Support short links shared by the runtime and older bookmarks.
      ...['/docs', '/docs/angular', '/docs/react'].map((source) => ({
        source,
        destination: `${source === '/docs' ? '/docs/angular' : source}/start/intro`,
        statusCode: 301 as const,
      })),
      // The migration guides moved to /docs/<sdk>/migrations in #579.
      ...['react', 'angular'].map((sdk) => ({
        source: `/docs/${sdk}/start/migration`,
        destination: `/docs/${sdk}/migrations/v0-6`,
        statusCode: 301 as const,
      })),
      // The retired Remote MCP recipe now points to the tool-calling guide.
      ...['react', 'angular'].flatMap((sdk) =>
        ['', '.md'].map((extension) => ({
          source: `/docs/${sdk}/recipes/remote-mcp${extension}`,
          destination: `/docs/${sdk}/concept/functions`,
          statusCode: 301 as const,
        })),
      ),
      // Preserve bookmarks to the retired CopilotKit learning page.
      ...['', '.md'].map((extension) => ({
        source: `/docs/react/recipes/copilotkit${extension}`,
        destination: '/docs/react/recipes/threadplane',
        statusCode: 301 as const,
      })),
      // The /samples pages were retired; the example app's docs page
      // describes atc now.
      ...['/samples', '/samples/:path*'].map((source) => ({
        source,
        destination: '/docs/react/start/sample',
        statusCode: 301 as const,
      })),
      // Campaign emails link to hashbrown.dev/call; a temporary redirect
      // lets the calendar page change without touching sent mail.
      {
        source: '/call',
        destination: 'https://calendar.app.google/nK961tWHZd21izKR6',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
