# tau-skin

> **v0.1.0（MK.III.6）** · Graphic Realism 工业皮肤与本机用量驾驶舱，专为 **Antigravity App** 打造。  
> 深色石墨灰 / 浅色档案纸双底 × 四套信号色票（Acid / Industrial / Polar / CMYK），由本机 Sidecar 通过 `127.0.0.1` loopback CDP 实时注入，**零修改 `app.asar`**，按 **`⌃⌥⇧S`** 一键无损还原原生界面。

---

## 效果预览

> 以下预览均由真实引擎驱动虚构数据渲染，不含任何个人隐私信息。

| 首页舞台（Dark · Acid） | SUPPLY 额度驾驶舱（20 格油箱 + 时间准星） |
| --- | --- |
| ![Home Dark Acid](docs/previews/01-home-dark-acid.png) | ![SUPPLY Quota](docs/previews/04-supply-quota-dark-acid.png) |

| Settings 硬件装备卡（4 色票 × 深浅 × 动效） | 浅色档案纸 + Industrial + T12 票据 Toast |
| --- | --- |
| ![Settings Equipment](docs/previews/07-settings-equipment-dark-acid.png) | ![Light Industrial Toasts](docs/previews/08-toasts-light-industrial.png) |

---

## 核心特性

- **双区克制设计（Two-Zone Rule）**：对话正文、代码、Diff 与列表保持高对比（全 8 套色票×明暗均通过 WCAG 2.1 对比度自动化单测）与安静底色；首页、SUPPLY、Swarm 与 Settings 展示位放开表现力。
- **4 套信号色票 × 深浅双底**：**Acid（酸性绿）** / **Industrial（工业橙）** / **Polar（极地蓝）** / **CMYK（瑞士四色）**，支持跟随系统、强制深色、强制浅色，以及 **完整 / 克制** 两档动效（同时自动遵循系统的减少动态效果设置）。
- **首页舞台（Home Poster）**：顶部标题栏下方信号色广播条、右上角 `72×96` 彩色模块化棱镜 SVG 巨型项目计数器、12fps 动态 Bayer 4×4 抖动波场、3 列切角 `RESUME` 今日高耗会话卡，支持本地摘要秒级冷启动水合。
- **侧栏档案抽屉（Archive Drawer）**：**37 枚 1:1 重型 48-grid 切角工业图标**、纯 CSS `order` 锁定项目文件夹顺序（不因新对话乱跳，不破坏 React DOM）、切角 `01/02/03` 编号与按文件夹对话数动态伸缩的分段刻度条、分支轨道与鼠标扫过 Pin/Archive 也不闪烁的整行反色高亮。
- **战术外骨骼输入框 + SUPPLY 驾驶舱**：
  - 底栏嵌入 Shadow DOM 隔离 HUD，显示 **CTX 上下文格条**、**5h / 7d 双排额度格条** 与 **会话运行态**；
  - **额度（Quota）**：按模型组展示 `-14°` 倾斜 20 格分段油箱、当前窗口剩余时间竖直准星、刷新倒计时与 `ON PACE / FAST / LOW / EMPTY` 状态；
  - **上下文（Context）**：剩余比例、`0%–100%` 标尺、已用 / 窗口 / 剩余与实时生成速率（tok/s）；
  - **用量（Usage）**：18 周同色系 4 阶浓度单色热力图、今日 / 本周 / **总消耗** / 缓存命中率与今日 Top 3 排行。
- **Swarm 蜂群协作面板**：针对内置 Swarm Board iframe（`plugin://swarm--swarm_board-*`）独立注入同套 4 款字体与样式，覆盖 **Overview / Members / Board / Graph** 4 个标签页，成员配备原创图腾与 7 种三重编码状态（`ACTIVE / STANDBY / ACTION / STALL / QUOTA / RETIRED / DONE`）。
- **T12 票据式 Toast**：后台会话待确认、无响应、回合结束或低额度时，右上角弹出带打孔锯齿底边与步进 TTL 倒计时的工业票据通知。

---

## 快速安装与启动（macOS）

