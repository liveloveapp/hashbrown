---
title: 'Migrate from MagicText to Prose: Hashbrown React Docs'
meta:
  - name: description
    content: 'Replace MagicTextRenderer with ProseRenderer in React and update node renderers, CSS classes and workbench links for Hashbrown 0.9.0.'
---

# Rename Markdown rendering to prose

Hashbrown 0.9.0 renames Magic Text to **Prose**. The old exports have no aliases. Rendering, streaming, parser completion and citations work as before. See [Upgrade to v0.9](/docs/react/migrations/v0-9) for package requirements and the other breaking changes.

## Update imports and templates

| Previous name                  | New name                   |
| ------------------------------ | -------------------------- |
| `MagicTextRenderer`            | `ProseRenderer`            |
| `createMagicTextNodeRenderers` | `createProseNodeRenderers` |
| `MagicText*` types             | `Prose*` types             |

## Explore it in the workbench

`exposeMarkdown` keeps its configuration and uses the renamed `Prose*` types. The model supplies only `children`. React derives the completion state from the streamed node. Your application controls the caret, styles and citation behavior.

<hb-workbench lesson="expose-markdown">
</hb-workbench>

## Update styles and links

Replace every `hb-magic-text-` CSS class prefix with `hb-prose-`, including root, segment, citation, citation-label and caret hooks. Rename custom animation references from `hb-magic-text-segment-enter` to `hb-prose-segment-enter` if you reference that keyframe.

The recipe now lives at [/docs/react/recipes/prose](/docs/react/recipes/prose). Workbench lesson IDs and query strings use `prose`, and the example endpoint is `/api/workbench/prose`. Replace `<hb-magic-text-demo>` with `<hb-prose-demo>` in custom documentation integrations. The old recipe path and lesson ID are removed.

## Verify the migration

Build your application to catch old imports and type names. Check your custom renderer templates, citation callbacks, streaming caret and segment animations. A stopped or failed partial response still needs parser finalization; `isComplete` remains separate from request success.
