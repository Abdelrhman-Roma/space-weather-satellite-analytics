# Final project quality audit

Audited on 10 December 2026 on the local `modeling-and-analysis` branch. The checklist uses sections 1–7 and 9 of the Course Challenge and sections 1–8 of the Remaining Work Roadmap. Both PDFs are kept in the local workspace.

**Status key** — Satisfied means implemented and verified. Partial means an intended analytical scope is limited by the available evidence. Missing means an expected deliverable is absent.

## Requirements checklist

| Requirement | Status | Evidence |
|---|---|---|
| Course §1. Define the satellite power problem, engineering context and analytical objective. | Satisfied | README, notebook 03 and presentation slides 1–2. Target is the sum of two panels' power in Watts five minutes after issue time. |
| Course §2. Describe data structure, types, variables, units and sampling. | Satisfied | Notebook 01 loads both specified inputs, reports shapes and dtypes, inspects unit-bearing fields and compares the one-minute and five-minute cadences. |
| Course §2. Inspect missing values, duplicate or invalid timestamps, anomalies and physical consistency. | Satisfied | Notebooks 01–02 inspect placeholders, sentinel values and timestamps. Notebook 01 compares voltage × current with panel power and compares the panel sum with total power. |
| Course §2. Document preparation, alternatives, and before-and-after coverage and quality. | Satisfied | Notebook 02 documents exact versus backward matching, sentinel treatment, timestamp exclusions and tolerance. Notebook 03 verifies post-join offsets, 38,861 matches and 15 missing matches. Scratch execution regenerates the supplied CSV values. |
| Course §3 / Roadmap §2. Inspect prepared data, define target, engineer temporal variables and examine relationships. | Satisfied | Notebook 03 audits missingness, chronological order and cadence, measures training-only rank correlations, constructs lags, trailing means and a short-term change, and compares zero-lag with delayed weather relationships. |
| Course §3 / Roadmap §2. Address scale, relevance, redundancy and alternative feature sets. | Satisfied | Notebooks 03–04 explain feature units and tree scale invariance, show strongly related feature pairs, and compare current-only, reduced history, full history, weather-only and combined sets. |
| Course §3 / Roadmap §2. Analyze time and space complexity and save the feature table. | Satisfied | Notebook 03 records batch memory and construction time and regenerates `data/processed/modeling_table.csv`. Notebook 04 times candidate fits. The decision log documents complexity for construction, screening and fitting. |
| Course §4 / Roadmap §3. Reference model and at least two advanced approaches. | Satisfied | Notebook 04 implements persistence, Random Forest and Histogram Gradient Boosting. It describes alternatives, rationale, parameters, timing, resource use and operational restrictions. |
| Course §4 / Roadmap §3. Chronological split and leakage prevention in training, preprocessing, tuning and evaluation. | Satisfied | May 1–18 training, May 19–22 validation and May 23–27 testing, with 25,825, 5,755 and 7,191 rows. A five-minute embargo on issue times at development boundaries prevents labels crossing into later splits. An independent audit verifies the input lineage and training medians. |
| Roadmap §2. Ensure weather-assisted predictors are operationally available. | Partial | Timestamp lineage is causal under the declared five-minute availability assumption. Weather publication and revision timestamps are unavailable, so the weather-assisted results remain retrospective. Primary forecasts use telemetry alone. |
| Course §5 / Roadmap §4. Compare held-out MAE, RMSE and R², relative performance and engineering meaning. | Satisfied | Notebook 05 uses the same 7,191 timestamps for each model. Persistence leads on MAE. Both telemetry ensembles reduce RMSE and transition MAE. |
| Course §5 / Roadmap §4. Diagnostics, difficult observations, data gaps and generalization. | Satisfied | Notebook 05 includes forecasts versus actuals, residual time and distribution plots, transition and actual-power slices, worst-error timestamps, weather coverage and reliability limits. |
| Course §5 / Roadmap §4. Assess forecasting accuracy across environmental conditions. | Partial | The test has 7,166 quiet, 25 intermediate and zero disturbed or weather-unmatched minutes. Quiet and intermediate metrics are saved. Disturbed-period forecast reliability and behavior under a weather-feed outage remain untested. |
| Course §6 / Roadmap §5. State hypotheses and quantify paired, time-dependent uncertainty. | Satisfied | Notebook 06 uses a two-sided paired MAE comparison with Bartlett Newey–West covariance, 120-minute main bandwidth, 30- and 240-minute sensitivity, and a leave-one-day-out diagnostic. It distinguishes statistical evidence from operational impact. |
| Course §7 / Roadmap §6. Define conditions and compare both panels, physical measurements, delays and operating subsets. | Satisfied | Notebook 07 defines quiet and disturbed SYM-H thresholds, compares both panels and combined power, evaluates 0-, 1- and 3-hour delays and active samples, and describes hourly HAC and Holm adjustments. It includes estimates, figures, whole-date influence and limitations. |
| Course §9 / Roadmap §7. Submit a presentation with problem, method, evidence, decisions and conclusions. | Satisfied | Ten slides cover these topics. Speaker notes explain metrics, the sign of the paired comparison, the bonus threshold source and the small voltage-only result. The native MAE chart matches the saved metrics. |
| Course §9 / Roadmap §7. Log decisions, alternatives, evidence, limits and computational costs. | Satisfied | `TECHNICAL_DECISIONS.md` covers preparation through statistical validation and includes time and space estimates for the important operations. |
| Course §9 / Roadmap §8. Ship and restart executable notebooks, preserve originals, and record paths, versions, seeds, parameters and boundaries. | Satisfied | `run_notebooks.py` ran 01–07 in fresh kernels. It uses scratch space for 01–02 and verifies the original CSV. Notebooks 01–02 and the three input files are byte-identical to a checkout of `main`. The README records the relative paths, Python 3.12 and the workbook sheet. |
| Roadmap §8. Regenerate slide figures, metrics and tables, and document results and limits. | Satisfied | Notebooks save all slide evidence. The build script regenerated the deck, and its finalization path embeds spreadsheet data for the editable chart. The audit script checks numerical outputs independently. |

