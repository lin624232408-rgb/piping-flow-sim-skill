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
- **Optional upstream `pid-to-kg` for multi-sheet / interlock-heavy P&IDs** (separate skill, never bundled or required: `https://github.com/ScottDuncanAI/PID-to-Knowledge-Graph`, needs Python 3.10+, 3.12 recommended). For 1–2 simple sheets, read directly without mentioning it. For multi-sheet/off-page P&IDs or dense control loops, check whether `pid-to-kg` is loaded in this session (or `graph.json` + `qa_report.md` already exist): if absent, share the link once in chat and ask whether to install it first or continue directly with built-in PDF/vision reading (never block, never require Python).
  - Run `pid-to-kg` by its own `SKILL.md` in its own work directory. Check `qa_report.md` first: require **0 errors** and re-check every warning on the drawing before borrowing.
  - Read equipment flow, instruments, and loops from `summary.md`; read valves (size, NO/NC, fail position), line numbers/sizes, `confidence`, `flow_direction: inferred`, and sheet-node `unreadable` / `issue_status` / revision from `graph.json`. Do **not** use `graph.dexpi.xml` as the primary contract (it drops confidence/provenance and may synthesize unmodeled nozzles/tees).
  - Transfer only items needed by your checks into the Extraction Confirmation Table, citing the **original P&ID** sheet/revision/page—never the graph—as source. Every borrowed item starts as `unconfirmed` even with 0 QA errors (never copy `graph.json`'s own `status` such as `new`/`existing` into `PAR`); `unreadable` or absent verdict-critical items -> `missing`; disagreement with another document -> `conflict`.
  - Design pressure/temperature, set points, and pump/valve curves still come from the line list, datasheets, and control narrative. The graph carries topology only (no plant coordinates): geometry stays **`L1 示意布置`**, and its `bbox` values are never used for `lines.csv`.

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

#### Branch B — With Navisworks `.nwd` model(s) (`L3 模型布置`)
Follow `references/navisworks.md` step by step. **All confirmations and selections happen directly in chat** (do not pop up OS dialogs unless the user explicitly asks to browse via a file picker):
1. **Detect environment & `nwd-mcp`**: check whether `nwd_*` MCP tools are loaded in this session and run `& "$skill\scripts\detect_nwd_env.ps1" -Job job.json`. If `nwd-mcp` is not installed, ask the user in chat whether they want to install it first (`https://github.com/bimwright/nwd-mcp`) or proceed directly with the built-in script.
2. **Choose model-reading mode in chat (present pros & cons and let the user decide)**:
   - **Option A — `scripts\nw_run.ps1`** (built-in headless Automation script: zero extra MCP setup, silent isolated background process, supports single `model` or multiple `models[]` via `OpenFile` + `AppendFile`, native `.bin` triangle dump; slower cold-start reload per run).
   - **Option B — `nwd-mcp`** (live MCP gateway: instant queries on an already-open Navisworks session; requires `nwd-mcp` and a live Navisworks window). If a Navisworks window is already open, list its PID/document in chat and ask whether to **reuse the current model** (`nwd_switch_target` + `nwd_get_document_info`, writing the disk path(s) to `job.json` before any `.bin` dump) or **open a new one** (prefer launching a separate `Roamer.exe` window via `Start-Process`; only replace the current document with `nwd_open_file` after explicit user confirmation; append extra models with `nwd_import_model`); if no window is running, explicitly notify the user in chat that a **new Navisworks window will be launched** via `Start-Process Roamer.exe`.
3. **Select model file(s) in chat (supports single path, folder, or multiple files)**: if `model` / `models` are not yet specified (and not reusing an already-open window), ask the user in chat to provide one or more `.nwd`/`.nwf`/`.nwc` paths—or a directory path to list candidate model files from so the user can pick one or multiple in chat (write to `job.json` `model` or `models[]`). Only run `& "$skill\scripts\pick_model.ps1" -MultiSelect -Job job.json -SaveToJob` if the user explicitly asks for a Windows file picker.
4. Set `"geometry_mode": "model"` in `job.json`, then run extraction (`nw_run.ps1` / `nwd-mcp`) -> `iso_check.ps1` -> `build3d.ps1` -> `pack.ps1`.
   - **Strict L3 routing & QA rules** (details in `references/navisworks.md`): never hand-draw approximate lines in `fixRoutes()` for pipes that exist in the model; splice across 90° angle valves (e.g., PSV) with `routes[].join` (`NET.Join` orthogonal corner); use per-vertex `0.78 × S3D OD` flow cores (`route_rads.json`); pass the pre-pack `0.15 m` route envelope audit gate (`pack.ps1` aborts on violations by default in L3); use automatic 2 mm mesh quantization for large spans (`> 65 m`) with synced `GEO_SCALE` and configurable flyer filtering; keep geometric dead-end dummy-leg pruning opt-in (`prune_dummy_legs: true` + whitelist) while warning by default.

### 4. Verify before delivery

1. **Automated guardrail & regression check**: run `node "$skill\scripts\verify.js"` (for repo changes) and verify your task's `calc.js` handles `undefined`/`null`/`''`/`NaN`/`unconfirmed`/`conflict` by producing `na` (never `ok`, never `NaN`).
2. **Interactive & optional headless Edge CDP visual check**:
   - When Microsoft Edge/Chrome is available on Windows, run optional close-up visual capture (`1440×900`) over key viewpoints (equipment flanges, PSV/angle valves, bypasses, multi-unit headers) and inspect the PNGs:
     ```powershell
     & "$skill\scripts\snap_verify.ps1" -Html "<path\to\page3d.html>" -Optional
     ```
     If Edge/Chrome is unavailable, `-Optional` skips gracefully (`skipped: true`); note in the report that manual visual review is required.
   - Verify `window.SIM` (2D) across all cases and slider extremes: zero console errors, badge matches `why()` text, animation stops on `fail`/`na`.
   - If 3D was packed, verify `window.V3`: `V3.st().ready === true`, `V3.st().err === null`, header shows the right geometry level (`L1`/`L2`/`L3`), `V3.geoScale` matches `geo_meta.json`, pipe sizes show original DN/NPS without `NaN"`, and main active pipe walls remain visible.

### 5. Report concisely

Lead with what passes, what fails, and what is `资料不足 (na)`, with numbers and one practical fix per finding. List separately: document conflicts, key assumptions that could flip a verdict, geometry trust level (`L1`/`L2`/`L3`), and what is out of scope. Keep project HTML outputs local unless the user explicitly asks to share/publish them.
