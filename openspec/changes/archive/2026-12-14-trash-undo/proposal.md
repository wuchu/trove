# Proposal

## Why

媒体库把单项/批量「删除」实现成移入回收站——本身就是可恢复操作，却每次都要先弹
`Modal.confirm` 二次确认。用户已经明确点击删除（网格上的垃圾桶图标、或选择模式下的
「移入回收站」按钮），再问一遍只是摩擦；而且真删错了，回收站本来就是找回路径。运行中的
应用里，这个确认框是删除路径上最碍手的一步。

## What Changes

- **单项移入回收站不再二次确认**：网格悬停删除与详情删除直接执行 `trashFile`；成功/失败
  仍走结果提示。
- **批量移入回收站不再二次确认**：选择模式下「移入回收站」直接执行现有有界并发（4）；
  已选数量在按钮上已可见，不再弹「确定将 N 项移入回收站吗？」。
- **撤销替代确认**：移入回收站成功后，用 antd `notification`（v6 的 `message` 不支持
  action）弹出带「撤销」按钮的提示（约 5 秒）；点击对本次成功的 hash 逐个 `restoreFile`，
  列表随 `file:restored` 事件刷新。撤销失败逐项统计并提示。
- **不可逆操作保持确认**：永久删除、批量永久删除、清空回收站继续使用 `Modal.confirm`；
  还原全部（可逆）维持现状，不在本次范围。
- **文案收敛**：新增「已移入回收站 N 项 / 撤销 / 撤销失败 N 项」中英文案；退役
  `library.trashTitle`、`library.trashContent`、`library.trashOk`。
- **选择态传播修复（阻塞项）**：`VirtuosoMasonry` 只在挂载时发布 `ItemContent`，切换
  `selectionMode`/`selected` 不会传到格子（点击仍打开详情，勾选圈不刷新）。`ItemContent`
  改为稳定组件，动态状态经 `context` prop 传播，否则批量移入回收站与勾选反馈都不可用。
- 明确不在本次范围：捕获面板的同类批量删除（在未实施的 `capture-recent-batch-delete`
  变更内同步调整），跨启动的撤销历史，回收站视图的交互改动。

## Capabilities

### New Capabilities

<!-- 无：本次只修改既有 trash-management 的要求。 -->

### Modified Capabilities

- `trash-management`: 媒体库把单项/批量条目移入回收站 SHALL 直接执行、不再要求阻塞式
  确认，并在短时间内提供撤销；永久删除与清空回收站的确认保持不变。

## Impact

**受影响代码**

- `packages/ui/src/console/media/MediaLibrary.tsx` — `requestDelete`、`handleBulkTrash`
  去掉 `Modal.confirm`；成功后的撤销通知；`handleDelete` 返回结果供通知使用
- `packages/ui/src/console/media/components/VirtualMasonryGrid.tsx` — 选择态并入网格
  remount key，修复切换选择模式后格子不更新的问题
- `packages/i18n/src/locales/{zh,en}.ts` — 新增撤销相关文案，退役 `library.trash*`
- `packages/ui/test/` — 媒体库删除流程的通知/撤销用例（jsdom，mock `sendMessage`）
- 复用：`restoreFile`（app 侧 `handlers.ts`，含 `file:restored` 事件）、`mapLimit`

**依赖**：无。与 `capture-recent-batch-delete` 的规格面不重叠（那条在
`desktop-capture-preview` 内调整）。
