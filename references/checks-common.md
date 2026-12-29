# Common Process & Piping Checks

## 1. Authoritative Input Sources

| Input | First source | Cross-check |
|---|---|---|
| Flow path, valve/instrument tags, NO/NC state | P&ID | ISO, plot plan, 3D model |
| Design/operating pressure & temperature, pipe class | Line list (LDT) | P&ID, ISO title block, PMS |
| Start/stop logic, interlocks, set points | Control narrative, C&E matrix | P&ID, instrument datasheet |
| Pump H-Q curve, NPSHr, min continuous flow, shutoff head | Vendor pump datasheet & curve | Company pump datasheet |
| Control valve Cv, rangeability, backpressure | Valve datasheet & sizing sheet | Control narrative, P&ID |
| Relief valve set pressure, backpressure, orifice | PSV datasheet / relief study | P&ID, LDT, skid P&ID |
| Pipe length, elevations, high/low points | ISO drawings, plot plan, 3D model | `lines.csv` |
| Material pressure-temperature rating | ASME B16.5 / vendor catalogue / PMS | Applicable piping class |
| Ambient / solar temperature range | Site meteorological basis of design | Nearest city climate record |

Relief valves, check valves, and vents inside vendor skids often appear only on the **skid P&ID**—check it before claiming a device is missing.

## 2. Extraction Confirmation Table (Human-in-the-Loop Gate)

Before finalizing `calc.js`, present extracted inputs in this format so the engineer only needs to resolve conflicts and verdict-critical gaps:

| 参数键 | 参数名称 | 数值 | 单位 | 来源文件 | 版本/页码 | 状态 |
|---|---|---|---|---|---|---|
| `dp` | 下游设计压力 | 1600 | kPag | LDT | Rev B p.4 | `confirmed` |
| `loss` | 局部压降估算 | 15 | kPa | 工程估算 | — | `assumed` |
| `p_in` | 吸入压力 | 10 / 40 | kPag | PFD vs 泵表 | Rev A / Rev 0 | `conflict` |

Allowed `status` values in `PAR[k][5]`:
- `confirmed`: verified from an authoritative project document.
- `assumed`: explicit engineering assumption (must be stated on the page with sensitivity/impact).
- `unconfirmed` | `missing` | `conflict`: blocks dependent checks and forces **`na`（资料不足）**.

## 3. Verdicts & Missing-Data Guardrail

- **`fail` (rank 3)**: design limit exceeded or required process function not achieved.
- **`na` (rank 2, 资料不足)**: one or more required inputs for that check are `undefined` / `null` / `''` / `NaN` / `unconfirmed` / `missing` / `conflict`. Never coerce missing inputs to `0` or allow a failed comparison to fall through to `ok`.
- **`edge` (rank 1)**: works within margin, relies on an unreliable signal, or relies on active relief protection within downstream design pressure.
- **`ok` (rank 0)**: meets criteria with confirmed or explicitly assumed inputs.
- **`note` (rank 0)**: informational reminder; does not change overall verdict.

Overall verdict priority: **`fail (3) > na (2) > edge (1) > ok (0) = note (0)`**.

## 4. Core Centrifugal Pump & Piping Formulas (with Scope & Worked Examples)

All formulas below assume **incompressible, single-phase Newtonian liquid**, steady flow, and consistent SI units (`ρ` in kg/m³, `g = 9.81 m/s²`, `P` in Pa or kPa, `H` in m, `Q` in m³/s unless noted). They are for rapid engineering screening and do not replace certified hydraulic software or formal signed calculations.

### Formula 1 — Static Head (`H_stat`)
$$H_{\text{stat}} = (Z_2 - Z_1) + \frac{P_2 - P_1}{\rho g}$$
- **Scope**: steady liquid transfer between suction surface/reference `(Z_1, P_1)` and receiving point `(Z_2, P_2)`. Neglects velocity-head difference between large vessels.
- **Worked example** (`example-pump` default): `Z_1 = 3.0 m` (tank liquid surface `h_s`), `Z_2 = 18.0 m` (elevated vessel nozzle), `P_1 = 0 kPag` (atmospheric tank), `P_2 = 150 kPag`, `ρ = 1000 kg/m³`.
  - `H_stat = (18.0 - 3.0) + (150000 - 0) / (1000 × 9.81) = 15.0 + 15.29 = 30.29 m`.

