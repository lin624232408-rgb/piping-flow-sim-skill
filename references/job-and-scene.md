# job.json, CSV Contract, and Scene Files

Paths in `job.json` may be absolute or relative to `job.json` (drive-relative paths like `C:rel` are rejected by `common.ps1`). Save as UTF-8 and double backslashes in JSON strings.

## job.json

| Key | Meaning |
|---|---|
| `work` | Folder for extracted/intermediate data (default `work`) |
| `geometry_mode` | `schematic` (`L1 示意布置`), `iso` (`L2 坐标/ISO布置`), or `model` (`L3 模型布置`) |
| `length_unit` | Coordinate/dimension unit for CSV import: `m` (default) or `mm` |
| `pressure_unit`, `temp_unit`, `flow_unit` | Project unit declarations for traceability |
| `origin` | `[E, N, EL]` in **metres**, near the center of the area. Everything is shifted relative to `origin`. Equipment/fitting Int16 meshes use `0.001 m` (`±32.767 m`) by default; `build3d.ps1` auto-switches to `0.002 m` (`±65.534 m`) when `MaxSpan > 65 m` (or set `mesh_scale` explicitly) and syncs `GEO_SCALE` into `engine3d.html`. `import_csv.ps1` enforces `±32.7 m` at 1 mm. |
| `csv_lines`, `csv_equip` | Paths to `lines.csv` and optional `equip.csv` (defaults: `lines.csv` / `equip.csv` next to `job.json`) |
| `scene_dir` | Folder containing `calc.js`, `scene.js`, `notes.html`, `page2d.html` |
| `routes[]` | `name`, `lines` (space-separated line IDs), `from`/`to` (`.nwd` pathfinding), or `join` (`["r1","r2",...]`) with optional `auto_ortho` (default `true`), `via` (`[x,y,z]`), `vias` (`[[x,y,z], null, ...]`); `temp: true` omits helper route from output |
| `page2d` | `template` (HTML containing `__CALC__`), `out` |
| `page3d` | `out`, `title`, `sub`, optional `cases_h`, `modes_h`, `fat`, `follow` |
| `model`, `models`, `iso_dir`, `navisworks_dir`, `line_regex`, `dump[]`, `equip[]`, `iso_*`, `bom_glued`, `link_gap`, `tag_regex` | Navisworks `.nwd`/`.nwf`/`.nwc` (single `model` or multi-model array `models[]`) & ISO PDF options (see `references/navisworks.md`) |
| `prune_dummy_legs`, `dummy_leg_max_len`, `dummy_leg_min_nps`, `dummy_leg_keep_regex` | Optional S3D dead-end dummy-leg pruning (`prune_dummy_legs` defaults to `false` = warn only; defaults `3.5 m`, `2.5"`, `""`) |
| `core_radius_factor`, `mesh_scale`, `flyer_max_coord`, `flyer_max_edge` | L3 flow-core factor (default `0.78` of S3D OD/2), optional explicit Int16 mesh scale in metres (`0` = auto `0.001`/`0.002` at `>65 m` span), and flyer filters (default `120 m`, `40 m`; `0` disables) |
| `audit_mode`, `audit_step`, `audit_max_excess`, `audit_rel_od` | Pre-pack route envelope audit in `pack.ps1`: `fail` (default for L3 `model`) \| `warn` \| `off` (default for `schematic`/`iso`), sample step (default `0.15 m`), upper wall excess cap (default `0.04 m`; per-sample effective tolerance `eff_tol` auto-tightens small-bore to `min(audit_max_excess, max(0.008 m, 0.25 × OD))`), optional relative OD tolerance (default `0.0`, e.g., `0.15` for insulated lines or `0.4` to widen small-bore) |

## Routes (L3 Model Routing & Splicing)

- **Endpoint snapping**: `NET.Route()` snaps `from`/`to` to components in `lines`, giving a 5 mm preference to `Flange` and `Nozzle` ports so routes begin/end cleanly on real equipment flanges. Inspect unconnected ports with `build3d.ps1 -Job job.json -RoutesOnly -Free '^<LINE>$'`.
- **Inline wafer/spec-break bridging**: `NET.cs` automatically widens the link gap to `≥ 35 mm` for spacers, spectacle blinds, orifice plates, gaskets, reducers, swages, and spec-break spools (`IsInlineWafer`), while still blocking true blinds/caps/plugs (`IsBlind`).
- **Splicing across 90° angle valves (PSV, etc.) & inline valve stations**: define upstream and downstream legs as `temp: true` routes, then combine them with `"join": ["up", "dn"]`. `NET.Join()` preserves per-vertex S3D OD and true port/pipe axes (`Comp.pax` / end-ring fitted pipe axis for shallow slopes): coaxial inline bridges (`≤ 20 mm` transverse offset) are allowed up to `15 m`, orthogonal 90° corners (`"auto_ortho": true`, default) up to `5 m`, and explicit `"via": [x,y,z]` / `"vias": [...]` corners work on any splice. Non-collinear or oversized gaps fail fast (`JOIN FAILED`).
- **No handwritten approximations in L3**: never bridge broken `.nwd` routes by hardcoding coordinates in `scene.js` `fixRoutes()`. Fix `link_gap` / `dump[]` / `from`/`to` instead; `pack.ps1` enforces the `0.15 m` envelope audit gate before writing the HTML.

