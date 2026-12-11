# 开发交接记录

每个可验收步骤完成或中断时追加一条，注明日期、任务、当前步骤、做了什么、完成证据、剩余工作或优化，以及下一位开发者的第一步。历史记录以当时的提交或基线为准。开工前先核对当前分支和未提交改动。

## 2026-11-25 · M0-01 · 工程初始化

- 当前步骤：从已提交的 Phase 0 基线 d78554b 开始 Phase 1。工作分支为 phase1/workspace-ci。
- 做了什么：建立 Vue/Vite Web 和 Node/tsx 命令行应用，公共引擎和配置使用 workspace 包导出。仓库统一维护严格 TypeScript、ESLint、Vitest、pnpm Catalog 与锁文件。
- 已完成：pnpm check 通过，涵盖 lint、类型检查、1 项独立棋盘行测试和四包构建检查。Web 生成 dist，其他三个包走源码消费和类型检查。pnpm simulate 返回 4×4 空矩阵。人为添加循环依赖、跨包深层导入均被检查拒绝。两项临时修改均已撤回。
- 环境与边界：本机 pnpm 10.32.1，锁定版本详见 pnpm-workspace.yaml 和 pnpm-lock.yaml。D15 的设备、性能和部署部分仍开放。小游戏规则及平衡参数继续按设计文档推进。
- 剩余优化：命令行入口目前只检查共享引擎是否可用，真正的批量模拟在 M7。后续在 CI 核实 Node 22 上的结果，记录实际版本。

## 2026-11-25 · M0-04 · 基础 CI 与协作约定

- 做了什么：加入 GitHub Actions 的 Engineering checks，在 PR 或手动触发时按锁文件安装并运行 pnpm check 和命令行冒烟检查。README 提供本地入口，AGENTS.md 将逐步写交接记录列入交付要求。
- 已完成：本地验证工作流中的命令。远端 Actions 运行、main 的 required checks 与失败 PR 阻止合并仍待验证。
- 下一位开发者：在本工作分支运行 pnpm install --frozen-lockfile 和 pnpm check。审阅后通过 Draft PR 首次运行 CI，在 GitHub 验证 Engineering checks 的 check 作业与分支保护。将 PR、运行结果、保护验证及待办追加到此处。随后按 M1-01/M1-02 查看随机数与数值安全边界的待决议。

## 2026-11-26 · M9 小程序版排期

当前处于 Phase 1。已将小程序版加入路线图与 Backlog，列明三步交付、依赖、双端一致性和真机验收。完成范围为排期，平台选型与工期等待样机验证。当前开发者继续 M0-04 远端验收。随后保持引擎独立于浏览器，M5 后由接手者确认目标平台，安排 M9-01 真机样机。

## 2026-11-26 · Phase 1 提交核对

已核对工程基线提交 77cc730。核对时本地 phase1/workspace-ci 与远端跟踪分支指向同一提交，工作区干净。GitHub 按该分支查询未返回 PR。下一步为该分支向 main 开 Draft PR，记录 Engineering checks 的运行链接和结果，再核实 main 是否要求该检查通过才能合并。M0-04 远端验收仍待完成。

## 2026-12-11 · M0-04 · 本地证据核对与远端验收待办

