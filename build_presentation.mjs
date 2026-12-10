import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const runtime = process.env.CODEX_ARTIFACT_MODULE;
if (!runtime) throw Error("Set CODEX_ARTIFACT_MODULE to artifact_tool.mjs in the Codex presentation runtime.");
const { Presentation, PresentationFile } = await import(pathToFileURL(runtime).href);
const output = path.join(root, "presentation");
const results = path.join(root, "results");
await fs.mkdir(output, { recursive: true });

async function csv(file) {
  const [header, ...rows] = (await fs.readFile(path.join(results, file), "utf8")).trim().split(/\r?\n/);
  const keys = header.split(",");
  return rows.map(row => Object.fromEntries(row.split(",").map((value, index) => [keys[index], value])));
}
const metrics = await csv("test_metrics.csv");
const conditions = await csv("condition_mae.csv");
const inference = (await csv("statistical_validation.csv")).find(row => row.primary === "True");
const weather = (await csv("weather_associations.csv"))[0];
const splits = await csv("split_summary.csv");
const validation = await csv("validation_scores.csv");
const telemetry = metrics.find(row => row.model === inference.model);
const persistence = metrics.find(row => row.model === "Persistence");
const watts = n => Number(n).toFixed(3);

const deck = Presentation.create({ slideSize: { width: 1280, height: 720 } });
const ink = "#14293a";
const muted = "#425a68";
const teal = "#006f71";
const ivory = "#f8fbfa";

function box(slide, content, x, y, width, height, style = {}) {
  const shape = slide.shapes.add({
    geometry: "textbox", position: { left: x, top: y, width, height },
    fill: "none", line: { fill: "none", width: 0 },
  });
  shape.text = content;
  shape.text.style = { typeface: "Arial", color: ink, fontSize: 26, insets: 0, ...style };
}
function slide(title, notes) {
  const page = deck.slides.add();
  page.background.fill = ivory;
  box(page, title, 66, 45, 1148, 70, { fontSize: 45, bold: true });
  page.speakerNotes.text = notes;
  return page;
}
function entry(page, y, title, detail) {
  box(page, title, 70, y, 1140, 37, { color: teal, fontSize: 29, bold: true });
  box(page, detail, 70, y + 44, 1125, 68, { fontSize: 25, color: muted });
}
async function image(page, name, x, y, width, height) {
  page.images.add({ blob: await fs.readFile(path.join(results, name)), contentType: "image/png",
                    alt: name.replaceAll("_", " ").replace(".png", ""), fit: "contain",
                    position: { left: x, top: y, width, height } });
}

const cover = deck.slides.add();
cover.background.fill = "#102b40";
box(cover, "Data Analysis and Algorithm Engineering", 72, 110, 1050, 40, { color: "#91dfdb", fontSize: 25 });
box(cover, "Space Weather & Satellite\nSolar Array Telemetry Analytics", 72, 180, 1136, 208,
    { color: "#ffffff", fontSize: 62, bold: true });
box(cover, "Forecasting total array power five minutes ahead", 75, 445, 1060, 55,
    { color: "#c8dde4", fontSize: 31 });
cover.speakerNotes.text = "The engineering question is whether recent telemetry can improve on carrying the current power reading forward. A separate analysis asks whether array output varies with geomagnetic conditions.";

let page = slide("Telemetry and weather run on different clocks",
  "Notebook 01 checked units and the relationship between voltage times current and panel power. Notebook 02 cleaned invalid weather observations and aligned the feeds. A scratch rerun reproduced the prepared data.");
entry(page, 147, "Satellite power", "38,876 one-minute observations from May 1 to May 27, 2024. The forecast target is the sum of the two panels’ power.");
entry(page, 310, "Space weather", "Five-minute records from the goess_part_flux_P5M sheet. Cleaning converted sentinel values to missing and excluded invalid timestamps.");
entry(page, 473, "Backward alignment", "Use the latest measurement within four minutes. Fifteen telemetry rows have no match. The file gives measurement times.");

page = slide("Forecast features use readings through issue time",
  "Direct target components were excluded. Historical total power is known at issue time and is a valid predictor. The weather backtest assumes a five-minute reporting delay because true release times are unavailable.");
entry(page, 146, "Capture level, direction and recent history", "Current power, lags from 5 to 90 minutes, the five-minute change and trailing averages over 5 and 15 minutes.");
entry(page, 305, "Compare feature groups on validation", "Test current power, reduced and full telemetry histories, weather alone, and combined features. Fit each median imputer on development data.");
entry(page, 464, "Keep the representation inexpensive", "Fixed-window shifts and rolling means are linear in the number of rows per feature. The feature table takes O(nk) memory.");

