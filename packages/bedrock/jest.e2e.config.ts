module.exports = {
  displayName: 'bedrock',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/bedrock',
  testMatch: ['<rootDir>/**/*integration.spec.ts'],
};
