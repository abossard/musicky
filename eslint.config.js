import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['dist', 'node_modules', '.work', 'analysis'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ['app/{core,server}/**/*.ts'], rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/web/**'], message: 'Only the browser part uses app/web.' }] }] } },
  { files: ['app/web/**/*.{ts,tsx}'], plugins: { 'react-hooks': hooks }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' } },
);
