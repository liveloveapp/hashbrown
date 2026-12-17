module.exports = {
  displayName: 'core-e2e',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[cm]?tsx?$': [
      'ts-jest',
      { tsconfig: '<rootDir>/tsconfig.e2e.json' },
    ],
  },
  // The Nx preset also transforms JS. Exercise the compiled package as shipped.
  transformIgnorePatterns: [
    'node_modules',
    '[/\\\\]dist[/\\\\]packages[/\\\\]',
  ],
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/core-e2e',
  testMatch: ['<rootDir>/**/*.e2e.spec.ts'],
};
