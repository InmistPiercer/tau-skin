# Tau HUD 数据口径

对本机 Pulse v0.9.16 只读查看实现，Tau 使用自己的解析器与渲染器。

| 字段 | Pulse 做法 | Tau 的来源与降级 |
| --- | --- | --- |
| CTX | 优先使用宿主上下文元数据中的占用与容量，将供应商规格单列。 | 本地 transcript 最近模型输入与缓存读取相加。已有行里缓存读取可以超过输入，说明原始 input 为非缓存部分。按官方 App 文档中 Neon 512K 上限提供估算。其余模型保留 CTX 和 token 数。 |
| LOCAL、缓存、点阵 | 增量采样，以本地日期索引，委派用量另外去重。 | 按会话和步骤去重，仅汇总完成的模型调用。总消耗为输入含缓存加输出，缓存率为缓存 ÷ 输入含缓存。Top 3 标题取自可用的官方本地 ConversationService。日志跨会话缺少稳定请求 ID 时，以各会话的本机报告为准。 |
| t/s | 使用模型流式时长、首字延迟和异常样本筛选。 | 有明确起止时使用模型调用时长。实测 transcript 仅有事件时间，回退到连续模型事件间隔。结果带 ≈，过滤不足一秒、间隔超过两分钟和异常高值。空闲超过五分钟无新样本后清空。 |
| 5H / WK | 读取宿主额度桶，使用历史斜率推测消耗。 | 仅尝试官方 agy -p /usage --output-format json，识别明确的剩余百分比。每 60 秒与检测到回合结束时刷新。本机没有 agy 时使用 LOCAL。官方文档面向交互面板，JSON 形状待实机验证。 |
| LIVE / ACTION / STALL | 使用宿主运行态、轨迹和界面交互状态。 | 优先使用进程环境给出的官方 ConversationService 运行态，待审批依靠明确的日志状态，8 分钟无新事件的活动会话标为疑似卡住。 |
| 注入与让位 | 使用 CDP 通信，在工具行内维护所属关系和密度。 | 使用实测工具行、Shadow DOM 和容器查询。Pulse 节点存在时让位，SYS 显示说明。页面不可见时暂停推送。 |

官方参考：[模型](https://antigravity.google/docs/models) · [额度](https://antigravity.google/docs/cli/commands/usage/) · [Swarm](https://antigravity.google/docs/swarm.md)
