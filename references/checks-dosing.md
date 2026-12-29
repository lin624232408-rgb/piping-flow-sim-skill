# Chemical Dosing & Metering Pump Checks

Use alongside `references/checks-common.md` whenever reviewing a chemical dosing skid or positive-displacement metering pump system.

- **Start signal & interlock**: verify the measured main-line flow or pressure actually reaches the start set point in each operating mode, and check whether the flowmeter can read reliably at that flow (a dP meter reads poorly below ~10% of full flow, where dP is <1% of span).
- **Injection pressure vs. relief setting**:
  `P_req = P_line_at_injection + static_head + check_valve_and_quill_loss`
  Compare against `P_set` less reseat margin (typically 5–10% or vendor-specified psi). Note that relief valves and check valves inside a vendor dosing skid appear only on the **skid P&ID**.
- **Minimum differential pressure**: diaphragm/plunger metering pumps require a minimum discharge-to-suction differential (often ~15 psi / 1 bar) to prevent siphoning or over-delivery; if absent, check for a backpressure valve. Also check stroke percentage—running at very low stroke gives poor accuracy.
- **Dose concentration (ppm)**:
  `ppm = (Q_chem / Q_water) × weight_fraction × SG × 10^6 × species_conversion`
  Always state whether strength is by weight (% w/w) or volume (% v/v), and verify vendor **specific gravity (SG)**—a frequent datasheet error is using water's `1.0` instead of the chemical solution's actual SG.
- **Analyzer position & auxiliary interlocks**: a sample point just downstream of injection reads the freshly injected slug rather than bulk tank concentration, causing hunting/short-cycling. Check auxiliary interlocks (e.g., freezing the analyzer output when pH is out of range can latch dosing permanently on or off).
- **First fill time**: `t_fill = line_internal_volume / Q_pump`. Small-bore dosing lines (30–50 m) at tiny pump rates can take hours or days to prime.
- **Gas lock in pump head**: calculate compression ratio against trapped bubble volume (`V_max = V_stroke / (1 - P_suc / P_dis)`) for volatile or off-gassing chemicals (e.g., NaOCl).
- **Second pump head**: for duplex/common-drive metering skids, check where the idle head discharges when only one injection path is open.
- **Trapped chemical thermal expansion**: check whether an isolated section between skid check valve and injection shut-off valve has thermal relief, and compare trapped pressure + temperature against plastic piping/fitting pressure-temperature derating (do not extrapolate beyond vendor maximum temperature).
