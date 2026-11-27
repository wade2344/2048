# 本地开发与 PR 质量门禁

在仓库根目录使用 Node.js 22.12+ 和 package.json 锁定的 pnpm 10.32.1。首次或锁文件变更后运行 `pnpm install --frozen-lockfile`。各应用和共享包共用根 ESLint 配置；工作区依赖通过公开 exports 导入。

| 命令 | 使用时机及覆盖范围 |
| --- | --- |
| `pnpm lint` | 检查 JS、TS、Vue 模板和工作区包依赖环。 |
| `pnpm lint:fix` | 本地显式应用 ESLint 的可修复项，并检查依赖环；审阅产生的 diff。 |
| `pnpm typecheck` | 检查 Web、模拟器、共享包和浏览器测试的 TypeScript。 |
| `pnpm test` | 运行 Vitest 的单元与集成测试。 |
| `pnpm build` | 按工作区依赖顺序执行各包的构建命令。 |
| `pnpm check` | 依次运行 lint、类型检查、Vitest 和构建。 |
| `pnpm test:e2e` | 使用 Chromium 运行 e2e 下的浏览器回归。Playwright 自动启动 Vite，并使用本机 4173 端口。 |
| `pnpm simulate` | 使用共享引擎执行首关固定种子的 100 局模拟。 |

首次运行浏览器检查执行 `pnpm exec playwright install chromium`。Linux CI 使用 `--with-deps` 安装系统库。特殊本地环境可设置 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指向已安装且兼容的 Chromium。失败场景的 trace 保存在 test-results 内。

VS Code 工作区推荐 ESLint、Vue (Official) 和 Tailwind CSS IntelliSense 扩展。启用 ESLint 扩展后会显示诊断，手动保存 JS、TS、Vue 文件时请求 ESLint 自动修复。工作区关闭这些语言的保存时格式化。当前 Web 的组件使用 TS 渲染函数；将来正式引入 Vue 单文件组件时，需将组件类型校验接入 vue-tsc。

PR 与手动触发的 GitHub Actions 在 Ubuntu、Node 22 上使用 pnpm 缓存和冻结锁文件，依次执行 check、模拟和浏览器回归。工作流只有读取权限。远端运行结果以对应提交的 Actions 记录为准。若需要强制合并门禁，仓库管理员可在目标分支的 Ruleset 中要求 PR 和状态检查，并选择首次成功运行产生的 check 作业。

选型依据见 [ADR-013](../adr/013-eslint.md)。
