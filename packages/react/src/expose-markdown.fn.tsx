import { type JsonResolvedValue, markdownComponent } from '@hashbrownai/core';
import type { ComponentType } from 'react';
import { ProseRenderer, type ProseRendererProps } from './prose-renderer';
import {
  type ComponentPropSchema,
  exposeComponent,
  type ExposedComponent,
} from './expose-component.fn';

/**
 * Model-controlled props of the component returned by `exposeMarkdown`.
 * Renderer settings are supplied through `ExposeMarkdownConfig` instead.
 *
 * @public
 */
export interface ExposedMarkdownComponentProps {
  /** The streaming markdown node produced by the component schema. */
  children?: {
    complete: boolean;
    partialValue: JsonResolvedValue;
    value?: string;
  };
}

/**
 * Configuration for `exposeMarkdown`.
 *
 * @public
 */
export type ExposeMarkdownConfig = Omit<
  ProseRendererProps,
  'children' | 'isComplete'
> & {
  /**
   * Component tag name exposed to the LLM.
   *
   * @default "Markdown"
   */
  name?: string;

  /**
   * LLM-facing component description.
   *
   * When omitted, the default description of `markdownComponent` (from
   * `@hashbrownai/core`) is used.
   */
  description?: string;

  /**
   * When true, appends citation formatting guidance to the default description.
   *
   * Ignored when `description` is explicitly provided.
   *
   * @default false
   */
  citations?: boolean;
};

/**
 * Exposes a markdown renderer component to the LLM while deriving parser completion state from `s.node(...)`.
 *
 * The LLM controls only the `children` prop. All other renderer behavior is developer-controlled.
 *
 * @public
 */
export function exposeMarkdown(
  config: ExposeMarkdownConfig = {},
): ExposedComponent<ComponentType<ExposedMarkdownComponentProps>> {
  const { name, description, citations, ...rendererProps } = config;
  const definition = markdownComponent({ name, description, citations });

  const ExposedMarkdownComponent = ({
    children,
  }: ExposedMarkdownComponentProps) => {
    const text =
      typeof children?.value === 'string'
        ? children.value
        : typeof children?.partialValue === 'string'
          ? children.partialValue
          : '';
    const isComplete = children?.complete ?? false;

    return (
      <ProseRenderer
        {...rendererProps}
        caret={rendererProps.caret ?? true}
        isComplete={isComplete}
      >
        {text}
      </ProseRenderer>
    );
  };

  return exposeComponent(ExposedMarkdownComponent, {
    name: definition.name,
    description: definition.description,
    props: definition.props as unknown as ComponentPropSchema<
      ComponentType<ExposedMarkdownComponentProps>
    >,
  });
}