- 当前步骤：在 `/Users/asdf/orca/workspaces/2048/m0-04-evidence` 独立 worktree 审计。执行 `pwd`、`git status -sb`、`git branch --show-current`、`git rev-parse HEAD`、`git show-ref`。开工时工作区干净，当前分支 `axing/m0-04-evidence`、本地 `axing/2048` 和本地远端跟踪引用 `origin/main` 均指向 `e5d4d40453f442a22bcf1b8740ffbd69e16ec1b0`。
- 做了什么：阅读 AGENTS、历史交接、[M0-04 任务卡](issues/M0-04.md)、[CI 规格](CI-CD.md)和本地 workflow。用 `git log --all` 搜索提交及文档变更，用 `git show` 和 `git diff HEAD^1 HEAD` 核对合并提交和证据出处。仅追加本记录，工作区改动未提交。任务卡无直接 D 项，本次核对未改变规则、存档、回放或版本。
- 核对 1 · PR #2 合并提交（本地已核实）：`e5d4d40453f442a22bcf1b8740ffbd69e16ec1b0`，提交标题 `Merge pull request #2 from wade2344/phase1/workspace-ci`，正文「添加 Phase 1 提交核对记录，确认工程基线提交与工作区状态」。第一父提交 `9ccd4f1cf5850b4e6e96ac2b37c110b4f0a8595f`（PR #1 合并），第二父提交 `6092e2b8da4dc42e2a7cf35b0ba82e224f2ef94c`（Phase 1 提交核对记录）。相对第一父提交，仅向 `docs/development/HANDOFF.md` 追加 4 行，结果树与第二父提交一致。workflow 已由 `77cc7309145673eccdad04b3be9df7a95922cd35` 引入。
- 核对 2 · Engineering checks 运行（未完成 / 待远端核实，需主人先运行 `gh auth login`）：[本地 workflow](../../.github/workflows/checks.yml) 名为 `Engineering checks`，job ID 为 `check`，YAML 未设置单独的 job 显示名。事件为 `pull_request`、`workflow_dispatch`，在 `ubuntu-latest` 上使用 Node 22，依次运行 `pnpm install --frozen-lockfile`、`pnpm check`（lint、typecheck、test、build）和 `pnpm simulate`。本地历史 `2e6eeb97e6adc669c843b9c1055db6a2c8baefc8` 的交接文本仅记载 PR #3 的 run `45802211010` 成功。PR #2 未找到对应本地运行链接或结论，PR #3 的记载和本地合并对象均无法证实 PR #2 的 Actions 运行情况。
- 核对 3 · `main` 必需检查（未完成 / 待远端核实，需主人先运行 `gh auth login`）：CI 规格要求适用必需检查失败时阻止合并，历史交接把实际保护列为待办。本地 workflow 可确认 job 定义。实际分支保护、ruleset、必需检查名称及来源应用仍待查询。
- 核对 4 · 故意失败时 PR 被阻止（未完成 / 待远端核实，需主人先运行 `gh auth login`）：本地文档和 Git 历史未发现同一 PR 的故意失败提交、必需检查失败记录及合并拦截状态。
- 核对 5 · 修复后必需检查成功（未完成 / 待远端核实，需主人先运行 `gh auth login`）：本地文档和 Git 历史未发现与故意失败对应的修复提交及远端 required checks 成功记录。
- 本地执行：修改前运行 `pnpm check`，退出码 `0`。Node `v26.5.0`、pnpm `10.32.1`，依赖已安装。ESLint、工作区依赖检查、`tsc --noEmit` 通过，Vitest 显示 `Test Files 1 passed (1)`、`Tests 1 passed (1)`，game-config、game-engine、simulator、web 四个包构建通过，Vite 生成 `dist/index.html` 和 JS 产物。
- 更新后验证：复跑 `pnpm check`，退出码 `0`，lint、类型检查、1 个测试文件中的 1 项测试和四包构建均通过。`git status`、`git diff` 显示工作区仅有本文件的未暂存追加，`git diff --check` 通过。本机 `gh` 处于登出状态，远端事项仍待主人登录后核实。
- 下一位开发者的第一步：由主人运行 `gh auth login`，确认实际目标仓库 `<owner>/<repo>`。然后用 `gh api repos/<owner>/<repo>/branches/main/protection` 和 `gh api repos/<owner>/<repo>/rules/branches/main` 查询经典保护及生效规则。用 `gh pr view 2 -R <owner>/<repo> --json url,mergedAt,mergeCommit,headRefOid,statusCheckRollup`、`gh pr checks 2 -R <owner>/<repo>` 和对应的 `gh run view <run-id> -R <owner>/<repo>` 核对 PR #2 与 Actions 历史。权限不足或历史记录不可用时保留未完成状态；如果缺少失败拦截或恢复通过的历史证据，再提交下列提案供主人明确授权。

### 待授权的 Draft PR 验证提案