There are no missing required deliverables. The two partial rows identify limitations in the supplied data and held-out period.

## Leakage and numerical verification

- **Preparation** — Notebook 02 applies fixed sentinel rules and matches only same-time or earlier weather measurements. It performs no backward fill, interpolation using future values or learned imputation. The scratch run independently reproduced the prepared CSV. Source weather aggregation and publication timing cannot be verified from the supplied workbook.
- **Features and labels** — The audit recalculates every saved lag and trailing mean from source timestamps and checks every target is at issue time plus five minutes. Current power is observed at issue time. Panel electrical components, future power and split/target columns are excluded from predictors. Earlier-period telemetry may supply test lags because it was observed before issue time.
- **Selection and training** — Training relationships use only training timestamps. Candidates fit a median imputer on training rows, score on validation and refit selections on train plus validation. No scaler is required for these tree estimators. Boosting early stopping is disabled. The independent audit checks selected configurations, fitted medians and forecasts against saved predictions. Test metrics are computed after model selection.
- **Forecast results** — NumPy and Pandas calculations reproduce model MAE, RMSE, R², relative MAE and transition scores. An independent Bartlett implementation reproduces all six paired HAC results. Omitting any one of five held-out UTC dates leaves the primary MAE gain negative, between −0.049 and −0.045 W. The gain is defined as baseline minus model error.
- **Weather results** — Independent design-matrix calculations reproduce all 42 contrasts, intervals, nominal probabilities and Holm-adjusted probabilities. The primary result is −0.016 W with a 95% interval of −0.073 to +0.040 W. The 48 disturbed hours fall on four dates. Omitting one disturbed date at a time moves the estimate between −0.036 and +0.008 W, including a change of sign. Nearby storm hours and storm dates are not independent events. Active-sample Panel 1 voltage is positively associated by roughly 5–7 mV, without a corresponding power finding.
- **Presentation** — Reviewed all ten exported slide renderings and their speaker notes. Verified layout, chart data, embedded workbook, slide counts and notes. PowerPoint-native playback was outside the rendering check. The exported file was re-imported and rendered with the presentation runtime.
- **Repeat execution** — A second run of 03–07 produced 20 byte-identical numerical and visual outputs. The validation scores and configurations matched after excluding measured wall-clock time. The fitted model binary was checked through predictions and fitted parameters.

## Corrections made during the audit

Added explicit training-feature redundancy evidence, quantified the holdout's weather coverage, added day-exclusion diagnostics to notebooks 06 and 07, documented complexity in the decision log, and added an independent verification script. Clarified the slide notes on the baseline comparison and weather results and made deck rebuilding preserve the submission artifact by default. Updated Git exclusions for reproducible intermediates and the local assignment PDFs.

## Exact commit manifest

These are the only paths recommended for the first commit on the modeling branch. The original files are already tracked on `main`.

```text
.gitignore
PLAN.md
QUALITY_AUDIT.md
README.md
TECHNICAL_DECISIONS.md
audit_results.py
build_presentation.mjs
run_notebooks.py
requirements.txt
notebooks/03_feature_engineering.ipynb
notebooks/04_model_development.ipynb
notebooks/05_model_evaluation.ipynb
notebooks/06_statistical_validation.ipynb
notebooks/07_space_weather_bonus.ipynb
presentation/Space_Weather_Satellite_Analytics.pptx
results/condition_mae.csv
results/daily_error_sensitivity.csv
results/feature_sets.json
results/input_missingness.csv
results/largest_errors.csv
results/model_comparison.png
results/model_selection.json
results/split_summary.csv
results/statistical_intervals.png
results/statistical_validation.csv
results/test_diagnostics.png
results/test_metrics.csv
results/training_relationships.csv
results/training_weather_lags.csv
results/training_weather_lags.png
results/validation_scores.csv
results/weather_associations.csv
results/weather_day_sensitivity.csv
results/weather_delays.png
results/weather_timeline.png
```

Keep local and ignored: `.venv/` (about 540 MiB), `.presentation-build/`, transient `.chart-data-*/`, Python/Jupyter caches, both assignment PDFs, `data/processed/modeling_table.csv` (9.31 MB), `results/fitted_models.joblib` (7.94 MB) and `results/test_predictions.csv` (0.82 MB). Every generated intermediate is recreated by the notebook runner. No files were staged, committed, pushed or merged.
