---
name: piping-flow-sim
description: Build an interactive process operating-case check and 2D/3D piping flow visualization from whatever engineering documents are on hand (PFD, P&ID, line list, equipment/valve/instrument datasheets, control narrative, ISO drawings, coordinate CSV, or Navisworks .nwd model). Produces offline single-file HTML pages with strict missing-data guardrails (成功/临界/资料不足/失败). Use when a process or piping engineer asks for 工艺工况检查, 管线水力/压力校核, 流程动态模拟, 二维/三维管线演示, 核对设计输入冲突, checking whether a pump, transfer line, relief protection, recirculation, or dosing system meets operating cases, or extracting pipe geometry from CSV/ISO/.nwd into an interactive walkthrough.
---

# Piping Process Operating-Case Check & Flow Simulation

Turn real engineering inputs into a transparent, offline single-file interactive check page suitable for design reviews, HAZOP walkthroughs, and interdisciplinary alignment.

**First principle: never be confidently wrong.**
- Missing, unconfirmed, or conflicting critical inputs must evaluate to **`na`（资料不足）** and list the missing items—never coerce missing values to `0` or fall through to `ok`.
- Verdict priority is fixed: **`fail (3) > na (2) > edge (1) > ok (0) = note (0)`**.
- Keep two independent axes explicit at all times:
  1. **Geometry trust level** (permanently displayed in the page header):
     - **`L1 示意布置` (`schematic`)**: PFD/P&ID + datasheets only. Must state "示意布置，非真实走向，不可用于标高/长度/碰撞核对" and hide model/ISO length & coordinate-match columns.
     - **`L2 坐标/ISO布置` (`iso`)**: coordinates from plot plan, ISO callouts, or `lines.csv` + `equip.csv`.
     - **`L3 模型布置` (`model`)**: Navisworks `.nwd` + ISO check (see `references/navisworks.md`).
  2. **Check determinability**: each check declares its required inputs independently. Having a 3D model without a pump curve still cannot judge pump head; having P&ID + datasheets without a 3D model can still judge pressure ratings and relief settings.
- State clearly on every deliverable: **仅作工程辅助分析与演示，不替代正式签字计算书**。

Reply in the user's language, in plain engineering terms.

## Files & References

- `assets/starter/`: thin generic skeleton (minimal 2D page, `na` guardrails, coupled 3D skeleton). Always start new jobs from here—never inherit dosing/pump residue into unrelated systems.
- `assets/example-pump/`: fictional centrifugal pump transfer system (metric DN, 6 hydraulic/pressure formulas with worked examples, CSV-to-3D + 2D end-to-end sample).
- `assets/example/`: legacy chemical dosing system (11 cases, regression baseline).
- `assets/engine3d.html`: generic WebGL2 3D engine (mode-aware headers, dynamic bounding-box camera, raw DN/NPS sizes). Never put project content inside it.
- `references/checks-common.md`: common process/piping checks, 6 pump/hydraulic formulas with scope & worked examples, `na` contract, and extraction confirmation table format.
- `references/checks-dosing.md`: specialized checks for chemical dosing and metering pumps.
- `references/navisworks.md`: optional Navisworks Manage `.nwd` + ISO PDF extraction workflow (`L3`).
- `references/job-and-scene.md`: `job.json`, `lines.csv` / `equip.csv` contracts, `scene.js`, and test handles.
- `references/troubleshooting.md`: common issues and PowerShell 5.1 notes.

## Workflow

### 1. Collect inputs & output the Extraction Confirmation Table (Human-in-the-Loop Gate)

Locate authoritative documents via the project index (PFD, P&ID, line list, datasheets, control narrative, ISO/plot plan). For PDFs:
- Vector CAD PDFs: `Add-Type -Path "$skill\scripts\PdfText.cs"; [PdfText]::Read('path\to\dwg.pdf')`
- Scanned/complex PDFs: render via `scripts\render_pdf.ps1` or inspect natively with vision.