1. 目的：以同一个指向 `main` 的 PR 记录 Engineering checks 的必需检查从成功到故意失败、拦截合并、修复后再次成功。远端核实已存在适用的必需检查且历史证据仍不足时，再申请独立验证分支、Draft PR、临时转为 Ready 和最终关单的授权。缺少保护或核查权限时先记录待办。
2. 最小改动：在独立验证分支加入一个未被运行入口引用的 `apps/simulator/src/m0-04-check-probe.ts`，内容为 `export const m004RequiredCheckProbe: number = 0`。开 Draft PR 后先记录绿色基线。随后单独提交一行替换，将 `0` 改为 `'M0-04'`。根 `tsconfig.json` 覆盖 `apps/**/*.ts`，预期 `pnpm typecheck` 报 TS2322。验证分支只涉及该临时文件。
3. 归因：按授权临时转为 Ready，在绿色基线、失败和修复三次观测中均确认 `isDraft: false`，且无自动合并请求。用 `gh pr checks <PR> -R <owner>/<repo> --required --json name,workflow,state,bucket,event,link` 和 `gh pr view <PR> -R <owner>/<repo> --json url,baseRefName,baseRefOid,headRefOid,isDraft,autoMergeRequest,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup` 记录状态。用 `gh api repos/<owner>/<repo>/commits/<sha>/check-runs` 将对应提交的 check 名称和来源应用与 `main` 生效规则对照，用 `gh run view <run-id> -R <owner>/<repo> --json url,headSha,event,status,conclusion,jobs` 和 `--log-failed` 核对失败步骤。比较基线、审阅条件一致且无合并冲突的三次观测。Draft 本身也会阻止合并，`BLOCKED` 也可能受其他规则影响。若只读结果无法确认必需检查导致拦截，保留该项未完成。
4. 恢复与留证：撤回单独的失败提交，让探针回到数值 `0`。在 Ready 状态用同一组查询确认新 head 的同一 required check 成功，并记录合并状态。将 PR 链接、基线/失败/修复 SHA、运行和 job 链接及 ID、UTC 时间、失败日志关键行、规则 ID 或生效保护配置，以及失败与恢复时的 `isDraft`、检查及合并状态追加到交接。取证后按授权将 PR 转回 Draft 并关闭，验证分支不进入 `main`。

## 2026-12-11 · M0-04 · 远端核对与故意失败准备

