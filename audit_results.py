"""Independently check feature timing, selected models and saved numerical evidence."""

import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import joblib
import numpy as np
import pandas as pd
from scipy.stats import norm
from threadpoolctl import threadpool_limits


ROOT = Path(__file__).resolve().parent
RESULTS = ROOT / "results"


def close(actual, expected):
    np.testing.assert_allclose(actual, expected, rtol=1e-9, atol=1e-11, equal_nan=True)


def hac(outcome, design, bandwidth):
    """OLS with Bartlett-weighted Newey–West covariance and normal inference."""
    inverse = np.linalg.inv(design.T @ design)
    coefficients = inverse @ (design.T @ outcome)
    scores = design * (outcome - design @ coefficients)[:, None]
    middle = scores.T @ scores
    for lag in range(1, bandwidth + 1):
        cross = scores[lag:].T @ scores[:-lag]
        middle += (1 - lag / (bandwidth + 1)) * (cross + cross.T)
    error = np.sqrt(np.diag(inverse @ middle @ inverse))
    interval = norm.ppf(.975) * error
    return np.column_stack((coefficients, coefficients - interval, coefficients + interval,
                            2 * norm.sf(np.abs(coefficients / error))))


def check_features(data, features, groups):
    minute = pd.Timedelta(minutes=1)
    assert data.index.is_unique and data.index.to_series().diff().iloc[1:].eq(minute).all()
    weather_time = data.spaceweather_timestamp_dt.dropna()
    assert (weather_time.index - weather_time).between(pd.Timedelta(0), 4 * minute).all()
    issued = features.issued_at
    assert issued.is_unique and issued.is_monotonic_increasing
    assert features.target_at.sub(issued).eq(5 * minute).all()
    assert dict(features.groupby("split").size()) == {"train": 25825, "validation": 5755, "test": 7191}
    for previous, following in [("train", "validation"), ("validation", "test")]:
        assert features.loc[features.split.eq(previous), "target_at"].max() < issued[features.split.eq(following)].min()
    power = data.Total_Solar_Power_W
    close(features.actual_w, power.reindex(features.target_at))
    close(features.power_now, power.reindex(issued))
    for column in groups["telemetry"]:
        if column.startswith("power_lag_"):
            delay = int(column.rsplit("_", 1)[1])
            close(features[column], power.reindex(issued - delay * minute))
        if column.startswith("mean_"):
            window = int(column.rsplit("_", 1)[1])
            expected = np.mean([power.reindex(issued - lag * minute) for lag in range(window)], axis=0)
            close(features[column], expected)
    close(features.change_5, features.power_now - features.power_lag_5)
    for column in groups["weather"]:
        measurement, _, delay_text = column.rpartition("_lag_")
        delay = int(delay_text)
        close(features[column], data[measurement].reindex(issued - delay * minute))
    assert set(groups["combined"]) == set(groups["telemetry"]) | set(groups["weather"])
    print("Verified exact labels, lagged values, trailing means and disjoint periods.")


def check_models(features, groups, predictions):
    selection = json.loads((RESULTS / "model_selection.json").read_text())
    scores = pd.read_csv(RESULTS / "validation_scores.csv").sort_values("validation_mae_w")
    models = joblib.load(RESULTS / "fitted_models.joblib")
    development = features[features.split.isin(["train", "validation"])]
    test = features[features.split.eq("test")]
    pd.testing.assert_series_equal(predictions.target_at, test.target_at.reset_index(drop=True))
    close(predictions.actual_w, test.actual_w)
    close(predictions.Persistence, test.power_now)
    for name, (columns, model) in models.items():
        selected = selection[name]
        candidates = (scores[scores.group.isin(["weather", "combined"])] if name == "Weather experiment"
                      else scores[scores.group.isin(["current", "short_history", "telemetry"]) & scores.algorithm.eq(name)])
        winner = candidates.iloc[0]
        assert (selected["group"], selected["algorithm"], selected["size"]) == (
            winner["group"], winner["algorithm"], winner["size"])
        close(selected["validation_mae_w"], winner.validation_mae_w)
        assert columns == groups[selected["group"]]
        expected_size = model.steps[-1][1].get_params()["max_depth" if selected["algorithm"] == "Random Forest"
                                                         else "max_leaf_nodes"]
        assert expected_size == winner["size"]
        close(model.steps[0][1].statistics_, development[columns].median())
        with threadpool_limits(limits=2):
            close(predictions[name], np.maximum(0, model.predict(test[columns])))

    residuals = predictions.drop(columns=["issued_at", "target_at", "actual_w"]).sub(predictions.actual_w, axis=0)
    errors = residuals.abs()
    metrics = pd.read_csv(RESULTS / "test_metrics.csv").set_index("model")
    close(metrics.mae_w, errors.mean().loc[metrics.index])
    close(metrics.rmse_w, np.sqrt(residuals.pow(2).mean()).loc[metrics.index])
    close(metrics.r2, 1 - residuals.pow(2).sum().loc[metrics.index]
          / ((predictions.actual_w - predictions.actual_w.mean()) ** 2).sum())
    close(metrics.mae_improvement_pct, 100 * (1 - metrics.mae_w / metrics.mae_w["Persistence"]))
    transitions = (test.actual_w - test.power_now).abs().to_numpy() >= 1
    condition = pd.read_csv(RESULTS / "condition_mae.csv").set_index(["condition", "level"])
    for key, mask in [(">=1 W", transitions), ("<1 W", ~transitions)]:
        row = condition.loc[("power transition", key)]
        assert row["count"] == mask.sum()
        close(row[errors.columns].astype(float), errors[mask].mean())
    for row in pd.read_csv(RESULTS / "statistical_validation.csv").itertuples():
        difference = (errors.Persistence - errors[row.model]).to_numpy()
        result = hac(difference, np.ones((len(difference), 1)), row.bandwidth_min)[0]
        close(result, [row.mae_gain_w, row.ci_low_w, row.ci_high_w, row.p_value])
    print("Verified validation choices, fitted medians, forecasts, test scores, transition slices and paired HAC inference.")


