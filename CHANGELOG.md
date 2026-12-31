# Changelog

## v1.2.1 (2026-12-31) — 可选上游 `pid-to-kg` 文档级协作约定

- **新增可选上游 `pid-to-kg` 借用规范**（`SKILL.md`、`README.md`）：
  - 与 `nwd-mcp` 一致采用「只借助、不融合源码、零新增脚本与 Python 强依赖」的松耦合模式；
  - 仅在多页/跨页或联锁复杂的 P&ID 场景检查会话是否加载 `pid-to-kg`（未安装时提供 `https://github.com/ScottDuncanAI/PID-to-Knowledge-Graph` 并询问先安装或直接用内置 PDF/视觉读图继续，1–2 页简单图零打扰）；
  - 固化交接护栏：`qa_report.md` 必须 0 error、`summary.md` + `graph.json` 为主契约（不以 DEXPI 为主）、来源标注原始 P&ID 图号/版次/页码、全部借用项一律先标 `unconfirmed`（严禁混用 `graph.json` 自带 `status`）、几何上限严格锁定 `L1 示意布置`。

## v1.2.0 (2026-12-30) — L3 三维路由校验、动态变径流芯、大跨度量化与视觉复核

- **L3 路由精度与安全拼接**（`NET.cs`、`build3d.ps1`、`references/navisworks.md`、`references/job-and-scene.md`）：
  - `routes[].join` 全面切换至 `[NET]::Join()`：保留逐顶点真实 S3D 管径，跨 90° 角阀（如 PSV）自动插入阀心正交拐点（`auto_ortho: true` 默认开启，亦支持多段 `via` / `vias` 显式拐点）；仅允许同轴共线直通桥接或有效正交拐点，非共线缺口无法拼接时直接报 `JOIN FAILED` 拒绝斜穿；
  - 路由端点的 `Flange`/`Nozzle` 5 mm 吸附偏好与 `IsInlineWafer`（孔板/8 字盲板/垫片/大小头/变等级短节 ≥35 mm 间隙桥接）；
  - 新增 S3D 死端假腿识别（`≤3.5 m`、单端接更大主管/弯头/三通、排除并忽略 `≤2.5"` 仪表支管台）：显式 `DummyLeg`/`Trunnion` 类型直接归 `SUP`，纯几何候选默认仅告警防误伤真实放空/排凝短管，支持 `job.json` 显式 `prune_dummy_legs: true` + `dummy_leg_keep_regex` 白名单启用划入 `SUP`。
- **逐顶点动态变径流芯与打包前 `0.15 m` 包络审计门禁**（`NET.cs`、`AUDIT.cs`、`build3d.ps1`、`pack.ps1`、`assets/engine3d.html`）：
  - `build3d.ps1` 导出 `route_rads.json`（默认 `0.78 × S3D 外径/2`，可配 `core_radius_factor`），`engine3d.html` 的 `tube()` 支持逐顶点变径流芯（缺失时无缝回退 `rad(k)`）；
  - `pack.ps1` 在 L3 `model` 模式下强制校验 `route_rads.json` 与 `geo_meta.json` 完整，并默认执行 `AUDIT.cs` 每 `0.15 m` 包络审计（同时校核管段半径与管件横向流芯余量，容差按口径自适应收紧为 `min(audit_max_excess, max(0.008 m, 0.25 × OD))` 且按实际 `core_radius_factor` 换算，超限中止打包，支持 `audit_rel_od` / `audit_mode` / `-SkipAudit`），并对 L3 中嵌套 `{}` 的 `fixRoutes()` 修改 `RT` 发出强提醒。
- **大跨度（>65 m）2 mm 量化贯通与飞点过滤**（`BLD.cs`、`build3d.ps1`、`pack.ps1`、`assets/engine3d.html`、`import_csv.ps1`）：
  - `BLD.Bin()` 对 `MaxSpan > 65 m`（或显式 `mesh_scale`）自动切换 `0.002 m` 量化并通过 `geo_meta.json` 注入 `engine3d.html` 的 `GEO_SCALE`（彻底去除硬编码 `0.001`）；
  - 在 `Bin()` 之后严格执行 Int16 越界拦截（默认删掉截断文件并报错，`-AllowClip` 显式放行），并加入可配置的飞点过滤（`flyer_max_coord`、`flyer_max_edge`）与剔除计数日志。
- **通用交互能力与可选无头 Edge CDP 视觉复核**（`assets/engine3d.html`、`assets/starter/scene/scene.js`、`scripts/snap_verify.ps1`）：
  - 引擎新增通用的左侧**阀门开关**钩子（`VALVES` / `VLV` / `V3.setValve`，空时自动隐藏）与右侧**设备透视**复选框（驱动 `SEE` 分组半透明，空时自动隐藏，不硬编码设备类型）；
  - 新增零依赖可选脚本 `scripts/snap_verify.ps1`（无头 Edge/Chrome CDP `1440×900` 自动切换 `V3.views` 截近景图并校验 `V3.st().ready && !err`，无浏览器时 `-Optional` 优雅跳过）。
- **自动化门禁扩展**（`scripts/verify.js`）：补齐 `NET.Join` 正交拐点与多段 `vias`、假腿 dry-run 告警/opt-in 剪枝/白名单、逐顶点 `route_rads`、大跨度 2 mm 缩放贯通与 `Clip` 拒绝、`AUDIT.cs` 包络超限阻断打包及 `snap_verify.ps1` 端到端测试。