## CSV Contract (`scripts/import_csv.ps1` — No Navisworks Required)

`import_csv.ps1 -Job job.json` validates units, parses DN/NPS sizes via the complete ASME/ISO OD table, splits every polyline into **2-point straight segments** (required by `engine3d.html` highlighting/labels/picking), generates box/cylinder meshes with strict ±32.7 m bounds check, and directly outputs `work\out3d\{tubes.json, routes.json, groups.json, geo.b64}` and `work\linetab.txt`.

### `lines.csv` (UTF-8 with header)

| Column | Required | Format / Rules |
|---|---|---|
| `line_id` | Yes | Unique line tag (e.g., `P-101`). Multiple rows may share a `line_id` for branches. |
| `size_raw` | Yes | Preserved verbatim for display; converted to OD via DN/NPS table (`DN150`, `DN50`, `6"`, `2IN`, `1-1/2"`). |
| `points` | Yes* | Polyline vertices `x,y,z;x,y,z;...` (*or use `x1,y1,z1,x2,y2,z2` columns for single segments). |
| `coord_sys` | No | `E/N/EL` (default) or `X/Y/Z`. |
| `unit` | No | `m` or `mm`. If present, **must match `job.json` `length_unit`** (mixed units are rejected). |
| `origin` | No | Optional `e,n,el` sanity check; if present, must match `job.json` `origin`. |
| `pipe_class` | No | Piping spec/class (e.g., `CS-150`). |
| `route` | No | Optional route name(s) if not defined in `job.json` `routes[]`. |
| `iso`, `rev`, `source` | No | Drawing number / revision / source note. |

### `equip.csv` (Optional, UTF-8 with header)

| Column | Required | Format / Rules |
|---|---|---|
| `equip_id` | Yes | Equipment tag (e.g., `TK-101`, `PMP-101`, `V-102`). |
| `group` | Yes | Group key matching `EC` in `scene.js` (e.g., `TK`, `PUMP`, `VES`). |
| `type` | Yes | `box` or `cylinder` (vertical cylinder). |
| `x`, `y`, `z` | Yes | Center `x, y` and **bottom elevation `z`** in `unit` (shifted by `origin`). |
| `dx`, `dy`, `dz` | Yes | Envelope size in `unit` (`cylinder`: `dx` = diameter, `dz` = height; `dy` optional). |
| `unit` | No | Must match `job.json` `length_unit` if present. |
| `source` | No | Document source note. |

## scene.js

Inserted into `assets/engine3d.html`, with access to `RT`, `CU`, `RRAD`, `VLV`, `len`, `at`, `near`, `L`, `segs`, `onR`, `f`, `O`, `par`, `t`, `mode`, `cur`, `GEO_MODE`, `GEO_SCALE`. Keep every export shown in `assets/starter/scene/scene.js`.

`S0()` returns `{ f, red, blink, see, full }` driven strictly by `O` (the `calc()` output) and optional `VLV` valve states:
- Stop flow when `O.v === 'na'` or `O.v === 'fail'` (never animate blindly).
- `FATR` is reserved strictly for small-bore lines that need thickened halos; regular `MAIN` pipes keep their translucent walls visible when active.
- Optional `VALVES` array (`[{ id, label, open, key }]`) renders interactive open/close switches in the left panel (auto-hidden when empty) and syncs `VLV[id]` (and optional `par[key]`) into `refresh()`.
- `SEE` lists equipment mesh groups that support semi-transparent cutaway/X-ray rendering (triggered automatically by `S0().see` or manually via the right-panel `设备透视` checkbox, auto-hidden when `SEE` is empty).
- Display checkboxes (`#fat`, `#sup`, `#tk`, `#see`, `#follow`) auto-hide when unused by the scene.

## calc.js

Must define `PAR`, `D`, `CASES`, `VT` (including `VT.na`), `f`, `calc`, `why`. `pack.ps1` verifies these before writing output pages.
- `PAR[k][5].status` is strictly whitelisted: only `'confirmed'` and `'assumed'` allow normal calculation; missing metadata, missing `status`, typos, `'unconfirmed'`, `'missing'`, or `'conflict'` all evaluate to `na`. Dragging a slider on an unconfirmed parameter marks it as a trial override (`_ovr` -> `edge`, never confirmed `ok`).
- `CASES[i].c` lists the UI sliders exposed for interactive exploration in that case (not the required-input list—each check inside `calc()` independently declares and validates all inputs it requires).

## Test Handles

- **3D page (`window.V3`)**: `V3.go(case)`, `V3.goM(mode)`, `V3.seek(s)`, `V3.fly(view)`, `V3.views`, `V3.setPar(k, v)`, `V3.setValve(id, open)`, `V3.valves`, `V3.setSee(on)`, `V3.info(line)`, `V3.find(line)`, `V3.st()`, `V3.geoMode`, `V3.geoScale`, `V3.routeRads`, `V3.zBounds`, `V3.dMax`, `V3.len(route)`, `V3.L`.
- **2D page (`window.SIM`)**: `SIM.go(case)`, `SIM.seek(s)`, `SIM.calc(ci, par, stn)`, `SIM.def(ci)`, `SIM.why(ci, par, o, stn)`, `SIM.CASES`, `SIM.PAR`, `SIM.D`, `SIM.VT`.
