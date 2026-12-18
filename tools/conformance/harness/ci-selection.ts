/** Selects expensive CI fixtures from the complete Nx task graph, including dependencies. */
export function selectCiSetup(taskIds: readonly string[]): {
  readonly website: boolean;
  readonly dotnet: boolean;
  readonly browser: boolean;
  readonly python: boolean;
  readonly starter: boolean;
} {
  const starter = taskIds.some((id) => {
    const [project, target] = id.split(':');
    return (
      project === 'dotnet-starter' &&
      [
        'build',
        'test',
        'smoke',
        'lint-candidate',
        'prepare-candidate',
      ].includes(target)
    );
  });
  return {
    starter,
    website: taskIds.some((id) => {
      const [project, target] = id.split(':');
      return project === 'www' && target === 'build';
    }),
    python: taskIds.some((id) => {
      const [project, target] = id.split(':');
      return (
        (project === 'pydantic-ai' &&
          ['build', 'test', 'lint'].includes(target)) ||
        (project === 'pydantic-ai-recipe-conformance' &&
          [
            'install',
            'build',
            'test',
            'lint',
            'consumer-test',
            'example-e2e',
            'compatibility-baseline',
          ].includes(target)) ||
        (project === 'pydantic-ai-conformance' &&
          [
            'install',
            'test',
            'consumer-test',
            'example-e2e',
            'compatibility-baseline',
          ].includes(target))
      );
    }),
    dotnet:
      starter || taskIds.some((id) => id.startsWith('dotnet-conformance:')),
    browser:
      starter ||
      taskIds.some((id) => {
        const target = id.split(':')[1];
        return (
          id.startsWith('atc-e2e:e2e') ||
          target === 'example-e2e' ||
          target === 'provider-e2e' ||
          target === 'provider-smoke' ||
          target === 'package-pr-acceptance' ||
          target === 'package-acceptance' ||
          target === 'workbench-check' ||
          target === 'workbench-e2e'
        );
      }),
  };
}

/** Split only independent work present in the complete affected graph. */
export function validationLanes(taskIds: readonly string[]): readonly string[] {
  return [
    'projects',
    ...(taskIds.some((id) => id.startsWith('atc-e2e:')) ? ['atc'] : []),
    ...(taskIds.some((id) => id.startsWith('www:')) ? ['website'] : []),
    ...(taskIds.some((id) => id.startsWith('dotnet-starter:'))
      ? ['starter']
      : []),
    ...(taskIds.some((id) => id.split(':')[1] === 'example-e2e')
      ? ['examples']
      : []),
    ...(taskIds.some(
      (id) =>
        id.split(':').slice(0, 2).join(':') ===
        'dotnet-conformance:test-runtime',
    )
      ? ['runtime']
      : []),
  ];
}
