# Space Weather & Satellite Solar Array Telemetry Analytics

This project forecasts the sum of two solar panels' power five minutes ahead and investigates its relationship with geomagnetic conditions. The input covers one satellite from May 1 through May 27, 2024. All timestamps use UTC.

## Reproduce locally

Use Python 3.12. From the repository root in PowerShell, run:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run_notebooks.py --save-outputs
.\.venv\Scripts\python.exe audit_results.py
```

In VS Code, select the interpreter at `.venv\Scripts\python.exe` and use it as the notebook kernel. The runner starts a fresh kernel for every notebook. It runs 01 and 02 in a scratch copy, compares the regenerated CSV values with the supplied CSV, then runs 03–07 in order. Notebook 02 writes the prepared CSV, so use the runner to verify preparation while protecting the supplied file. To regenerate only the modeling stages, add `--start 3`.

The inputs are `data/raw/RAW_Satellite_Power_Panel1_Panel2_May2024.csv` and the `goess_part_flux_P5M` worksheet in `data/raw/All_spaceweather_5M.xlsx`. Notebook 02 produces `data/processed/satellite_spaceweather_prepared.csv`. Notebook 03 creates the separate `modeling_table.csv`.

## Project walkthrough

| Notebook | What it does |
|---|---|
| 01 Data understanding | Inspects sampling, data quality and electrical consistency. |
| 02 Data preparation | Cleans and aligns the telemetry and weather feeds. |
| 03 Feature engineering | Audits alignment, constructs issue-time features, measures cost and records splits. |
| 04 Model development | Compares feature sets and selects Random Forest and Histogram Gradient Boosting on validation. |
| 05 Model evaluation | Compares against persistence on the held-out dates and diagnoses large errors. |
| 06 Statistical validation | Estimates uncertainty for the paired MAE difference. |
| 07 Space weather bonus | Compares both panels under different geomagnetic conditions and delays. |

The [implementation plan](PLAN.md) maps stages to the requirements. The [technical decision log](TECHNICAL_DECISIONS.md) records alternatives, complexity and limitations. The [quality audit](QUALITY_AUDIT.md) maps requirements to verified results and lists the intended Git paths. The [final presentation](presentation/Space_Weather_Satellite_Analytics.pptx) includes speaker notes and uses outputs saved under [results](results).

The notebook runner regenerates the modeling table, fitted models and per-minute predictions locally. The audit script checks those outputs against the source data, recalculates the statistics, and checks the submitted slide chart.

To rebuild the deck with the Codex presentation runtime, set `CODEX_ARTIFACT_MODULE` to the absolute path to `@oai/artifact-tool/dist/artifact_tool.mjs` and run `build_presentation.mjs` with that runtime's Node executable. The default output is a draft under `.presentation-build/`. For a validated PowerPoint with an embedded chart workbook, also set `CODEX_PRESENTATION_FINALIZER` to the presentation skill's `container_tools/artifact_tool_utils.mjs`, `CODEX_PRESENTATION_PYTHON` to the virtual environment's Python executable, and `RUNTIME_NODE_MODULES` to the runtime's `node_modules` directory. This writes `presentation/Space_Weather_Satellite_Analytics.rebuilt.pptx` unless you set `CODEX_FINAL_PPTX` to another new file.

## Findings

- The held-out period contains 7,191 forecasts. Persistence had the lowest MAE at **0.652 W**. Random Forest had **0.699 W MAE** and **1.189 W RMSE**, compared with **1.506 W RMSE** for persistence. Histogram Boosting had **0.701 W MAE** and **1.194 W RMSE**.
- During power changes of at least 1 W, Random Forest reduced MAE from **4.118 W** to **2.566 W**. On smaller changes persistence had lower MAE. A model choice depends on how costly the larger errors are.
- Random Forest's paired MAE increase was **0.047 W** with a **95% HAC interval of 0.033–0.060 W**. This analysis covers one holdout period. Mission-specific error tolerances and additional periods would be needed for deployment.
- Mean total power was **0.016 W lower** during disturbed hours than during quiet-reference hours. The approximate **95% interval was −0.073 to +0.040 W**. Both panels showed small differences with intervals that crossed zero. This dataset offers insufficient evidence of a dependable decline.

The weather-assisted backtest assumes weather readings are available five minutes after their measurement timestamp. Actual publication times were unavailable, so use the telemetry-only models for the primary forecasting comparison. The bonus analysis includes retrospective measurements and does not identify a causal effect of weather.

Background on the [SYM-H storm thresholds](https://repository.library.noaa.gov/view/noaa/53516/noaa_53516_DS1.pdf).
