import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { Buffer } from "node:buffer"
import { URL } from "node:url"
import { test } from "node:test"
import ts from "typescript"

const moduleUrl = (source) => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`
const zodUrl = import.meta.resolve("zod")
const ensoSource = readFileSync(new URL("../lib/enso-latam.ts", import.meta.url), "utf8").replace('"zod"', JSON.stringify(zodUrl))
const { parseCpcWeeklyText, parseNdbcSouthBuoys, classifyEnsoAnomaly, classifyMarineSst, classifyBasinConditions } = await import(moduleUrl(ensoSource))
const { isPublicPath } = await import(moduleUrl(readFileSync(new URL("../lib/access-policy.ts", import.meta.url), "utf8")))

test("NOAA CPC parser reads latest weekly ENSO row including adjacent negative anomalies", () => {
  const sample = [
    " Weekly SST data starts week centered on 2Sept1981",
    "               Nino1+2      Nino3        Nino34        Nino4",
    " Week          SST SSTA     SST SSTA     SST SSTA     SST SSTA",
    " 02SEP1981     20.6-0.1     24.8-0.1     26.5-0.2     28.3-0.3",
    " 09DEC2026     29.0 6.4     29.9 4.8     30.2 3.6     29.9 1.4",
  ].join("\n")
  const parsed = parseCpcWeeklyText(sample)
  assert.ok(parsed)
  assert.equal(parsed.weekLabel, "09/12/2026")
  assert.equal(parsed.isoDate, "2026-12-09T12:00:00.000Z")
  assert.deepEqual(parsed.values, [
    { sstC: 29.0, anomalyC: 6.4 },
    { sstC: 29.9, anomalyC: 4.8 },
    { sstC: 30.2, anomalyC: 3.6 },
    { sstC: 29.9, anomalyC: 1.4 },
  ])

  const negSample = " 02SEP1981     20.6-0.1     24.8-0.1     26.5-0.2     28.3-0.3"
  const neg = parseCpcWeeklyText(negSample)
  assert.ok(neg)
  assert.equal(neg.values[0].anomalyC, -0.1)
  assert.equal(parseCpcWeeklyText("invalid content without weekly rows"), null)
})

test("NOAA NDBC parser extracts active South American buoys and ignores northern or empty stations", () => {
  const sample = [
    "#STN LAT LON YYYY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD PRES PTDY ATMP WTMP DEWP VIS TIDE",
    "#text deg deg yr mo day hr mn degT m/s m/s m sec sec degT hPa hPa degC degC degC nmi ft",
    "32ST0 -22.000 -85.000 2026 12 16 12 30 130 5.0 6.2 MM MM MM MM 1015.3 +0.4 21.4 22.2 16.0 MM MM",
    "51000 23.534 -153.752 2026 12 16 12 30 090 8.0 9.0 MM MM MM MM 1020.2 +0.1 23.4 24.5 18.0 MM MM",
    "EMPTY -10.000 -80.000 2026 12 16 12 30 MM MM MM MM MM MM MM MM MM MM MM MM MM MM",
  ].join("\n")
  const buoys = parseNdbcSouthBuoys(sample)
  assert.equal(buoys.length, 1)
  assert.equal(buoys[0].stationId, "32ST0")
  assert.equal(buoys[0].sstC, 22.2)
  assert.equal(buoys[0].airTempC, 21.4)
  assert.equal(buoys[0].pressureHpa, 1015.3)
  assert.equal(buoys[0].windKmh, 18)
  assert.equal(buoys[0].observedAt, "2026-12-16T12:30:00.000Z")
})

test("ENSO and basin severity classifiers apply deterministic thresholds", () => {
  assert.equal(classifyEnsoAnomaly(6.4), "extreme")
  assert.equal(classifyEnsoAnomaly(1.4), "high")
  assert.equal(classifyEnsoAnomaly(0.6), "moderate")
  assert.equal(classifyEnsoAnomaly(0.1), "normal")

  assert.equal(classifyMarineSst(30.1), "extreme")
  assert.equal(classifyMarineSst(28.0), "high")
  assert.equal(classifyMarineSst(26.1), "moderate")
  assert.equal(classifyMarineSst(18.7), "normal")

  assert.equal(classifyBasinConditions(64.4, 10, 10), "extreme")
  assert.equal(classifyBasinConditions(25, 10, 10), "high")
  assert.equal(classifyBasinConditions(0, 160, 100), "extreme")
  assert.equal(classifyBasinConditions(8.2, 10, 10), "moderate")
  assert.equal(classifyBasinConditions(0.2, 10, 10), "normal")
})

test("public ENSO and globe endpoints stay readable without authentication", () => {
  assert.equal(isPublicPath("/api/public/enso", "GET"), true)
  assert.equal(isPublicPath("/api/public/globo/enso", "GET"), true)
})
