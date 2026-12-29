# Troubleshooting

**Navisworks says `STOP no separate instance`.** The script will not touch a window the user has open. Ask the user to close it, or try again later.

**Model selection & headless runs.** By default, model reading mode and model file paths (single `model` or multi-model `models[]`) are confirmed directly in chat so scripts never unexpectedly block on GUI dialogs. If you explicitly pass `-UseDialog` to `nw_run.ps1` or call `pick_model.ps1` (supports `-MultiSelect`), cancelling returns exit code `2` (and `-NoDialog` fails fast). Note that `nwd-mcp` cannot start Navisworks on its own—when no window is running, launch `Roamer.exe` first via `Start-Process` (with `"$firstModelPath"` quoted for spaces), bind with `nwd_switch_target`, and append extra models with `nwd_import_model` (see `references/navisworks.md`).

**`STOP low memory`.** A 1 GB model needs about 4.5 GB free. Do not close the user's programs.

**A dump has zero items, `NONE`, `LIMIT` or `ERR`.** Check `work\geo.log`, `work\run.log`, and the exit code (`NwSim` returns `1` for exception/non-metre units, `2` for `NONE`, `3` for `LIMIT` or item errors). If it reports `ERR unsupported model units`, change/convert the model units to Meters in Navisworks and re-save before dumping. Names are matched by prefix and are case sensitive. Run `tree` one level higher. Items hidden in the saved model are skipped.

**A piece of a line is missing.** The same line can sit in several branches of the tree. Dump both as separate `dump[]` entries (each saves to `work\geo\<id>\`); `build3d.ps1` and `iso_check.ps1` combine them and automatically skip byte-identical duplicates. If you change `origin` or update the `.nwd`, run a full dump (`-Only` rejects mismatched `meta.json`).

**Geometry is noisy or stepped.** Large plant coordinates lose precision as 32-bit floats, so the add-in subtracts `origin` first. Do not remove that.

**`no ISO` or `no callout read` in `iso_check.ps1`.** By default the script expects millimetre callouts (`E 1004000`, `N 1998000`, `EL + 101500`) and filenames like `ISO-001-01_00_2INCH-W-102-CS.pdf`. If your project uses a different naming or coordinate convention (e.g. metres or 6-digit coordinates), override `iso_rx_e`, `iso_rx_n`, `iso_rx_z`, `iso_coord_div`, `iso_file_regex`, `iso_code_regex`, `iso_rev_regex`, and `iso_size_regex` in `job.json` (see `references/job-and-scene.md`).

**ISO text is empty or `?`.** `PdfText.cs` handles two common CAD exports: hexadecimal text with a ToUnicode map, and plain literal strings. For scans or other encodings, render the page with `render_pdf.ps1` and read the image. The list file has one line per document: `id|width|pages|split|path`, e.g. `iso1|2400|*|1|C:\path\to\x.pdf`.

**ISO coordinates read, but far from the model.** Check the ISO revision against the model date, then units and the project's coordinate convention. A constant shift on every point is a convention; a shift on one line is a finding. `GR.cs` fits a centreline cylinder for all straight pipes (including shallow-slope drain lines and steep sloped pipes) and uses bounding boxes only for short fittings/valves, so sloped-pipe elevation offsets are caught accurately.

**Length differs.** The model figure adds the longest side of each straight pipe's box, so sloping pipe reads short. Differences of a few hundred millimetres are often one spool or a nipple.

**A route takes the wrong path or `NO PATH`.** See Routes in `job-and-scene.md`. Common causes: missing spectacle blind or spacer, instrument body not modelled, or a line list in `lines` that is too short.

**Page blank or stuck on 正在展开三维模型.** Read the console. `X is not defined` usually means a name was deleted from `scene.js`, or it uses something private to the drawing code.

**Labels missing.** They hide when they would overlap; raise the priority number of those that matter.

**PowerShell 5.1.** Variable names ignore case (`$Ro` overwrites `$ro`; `$w` overwrites `$W`). Save scripts containing Chinese as UTF-8 with BOM, and HTML or JS without BOM. A class already loaded by `Add-Type` cannot be replaced, so start a new process after changing a `.cs` file. When calling scripts via `powershell -File`, pass list arguments as one comma-separated string (e.g. `-Tokens 'SKID-1,TK-A'`). When editing scripts: avoid `@($genericList)` (use `.ToArray()` instead to avoid a PS 5.1 DLR `Argument types do not match` error), never `return` inside `try` when a trailing `exit $code` is expected (use `throw`). In `job.json`, relative paths are resolved against `job.json`'s folder (`common.ps1` rejects drive-relative paths such as `C:rel`); when writing standalone scripts that accept CLI relative paths, resolve them via `$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath()` rather than bare `[IO.Path]::GetFullPath()` because `Set-Location` does not update `.NET`'s current directory.

**Output paths.** `pack.ps1` writes only to the `out` paths in `job.json`. Never pick a target folder by date or by "newest": that once wrote a broken page into another task's folder.

**Replacing text in a finished page.** Edit the source in `scene/` and re-pack. When replacing by script, stop unless the old text occurs exactly once.
