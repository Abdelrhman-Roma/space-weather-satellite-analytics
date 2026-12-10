# Implementation plan

1. Audit notebooks 01 and 02 and the prepared CSV. Check UTC order, uniqueness, minute cadence, missing values and backward weather coverage. Keep the original inputs byte-for-byte intact.
2. In notebook 03, predict total array power exactly five minutes after each issue time. Build timed lags and trailing means, compare zero-lag and delayed relationships on training data, and measure feature construction cost. Exclude direct electrical components from the forecasting inputs. Compare telemetry-only, weather-only and combined features.
3. In notebook 04, benchmark persistence, Random Forest and histogram gradient boosting. Use May 1–18 for training, May 19–22 for validation and May 23 onward for testing, all UTC. Drop examples whose labels cross a split boundary. Select configurations by validation MAE and keep the test period sealed until evaluation.
4. In notebook 05, report test MAE, RMSE, R² and baseline-relative improvement. Plot predictions, residuals and difficult conditions. Use the telemetry model selected on validation for focused diagnostics.
5. In notebook 06, compare paired absolute errors with a time-dependent uncertainty estimate and explain the results in Watts and as a fraction of typical array output.
6. In notebook 07, compare geomagnetic conditions using a predetermined SYM-H threshold, examining both panels, all three electrical measurements and delayed relationships. Document confounding and limited event coverage.
7. Record decisions and trade-offs, build a final presentation from saved notebook outputs, and execute the notebooks with fresh kernels. Run notebook 02 in a scratch copy because its last cell writes the prepared CSV.
