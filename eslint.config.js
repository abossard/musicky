import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['dist', 'node_modules', '.work', 'analysis', 'app/words/compiled'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ['app/{core,server}/**/*.ts'], rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/web/**'], message: 'Only the browser part uses app/web.' }] }] } },
  { files: ['app/web/**/*.{ts,tsx}'], plugins: { 'react-hooks': hooks }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' } },
  {
    files: ['app/web/**/*.tsx'],
    rules: {
      'no-restricted-syntax': ['error', ...[
        'JSXText[value=/[A-Za-z]{2}/]',
        'JSXAttribute[name.name=/^(title|placeholder|alt|aria-label|aria-description)$/] Literal[value=/[A-Za-z]{2}/]',
        'JSXElement > JSXExpressionContainer > :matches(Literal, TemplateLiteral)',
        'JSXElement > JSXExpressionContainer > :matches(ConditionalExpression, LogicalExpression) > :matches(Literal, TemplateLiteral)',
      ].map((selector) => ({ selector, message: 'A text for the person is in app/words. See docs/words.md.' }))],
    },
  },
);