### Formula 2 — Friction & Minor Head Loss (`H_f`)
$$H_f = \left(f \frac{L}{D} + \sum K\right) \frac{v^2}{2g}, \quad v = \frac{4 Q}{\pi D^2}$$
- **Scope**: single-phase turbulent flow in full circular pipe (`f` Darcy friction factor, e.g., `0.018–0.022` for commercial carbon steel in fully rough/transition water service; verify Reynolds number & pipe roughness for viscous fluids).
- **Worked example** (`example-pump` discharge DN100 Sch 40, `D = 0.1023 m`, `L = 65 m`, `f = 0.020`, `ΣK = 8.0`, `Q = 60 m³/h = 0.01667 m³/s`):
  - `v = 4 × 0.01667 / (π × 0.1023²) = 2.028 m/s`.
  - `H_f = (0.020 × 65 / 0.1023 + 8.0) × 2.028² / (2 × 9.81) = (12.71 + 8.0) × 0.2096 = 4.34 m`.

### Formula 3 — Pump Curve vs. System Curve Operating Point (`Q_op`, `H_op`)
With quadratic pump curve $H_p(Q_{\text{pump}}) = H_0 - k_p (Q_{\text{proc}} + Q_{\text{rec}})^2$ and system curve $H_{\text{sys}}(Q_{\text{proc}}) = H_{\text{stat,eff}} + k_{\text{sys}} Q_{\text{proc}}^2$ (using `Q` in m³/h):
- If $H_0 - k_p Q_{\text{rec}}^2 \le H_{\text{stat,eff}}$: no forward operating point (`Q_proc = 0`, check valve closed, pump only circulates `Q_rec`).
- Otherwise solve the coupled quadratic $(k_p + k_{\text{sys}})Q_{\text{proc}}^2 + (2 k_p Q_{\text{rec}})Q_{\text{proc}} + (k_p Q_{\text{rec}}^2 + H_{\text{stat,eff}} - H_0) = 0$ for the positive root `Q_proc`, with `Q_pump = Q_proc + Q_rec` and `H_op = H_0 - k_p Q_pump^2`. (When `Q_rec = 0`, this simplifies to $Q_{\text{proc}} = \sqrt{(H_0 - H_{\text{stat,eff}})/(k_p + k_{\text{sys}})}$.)
- **Scope**: flat-to-rising centrifugal pump curve (no droop/instability region), fixed speed, single-phase liquid, constant `f` approximation near rated flow.
- **Worked example** (`example-pump`): `H_0 = 58 m`, rated `(60 m³/h, 45 m)` -> `k_p = (58 - 45)/60² = 0.003611 m/(m³/h)²`; system `H_stat = 30.29 m`, `k_sys = 4.95 / 60² = 0.001375 m/(m³/h)²` (incl. suction + discharge). With `Q_rec = 0` and control valve ΔP = 80 kPa (`8.15 m`), `H_stat,eff = 38.45 m`, `Q_proc = sqrt(19.55 / 0.004986) = 62.6 m³/h`, `H_op = 43.8 m`. If `Q_rec = 30 m³/h` is opened in the same case, coupled solution yields `Q_proc = 39.5 m³/h`, `Q_pump = 69.5 m³/h`, `H_op = 40.6 m`.

