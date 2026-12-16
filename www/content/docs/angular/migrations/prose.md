---
title: 'Migrate from MagicText to Prose: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Update Angular templates, parser imports, CSS classes and workbench links for the move from MagicText to Prose in Hashbrown 0.9.0.'
---

# Rename Markdown rendering to prose

<hb-docs-demo demo="canonical-workbench-prose-angular">
</hb-docs-demo>

The replay shows the current prose renderer using an existing OpenAI capture. It does not run the earlier APIs in the table below.

Hashbrown 0.9.0 renames Magic Text to **Prose**. The old exports have no aliases. Rendering, streaming, parser completion and citations work as before. See [Upgrade to v0.9](/docs/angular/migrations/v0-9) for package requirements and the other breaking changes.

## Update imports and templates

| Previous name                            | New name                             |
| ---------------------------------------- | ------------------------------------ |
| `MagicText`                              | `Prose`                              |
| `MagicTextRenderNode`                    | `ProseRenderNode`                    |
| `MagicTextRenderTextSegment`             | `ProseRenderTextSegment`             |
| `MagicTextRenderCaret`                   | `ProseRenderCaret`                   |
| `MagicTextRenderCitation`                | `ProseRenderCitation`                |
| `injectMagicTextParser`                  | `injectProseParser`                  |
| `MagicText*` types                       | `Prose*` types                       |
| `<hb-magic-text>`                        | `<hb-prose>`                         |
| `hbMagicTextRender*` template attributes | `hbProseRender*` template attributes |

Keep using `exposeMarkdown` with the same configuration. Its renderer-related type signatures now use the `Prose*` types. The underlying Markdown parser still comes from `@cacheplane/partial-markdown`.

## Update styles and links

Replace every `hb-magic-text-` CSS class prefix with `hb-prose-`, including root, segment, citation, citation-label and caret hooks. Rename custom animation references from `hb-magic-text-segment-enter` to `hb-prose-segment-enter` if you reference that keyframe.

The recipe now lives at [/docs/angular/recipes/prose](/docs/angular/recipes/prose). Workbench lesson IDs and query strings use `prose`, and the example endpoint is `/api/workbench/prose`. Replace `<hb-magic-text-demo>` with `<hb-prose-demo>` in custom documentation integrations. The old recipe path and lesson ID are removed.

## Verify the migration

Build your application to catch old imports, type names and Angular template selectors. Check your custom renderer templates, citation callbacks, streaming caret and segment animations. A stopped or failed partial response still needs parser finalization; `isComplete` remains separate from request success.
