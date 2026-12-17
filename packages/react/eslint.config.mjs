import nx from '@nx/eslint-plugin';
import react from '@ysknsid25/eslint-plugin-react';
import jsxA11y from '@htmlacademy/eslint-plugin-jsx-a11y';
import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  ...nx.configs['flat/react'],
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    // Nx's ESLint 10 flat preset only installs the Hooks rules. Keep its JSX
    // and accessibility checks using the plugins that support this ESLint major.
    plugins: { react, 'jsx-a11y': jsxA11y },
    settings: nx.configs['react-jsx'].settings,
    rules: nx.configs['react-jsx'].rules,
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // TypeScript overload signatures share one implementation.
      'no-redeclare': 'off',
      '@typescript-eslint/no-redeclare': 'error',
    },
  },
];
