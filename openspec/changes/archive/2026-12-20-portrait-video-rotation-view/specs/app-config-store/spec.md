# Spec Delta

## ADDED Requirements

### Requirement: Portrait rotation host configuration
app 配置 SHALL 持久化 `portraitRotateByHost` 字段（host 后缀 → enabled 布尔），默认空对象即全部关闭。缺失或非法（非对象、非法 host 键、非布尔值）的条目 SHALL 在加载时被忽略并安全退化为空，并在下次持久化时清理。桌面端 SHALL 通过既有配置 RPC 读取该字段。

#### Scenario: Default is empty
- **WHEN** 配置文件不包含 `portraitRotateByHost`
- **THEN** 加载后配置为 `{}`，所有域名旋转观看保持关闭

#### Scenario: Invalid entries dropped
- **WHEN** 持久化数据中 `portraitRotateByHost` 含非法条目（如值为字符串或键为空白）
- **THEN** 加载时该条目被丢弃并记录，其余合法条目正常生效

#### Scenario: Round-trip through settings
- **WHEN** 桌面设置将 `douyin.com` 的旋转写为开启后重启应用
- **THEN** 配置重载后该条目仍为开启
