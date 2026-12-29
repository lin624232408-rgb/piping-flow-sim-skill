# Navisworks Manage & ISO Check Adapter (`L3 模型布置`)

Use this reference **only** when the project provides a Navisworks `.nwd` 3D model. For projects without a 3D model, use the 2D workflow (`pack.ps1 -Only2D`) or the CSV-to-3D workflow (`scripts/import_csv.ps1`).

## Prerequisites & Path Configuration

- Windows PowerShell 5.1 + **Autodesk Navisworks Manage** (64-bit).
- `scripts/nw_run.ps1` locates Navisworks Manage in this order:
  1. `navisworks_dir` in `job.json`
  2. Environment variable `$env:NAVISWORKS_DIR`
  3. Default installation folder `C:\Program Files\Autodesk\Navisworks Manage *` (newest version)
- The `.nwd` document units must be **Meters** (`NwSim.cs` aborts with `ERR` on non-metre models; convert units to Meters and re-save in Navisworks before dumping).
- Ensure at least ~4.5 GB free RAM before opening a ~1 GB `.nwd`. `nw_run.ps1` opens a dedicated background instance and refuses to touch an open user Navisworks window.

## Step 1 — Inspect Tree & Dump Geometry

```powershell
$skill = '<path-to-piping-flow-sim>'
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode find -Tokens 'PMP-101','TK-101'
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode tree -Path 'AllUnits','Unit01.nwd' -Depth 3
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode dump
```

When calling via `powershell -File`, pass comma-separated strings (e.g., `-Tokens 'PMP-101,TK-101'`). Check `work\geo.log`, `work\run.log`, and exit codes (`1` = exception/non-metre, `2` = `NONE`, `3` = `LIMIT`).

Each `dump[]` entry writes to `work\geo\<id>\*.bin` atomically and records `work\geo\meta.json`. Incremental `-Only` dumps reject mismatched `origin` or modified `.nwd` files.

## Step 2 — Pipe Size Naming (Metric DN & Imperial NPS)

`NET.cs`, `iso_check.ps1`, and `common.ps1` share a complete ASME B36.10M / ISO 6708 lookup table supporting both:
- **Imperial**: `2"-W-102|Pipe-1`, `1-1/2"-CH-101|90 Degree Elbow-2`, `2IN-W-102|Pipe-1`
- **Metric**: `DN50-P-101|Pipe-1`, `DN 150-P-102|Pipe-3`, `50MM-P-103|Pipe-1`

`build3d.ps1` and `iso_check.ps1` print the **size recognition rate** and sample **unrecognized non-support items**. Unrecognized pipe items are never silently dumped into pipe supports (`SUP`); only items matching support keywords (`Support`, `Hanger`, `Shoe`, `Guide`, `Clamp`, `U-Bolt`, `Spring`, `Trunnion`, `Anchor`, `SUP`) go into `SUP`.

## Step 3 — ISO Coordinate & Length Check

```powershell
& "$skill\scripts\iso_check.ps1" -Job job.json
```

Compares ISO PDF E/N/EL callouts and BOM lengths against `.bin` centrelines and writes `work\isopts.txt` and `work\linetab.txt`. Points off by `> 30 mm`, missing ISOs, and length discrepancies `> 0.3 m` are engineering findings—never raise `iso_tol` just to hide them. If no ISOs exist yet, leave `iso_dir` empty (`""`) and state clearly in the report that ISO verification was not performed.

## Step 4 — Build Routes, Meshes & Pack

```powershell
& "$skill\scripts\build3d.ps1" -Job job.json -RoutesOnly
& "$skill\scripts\build3d.ps1" -Job job.json
& "$skill\scripts\pack.ps1" -Job job.json
```

Set `"geometry_mode": "model"` in `job.json`. Use `-RoutesOnly -Free '^P-101$'` to inspect open ends while defining `routes[]`. Verify printed valve/instrument `tags` against the P&ID before packing.
