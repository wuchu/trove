# Design

## Context

一次性门禁探针（见 proposal.md - Why）。仓库根已有 `ARCHITECTURE.md`，本次只在文件末尾追加一行标记，不触碰任何包代码或规格。

## Goals / Non-Goals

**Goals:**
- 以最小改动走通 G1 → 用户回复 → 交棒 trove-impl 的门禁链路。

**Non-Goals:**
- 不修改 `ARCHITECTURE.md` 既有内容。
- 不引入任何行为、规格或数据变更。

## Decisions

- 追加纯文本行而非新增章节：改动面最小，回滚只需删除一行（对比：新增 section 会污染文档结构）。
- `skip_specs: true` 而非造空 delta：本 change 无行为变更，符合规格指令对纯文档类的要求。

## Risks / Trade-offs

- [探针行遗留在 main] → 由 trove-archive 归档阶段按探针流程处理，用户可决定是否保留。

## Migration Plan

追加一行即可；回滚为删除该行，无其他步骤。
