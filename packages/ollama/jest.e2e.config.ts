module.exports = {
  displayName: 'ollama',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/ollama',
  testMatch: ['<rootDir>/**/*integration.spec.ts'],
};
