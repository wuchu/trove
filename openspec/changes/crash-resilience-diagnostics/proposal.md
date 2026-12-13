# Proposal

## Why

VEST-9（阻断级）：三个进程层（Electron main、backend `utilityProcess`、standalone vfs/app）都没有注册 `uncaughtException` / `unhandledRejection` 兜底。Node 15+ 默认 `--unhandled-rejections=throw`，主进程里任何一个未处理的 Promise 拒绝都会直接终止应用；崩溃时不落任何日志、UI 无任何提示，诊断面板只有「VFS WebSocket 已连接 / 重连」一项，用户无法提交可用的 bug 报告。对承载用户媒体库的本地优先桌面应用，这是最高的单点风险。

## What Changes

- 主进程注册 `uncaughtException` / `unhandledRejection` 兜底：写结构化崩溃日志，弹可复制错误信息的对话框，运行时异常尽量保持进程存活（先保存会话），连续快速崩溃则受控退出。
- backend（`packages/app` utilityProcess）与 standalone 入口（`packages/app`、`packages/vfs` 的 `index.ts`）同样注册兜底：崩溃前落日志并退出，由主进程 `BackendManager` 既有重启机制接管；后端崩溃/重启中在 shell UI 给出可见提示（现状仅设置页文本状态）。
- 新增崩溃日志落盘：`<userData>/logs/` 下 JSONL 结构化日志（时间、进程、profile、版本、堆栈），经既有 `redact` 脱敏，带大小轮转；主窗口 chrome view 的 `render-process-gone` / `unresponsive` 自愈（reload）。
- 诊断面板补齐：应用版本、Electron/Node/Chromium 版本、profile、workspace 路径、后端状态与重启次数、最近 N 条崩溃/错误日志、「复制诊断信息」（脱敏）、「打开日志目录」。
- 为空 catch 加 ESLint 约束：`no-empty` 禁止注释之外放行、要求静默捕获显式注释或日志，重点覆盖 IPC handler / 后端 RPC 路径。（探索结论修正：仓库当前 0 处完全空的 `catch {}`，66 处为带注释的静默捕获，issue 文本的 158 处已过时。）

## Capabilities

### New Capabilities

- `crash-resilience`: 进程级异常兜底（main / backend / standalone 入口）、结构化崩溃日志落盘与轮转、崩溃对话框与 shell 级后端崩溃提示、渲染视图崩溃自愈。

### Modified Capabilities

- `desktop-app-runtime`: 「Diagnostics」需求扩展为完整的诊断面板（版本/环境/profile/最近错误/复制诊断信息/打开日志目录）；「Embedded backend lifecycle」的 backend 崩溃场景补充 shell 可见提示与重启上限后的用户告知细节。

## Impact

- `packages/desktop/src/main.ts`（进程兜底、BackendManager 接线、诊断 IPC）、新增 `packages/desktop/src/diagnostics/`（崩溃日志、诊断聚合）、`packages/desktop/src/preload.ts` + `packages/ui/src/bridge`（诊断 API）、`packages/ui/src/sections/settings/SettingsPage.tsx`（诊断面板）、`packages/ui/src/shell/Shell.tsx`（后端崩溃提示）、`packages/app/src/index.ts` 与 `packages/vfs/src/index.ts`（兜底注册）、`eslint.config.*`（catch 策略）、i18n 词条（`packages/i18n`，走 `pnpm i18n:check`）。
- 无数据结构迁移；日志目录为新增路径，受 profile 隔离约束（development/test 数据安全第一）。