def check_weather(data):
    weather = data.SYM_H.resample("h").median()
    complete = data.Total_Solar_Power_W.resample("h").size().eq(60)
    effects = pd.read_csv(RESULTS / "weather_associations.csv")
    for (subset, delay), rows in effects.groupby(["subset", "delay_hours"]):
        source = data if subset == "All" else data[data.Total_Solar_Power_W.gt(.25)]
        timed_weather = weather.shift(delay)
        keep = complete & timed_weather.notna()
        exposed = timed_weather[keep]
        design = np.column_stack((np.ones(len(exposed)), exposed <= -100,
                                  (exposed > -100) & (exposed <= -50)))
        for row in rows.itertuples():
            outcome = source[row.quantity].resample("h").mean()[keep].to_numpy()
            result = hac(outcome, design, 24)[1]
            assert row.quiet_hours == (exposed > -50).sum()
            assert row.disturbed_hours == (exposed <= -100).sum()
            close(row.quiet_mean, outcome[exposed > -50].mean())
            close(result, [row.difference, row.ci_low, row.ci_high, row.p_value])
    order = np.argsort(effects.p_value.to_numpy())
    adjusted = np.maximum.accumulate(effects.p_value.to_numpy()[order] * np.arange(len(order), 0, -1))
    close(effects.holm_p_value.to_numpy()[order], np.minimum(1, adjusted))
    print("Verified all 42 weather comparisons and Holm-adjusted probabilities.")


def check_deck():
    file = ROOT / "presentation/Space_Weather_Satellite_Analytics.pptx"
    ns = {"c": "http://schemas.openxmlformats.org/drawingml/2006/chart",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(file) as deck:
        assert deck.testzip() is None
        slides = [name for name in deck.namelist() if name.startswith("ppt/slides/slide") and name.endswith(".xml")]
        notes = [name for name in deck.namelist() if name.startswith("ppt/notesSlides/notesSlide") and name.endswith(".xml")]
        assert len(slides) == len(notes) == 10
        for name in notes:
            assert any(element.text and len(element.text.strip()) > 30
                       for element in ElementTree.fromstring(deck.read(name)).findall(".//a:t", ns))
        chart_name = next(name for name in deck.namelist() if "/charts/chart" in name and name.endswith(".xml"))
        chart = ElementTree.fromstring(deck.read(chart_name))
        values = [float(value.text) for value in chart.findall(".//c:val//c:pt/c:v", ns)]
        assert len(values) == 4
        close(values, pd.read_csv(RESULTS / "test_metrics.csv").mae_w.round(3))
        assert any(name.startswith("ppt/embeddings/") and name.endswith(".xlsx") for name in deck.namelist())
    print("Verified slide and speaker-note counts, embedded chart workbook and displayed MAE values.")


def main():
    data = pd.read_csv(ROOT / "data/processed/satellite_spaceweather_prepared.csv",
                       parse_dates=["timestamp_dt", "spaceweather_timestamp_dt"]).set_index("timestamp_dt")
    features = pd.read_csv(ROOT / "data/processed/modeling_table.csv", parse_dates=["issued_at", "target_at"])
    predictions = pd.read_csv(RESULTS / "test_predictions.csv", parse_dates=["issued_at", "target_at"])
    groups = json.loads((RESULTS / "feature_sets.json").read_text())
    check_features(data, features, groups)
    check_models(features, groups, predictions)
    check_weather(data)
    check_deck()


if __name__ == "__main__":
    main()
