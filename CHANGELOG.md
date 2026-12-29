# Changelog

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
