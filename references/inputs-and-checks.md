# Inputs and checks

## Where each input comes from

| Input | First source | Cross-check |
|---|---|---|
| Flow path, valve and instrument tags, normally open or closed | P&ID | ISO, model |
| Design and operating pressure, temperature, class, test pressure | Line list (LDT) | P&ID, ISO title block |
| Start, stop and set points | Control narrative, cause and effect | P&ID, instrument data sheet |
| Valve range, which valve opens first | Valve data sheet, sizing calculation | Control narrative |
| Pump flow, head, relief setting, turndown | Vendor data sheet, skid P&ID | Company data sheet |
| Material rating at temperature | Vendor catalogue, PMS | Applicable standard |
| Pipe length, high and low points | ISO, model | - |
| Ambient range | Site meteorological standard, basis of design | Public climate data for the nearest city |

Relief valves, check valves and vents inside a vendor package appear only on the skid P&ID. Get that before saying one is missing.

A line list pressure and a relief valve setting on the same line should be consistent. If the valve opens above the line's design pressure, report it.

## Checks for dosing and small pumps

- **Start signal**: does the measured flow reach the start value in this case, and can the meter read it? A dP meter reads badly below about 10% of full flow, where dP is 1% of span.
- **Pressure to inject** = line pressure at the injection point + static head + check valve and quill loss. Compare with relief setting, less the reseat margin.
- **Minimum differential**: metering pumps need a minimum discharge-to-suction difference, or they over-deliver. Also check stroke percentage—operating a metering head at a very low stroke fraction gives poor dosing accuracy.
- **Control valve backpressure**: a control valve discharging to an atmospheric tank can see much lower downstream pressure than assumed in sizing, risking choked flow or cavitation.
- **Dose, ppm** = chemical flow / water flow × weight fraction × specific gravity × 10^6, times any conversion to the measured species. State whether a strength is by weight or volume, and verify the vendor's specific gravity (a common error is using water's 1.0 instead of the chemical solution's SG).
- **Analyzer position and interlocks**: a sample point just downstream of injection reads the injected dose, not the tank. Also check auxiliary interlocks (for example, freezing the analyzer reading when pH goes out of range can lock dosing permanently on or off).
- **First fill**: line volume / pump flow. Small pumps can take hours or days.
- **Gas in the pump head**: pressure reached when the stroke only compresses the bubble.
- **Second pump head**: where does its flow go when only one path is open?

## Trapped liquid heated by the sun

Find the section closed at both ends (check valve to shut-off valve) and what removes the pressure. Rise per °C:

`dP/dT = (β_liquid − 3α_pipe) / (1/K_liquid + D/(E·t))`

Worked fictional example (consistent SI units): suppose a 25 mm ID plastic pipe (`D = 25 mm`, wall `t = 4 mm`, modulus `E = 2.8 GPa`, linear expansion `α = 6.5×10⁻⁵ /°C`) holds an aqueous chemical (`β = 4.5×10⁻⁴ /°C`, bulk modulus `K = 2.2 GPa`). Then `β − 3α = 2.55×10⁻⁴ /°C`, `1/K + D/(E·t) = 0.455 + 2.232 = 2.687 GPa⁻¹`, giving `dP/dT ≈ 0.095 MPa/°C ≈ 14 psi/°C` (order of magnitude: a few to ~15 psi/°C for plastic pipe, much higher for stiffer metal pipe). Always report a sensitivity range rather than a single number because liquid expansion data vary and entrained gas changes the result sharply—trapped gas can cut the pressure rise substantially, depending on gas fraction and initial pressure.

Use a daily temperature swing measured at the site, and note applicability limits: if the section is isolated at the hottest afternoon hour it will not gain pressure that day; cold-season estimates using a constant expansion coefficient read high and should be presented as an upper bound; say clearly if solar gain is not included. Plastic conducts heat poorly but a small pipe still follows the day, so slow conduction delays the rise without preventing it.

## Verdicts

- `fail`: a limit is exceeded, or the function is not achieved.
- `edge`: works, but within the margin or on an unreliable signal.
- `note`: a reminder that does not change the verdict.

Each verdict text gives the reason, the numbers and one practical fix. Do not call a design wrong when the result rests on an assumption; say which value must be confirmed and by whom.
