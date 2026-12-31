# piping-flow-sim-skill `v1.2.1`

轻量级工艺/配管工况检查与二维/三维流程示意 Claude Skill（变更日志见 [CHANGELOG.md](CHANGELOG.md)）。支持基于手头任意资料（PFD / P&ID / Datasheet / 管线表 / ISO / CSV 坐标 / Navisworks `.nwd` 模型）生成**单文件离线可打开的交互式工况核对页**，核心原则是**「绝不说错」高于「画得好看」**：任何关键输入缺失、未确认或跨文件冲突时，自动判为「资料不足（`na`）」并列出缺项，绝不隐式按 `0` 算或误判通过。

> **免责声明**：本工具及产出页面**仅作工程辅助分析与沟通演示，不替代正式签字计算书**与各专业校审结论。

---

## 平台与依赖说明

- **当前仅支持 Windows**（核心脚本基于 Windows PowerShell 5.1；自检脚本需 Node.js）。
- **无 Navisworks 也可完整运行**：
  - 二维工况模拟（`-Only2D`）无需任何 CAD/BIM 软件；
  - 坐标/ISO 示意三维（`import_csv.ps1` + `pack.ps1 -Only3D`）无需 Navisworks。
- **对接真实 `.nwd` 工厂模型**：另需本机安装 **Autodesk Navisworks Manage**（可通过环境变量 `NAVISWORKS_DIR` 或 `job.json` 中 `navisworks_dir` 指定安装目录）。支持**单模型（`model`）与多模型（`models[]`）**，所有选择均在聊天中引导确认（运行 `scripts\detect_nwd_env.ps1` 自动检测本机环境）：
  - **内置 `scripts\nw_run.ps1`**：零额外依赖、后台静默起独立进程（多模型自动 `OpenFile` + `AppendFile` 合并加载）并批量导出 `.bin` 几何；
  - **可选 `nwd-mcp`**（[bimwright/nwd-mcp](https://github.com/bimwright/nwd-mcp)）：复用已打开的 Navisworks 窗口秒级查树/查属性（未安装时会在聊天中询问是否前往安装；多模型支持 `nwd_import_model` 追加；如需本地图形选文件也可选用 `scripts\pick_model.ps1 -MultiSelect`）。
- **可选上游 `pid-to-kg`**（[ScottDuncanAI/PID-to-Knowledge-Graph](https://github.com/ScottDuncanAI/PID-to-Knowledge-Graph)，独立 Skill，需 Python 3.10+ / 推荐 3.12）：仅在多页/跨页或联锁复杂的 P&ID 场景按需借用（未安装会在聊天中提示一次链接，不阻塞直接读图）；以 `graph.json` + `qa_report.md` 为主契约，提取值一律先标 `unconfirmed` 进确认表，几何上限仍为 `L1`。

---

## 安装为 Claude Skill

将本仓库克隆或复制到 Claude Skills 目录：

```powershell
git clone https://github.com/lin624232408-rgb/piping-flow-sim-skill.git "$env:USERPROFILE\.claude\skills\piping-flow-sim"
```

---

## 两条独立可信度轴

本 Skill 将**几何可信度**与**检查可判性**分离管理，成品页页眉常驻标注当前几何等级：

| 几何等级 | 典型输入资料 | 页眉标注与限制 |
|---|---|---|
| **L1 示意布置** (`schematic`) | 仅 PFD / P&ID + Datasheet / 管线表 | 强制标注「示意布置，非真实走向，不可用于标高/长度/碰撞核对」，隐藏模型长/ISO长/坐标吻合列 |
| **L2 坐标/ISO布置** (`iso`) | 平面图 / ISO 坐标或 `lines.csv` + `equip.csv` | 标注「走向来自坐标/ISO」，按折点拆分直段并校验单位一致 |
| **L3 模型布置** (`model`) | Navisworks `.nwd` + ISO PDF 核对 | 标注模型版本与 ISO 坐标核对统计 |

检查可判性按单项检查声明必需输入，汇总优先级固定为：
`fail (3) > na (2, 资料不足) > edge (1, 临界) > ok (0) = note (0)`。

---

## 快速体验（无需 Navisworks）

在仓库根目录打开 PowerShell，直接打包演示页：

```powershell
# 1. 通用薄骨架（二维演示）
Copy-Item -Recurse assets\starter work\demo-starter -Force
powershell -ExecutionPolicy Bypass -File scripts\pack.ps1 -Job work\demo-starter\job.json -Only2D
# 预期输出：work\demo-starter\二维动态模拟.html

# 2. 化学加药回归示例（二维演示，11 个虚构工况）
Copy-Item -Recurse assets\example work\demo-example -Force
powershell -ExecutionPolicy Bypass -File scripts\pack.ps1 -Job work\demo-example\job.json -Only2D
# 预期输出：work\demo-example\化学加药动态模拟.html

# 3. 离心泵输送通用示例（二维 + CSV 直出示意三维）
Copy-Item -Recurse assets\example-pump work\demo-pump -Force
powershell -ExecutionPolicy Bypass -File scripts\import_csv.ps1 -Job work\demo-pump\job.json
powershell -ExecutionPolicy Bypass -File scripts\pack.ps1 -Job work\demo-pump\job.json
# 预期输出：二维与三维两个单文件 HTML

# 4. 运行自动化防假成功与回归自检
node scripts\verify.js
```

生成的 HTML 为完全离线单文件，直接用新版 Edge / Chrome 双击打开即可。

---

## PDF 图纸读取能力边界

- **矢量文本 PDF**（CAD 导出、带 ToUnicode 映射或明文流）：可用 `scripts\PdfText.cs` / `iso_check.ps1` 直接抽取坐标与管线信息。
- **扫描件 / 特殊编码 / 图框复杂图纸**：`PdfText.cs` 可能抽为空或乱码；使用 `scripts\render_pdf.ps1` 渲染为高分辨率图片，或直接交由 AI 视觉原生阅读，再由工程师核对提取确认表。

---

## 仓库结构

- `SKILL.md`：Skill 主工作流与人机确认关口规范
- `assets/starter/`：通用薄骨架（最小二维页 + 缺参护栏 + 联动三维骨架）
- `assets/example/`：原化学加药案例（11 工况回归基准）
- `assets/example-pump/`：离心泵输送通用案例（基础水力公式 + CSV 三维端到端样本）
- `assets/engine3d.html`：通用单文件 WebGL2 三维引擎模板
- `scripts/`：打包与包络审计门禁（`pack.ps1`、`AUDIT.cs`）、CSV 导入（`import_csv.ps1`）、自检（`verify.js`）、可选无头 Edge CDP 视觉复核（`snap_verify.ps1`）、环境检测与可选多文件选择器（`detect_nwd_env.ps1`、`pick_model.ps1`）及可选 Navisworks / ISO 工具链（`nw_run.ps1`、`build3d.ps1`、`NET.cs`、`BLD.cs` 等）
- `references/`：通用检查项、加药专项、Navisworks 适配、场景契约与排错手册

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