### 1. 安装插件文件
**方式 A · 下载 Release 包（推荐）**  
前往 [Releases](https://github.com/InmistPiercer/tau-skin/releases) 下载 `tau-skin-v0.1.0.zip`，解压后放到 Antigravity 插件目录：

```bash
mkdir -p ~/.gemini/config/plugins
unzip tau-skin-v0.1.0.zip -d ~/.gemini/config/plugins/
```

**方式 B · 从源码克隆同步**
```bash
git clone https://github.com/InmistPiercer/tau-skin.git
rsync -a --exclude .git --exclude tools/out tau-skin/ ~/.gemini/config/plugins/tau-skin/
```

### 2. 启用插件并使用调试启动器打开
1. 在 Antigravity 的 **Customizations › Plugins** 中启用 **Tau Skin**（其内置 sidecar **Tau Skin Injector** 会自动运行）。
2. 安装并打开 **Antigravity (Tau)** 启动器（该启动器仅在 `127.0.0.1` 上由系统随机分配调试端口，不会暴露到局域网）：
   ```bash
   node ~/.gemini/config/plugins/tau-skin/bin/install-launcher.mjs
   ```
   也可直接从终端运行 `~/.gemini/config/plugins/tau-skin/bin/launch-debug.sh`。
3. 如需卸载启动器（移入废纸篓）：
   ```bash
   node ~/.gemini/config/plugins/tau-skin/bin/uninstall-launcher.mjs
   ```

---

## 日常使用与快捷键

- **外观面板**：打开 **Settings › Appearance › 外观皮肤 TAU MK.III** 即可切换色票、明暗、动效与总开关；若宿主设置插入点不可用，右下角会自动显示 `TAU // SYS` 小握把。
- **一键还原原生**：快捷键 **`⌃⌥⇧S`**（`Ctrl + Alt + Shift + S`），随时瞬间切换开关。
- **SUPPLY 面板**：点击输入框底栏的 CTX / 额度 / 状态条展开；支持左右方向键切页、`Esc` 关闭。
- **命令行控制**：
  ```bash
  node tools/skinctl.mjs on|off|status|reload
  node tools/skinctl.mjs palette acid|industrial|polar|cmyk
  node tools/skinctl.mjs mode host|dark|light
  node tools/skinctl.mjs motion full|calm
  ```

---

## 安全、隐私与免责说明

- **非官方社区插件**：本项目为独立开源皮肤插件，与 Google / Antigravity 官方无隶属或背书关系。
- **零侵入机制**：不修改 `app.asar` 或应用二进制签名，仅通过本机 `127.0.0.1` loopback CDP 注入已验证的 Antigravity 宿主页面与内置 Swarm Board iframe，跳过一切外部网页标签。
- **100% 本机处理、零数据上传**：用量统计仅在本地解析 `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` 中的 token 计数、时间戳与有限步骤状态，**不向浏览器传递对话正文、思维链或工具参数，不向任何第三方服务器发送遥测数据**。

---

## 数据口径

| 项目 | 来源与算法 |
| --- | --- |
| 官方 5 小时 / 周额度 | 优先调用 App 提供给插件的本地接口 `LanguageServerService/RetrieveUserQuotaSummary`（每 30 秒及回合结束刷新）；读不到时兜底调用官方 `agy -p "/usage" --output-format json`（每分钟刷新）。做法参考了 `antigrative-dashboard`。 |
| 消耗速度与耗尽预测 | 样本保存在插件独立数据目录的 `quota-pace.json`（每窗口最多 240 点）。5 小时窗口基于近期斜率、周窗口基于 6h–24h 斜率推算见底时间与刷新时剩余；窗口重置时间变动 >60 秒或额度回升时自动重置序列。 |
| 上下文占比 | `剩余比例 = 1 − (最新输入 + 缓存读取) ÷ 模型窗口`，官方容量优先。 |
| 本机用量与热力图 | 增量扫描本机 `transcript.jsonl`（单文件 ≥2 MB 且活跃时校验整段前缀 SHA-256 后增量追加，中段改写自动回退全量重读）；按本地日期统计 18 周热力图、今日/本周/总消耗与缓存命中率。 |

详见 [docs/HUD_ANALYSIS.md](docs/HUD_ANALYSIS.md)。

---

## 仓库目录结构

```text
tau-skin/
├── plugin.json             # 插件清单（v0.1.0）
├── assets/logo.svg         # 插件图标
├── bin/                    # macOS 调试启动器（Antigravity (Tau).app + 安装/卸载脚本）
├── sidecars/injector/      # Node.js 零依赖 Sidecar（CDP、字体加载、Swarm 注入、用量/额度引擎）
├── skin/                   # 注入到渲染器的前端资产（CSS / JS / 4 款 WOFF2 字体，支持热重载）
├── design/                 # tokens.json（唯一色票真源）与 glyphs.svg（37 图标 + 0-9 模块化数字）
├── docs/                   # 数据口径说明与预览图
├── tools/                  # 本地预览构建、DOM 采集、截图与 skinctl 控制脚本
└── tests/                  # Node 原生自动化单测（43 项）
```

---

## 常见问题（FAQ）

- **侧栏项目文件夹顺序怎么重置？**  
  插件用纯 CSS `order` 锁定首次记录的项目顺序。如需重置为 Antigravity 当前顺序，在 DevTools 控制台运行 `localStorage.removeItem('tau-skin.project-order.v1')` 后刷新即可。
- **侧栏出现 `CLI PROJECT` 分组？**  
  这是 Antigravity 内置用于收纳 `agy` CLI 会话的默认分组；当在终端使用过 `agy` 或本地额度接口暂不可用触发了 `agy -p /usage` 兜底时会显示，直接归档或删除内部记录即可。
- **开发与本地验收**：
  - 运行测试：`node --test tests/*.test.mjs`
  - 生成本地样例：`node tools/build-preview.mjs` 后打开 `tools/out/preview.html`（支持 `?light&palette=polar`、`?clean&quota&open` 等参数）
  - 修改 `skin/`、`skin/fonts/` 或 `design/glyphs.svg` 会自动热重载；修改 `sidecars/` 后需重启 **Tau Skin Injector**。

---

## 字体与开源协议

- **代码协议**：[MIT License](LICENSE)
- **内置字体**：西文界面与正文使用 Archivo 半宽（`Tau Interface`）、标签使用 Space Mono Bold（`Tau Label`）、数据与代码使用 JetBrains Mono（`Tau Data`）、大标题与编号使用 Archivo 800（`Tau Wide`），中文使用系统苹方。四份裁剪 WOFF2 子集（合计约 93 KB）遵循 [SIL Open Font License 1.1](skin/fonts/LICENSES.md)。