### Formula 4 — NPSHa vs. NPSHr
$$\text{NPSH}_a = \frac{P_{\text{atm}} + P_1 - P_v}{\rho g} + (Z_{\text{liq}} - Z_{\text{pump}}) - H_{f,\text{suc}}$$
- **Scope**: flooded suction (`Z_liq > Z_pump`) or suction lift (`Z_liq < Z_pump`), single-component liquid at pumping temperature `T` with vapor pressure `P_v(T)`. Typical screening margin: `NPSHa - NPSHr ≥ 1.0 m` (`ok`), `0.5–1.0 m` (`edge`), `< 0.5 m` or `NPSHa < NPSHr` (`fail`).
- **Worked example** (`example-pump` at `30 °C`, `P_atm = 101.3 kPa`, `P_1 = 0 kPag`, `P_v = 4.23 kPa`, `hs = 3.0 m`, `Z_pump = 0.5 m` -> `Z_liq - Z_pump = 2.5 m`, `H_{f,suc} = 0.35 m`, `NPSHr = 3.2 m`):
  - `NPSHa = (101.3 + 0 - 4.23) / 9.81 + 2.5 - 0.35 = 9.89 + 2.5 - 0.35 = 12.04 m` (margin `8.84 m` >> `1.0 m`, `ok`). If hot water `85 °C` (`P_v = 57.7 kPa`) and low tank level `hs = 0.9 m` (`Z_liq - Z_pump = 0.4 m`) with fouled strainer (`H_{f,suc} = 1.8 m`): `NPSHa = 4.44 + 0.4 - 1.8 = 3.04 m < 3.2 m` (`fail`, cavitation!).

### Formula 5 — Minimum Continuous Stable Flow (`Q_min`)
$$Q_{\text{pump}} = Q_{\text{proc}} + Q_{\text{rec}} \ge Q_{\text{min}}$$
- **Scope**: centrifugal pumps require minimum continuous flow (thermal & hydraulic stability) to avoid recirculation damage and casing overheating. When process demand drops below `Q_min`, an open minimum-flow recirculation branch (`Q_rec`) must keep `Q_pump ≥ Q_min`.
- **Worked example**: `Q_min = 20 m³/h`. If downstream valve throttles process flow to `Q_proc = 8 m³/h` and min-flow branch supplies `Q_rec = 18 m³/h`, `Q_pump = 26 m³/h ≥ 20 m³/h` (`ok`). If min-flow branch is isolated (`Q_rec = 0`), `Q_pump = 8 m³/h < 20 m³/h` (`fail`).

### Formula 6 — Shutoff Pressure, Relief Setting & Downstream Design Pressure
$$P_{\text{shutoff}} = P_{\text{suc,max}} + \rho g H_0$$
- **Scope**: blocked-outlet screening for centrifugal pumps (`P_suc,max` = max suction pressure at high tank level + max upstream pressure; `H_0` = shutoff head at max impeller/speed).
- **Important engineering distinction** (never treat `P_shutoff > P_set` blindly as `fail`):
  1. `P_set > DP` -> **`fail`** (relief valve cannot protect downstream piping/equipment).
  2. In a **normal operating case**, if operating discharge pressure exceeds `0.9 × P_set` -> **`edge`** (reseat margin risk); if it exceeds `P_set` -> **`fail`** (PSV lifts during normal operation).
  3. In a **blocked-outlet / relief-protection case**, `P_shutoff > P_set` is the expected overpressure trigger: if `P_set ≤ DP` and the relief path is open, downstream is protected (**`edge`**, remind engineer to verify relief orifice capacity & backpressure); if no relief exists or `P_set > DP`, downstream overpressures (**`fail`**).
- **Worked example** (`example-pump` blocked-outlet at high tank level `hs = 4.5 m`, `Z_pump = 0.5 m`): `P_suc,max = 9.81 × 4.0 = 39.2 kPag`; `H_0 = 58 m`, `ρ = 1000 kg/m³` -> `P_shutoff = 39.2 + 569.0 = 608.2 kPag`. With `DP = 620 kPag` and `P_set = 590 kPag`: `P_set (590) ≤ DP (620)` and `P_shutoff (608.2) > P_set (590)` -> under blocked outlet, PSV lifts at 590 kPag and protects downstream (`edge` with relief sizing reminder). If `P_set = 650 kPag > DP (620)` -> `fail`!

## 5. Other Common Piping Checks

- **Trapped liquid solar/thermal expansion**: `dP/dT = (β_liquid − 3α_pipe) / (1/K_liquid + D/(E·t))`. Always state applicability limits (worst-case zero gas, closed at cool morning hour; gas pockets reduce rise sharply; report sensitivity range).
- **Flowmeter turndown**: dP meters degrade sharply below ~10% of full flow (`dP < 1%` of span). Flag as `edge` when an interlock depends on a low-end dP reading.
- **Control valve backpressure**: verify actual downstream pressure (e.g., discharging to an atmospheric tank) against sizing assumptions to flag choking or cavitation risk.