- 当前步骤：确认本机 `gh auth status --active --hostname github.com` 已登录。`gh repo view aaaxingiiiiiii/2048` 确认目标仓库为 `wade2344/2048`，`main` 仍为 `e5d4d40453f442a22bcf1b8740ffbd69e16ec1b0`。通过 `gh api` 检查指向 `main` 的现有 PR 和验证分支，未找到重复项。根据转达的授权启动一个专用 Draft PR，保留 Draft 待人工验收。
- PR #2：`gh pr view 2` 核实 head `6092e2b8da4dc42e2a7cf35b0ba82e224f2ef94c`、合并 SHA `e5d4d40453f442a22bcf1b8740ffbd69e16ec1b0`、合并时间 `2026-11-26T08:54:29Z`。`gh pr checks 2` 和 `gh run view 45787073957` 核实 `pull_request` 触发的 `Engineering checks` / `check` 成功，锁定安装、`pnpm check` 和 `pnpm simulate` 三步均通过。[PR #2](https://github.com/wade2344/2048/pull/2) · [运行及作业](https://github.com/wade2344/2048/actions/runs/45787073957/job/139796440261)
- 生效规则：`gh api repos/wade2344/2048/rules/branches/main` 返回规则集 `29284359` 和 `required_status_checks`，必需 context 为 `check`，来源 integration ID 为 `15368`（GitHub Actions）。规则集详情显示 `active`，匹配 `refs/heads/main`，无 bypass actor。经典保护端点返回 HTTP 404，`main` 的必需检查由规则集提供。当前配置的查询结果用于本次实验。[规则集](https://github.com/wade2344/2048/rules/29284359)
- 做了什么：按验证指令选用一个独立 Vitest 文件 `packages/game-engine/src/m0-04-required-check-probe.test.ts`，将故意失败限定为 `expect(false).toBe(true)`。本地 `pnpm check` 退出 `1`，lint 和类型检查通过，Vitest 结果为现有测试通过、临时测试因 `AssertionError: expected false to be true` 失败。命令在测试阶段停止。
- 下一步：将临时测试以独立提交推出，取得同一 Draft PR 的必需检查失败记录后撤回。记录规则集、check 来源、提交和运行链接，Draft 状态仅作为快照字段。

## 2026-12-11 · M0-04 · 必需检查失败与撤回

- 当前步骤：在 `axing/m0-04-evidence` 的故意失败提交 `0fedd78e793f4adba45207fe0625e4fc65db1d31` 创建面向 `main` 的专用 Draft PR。[PR #4](https://github.com/wade2344/2048/pull/4)
- 失败证据：`gh pr checks 4 --required --json name,workflow,state,bucket,event,link,startedAt,completedAt` 返回 `check`、`Engineering checks`、`FAILURE`、`fail`、`pull_request`，完成时间 `2026-12-11T13:52:45Z`。对应提交的 `check-runs` 显示来源 `github-actions`、App ID `15368`，与规则集 `29284359` 匹配。运行日志定位到临时测试第 4 行，`pnpm check` 因 `AssertionError: expected false to be true` 退出 `1`。[运行 48796375851](https://github.com/wade2344/2048/actions/runs/48796375851) · [作业 150022503087](https://github.com/wade2344/2048/actions/runs/48796375851/job/150022503087)
- 状态证据：`gh pr view 4` 在失败 head 报 `mergeStateStatus=BLOCKED`、`mergeable=MERGEABLE`、`isDraft=true`、`autoMergeRequest=null`，基线仍为 `e5d4d40453f442a22bcf1b8740ffbd69e16ec1b0`。`MERGEABLE` 表示内容可合并，必需检查失败的证据来自 `--required` 查询及生效规则。保留 Draft 状态，等待撤回后的状态作对照。
- 恢复：执行 `git revert --no-edit 0fedd78e793f4adba45207fe0625e4fc65db1d31`，撤回提交为 `ba0711221feccaefe4bb95f142f409576a49892f`。`git diff --name-status e5d4d40 HEAD` 仅列出本交接文件。下一步运行本地检查，推送撤回提交后查询同一 PR 的必需检查。

## 2026-12-11 · M0-04 · 修复通过与合并门禁对照

- 本地恢复：撤回临时测试后运行 `pnpm check`，退出 `0`。lint、类型检查、1 项测试和四包构建通过。将撤回提交 `ba0711221feccaefe4bb95f142f409576a49892f` 推送到同一个 PR。
- 远端恢复：`gh pr checks 4 --required` 返回 `check`、`Engineering checks`、`SUCCESS`、`pass`、`pull_request`，完成于 `2026-12-11T13:54:37Z`。提交的 `check-runs` 仍显示 App ID `15368`（GitHub Actions）。`gh run watch 48796659364 --exit-status` 退出 `0`，锁定安装、`pnpm check` 和 `pnpm simulate` 均通过。[运行 48796659364](https://github.com/wade2344/2048/actions/runs/48796659364) · [作业 150023483722](https://github.com/wade2344/2048/actions/runs/48796659364/job/150023483722)
- 合并门禁对照：失败时 `--required` 为 `FAILURE`、`mergeStateStatus=BLOCKED`。撤回后 `--required` 为 `SUCCESS`、`mergeStateStatus=CLEAN`。两次 `gh pr view 4` 均显示相同的 `main` 基线、`isDraft=true`、`mergeable=MERGEABLE`、无审阅决定和无自动合并请求。唯一生效的 `main` 规则要求该来源的 `check`。同一 Draft 状态下的 `BLOCKED` 到 `CLEAN` 变化验证了失败检查的拦截。PR 仍为 Draft，留给人工审阅。
- 下一位开发者的第一步：复核 PR #4 的失败与恢复记录和最终文档提交的 `check`。以 `git diff e5d4d40 HEAD` 确认净差异仅为 `docs/development/HANDOFF.md`。[PR #4 与差异](https://github.com/wade2344/2048/pull/4/files)
