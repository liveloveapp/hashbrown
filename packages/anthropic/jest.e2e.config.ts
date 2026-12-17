module.exports = {
  displayName: 'anthropic',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/anthropic',
  testMatch: ['<rootDir>/**/*integration.spec.ts'],
};
