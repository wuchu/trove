# Proposal

## Why

VEST-148 是一次一次性门禁链路验证（throwaway probe），不是真实功能变更。需要一个极小的 OpenSpec change 来走通 trove-spec 的 G1（needs_input）与后续交棒链路，验证每次用户评论只触发一次 run。

## What Changes

- 在 `ARCHITECTURE.md` 末尾追加一行探针标记：`Gate probe: 2026-12-12`。
- 不改动任何源码、规格行为或数据。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

无。本 change 为纯文档追加，已在 `.openspec.yaml` 声明 `skip_specs: true`，不产生任何 spec delta。

## Impact

- 仅触及仓库根 `ARCHITECTURE.md`（末尾一行）。
- 无代码、API、依赖或 CI 影响；探针完成后由 trove-archive 归档，不进入正式队列。
