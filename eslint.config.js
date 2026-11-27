import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import vue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['**/dist/**', '**/coverage/**', '.pnpm-store/**', 'test-results/**', 'playwright-report/**']),
  js.configs.recommended,
  { files: ['**/*.{ts,vue}'], extends: [tseslint.configs.recommended] },
  ...vue.configs['flat/recommended'],
  { files: ['**/*.vue'], languageOptions: { parserOptions: { parser: tseslint.parser } } },
  {
    files: ['**/*.{js,mjs,cjs,ts,vue}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['@infinite/*/*', '**/packages/*/**', '**/apps/*/**', '**/game-engine/src/**', '**/game-config/src/**', '**/simulator/src/**', '**/web/src/**'],
          message: 'Use the workspace package public export.',
        }],
      }],
    },
  },
])
