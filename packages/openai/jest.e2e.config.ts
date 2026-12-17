module.exports = {
  displayName: 'openai',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/openai',
  testMatch: ['<rootDir>/**/*integration.spec.ts'],
};