Before writing final verdicts, **always present an Extraction Confirmation Table** to the engineer:

| 参数键 | 参数名称 | 数值 | 单位 | 来源文件 | 版本/页码 | 状态 |
|---|---|---|---|---|---|---|
| `dp` | 下游设计压力 | 1600 | kPag | 管线表 LDT | Rev B p.4 | `confirmed` |
| `h0` | 泵关死扬程 | — | m | 厂家泵曲线（待补） | — | `missing` |

`status` ∈ `confirmed | assumed | unconfirmed | missing | conflict`.
- When documents disagree, keep **every** value with its source and mark `conflict`—never pick one silently.
- Ask the engineer to confirm/resolve **only conflict items and verdict-critical unconfirmed items** (no tedious row-by-row sign-off). Any remaining `unconfirmed` / `missing` / `conflict` critical input stays marked as such in `PAR` so `calc.js` automatically flags affected checks as `na`（资料不足）.

### 2. Define operating cases & write `calc.js`

Copy `assets/starter/` into the project workspace task folder. Read `references/checks-common.md` (and `references/checks-dosing.md` if dosing).
- Cover normal operation, minimum flow / turndown, auto-start/interlock logic, max pressure / blocked outlet / relief protection, trapped thermal expansion, NPSH/cavitation, and first fill where relevant.
- Bind every parameter in `PAR` with metadata `[label, unit, min, max, step, {source, revPage, status}]`.
- Guard every check with strict finite-number validation (`num()`, `reqBad()`, safe `f()`). Check at least one case by hand and compare against `calc.js`.

### 3. Choose the geometry branch

#### Branch A — No `.nwd` model (default: `L1` 2D or `L2` CSV 3D)
1. **2D page (`L1` or `L2`)**: adapt `scene/page2d.html` (start from `assets/starter/scene/page2d.html`, or reference `assets/example-pump/scene/page2d.html` for curve charts) keeping `__CALC__` and the permanent geometry trust banner. Run:
   ```powershell
   & "$skill\scripts\pack.ps1" -Job job.json -Only2D
   ```
2. **Optional CSV 3D (`L2 坐标/ISO布置` or `L1 示意布置`)**: prepare `lines.csv` (and optional `equip.csv`) following `references/job-and-scene.md` with consistent units matching `job.json` `length_unit`, configure `page3d` and `geometry_mode` (`"iso"` or `"schematic"`), then run:
   ```powershell
   & "$skill\scripts\import_csv.ps1" -Job job.json
   & "$skill\scripts\pack.ps1" -Job job.json
   ```

#### Branch B — With Navisworks `.nwd` model (`L3 模型布置`)
Follow `references/navisworks.md` (`nw_run.ps1` -> `iso_check.ps1` -> `build3d.ps1` -> `pack.ps1`). Set `geometry_mode` to `"model"`.

### 4. Verify before delivery

1. **Automated guardrail & regression check**: run `node "$skill\scripts\verify.js"` (for repo changes) and verify your task's `calc.js` handles `undefined`/`null`/`''`/`NaN`/`unconfirmed`/`conflict` by producing `na` (never `ok`, never `NaN`).
2. **Interactive check**: open the packed single-file HTML in Edge/Chrome:
   - Check `window.SIM` (2D) across all cases and slider extremes: zero console errors, badge matches `why()` text, animation stops on `fail`/`na`.
   - If 3D was packed, check `window.V3`: `V3.st().ready === true`, `V3.st().err === null`, header shows the right geometry level (`L1`/`L2`/`L3`), pipe sizes show original DN/NPS without `NaN"`, and main active pipe walls remain visible.

### 5. Report concisely

Lead with what passes, what fails, and what is `资料不足 (na)`, with numbers and one practical fix per finding. List separately: document conflicts, key assumptions that could flip a verdict, geometry trust level (`L1`/`L2`/`L3`), and what is out of scope. Keep project HTML outputs local unless the user explicitly asks to share/publish them.
