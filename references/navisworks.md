# Navisworks Manage & ISO Check Adapter (`L3 模型布置`)

Use this reference **only** when the project provides a Navisworks model (`.nwd` / `.nwf` / `.nwc`). For projects without a 3D model, use the 2D workflow (`pack.ps1 -Only2D`) or the CSV-to-3D workflow (`scripts/import_csv.ps1`). Everything in this guide is project-agnostic and applies to any piping system.

## Prerequisites & Path Configuration

- Windows PowerShell 5.1 + **Autodesk Navisworks Manage** (64-bit).
- `scripts/nw_run.ps1` and `scripts/detect_nwd_env.ps1` locate Navisworks Manage in this order:
  1. `navisworks_dir` in `job.json`
  2. Environment variable `$env:NAVISWORKS_DIR`
  3. Default installation folder `C:\Program Files\Autodesk\Navisworks Manage *` (newest version)
- The model document units must be **Meters** when exporting `.bin` geometry via `NwSim.cs` (`NwSim.cs` aborts with `ERR` on non-metre models; convert units to Meters in Navisworks and re-save before dumping).

---

## Step 0 — Detect `nwd-mcp` & Running Navisworks Windows

Before reading any 3D model, check whether `nwd_*` MCP tools are available in the current agent session **and** run:

```powershell
$skill = '<path-to-piping-flow-sim>'
& "$skill\scripts\detect_nwd_env.ps1" -Job job.json
```

The script is strictly read-only (never creates `work/` or modifies `job.json`) and returns JSON reporting `navisworks_installed`, `running_navisworks` (`pid`, `window_title`), `nwd_mcp_installed`, `nwd_mcp_partial`, `plugin_found`, `server_found`, `client_configured`, `nwd_mcp_install_url`, and `model_configured`.

- **If `nwd-mcp` is NOT installed** (`nwd_mcp_installed == false` and no `nwd_*` MCP tools exist):
  - Inform the user that `nwd-mcp` is not detected (or only partially installed if `nwd_mcp_partial == true`, listing which part is missing), provide the official install link:
    **https://github.com/bimwright/nwd-mcp**
  - Ask whether they want to install/finish configuring `nwd-mcp` first, or continue directly using the built-in `scripts\nw_run.ps1`.

---

## Step 1 — Choose Model-Reading Mode (`nw_run.ps1` vs. `nwd-mcp`)

Present the trade-offs below clearly and let the user choose (or combine both: `nwd-mcp` for fast tree/tag/property discovery + `nw_run.ps1` for batch `.bin` mesh dumping):

