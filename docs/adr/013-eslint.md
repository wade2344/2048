# ADR-013 · 工作区 ESLint 规则

2026-11-27，Phase 1.1 实施，待独立审核。

工作区已有 ESLint 9、typescript-eslint 8、TypeScript 严格模式和包边界检查。Web 使用 Vue 3 的 TypeScript 渲染函数；仓库没有 Prettier 配置或格式化脚本。各包保留根目录的一套 Flat Config。

评估过以下方案。

| 方案 | 对本仓库的影响 |
| --- | --- |
| @antfu/eslint-config | 集成 Vue、TS、格式化和多类文件，适合统一采用其风格的团队。默认风格会扩大既有文件的改动范围，关闭风格后仍需迁移已有配置。 |
| 保留原 TS 推荐规则 | 改动小，但缺少 Vue 模板校验和 JS 官方推荐规则。 |
| 组合官方推荐规则 | 采用 @eslint/js 的 recommended、typescript-eslint 的 recommended 与 eslint-plugin-vue 的 flat/recommended。沿用现有 ESLint 主版本、配置位置和包公开导出约束。 |

选择组合官方规则。Vue 文件由 vue-eslint-parser 处理模板并委托 TypeScript 解析脚本。输出目录集中忽略。团队需要自行维护这些插件的兼容版本；升级时用实际 Vue、TS、JS 示例及全仓 lint 验证。若未来团队决定同时统一格式、排序和多种文件类型，再评估 Antfu 的迁移成本。

资料见 [Antfu 配置及默认风格](https://github.com/antfu/eslint-config) 和 [Vue ESLint 配置指南](https://eslint.vuejs.org/user-guide/)。
