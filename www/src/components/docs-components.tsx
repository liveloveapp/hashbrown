import { isGuidedLesson } from '../../examples/quickstart/runtime/workbench-guided-lessons';
import type { ReactNode } from 'react';
import type { MarkdownComponents } from '../lib/markdown';
import {
  buildWorkbenchSource,
  type WorkbenchPageData,
} from '../lib/workbench-source-files';
import { CodeExample, type CodeExampleProps } from './CodeExample';
import { AtcDemoVideo } from './elements/AtcDemoVideo';
import { BackendCodeExample } from './elements/BackendCodeExample';
import { Carousel } from './elements/Carousel';
import { ConceptDiagram } from './elements/ConceptDiagram';
import { DocsDemoVideo } from './elements/DocsDemoVideo';
import { ReleaseDemo } from './elements/ReleaseDemo';
import { ProseDemo } from './elements/ProseDemo';
import { ScrollTable } from './elements/ScrollTable';
import { Expander } from './Expander';
import {
  BoltIcon,
  CodeIcon,
  ComponentsIcon,
  DatabaseCogIcon,
  FunctionsIcon,
  MessageIcon,
  SendIcon,
} from './icons';
import { NextStep, NextSteps } from './NextSteps';
import { SymbolLink } from './SymbolLink';
import { WorkbenchLauncher } from './workbench/WorkbenchLauncher';
import { WorkbenchPanel } from './workbench/WorkbenchPanel';
import { DocsDiagram } from './diagrams/DocsDiagram';
import {
  assertWorkbenchLesson,
  docsPanelSdk,
} from './workbench/workbench-lessons';

/**
 * The element map for docs and blog markdown. Elements not listed here render
 * as marked placeholders (see `renderMarkdown`).
 *
 * @param sdk - The SDK whose docs are rendering; resolves relative next-step links.
 * @param popovers - Server-rendered popover bodies by canonical reference, for
 *   the symbol links this page contains (see `renderDocsMarkdown`). Links
 *   without an entry render without a popover.
 * @param workbench - The page's workbench data (see `workbenchPageData`):
 *   the Source tab's files and highlights for its `hb-workbench` lesson, and
 *   each workbench code example's lines. A panel without it has no Source
 *   tab unless the blog provides both frameworks.
 * @param blog - Inline Tools and Prose with a framework selector in blog posts.
 */
export function docsComponents(
  sdk: string,
  popovers: ReadonlyMap<string, ReactNode> = new Map(),
  workbench?: WorkbenchPageData,
  blog = false,
): MarkdownComponents {
  const DocsNextStep = (props: { link?: string; children?: ReactNode }) => (
    <NextStep {...props} sdk={sdk} />
  );
  const DocsSymbolLink = ({ reference = '' }: { reference?: string }) => (
    <SymbolLink reference={reference} popover={popovers.get(reference)} />
  );
  const panelSdk = docsPanelSdk(sdk);
  const DocsWorkbench = ({ lesson = '' }: { lesson?: string }) => {
    const id = assertWorkbenchLesson(lesson);
    const page = workbench?.lesson === id ? workbench : undefined;
    const guided = blog && isGuidedLesson(id);
    return (
      <WorkbenchPanel
        lesson={id}
        sdk={panelSdk}
        autoplay={guided}
        source={
          page?.source ??
          (guided ? buildWorkbenchSource(id, panelSdk, []) : undefined)
        }
        alternateSource={
          guided
            ? buildWorkbenchSource(
                id,
                panelSdk === 'react' ? 'angular' : 'react',
                [],
              )
            : undefined
        }
      />
    );
  };
  const DocsWorkbenchLauncher = ({ lesson = '' }: { lesson?: string }) => {
    const id = assertWorkbenchLesson(lesson);
    if (blog && isGuidedLesson(id)) return <DocsWorkbench lesson={id} />;
    return (
      <WorkbenchLauncher
        lesson={id}
        sdk={panelSdk}
        source={buildWorkbenchSource(id, panelSdk, [])}
      />
    );
  };
  // Workbench snippets carry their lines, so See it run can show them.
  const DocsCodeExample = (props: CodeExampleProps) => (
    <CodeExample
      {...props}
      lines={props.id ? workbench?.snippetLines[props.id] : undefined}
    />
  );
  return {
    table: ScrollTable,
    'hb-code-example': DocsCodeExample,
    'hb-backend-code-example': BackendCodeExample,
    'hb-carousel': Carousel,
    'www-atc-demo-video': AtcDemoVideo,
    'hb-docs-demo': DocsDemoVideo,
    'hb-concept-diagram': ConceptDiagram,
    'hb-diagram': DocsDiagram,
    'hb-workbench': DocsWorkbench,
    'hb-workbench-launcher': DocsWorkbenchLauncher,
    'hb-prose-demo': ProseDemo,
    'hb-subagent-demo': () => <ReleaseDemo kind="subagents" />,
    'hb-http-retry-demo': () => <ReleaseDemo kind="http-retries" />,
    'hb-next-steps': NextSteps,
    'hb-next-step': DocsNextStep,
    'hb-expander': Expander,
    'hb-symbol-link': DocsSymbolLink,
    'hb-code': () => <CodeIcon />,
    'hb-components': () => <ComponentsIcon />,
    'hb-functions': () => <FunctionsIcon />,
    'hb-send': () => <SendIcon />,
    'hb-database-cog': () => <DatabaseCogIcon />,
    'hb-message': () => <MessageIcon />,
    'hb-bolt': () => <BoltIcon />,
  };
}