| Mode | Pros（优点） | Cons（缺点） | Best For |
|---|---|---|---|
| **Option A: `scripts\nw_run.ps1`**（内置静默 Automation 脚本） | 无需额外安装 MCP；后台隐藏独立 `Roamer.exe` 进程运行，不弹窗、不抢焦点、绝不触碰用户已开窗口；自带 `< 4.5 GB` 内存保护；支持单模型 `model` 或多模型 `models[]`（自动 `OpenFile` + `AppendFile` 合并加载）；原生调用 `NwSim.cs` 批量导出 `.bin` 三角面片直连 `iso_check.ps1` / `build3d.ps1` | 每次调用需冷启动并重新加载 `.nwd`（大模型耗时数分钟且额外占内存）；若已有 Navisworks 打开且许可受限，可能报 `STOP no separate instance` | 无 `nwd-mcp` 环境、一次性静默批处理导出单/多模型 `.bin` 几何 |
| **Option B: `nwd-mcp`**（实时 MCP 网关，[bimwright/nwd-mcp](https://github.com/bimwright/nwd-mcp)） | 直接复用已打开 Navisworks 内存中的模型，免冷启动；查结构树（`nwd_get_model_tree`）、搜位号（`nwd_find_items_by_name`）、批量读属性（`nwd_batch_get_properties`）、多模型追加（`nwd_import_model`）、切视点均为秒级响应；可将 Navisworks 窗口最小化在后台运行 | 需额外安装配置 `nwd-mcp` 插件与 MCP 网关；网关本身不能启动 Navisworks，依赖存活窗口进程；操作同一窗口时重任务会短暂占用 UI 线程；导出底层 `.bin` 网格需搭配 `nw_run.ps1` 或通过 `nwd_send_code` 桥接 | 交互式查树/核对位号属性、大模型高频查询、辅助生成 `job.json` 或 `lines.csv` |

### Executable Branch Rules for Option B (`nwd-mcp`) — All Chosen in Chat

1. Call `nwd_list_available_targets` (and/or inspect `running_navisworks` from `detect_nwd_env.ps1`).
2. **Case 1 — One or more Navisworks windows are already open**:
   - List each running instance's `pid`, `window_title`, and open document name in chat.
   - Ask the user in chat which action to take:
     - **Reuse the currently open model**:
       1. Pin the session with `nwd_switch_target("pid:<n>")` and inspect the document via `nwd_get_document_info`.
       2. If additional models are also needed, append them after user confirmation with `nwd_import_model` (mode `append` or `merge`).
       3. If you will also run `nw_run.ps1 -Mode dump` later for `.bin` meshes, confirm the disk path(s) from `nwd_get_document_info` with the user and write them into `job.json`'s `model` / `models[]` (and warn that `nw_run.ps1` reads saved files on disk, so unsaved changes in the open window will not be exported).
     - **Open a new model (or multiple models) in a separate window (recommended — preserves current work)**:
       1. Obtain one or more `.nwd`/`.nwf`/`.nwc` paths in chat (Step 2) and warn about extra RAM usage for a second instance.
       2. Launch a dedicated window with the primary model:
          ```powershell
          Start-Process "<navisworks_dir>\Roamer.exe" -ArgumentList "`"$firstModelPath`""
          ```
       3. Poll `nwd_list_available_targets` until the new PID appears, then call `nwd_switch_target("pid:<new_pid>")` and `nwd_health_check`. If multiple models were chosen, append the remaining files with `nwd_import_model`.
     - **Replace the document inside the current window (only if the user explicitly requests it)**:
       1. Name the currently open file and get explicit user confirmation first.
       2. Call `nwd_open_file(path)` for the first model (never pass `discardChanges: true` without explicit user consent; if `--read-only` disables `nwd_open_file`, fall back to launching a separate window), then `nwd_import_model` for any additional models.
3. **Case 2 — NO Navisworks window is running**:
   - Explicitly inform the user in chat: **「当前未检测到运行中的 Navisworks 窗口，接下来将新开一个 Navisworks 窗口加载模型」**。
   - Obtain one or more model file paths in chat (Step 2), launch the first with `Start-Process "<navisworks_dir>\Roamer.exe" -ArgumentList "`"$firstModelPath`""`, poll `nwd_list_available_targets`, bind the new PID via `nwd_switch_target("pid:<new_pid>")` + `nwd_health_check`, and append any additional models via `nwd_import_model`.

---

## Step 2 — Select Model File(s) in Chat (Single Path, Directory, or Multi-File)

**Default interaction is in chat** (do not pop up OS dialogs unexpectedly):

1. If `job.json` has no `model` / `models[]` configured (and not reusing an already-open window), ask the user in chat to provide:
   - **A single model file path** (`.nwd` / `.nwf` / `.nwc`) → save to `"model": "..."` in `job.json`;
   - **Multiple model file paths** (e.g., piping + equipment + vendor skid `.nwd` files) → save to `"models": ["...", "..."]` in `job.json`;
   - **Or a model folder path**: list all `.nwd`/`.nwf`/`.nwc` files found in that folder and let the user pick one or multiple directly in chat!
2. **Optional GUI multi-file picker** (only if the user explicitly asks to pick files via Windows dialog):
   ```powershell
   & "$skill\scripts\pick_model.ps1" -MultiSelect -Job job.json -SaveToJob
   ```
   `nw_run.ps1` fails fast by default when `model` / `models[]` are both empty (telling the agent to ask the user in chat); pass `-UseDialog` on `nw_run.ps1` only if you want `nw_run.ps1` to launch the Windows multi-file picker interactively.

### Multi-Model Loading Behavior (`job.json` `"models"`)

- Single model: `"model": "C:\\path\\to\\Unit01.nwd"` (fully backward-compatible).
- Multiple models: `"models": ["C:\\path\\to\\Piping.nwd", "C:\\path\\to\\Equip.nwd"]` (if both `model` and `models` are set, `common.ps1` `Get-JobModels` combines and deduplicates them in order).
- `nw_run.ps1` loads `$models[0]` via `OpenFile()` and appends `$models[1..n]` via `AppendFile()` inside the same headless Navisworks session, recording every model's path/mtime/size in `work\geo\meta.json`.

---

## Step 3 — Inspect Tree & Dump Geometry

Using **Option A (`nw_run.ps1`)** (or after using **Option B `nwd-mcp`** to discover exact tree paths & line/equipment names for `job.json`'s `dump[]`):

```powershell
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode find -Tokens 'EQ-101','TK-101'
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode tree -Path 'ModelRoot','Unit01.nwd' -Depth 3
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode dump
```

When calling via `powershell -File`, pass comma-separated strings (e.g., `-Tokens 'EQ-101,TK-101'`). Ensure at least ~4.5 GB free RAM before opening a ~1 GB `.nwd`. Check `work\geo.log`, `work\run.log`, and exit codes (`1` = exception/non-metre, `2` = `NONE`, `3` = `LIMIT`).

Each `dump[]` entry writes to `work\geo\<id>\*.bin` atomically and records `work\geo\meta.json`. Incremental `-Only` dumps reject mismatched `origin` or modified `.nwd` files.

---

## Step 4 — Pipe Size Naming (Metric DN & Imperial NPS)

`NET.cs`, `iso_check.ps1`, and `common.ps1` share a complete ASME B36.10M / ISO 6708 lookup table supporting both:
- **Imperial**: `2"-L-102|Pipe-1`, `1-1/2"-L-101|90 Degree Elbow-2`, `2IN-L-102|Pipe-1`
- **Metric**: `DN50-P-101|Pipe-1`, `DN 150-P-102|Pipe-3`, `50MM-P-103|Pipe-1`

`build3d.ps1` and `iso_check.ps1` print the **size recognition rate** and sample **unrecognized non-support items**. Unrecognized pipe items are never silently dumped into pipe supports (`SUP`); only items matching support keywords (`Support`, `Hanger`, `Shoe`, `Guide`, `Clamp`, `U-Bolt`, `Spring`, `Trunnion`, `Anchor`, `DummyLeg`, `SUP`) or explicit support component kinds (`|DummyLeg`, `|Trunnion`, `|PipeSupport`, etc.) go into `SUP`.

### S3D Dead-End Dummy-Leg Handling (Warn by Default, Opt-In Prune)

In S3D models, elbow/riser/tee trunnion dummy legs are sometimes modeled as short straight pipes (`≤ 3.5 m`) attached at one end to a larger main pipe/elbow/tee. Because a pure geometric heuristic can also match real vents, drains, sample stubs, or spare blind ends:
- **Default (`prune_dummy_legs: false`)**: `build3d.ps1` runs `[NET]::PruneDummyLegs` in **dry-run** mode and prints `WARN dummy_leg_candidates` without deleting anything from `NET.C`. `dummy_leg_min_nps` (default `2.5`) excludes `≤ 2.5"` instrument/vent/drain stubs from being flagged as dummy legs and ignores `≤ 2.5"` bosses welded onto a larger dummy leg (lower `dummy_leg_min_nps` to `1.5` if your project models 2" dummy legs).
- **Opt-in (`"prune_dummy_legs": true` in `job.json`)**: after reviewing the candidate list, enable pruning to move those dummy legs from `NET.C` into grey supports (`SUP`). Optionally tune `dummy_leg_max_len` (default `3.5`), `dummy_leg_min_nps` (default `2.5`), and whitelist real process stubs via `dummy_leg_keep_regex`.

---

## Step 5 — ISO Coordinate & Length Check

```powershell
& "$skill\scripts\iso_check.ps1" -Job job.json
```

Compares ISO PDF E/N/EL callouts and BOM lengths against `.bin` centrelines and writes `work\isopts.txt` and `work\linetab.txt`. Points off by `> 30 mm`, missing ISOs, and length discrepancies `> 0.3 m` are engineering findings—never raise `iso_tol` just to hide them. If no ISOs exist yet, leave `iso_dir` empty (`""`): `iso_check.ps1` preserves dominant `|Pipe` sizes from `.bin` into `linetab.txt`, and you must state clearly in the report that ISO verification was not performed.

---

## Step 6 — Build Routes, Envelope Audit, Meshes & Pack

```powershell
& "$skill\scripts\build3d.ps1" -Job job.json -RoutesOnly
& "$skill\scripts\build3d.ps1" -Job job.json
& "$skill\scripts\pack.ps1" -Job job.json
```

Set `"geometry_mode": "model"` in `job.json`.

### L3 Routing & Geometry Guardrails

1. **Never approximate existing model lines**: do not hand-draw straight shortcuts in `scene.js` `fixRoutes()` to bridge missing links in an `.nwd` model. Fix the real cause (`link_gap`, missing `dump[]` branch, `from`/`to` coordinates, or mark the branch `na`). Reserve `fixRoutes()` strictly for genuinely unmodeled equipment interiors (such as internal dip-pipes inside a tank).
2. **Orthogonal splicing across 90° angle valves (e.g., PSV)**: `routes[].join` uses `[NET]::Join()`, preserving per-vertex true S3D OD and true port axes (`Comp.pax` / pipe axis, including shallow-sloped pipes) and automatically inserting an orthogonal valve-center corner (`auto_ortho: true` by default, up to `5 m` gap; coaxial inline bridges allow up to `15 m` gap with `≤ 20 mm` transverse offset; override any splice explicitly with `"via": [x,y,z]` or `"vias": [[...], null, [...]]`). When `auto_ortho` is enabled and a gap `> 0.02 m` fails these checks, `NET.Join` fails fast (`JOIN FAILED`) instead of silently drawing a diagonal shortcut.
3. **Per-vertex dynamic flow-core radius (`0.78 × S3D OD`)**: `build3d.ps1` exports `work\out3d\route_rads.json` (`core_radius_factor`, default `0.78`), which `engine3d.html` uses per vertex so flow cores taper accurately across reducers, spec breaks, and angle-valve inlets/outlets (`rad(k)` remains the fallback when `route_rads.json` is absent).
4. **Pre-pack `0.15 m` route envelope audit gate**: `pack.ps1` runs `scripts\AUDIT.cs` before writing the L3 HTML, requiring `route_rads.json` (rejecting missing/mismatched radii), sampling every `0.15 m` (`audit_step`) against pipe tubes and fitting boxes (including transverse flow-core radius), and aborting if any route protrudes beyond `min(audit_max_excess, max(0.008 m, 0.25 × OD))` (capped at `0.04 m` for large pipes and automatically tightened down to `8 mm` on small-bore pipes; optionally set `audit_rel_od`, e.g., `0.15`, for large insulated lines, `audit_mode: "warn"`, or `-SkipAudit` for diagnostic inspection).
5. **Large-span (`> 65 m`) 2 mm quantization & flyer filter**:
   - `BLD.cs` filters NaN/Inf and extreme flyer triangles (`flyer_max_coord: 120`, `flyer_max_edge: 40`, configurable; dropped counts are always printed).
   - For standard spans (`≤ 65 m`), meshes use `0.001 m` (1 mm, `±32.767 m`). For large-span models (`MaxSpan > 65 m`, or explicit `"mesh_scale": 0.002`), `BLD.Bin()` switches to `0.002 m` (2 mm, `±65.534 m`) and writes `work\out3d\geo_meta.json`, which `pack.ps1` injects into `engine3d.html` as `GEO_SCALE`.
   - Any coordinate still exceeding `±32767 × scale` is **rejected after `Bin()`** by default (removes all stale mesh files `geo.b64`/`groups.json`/`geo_meta.json`/`tubes.json`/`fittings.json` so `pack.ps1` cannot produce a meshless L3 page; adjust `origin`, raise `mesh_scale`, or pass `-AllowClip` explicitly).
6. **L3 Completeness Checklist** (project-level `routes[]` & `scene.js` authoring):
   - Start and end routes on real **equipment nozzles/flanges** (`NET.Route` gives a 5 mm preference to `Flange`/`Nozzle`; inspect open ends with `-RoutesOnly -Free '^<LINE>$'`).
   - Verify **all active nozzles** of multi-unit / parallel equipment, **symmetric dual headers**, **post-valve orifice / reducer / spec-break spools** (`IsInlineWafer` automatically widens wafer gaps to ≥35 mm), and **parallel branches** (e.g., relief/flare headers or bypasses).
   - Verify printed valve/instrument `tags` against the P&ID before packing.
   - Use generic `VALVES` in `scene.js` for interactive valve open/close switches and `SEE` groups (plus the right-panel `设备透视` checkbox) for equipment housing cutaways (e.g., filters, gas turbines, air coolers, skids) without hardcoding equipment types in the engine.

### Step 7 — Optional Headless Edge CDP Visual Review (`1440×900`)

Before final delivery, define close-up viewpoints in `scene.js` `VW` (equipment flanges, PSV/angle valves, bypasses, multi-unit headers) and run:

```powershell
& "$skill\scripts\snap_verify.ps1" -Html "<path\to\page3d.html>" -Optional
```

- Launches headless Edge/Chrome at `1440×900`, verifies `V3.st().ready === true` and `V3.st().err === null`, captures PNGs for every view in `VW` (or `-Views 'all,flange,psv,bypass'`), and writes `snap_verify\report.json`.
- If Edge/Chrome is not installed (e.g., minimal CI/remote shell), `-Optional` exits `0` with `skipped: true`; fall back to manual `window.V3` inspection and note it in the report.