page = slide("Train, validate and test in calendar order",
  "Keep the last labels inside their assigned period. Fit each candidate on training only, choose by validation MAE, then refit selected pipelines on train plus validation. The test is a rolling five-minute-ahead evaluation with observed history.");
for (const [index, period] of [
  ["train", "May 1–18"], ["validation", "May 19–22"], ["test", "May 23–27"]
].entries()) {
  const x = 70 + index * 390;
  const row = splits.find(item => item.split === period[0]);
  box(page, period[1], x, 155, 360, 54, { fontSize: 39, bold: true, color: teal });
  box(page, period[0][0].toUpperCase() + period[0].slice(1) + "  /  " + row.rows + " forecasts", x, 220, 365, 47);
}
entry(page, 318, "Three forecasting approaches", "Persistence carries current power forward. Random Forest averages independent trees. Histogram Boosting corrects errors stage by stage.");
entry(page, 478, "Model selection", inference.model + " led the telemetry models on validation. The best combined candidate had validation MAE " +
  watts(validation.find(row => row.group === "combined").validation_mae_w) + " W.");

page = slide("Held-out forecast accuracy",
  "Values come from notebook 05. MAE describes a typical absolute miss in Watts, RMSE emphasizes large errors and R² compares against the constant test mean. Weather results are retrospective. All predictions refer to the same timestamps.");
const accuracyChart = page.charts.add("bar", {
  position: { left: 55, top: 128, width: 665, height: 500 },
  title: "Mean absolute error (W)", titleTextStyle: { typeface: "Arial", fontSize: 22 },
  categories: ["Persistence", "Random Forest", "Boosting", "Weather"],
  series: [{ name: "MAE (W)", values: metrics.map(row => Number(watts(row.mae_w))), fill: teal }],
  hasLegend: false,
  xAxis: { textStyle: { typeface: "Arial", fontSize: 17 } },
  dataLabels: { showValue: true, position: "outEnd", numberFormatCode: "0.000",
                textStyle: { typeface: "Arial", fontSize: 19 } },
});
for (const style of [accuracyChart.titleTextStyle, accuracyChart.xAxis.textStyle,
                     accuracyChart.yAxis.textStyle, accuracyChart.dataLabels.textStyle,
                     accuracyChart.legend.textStyle]) style.typeface = "Arial";
box(page, watts(telemetry.mae_w) + " W", 748, 167, 450, 95, { color: teal, fontSize: 68, bold: true });
box(page, inference.model + " test MAE", 750, 267, 454, 52, { fontSize: 30, bold: true });
box(page, "Persistence  " + watts(persistence.mae_w) + " W\nRMSE  " + watts(telemetry.rmse_w) +
  " W\nR²  " + watts(telemetry.r2), 750, 356, 425, 195, { fontSize: 30, color: muted });

page = slide("Errors grow when array output changes quickly",
  "The residual is predicted minus actual power. Transition strata use the observed change between issue and target times, which is available retrospectively. In the large-change group, compare the displayed forest MAE with persistence at " +
  watts(conditions.find(row => row.condition === "power transition" && row.level === ">=1 W").Persistence) + " W.");
await image(page, "test_diagnostics.png", 48, 125, 760, 512);
const transition = conditions.find(row => row.condition === "power transition" && row.level === ">=1 W");
const steady = conditions.find(row => row.condition === "power transition" && row.level === "<1 W");
box(page, watts(transition[inference.model]) + " W", 835, 209, 355, 70, { fontSize: 49, bold: true, color: teal });
box(page, "MAE when output changed by at least 1 W", 838, 286, 360, 83, { fontSize: 26 });
box(page, watts(steady[inference.model]) + " W", 835, 390, 355, 67, { fontSize: 49, bold: true, color: teal });
box(page, "MAE on smaller changes", 838, 467, 355, 75, { fontSize: 26 });

page = slide("Paired errors account for serial dependence",
  "Use paired absolute errors at the same timestamps. The null hypothesis is a zero mean difference. The main HAC bandwidth is 120 minutes, with 30- and 240-minute sensitivity checks. The plot expresses gain as persistence error minus model error. The slide text reports the corresponding increase in model error. Notebook 06 also checks sensitivity to omitting each UTC date.");
await image(page, "statistical_intervals.png", 55, 151, 690, 428);
box(page, watts(-Number(inference.mae_gain_w)) + " W higher MAE", 774, 180, 435, 75, { fontSize: 41, bold: true, color: teal });
box(page, "Random Forest vs persistence\n95% interval  " + watts(-Number(inference.ci_high_w)) + " to " + watts(-Number(inference.ci_low_w)) + " W", 777, 285, 418, 105, { fontSize: 29 });
box(page, "A mission-specific error tolerance is needed to judge operational value.", 777, 447, 418, 111, { fontSize: 26, color: muted });

