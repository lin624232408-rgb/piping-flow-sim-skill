---
name: piping-flow-sim
description: Build an interactive process simulation and 3D walkthrough of a real piping system from project files (P&ID, line list, vendor data, control narrative, ISO drawings, Navisworks model). Produces single-file HTML pages that run each operating case, animate the flow and state 成功/临界/失败 with the reason and fix. Use whenever the user wants to 模拟工况, 动态模拟, 动态演示, 三维演示, 加药模拟, 验证设计输入对不对, check whether a pump, dosing skid, relief valve, recirculation or fill line will actually work, or show equipment and connecting lines from the model in 3D, even if they only say "帮我模拟一下". Also use to update an existing process simulation demo, or to extract pipe geometry from an .nwd and check it against ISO coordinates.
---

# Piping process simulation and 3D demo

The user wants an engineering judgement on a real design—suitable for design review, client walkthroughs, and HAZOP sessions—shown as an interactive animation. The page is only as good as its inputs and geometry fidelity, so most of the work is finding sourced numbers, tracing real flow paths, and ensuring pipe routing, bends, elevations, and valve/instrument order strictly match the 3D model and ISO drawings. Reply in the user's language, in plain words.

Two outputs, sharing one calculation file:

- **2D page**: schematic, plan layout with actual pipe routing/bends, cases, sliders, input check table, open questions, sources.
- **3D page**: real model geometry with flow along the actual pipe centrelines, bends, and elevations (useful for client demos and HAZOP node walkthroughs). Needs a metre-unit `.nwd` and Navisworks Manage.

Make the 2D page first. It answers "does it work"; the 3D page answers "where is it and how is it actually routed". Skip the 3D page if the user did not ask to see the layout.

## Files

- `scripts/`: PowerShell 5.1 and C#. No Python or Node is needed.
- `assets/engine3d.html`: generic 3D page. Do not put project content in it.
- `assets/starter/`: empty job to copy. `assets/example/`: a fictional chemical dosing example (synthetic tags, coordinates and numbers); read its `scene.js` when you need a pattern for injection points, trapped sections or tanks.
- `references/inputs-and-checks.md`: read before collecting data or writing `calc.js`.
- `references/job-and-scene.md`: read before writing `job.json` or `scene.js`.
- `references/troubleshooting.md`: read when a step gives an odd result.

To update an existing demo, edit the task folder's `scene\` files and run only `pack.ps1` (if the extracted model and ISO data are already in `work\`).

## Workflow

### 1. Collect inputs

Find the files through the project's own index, not by scanning folders. Build a table: parameter, value, unit, file, revision, page. Read the drawings themselves for flow direction, valve tags and set points. Set `$skill` to this skill's directory path, then render pages or pull text as needed:

```powershell
$skill = '<path-to-piping-flow-sim>'
# Render scanned/complex PDFs (list lines: id|width|pages|split|path)
& "$skill\scripts\render_pdf.ps1" -ListFile list.txt -Out work\img
# Pull vector text directly from a PDF
Add-Type -Path "$skill\scripts\PdfText.cs"; [PdfText]::Read('C:\path\to\dwg.pdf') | Select-Object -First 40
```

When P&ID, line list and vendor data disagree, keep every value with its source and list the conflict. Choosing one silently hides the finding the user most needs.

### 2. Decide the cases

Cover normal operation, minimum flow, each automatic start or stop condition, maximum pressure, blocked outlet or trapped section, first fill, and the vendor's known weak points. For each case work out what starts the equipment before asking whether it can deliver; a pump that never receives its start signal is a common real failure.

### 3. Write `calc.js`

Copy `assets/starter/` to a task folder in the project workspace. Fill `scene/calc.js`. Every number needs a source or the label 假设 on the page. Check one case by hand and compare.

### 4. Make the 2D page

Copy `assets/example/scene/page2d.html` into your task's `scene/page2d.html` and adapt its schematic, plan layout, labels and result bindings to match your `calc.js` (note: the example 2D page expects example fields such as `O.m` and `O.h1`, so it will not run directly against the minimal `starter/calc.js` without editing). Draw the plan view using actual pipe routing and bends from the model/ISOs—not straight dashed shortcuts—so the layout stays faithful for client walkthroughs and HAZOP review. Keep `__CALC__` where the calculation goes. Run `pack.ps1` (or `pack.ps1 -Only2D` if `page3d` is already configured), then verify as in step 7.

