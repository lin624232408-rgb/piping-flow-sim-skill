# job.json and scene files

Paths may be relative to `job.json`. Save it as UTF-8 and double the backslashes.

## job.json

| Key | Meaning |
|---|---|
| `work` | Folder for extracted data |
| `model`, `iso_dir`, `scene_dir` | Input locations |
| `origin` | `[E, N, EL]` in metres, near the middle of the area. Everything afterwards is relative to it. Points must lie within ±32 m, because coordinates are stored as millimetres in 16 bits. |
| `line_regex` | Which `.bin` files are pipe lines, e.g. `^(W\|CH)-` |
| `dump[]` | `id`; `path`: name prefixes from the model root down, `[]` for files at the root; `match`: regex on the children; optional `name` (fixed file name), `prefix`, `seconds` (time limit, default 150) |
| `iso_exclude` | Regex for superseded or duplicate ISO files |
| `iso_tol` | Metres, default 0.03 |
| `iso_rx_e`, `iso_rx_n`, `iso_rx_z` | Optional regexes for E/N/EL coordinate callouts in ISO PDFs (defaults: `^E ?\d{7}$`, `^N ?\d{7}$`, `^EL ?[+\-] ?\d{6}$`, matching millimetre callouts such as `E 1004000`, `N 1998000`, `EL + 101500`) |
| `iso_coord_div` | Divisor converting callout numbers to metres, default `1000` (set `1` if ISOs are in metres) |
| `iso_file_regex`, `iso_code_regex`, `iso_rev_regex`, `iso_size_regex` | Optional regexes for ISO file naming (use `{LINE}` placeholder for the escaped line name; defaults expect names like `ISO-001-01_00_2INCH-W-102-CS.pdf`). Capture groups: `iso_rev_regex` group 1 = revision; `iso_size_regex` group 1 = nominal size, group 2 = pipe class. |
| `bom_glued` | Regexes whose first group is the pipe length, for ISOs whose material code and length are one text run |
| `equip[]` | `file` (wildcard matched against file names in `work\geo`), `group` (colour key), `cell` (mesh reduction size, m), `min` (drop parts smaller than this), optional `skip`, optional `split`: `[{match, group}]`, empty group drops the part |
| `link_gap` | Largest gap treated as a joint, default 0.008 m |
| `tag_regex` | Tags printed for each route |
| `routes[]` | `name`, `lines` (space separated, only these may be used), `from`, `to`; or `join` to chain two routes; `temp: true` leaves the route out of the page |
| `page3d` | `out`, `title`, `sub`, `cases_h`, `modes_h`, `fat`, `follow` (add when ready for 3D, e.g. `{"out":"三维演示.html","title":"三维演示","sub":"区域和模型版本。","cases_h":"工况","modes_h":"过流演示","follow":"跟着流体走一遍","fat":"小管加粗显示"}`) |
| `page2d` | `template` containing `__CALC__`, `out` |

`nw_run.ps1 -Mode dump` writes each `dump[]` entry into its own `work\geo\<id>\` subfolder via a temporary directory (`work\geo_tmp\<id>`) and records `work\geo\meta.json`. `pack.ps1` accepts `-Only2D` or `-Only3D` to pack just one page.

Prefix line geometry with nothing and use `EQ_` or `VN_` for equipment, so that `line_regex` does not pick it up.

**Model naming and units (`NwSim.cs`, `NET.cs`)**: `NwSim.cs` expects the `.nwd` document units to be **Meters** (non-metre models stop with `ERR`; convert the model units to Meters in Navisworks and re-save before dumping). Pipe components are identified by a leading inch size in the item path, e.g. `2"-W-102|Pipe-1` or `1"-CH-101|90 Degree Elbow-2`. Items without a leading `<size>"-` prefix are classified as pipe supports.

Suggested `cell`: 0.012–0.022 for skids and pumps, 0.09 for tanks. Aim for less than 10 MB in total.

## Routes

Run `build3d.ps1 -RoutesOnly -Free '^W-301$'` to list open pipe ends; these are good start and end points. The output shows `ds` and `dt`, the distance from your points to the pipe actually used. More than about 0.3 m means the point is on the wrong pipe. A failed route prints the closest point it reached: look there for a missing line in `lines`, or a part that is not in the model.

Two parallel paths: the shortest is chosen. To force the other, build two routes and join them (see `rec_small_1`, `rec_small_2A` / `rec_small_2B` in the example).

## scene.js

It is inserted into the engine, so it can use `RT`, `CU`, `len`, `at`, `near`, `L`, `segs`, `onR`, `f`, `O`, `par`, `t`, `mode`, `cur`. Variables inside the drawing code (camera, `gl`, `prj`) are not visible. `assets/starter/scene/scene.js` lists every required name with its format; keep all of them.

`S0()` is called for every frame and returns the picture at time `t`:

- `f`: `{k route, front m, c colour key, v speed}`; add `inj` and `mf` to tint the flow from the injection point to the mixing front.
- `red`: `{k, a, b, h}` red section between two distances; without `h` it pulses.
- `blink`, `see`, `full`: equipment that blinks, turns transparent, or tanks shown mixed.

Everything it decides must come from `O`, the result of `calc`. If the animation has its own rules, it will eventually contradict the verdict.

## calc.js

Must define `PAR`, `D`, `CASES`, `VT`, `f`, `calc`, `why`. `pack.ps1` stops if one of the main ones is missing.

## Test handles

- **3D page (`window.V3`)**: `V3.go(case)`, `V3.goM(mode)`, `V3.seek(seconds)` (pauses), `V3.fly(view)`, `V3.setPar(key, value)`, `V3.info(line)`, `V3.st()` (includes `ready` and `err`), `V3.len(route)`.
- **2D page (`window.SIM`)**: `SIM.go(case)`, `SIM.seek(seconds)` (pauses), `SIM.calc(case, par, station)`, `SIM.def(case)`, `SIM.why(case, par, o, station)`, `SIM.CASES`.
