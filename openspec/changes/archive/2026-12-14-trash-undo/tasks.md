# Tasks

## 1. 媒体库删除流程（ui）

- [x] 1.1 新增撤销通知辅助（放在 `MediaLibrary.tsx` 内或同目录小模块）：`notifyTrashed(hashes)`
      发 `notification`（`actions` 为「撤销」按钮，duration 5s），点击后
      `mapLimit(hashes, 4, restoreFile)` 并以 `rpcSucceeded` 统计失败；成功/失败/部分失败
      分别用 `message` 报告。为纯部分抽出可测函数，新建
      `packages/ui/test/media-trash-undo.test.ts` 覆盖全成功、部分失败与去重，验证：
      `pnpm exec vitest run packages/ui/test/media-trash-undo.test.ts`。
- [x] 1.2 改造单项删除：`requestDelete` 直接调用 `handleDelete`，删除 `Modal.confirm`；
      `handleDelete` 成功后发撤销通知（替换原无反馈路径），失败保持
      `library.trashFailed`；不新增成功 `message`。验证：`pnpm --filter ui dev` 中删除单项
      不再弹框、通知带「撤销」。
- [x] 1.3 改造批量删除：`handleBulkTrash` 去掉 `Modal.confirm`，保留 `mapLimit(4)` 与逐项
      结果统计；有成功项时只发撤销通知（含失败数量的 warning 合并进通知描述），全失败时
      发 `message.error`。验证：运行中应用批量移动 2+ 项后点击「撤销」，条目回到网格且
      回收站计数回落。
- [x] 1.4 修复选择态不生效：`VirtuosoMasonry` 只在挂载时发布 `ItemContent`，切换
      `selectionMode`/`selected` 不会传到格子。把 `ItemContent` 改为稳定组件，动态状态经
      `context` prop 传播；在运行中应用验证：点击缩略图后左上角勾选圈变蓝打勾、再点取消，
      工具栏同步显示「已选 N 项」。

## 2. 文案与样式

- [x] 2.1 `packages/i18n/src/locales/{zh,en}.ts` 新增 `library.trashedNotice`、`common.undo`、
      `library.undoRestored`、`library.undoFailed`；退役 `library.trashTitle`、
      `library.trashContent`、`library.trashOk`（确认无引用后删除）。验证：`pnpm i18n:check`
      通过且 `grep` 无残留引用。

## 3. 集成验证

- [x] 3.1 运行静态检查与相关测试：`pnpm lint`、`pnpm build:ui`、
      `pnpm exec vitest run packages/ui/test/media-trash-undo.test.ts packages/ui/test/antd-locale.test.ts`。
- [x] 3.2 隔离的 `development` profile 手工验证：单项删除无弹框 + 撤销生效；批量删除无弹框 +
      部分失败保留失败项；永久删除/清空回收站仍有确认；撤销后 `file:restored` 驱动列表刷新。
      （2026-12-14 CDP 验证：单项/批量均无 Modal，通知含「撤销」，撤销后回收站计数回到原值。）

## Workflow follow-up

- 评审通过后归档，并确认 `trash-management` 主规格包含「无阻塞确认」与「短期撤销」两条要求。