### 5. Get geometry from the model

```powershell
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode find -Tokens 'SKID-1','TK-A'
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode tree -Path 'AllUnits','Unit01.nwd' -Depth 3
& "$skill\scripts\nw_run.ps1" -Job job.json -Mode dump
```

Call scripts with `&` inside PowerShell (if invoking via `powershell -File`, pass comma-separated lists as one quoted string, e.g. `-Tokens 'SKID-1,TK-A'`). `find` locates equipment, `tree` shows the names to put in `dump`. Each run opens its own Navisworks, reads only, and closes it. Run them in the background; loading takes seconds to minutes and vendor packages about 2 minutes. Read `work\geo.log` and `work\run.log` afterwards and check the exit code: `ERR` means an exception or non-metre model, `LIMIT` means a file is incomplete, `NONE` means the path or pattern matched nothing.

Then check the lines against the drawings:

```powershell
& "$skill\scripts\iso_check.ps1" -Job job.json
```

Points off by more than 30 mm, lines without an ISO, and length differences are findings. Look at each before going on; do not raise the tolerance to make them pass. (If no ISOs are available yet, leave `iso_dir` empty or pointing to an empty folder—`iso_check.ps1` still writes `work\linetab.txt` from the model so 3D packing can proceed, and you must state in the report that ISO verification was not done.)

### 6. Routes, scene, packing

Fill `routes` in `job.json` and run `build3d.ps1 -RoutesOnly` until every route is found, then without the switch. Compare the printed `tags` with the P&ID and verify the 3D bends, elevations, high/low points, and valve/check-valve/sample-point order against the ISOs—for HAZOP and client demos, routing fidelity is mandatory. A route may be geometrically valid and still wrong; for example, a low-flow recirculation path may take the large control valve branch instead of the small one.

Add `page3d` to `job.json` (see `references/job-and-scene.md` or `assets/example/job.json`), fill `scene/scene.js` and `scene/notes.html`, then run `pack.ps1`.

### 7. Verify in a browser

Open the page from inside the project folder and check:

- **2D page (`window.SIM`)**: no console errors; step through `SIM.go(i); SIM.seek(s)` for every case and verify verdicts and `SIM.calc(i, SIM.def(i), station)` match your hand check;
- **Slider boundary sweep**: drag key sliders (zero flow, low/high pressure, max temperature + temperature rise, analyzer extremes) and confirm the verdict badge (`成功/临界/失败`) never contradicts the explanation text (`why()`);
- **3D page (`window.V3`)**: no console errors, `V3.st().ready` is true and `V3.st().err` is null; every case verdict matches your hand check and the 2D page; `V3.go(i); V3.seek(s)` at early, middle and late times confirms the right pump, branch, bends, and isolation boundary are animated (consistent with the text), and clicking the follow button runs without error;
- **Visual screenshots**: capture and visually inspect the **2D main schematic (`#stage`)**, **2D plan view (`#plan`)**, and each **3D view** on both wide and narrow panes—check specifically for overlapping labels, text crossed by risers/pipes, and parallel pipes colliding.

Animation does not run in a hidden browser pane. Test the numbers through `SIM` / `V3`, and use screenshots for the picture.

### 8. Report

Lead with what works and what fails, then the reason and the fix. List separately: conflicts between documents, assumptions that could change a verdict, and what was not modelled. State which station the result covers; one station's model does not prove the others.

## Judgement rules

These lessons from past work apply to every job:

- **Routing and HAZOP fidelity**: never draw schematic straight shortcuts as if they were real plant layout; actual bends, risers, isolation boundaries, and check/relief/sample-point order must match the model and ISOs.
- **Temperature and weather**: use the site's own data (the station's nearest city, applicable meteorological standard, project basis of design), never a round guess.
- **Upper estimates**: say when a figure is a conservative maximum, and what lowers it. A bare number reads as a prediction.
- **Name the equipment**: "停泵" is ambiguous when there are dosing and water supply pumps.
- **Code clauses**: confirm the clause applies to this service before citing it.
- **Changing a default**: change it in `calc.js` and re-pack both pages, then search the notes and texts for the old number.
- **Vendor files not on disk**: ask or fetch only the named document; do not bulk download.

Pages contain project data. Keep them local unless the user asks to publish.
