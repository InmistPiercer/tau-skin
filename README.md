# tau-skin

> **MK.III.6（2026-11-27）**：Graphic Realism 工业美学全套重构——统一战术外骨骼输入框钢灰底盘、首页按项目文件夹实时计数的模块化巨幅数字与 Bayer 抖动场、侧栏档案标签标与实时分段刻度条、37 枚 1:1 工业重型图标、SUPPLY 仪表盘与同色系 4 阶单色热力图（含总消耗）、Swarm 海报头与 Settings 装备卡 + 完整/克制动效切换。

Antigravity App 的 Graphic Realism 皮肤与本机用量 HUD。使用深色石墨灰 / 浅色档案纸双底，配酸性绿（Acid）／工业橙（Industrial）／极地蓝（Polar）／CMYK 四套信号色票。皮肤由本地 sidecar 通过 loopback CDP 注入，仅针对已验证的 Antigravity 宿主窗口生效。

## 启动

1. 将运行所需文件同步到 `~/.gemini/config/plugins/tau-skin/`（排除开发稿与截图），在 Antigravity 的 Customizations 中启用 **Tau Skin Injector**。
2. macOS 上打开 **Antigravity (Tau)**。运行 `node bin/install-launcher.mjs` 可安装到 `~/Applications`，也可执行 `./bin/launch-debug.sh`。运行 `node bin/uninstall-launcher.mjs` 会将 Tau 启动器移入废纸篓。
3. 启动器将调试地址限定为 `127.0.0.1` 并让系统分配端口。已经以调试模式打开时直接切回窗口。需要重新启动时，先由你确认退出。

Tau HUD 位于输入框底栏、模型选择器右侧，格条与权限图标跟随当前主题外框信号色，依次显示上下文（CTX）、当前模型对应的额度组和会话状态。点击任一项打开 **SUPPLY** 面板：

- **额度**：每个额度组的 5 小时、本周两个紧凑分段油箱，显示剩余百分比、刷新倒计时和 `-14°` 倾斜 20 格油箱条，竖线标出当前窗口剩余时间（亮格超过竖线即节奏宽裕，明显落后则提示偏快）；未使用的满额模型组自动收起为紧凑行。
- **上下文**：当前会话剩余比例、`0%–100%` 标尺、已用 / 窗口 / 剩余和生成速率。
- **用量**：18 周同色系 4 阶浓度热力图、今日 / 本周 / **总消耗** / 缓存命中率与今日消耗排行 Top 3。

窄窗口先收起文字标签，再收起条形图，保留上下文和额度的数值。找不到底栏时退回输入框上方。

## 皮肤与用量

