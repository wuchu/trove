# Tasks

## 1. 会话快照与批量编排（desktop）

- [ ] 1.1 给 `CaptureSessionStore` 增加 `removeRecent(hashes)`（过滤 `recentItems` 后 `emit()`，
      不改 counters/events/savedHashes），并在 `CaptureRunner`/`CaptureManager` 增加 `forgetRecent`
      转发；在 `packages/desktop/test/session-store.test.ts` 覆盖"移除后快照不含该 hash 且其余内容不变"，
      验证：`pnpm exec vitest run packages/desktop/test/session-store.test.ts`。
- [ ] 1.2 新增 `packages/desktop/src/capture/trash-recent.ts` 纯编排函数（去重、并发 4、
      `success === true` 才算成功、成功项统一 `forget`），新建
      `packages/desktop/test/trash-recent.test.ts` 覆盖全成功、部分失败、全部失败、抛错、
      重复 hash 与并发上限，验证：`pnpm exec vitest run packages/desktop/test/trash-recent.test.ts`。
- [ ] 1.3 在 `ipc/contract.ts`、`preload.ts`、`ui/src/bridge/types.ts` 增加 `captureTrashRecent`
      通道与输入/结果类型，并在 `main.ts` 注册处理器（`isTrusted`、tabId 解析、hash 清洗与上限、
      后端不可用直接返回错误、成功后调用 `forgetRecent`）；在 `ipc-contract.test.ts` 增加通道与
      参数校验用例，验证：`pnpm exec vitest run packages/desktop/test/ipc-contract.test.ts`。

## 2. 面板选择与批量删除（ui）

- [ ] 2.1 新增 `packages/ui/src/capture/selection.ts` 的 `pruneRecentSelection`（按最新
      `recentItems` 剔除失效 hash），新建 `packages/ui/test/capture-selection.test.ts` 覆盖
      保留/剔除/空集合，验证：`pnpm exec vitest run packages/ui/test/capture-selection.test.ts`。
- [ ] 2.2 扩展 `CapturePanel` 的按标签状态（`recentSelected`）与最近保存区块：选择入口、
      缩略图勾选态、点击切换而非预览、全选当前/清空/退出、选中计数；快照到达时裁剪选择。
      新建 `packages/ui/test/capture-recent-batch.test.tsx`（jsdom，复用 `capture-preview.test.tsx`
      的 bridge mock 方式）覆盖进入/切换/退出选择与预览抑制，验证：
      `pnpm exec vitest run packages/ui/test/capture-recent-batch.test.tsx`。
- [ ] 2.3 实现批量移入回收站流程：确认弹窗展示数量、调用 `captureTrashRecent`、进行中禁用、
      全成功清空并退出、部分失败保留失败项并提示数量；在同一测试文件增加全成功与部分失败用例
      （mock IPC 返回），验证：`pnpm exec vitest run packages/ui/test/capture-recent-batch.test.tsx`。
- [ ] 2.4 补充中英文案（选择、全选、删除、确认、成功/部分失败、数量）与选择态样式
      （`shell.css`），验证：`pnpm i18n:check` 与 `pnpm build:ui`。

## 3. 集成验证

- [ ] 3.1 运行相关测试与静态检查：`pnpm exec vitest run packages/desktop/test/session-store.test.ts
      packages/desktop/test/trash-recent.test.ts packages/desktop/test/ipc-contract.test.ts
      packages/ui/test/capture-selection.test.ts packages/ui/test/capture-recent-batch.test.tsx`、
      `pnpm lint`、`pnpm --filter desktop build`。
- [ ] 3.2 在运行中的桌面应用验证（隔离的 `development` profile）：捕获若干图片 → 进入选择 →
      全选/单选 → 取消确认不删除 → 确认删除 → 网格消失且捕获计数不变 → 关闭/重开面板仍不出现 →
      媒体库回收站可见并可恢复；其中一条使用后端不可用或部分失败的场景验证失败项保留选中。

## Workflow follow-up

- 评审通过后归档变更，并确认 `capture-session` 主规格已包含"被删除条目离开快照"场景。