page = slide("Geomagnetic conditions and solar power",
  "The primary comparison uses complete hourly bins and median SYM-H. We also compared both panels’ voltage, current and power and lags of one and three hours. Only Panel 1 voltage in the active-sample analysis survived the multiple-comparison adjustment. Its shift was about 5 to 7 mV and the corresponding power comparison remained inconclusive. The published cutoffs are from https://repository.library.noaa.gov/view/noaa/53516/noaa_53516_DS1.pdf");
await image(page, "weather_timeline.png", 48, 129, 760, 485);
box(page, watts(weather.difference) + " W", 825, 170, 360, 80, { color: teal, fontSize: 56, bold: true });
box(page, "Disturbed minus quiet mean total power", 828, 258, 357, 85, { fontSize: 28 });
box(page, "95% interval  " + watts(weather.ci_low) + " to " + watts(weather.ci_high) +
    " W\n" + weather.disturbed_hours + " disturbed hours\nOrbit and illumination were unavailable.", 828, 372, 360, 170, { fontSize: 25, color: muted });

page = slide("Technical decisions and trade-offs",
  "The repository decision log lists alternatives, evidence, limitations and the outputs supporting each choice.");
entry(page, 145, "Backward timestamp join", "A nearest-time join can use a future observation. The backward join preserves measurement order. Publication latency remains unverified.");
entry(page, 303, "Chronological holdout", "Random shuffling would mix dates. A date-based holdout tests the next period, with labels kept inside each split.");
entry(page, 461, "Paired HAC inference", "Independent-error tests assume away the temporal dependence. HAC retains pairing and accounts for nearby error correlations.");

page = slide("Forecasting value and limits",
  "The practical recommendation is to benchmark this result against additional periods and obtain orbital and illumination records before interpreting the storm association.");
entry(page, 148, "Persistence had the lowest average absolute error", inference.model + " raised test MAE by " +
  Math.abs(Number(telemetry.mae_improvement_pct)).toFixed(1) + "% and reduced RMSE from " +
  watts(persistence.rmse_w) + " to " + watts(telemetry.rmse_w) + " W.");
entry(page, 307, "Transitions still deserve attention", "Large changes are harder to predict. Assess acceptable error around these events before using the forecast to trigger actions.");
entry(page, 466, "Weather evidence remains observational", "The analysis covers one satellite and part of one month. Orbital and illumination data would help distinguish environmental and operating effects.");

if (process.env.CODEX_SLIDE_PREVIEWS) {
  const directory = process.env.CODEX_SLIDE_PREVIEWS;
  await fs.mkdir(directory, { recursive: true });
  for (const [index, item] of deck.slides.items.entries()) {
    const png = await deck.export({ slide: item, format: "png", scale: 1 });
    await fs.writeFile(path.join(directory, "slide-" + (index + 1) + ".png"), new Uint8Array(await png.arrayBuffer()));
  }
}
const staging = path.join(root, ".presentation-build");
await fs.mkdir(staging, { recursive: true });
const candidatePath = process.env.CODEX_DRAFT_PPTX ?? path.join(staging, "draft.pptx");
await (await PresentationFile.exportPptx(deck)).save(candidatePath);

const finalizer = process.env.CODEX_PRESENTATION_FINALIZER;
if (finalizer) {
  const { finalizePresentation } = await import(pathToFileURL(finalizer).href);
  const helper = path.dirname(finalizer);
  const finalPath = process.env.CODEX_FINAL_PPTX ?? path.join(output, "Space_Weather_Satellite_Analytics.rebuilt.pptx");
  await finalizePresentation({
    workspaceDir: root, candidatePath, finalPath,
    pythonExecutable: process.env.CODEX_PRESENTATION_PYTHON,
    integrityValidatorPath: path.join(helper, "inspect_presentation_package_integrity.py"),
    layoutValidatorPath: path.join(helper, "inspect_presentation_layout_geometry.py"),
    layoutArgs: ["--expected-slide-size-emu", "12192000,6858000", "--validate-heading-fit"],
    fontPolicy: { basis: "design", families: ["Arial"] },
    verifyArtifactToolImport: true,
    requiredNativeChartOwnerSlides: [5],
    materializeLiteralChartWorkbooks: true,
    receiptPath: path.join(staging, "rebuild-validation.json"),
  });
  console.log(finalPath);
} else {
  console.log(candidatePath);
}