- 在 **Settings › Appearance › 外观皮肤 TAU MK.III** 选择色票（Acid / Industrial / Polar / CMYK）、明暗（跟随 / 深色 / 浅色）、动效（完整 / 克制）和皮肤开关。宿主外观面板的插入点不可用时，右下角会显示小握把。快捷键为 **⌃⌥⇧S**。遵循系统的减少动态效果设置。
- SUPPLY 打开时聚焦当前标签。用左右方向键切页，按 Esc 返回打开面板的按钮。额度页的无信号提示可打开设置中的 CLI 指引。
- 可在 [Antigravity 官方 CLI 页面](https://antigravity.google/docs/getting-started?tab=cli) 安装 `agy`，再在终端运行一次 `agy` 完成登录。
- 也可运行 `node tools/skinctl.mjs on|off|status|reload`，或分别运行 `palette cmyk`、`mode light`、`motion calm|full` 子命令。

### 数据口径

| 项目 | 来源与算法 |
| --- | --- |
| 官方 5 小时、周额度 | 优先调用 App 交给插件的本地接口 `LanguageServerService/RetrieveUserQuotaSummary`（地址与凭据来自 `ANTIGRAVITY_LS_ADDRESS`、`ANTIGRAVITY_CSRF_TOKEN`，不扫描端口和日志），每 30 秒与回合结束时刷新。读不到时改用 `agy -p "/usage" --output-format json`，每分钟刷新。两者都不可用时显示「未连接」。做法参考了 antigrative-dashboard。 |
| 消耗速度与预测 | Sidecar 将成功刷新的剩余比例样本保存在本地插件数据目录的 `quota-pace.json`，每个窗口最多 240 点。5 小时窗口在最近 45 分钟内有 5 分钟以上样本时用近期斜率，7 天周窗口在最近 24 小时内有 6 小时以上样本时用近期斜率，否则回退到窗口平均速度。据此推算见底时间和刷新时剩余；窗口重置时间变动超过 60 秒或额度回升时重新开始记录。 |
| 上下文 | 剩余比例 = 1 −（最新模型请求输入 + 缓存读取）÷ 模型窗口。官方公开容量优先，常见模型的估计值在提示中标注。 |
| 本机用量 | Sidecar 读取 `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`。检测到变化时只重读对应文件（单文件达到 2 MB 且活跃时先校验整段前缀 SHA-256 再增量追加，中段改写自动回退全量重读，最多保留 4 个活跃会话的明细，单个会话超过 25,000 条时只保留汇总），按会话和步骤去重。缓存保留日汇总和近期滚动窗口所需的统计。单位为输入、缓存读取和输出 token 之和。 |
| 缓存占比 | 缓存读取 ÷（普通输入 + 缓存读取）。 |
| 日期与热力图 | 采用系统本地日期。横向 18 周，纵向周一至周日，包含当前周。 |
| 生成速率 | 优先取模型调用的起止时间；实测日志缺此字段时，用最近相邻模型事件间隔估算。有足够样本时在生成中显示。 |
| 会话状态 | Sidecar 获得本机 ConversationService 地址及令牌时读取运行态。否则使用明确的日志状态估算。显式待审批超过 20 秒、活动运行超过 8 分钟没有新事件时提示。日志未提供待审批状态的会话可能无法识别。 |

日志解析只提取计数、时间及有限的步骤状态字段。浏览器收到汇总数值、状态和会话标识，日志正文、模型推理和工具参数留在本机原始日志中。Tau 不上传这些数据。

## Swarm

在 Swarm 侧栏打开 Overview、Members、Board 或 Graph。成员使用编号、图腾、色带与状态标签。ACTION 使用静态状态标签，STALL 使用红色斜纹，退役成员沿用原生折叠。Overview 保留任务进度与成员摘要，Board 保留原生帖子与工具，Graph 保留节点导航和 Replay。

注入仅针对归属于已验证宿主页面的 Swarm Board iframe，且仅在可见时应用。详情见 [HUD 数据口径](docs/HUD_ANALYSIS.md)。

## 字体

西文界面与正文使用 Archivo 半宽（wdth 112，可变字重，注册为 Tau Interface），标签和编号使用 Space Mono Bold（Tau Label），代码和数据使用 JetBrains Mono（Tau Data），大数字与英文短标题使用 Archivo（wdth 125 / wght 800，注册为 Tau Wide），中文使用苹方（得意黑已在 MK.III.5 移除以保持直立工业几何排版并节省体量）。四款 WOFF2 子集（合计约 93 KB）随插件提供，通过二进制 FontFace 注册。授权全文及来源见 [SIL OFL 1.1](skin/fonts/LICENSES.md)。

## 开发与验收

- 测试使用 `node --test tests/`。
- 本地样例使用 `node tools/build-preview.mjs`，打开生成的 `tools/out/preview.html`。可用 `?light&palette=polar`、`?ask&focus`、`?clean&quota&open` 查看不同状态。
- 宿主截图使用 `node tools/shot.mjs [--target URL子串] [--clip x,y,w,h] <name>`，DOM 结构采集使用 `node tools/inspect.mjs --swarm`。截图与报告保存在本机的 `tools/out/`。
- `skin/`、`skin/fonts/` 与 `design/glyphs.svg` 均支持热加载。更新 sidecar 模块后重启 **Tau Skin Injector**。
