// Nx targets already select their own files. Passing every staged path to
// every target applies unrelated rules (such as React Hooks) across projects.
export default {
  '*.{ts,tsx,mts,cts}': [
    () => 'npx nx run-many -t lint --exclude=dotnet-conformance -- --fix=true',
    'prettier --write',
  ],
  '*.{html,scss,js,json}': ['prettier --write'],
  '*.cs': () => 'npx nx lint dotnet-conformance',
};
