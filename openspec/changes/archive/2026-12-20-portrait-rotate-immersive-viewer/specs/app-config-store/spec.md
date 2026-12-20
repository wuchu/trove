# Spec Delta

## REMOVED Requirements

### Requirement: Portrait rotation host configuration
**Reason**: 竖屏旋转改为页面内手动沉浸观看，不再需要按域名持久化开关。
**Comments**: `portraitRotateByHost` 字段从配置模式与持久化中删除；历史配置文件中残留的该键 SHALL 被加载器忽略而不报错。