## v1.1.0 (2026-12-29) — 聊天引导 `nwd-mcp` 与多模型支持

- **全流程聊天交互引导**（`SKILL.md`、`references/navisworks.md`、`README.md`）：
  - 通过严格只读脚本 `scripts/detect_nwd_env.ps1` 检测 Navisworks Manage、运行中窗口与 `nwd-mcp` 安装状态（区分 `plugin_found` / `server_found` / `client_configured` / `nwd_mcp_partial`，支持官方 `nwd-mcp.exe` 路径与项目级 `mcpServers`）；
  - 未安装 `nwd-mcp` 时在聊天中询问是否安装并提供链接 `https://github.com/bimwright/nwd-mcp`；
  - 在聊天中展示 **`nw_run.ps1`（内置静默脚本）** 与 **`nwd-mcp`（实时 MCP 网关）** 优缺点供用户选择；选 `nwd-mcp` 时按有无运行中窗口分流（有窗口询问复用或另开/替换；无窗口先提示再 `Start-Process` 启动）。
- **单/多模型全链路支持**（`common.ps1`、`nw_run.ps1`、`detect_nwd_env.ps1`、`pick_model.ps1`）：
  - `job.json` 兼容单模型 `"model"` 并新增多模型数组 `"models": [...]`（聊天中可直接提供单路径、多路径或目录让用户选）；
  - `nw_run.ps1` 自动以 `OpenFile` + `AppendFile` 合并加载多模型并在 `work\geo\meta.json` 校验全部模型变更；`nwd-mcp` 路径通过 `nwd_import_model` 追加多模型；
  - `nw_run.ps1` 默认不自动弹 OS 窗口（缺路径直接提示在聊天中提供），保留可选 `-UseDialog` 及支持 `-MultiSelect` 的 `scripts/pick_model.ps1`。
- **门禁同步覆盖**（`scripts/verify.js`）：新增多模型合并/去重、真实 `pick_model.ps1` 单/多选写回与取消、`detect_nwd_env.ps1` 只读与防误报用例。

## v1.0.0 (2026-12-29) — 通用化重构与止错护栏

### 核心安全与防假成功（P0）
- **贯通「资料不足（`na`）」状态**：所有 `calc.js`、二维页与三维引擎统一采用固定优先级 `fail (3) > na (2) > edge (1) > ok (0) = note (0)`。
- **参数元数据与严格白名单**：`PAR` 支持 `{ source, revPage, status }`；`num()` 仅放行 `confirmed | assumed`，缺失、`undefined`/`null`/`''`/`NaN`/拼写错误/`unconfirmed`/`missing`/`conflict` 一律判 `na` 并列出缺项；滑块覆盖未确认参数显式标注「试算值未确认」并判 `edge`，绝不给出正式 `ok`。
- **修复原加药案例缺参误判**：修复 `example/scene/calc.js` 删除 `q`/`set`/`pfw` 仍判 `ok` 的漏洞，以及 `example` 二维/三维在 `na` 时的 SVG `NaN`、过程曲线与字幕冲突；11 个默认工况回归零偏差。
- **补齐薄骨架 `assets/starter/`**：新增最小通用 `page2d.html`（含 `L1 示意布置` 横幅与参数来源表）、修复 `head=130/set=140` 徽标文案矛盾、区分正常输送与憋压泄放保护、`scene.js` 按工况联动启停动画、清理 `job.json` 遗留默认值。

### 去加药解绑与无 Navisworks 三维通路（P1）
- **新增 CSV 直出三维通路**：新增 `scripts/import_csv.ps1` 支持 `lines.csv` + 可选 `equip.csv` 直接生成三维交付所需的全部文件（单位一致性校验、折线自动拆两点直段、设备 Int16 `±32.7 m` 越界报错），解除 `pack.ps1` 对 `.bin` 的强耦合。
- **清理 `assets/engine3d.html` 非通用硬编码**：仅 `FATR` 路线隐藏激活管壁（主管激活保留半透明管壁）；保留管径原文并正确解析分数英制管径；按 `geometry_mode`（`model`/`iso`/`schematic`）常驻页眉等级横幅并切换明细与管线表头；按场景包围盒动态计算平移标高与聚焦距离；按需隐藏无用复选框。
- **公制 DN 命名安全（方案 A）与路径可配置**：`NET.cs` / `common.ps1` / `iso_check.ps1` / `build3d.ps1` 贯通完整 ASME/ISO NPS+DN 外径换算表（支持 `DN50`/`2"`/`1 1/2"` 等，输出识别率与未识别样例，严禁静默归入支架 `SUP`）；`build3d.ps1` 越界默认报错（可选 `-AllowClip`）；`nw_run.ps1` 支持 `job.json` `navisworks_dir` 与 `$env:NAVISWORKS_DIR`。
- **新增离心泵通用示例与文档重构**：新增 `assets/example-pump/`（公制 DN、EL +18 m 高位管廊、6 条基础水力/超压公式含回流联立求解）；重构 `SKILL.md` 固化「提取确认表」人机确认关口并拆分 `references/checks-common.md`、`checks-dosing.md`、`navisworks.md`。
- **仓库基础文件与自动化门禁**：新增 `README.md`、`.gitignore`、`LICENSE`（MIT）与 `scripts/verify.js`。
