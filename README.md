# Vantage ride studio

Open index.html locally or upload the extracted files to the root of a static GitHub Pages or Cloudflare Pages site. No build is needed.

## Day and night

The two views use Jakarta time (WIB). Daytime starts at 06:00 and nighttime starts at 18:00. Each alert belongs to the period in which it starts, even if the signal continues across a boundary. Comparison uses alerts per 10 recorded minutes. The denominator sums valid sampling intervals, splits intervals at the boundary, and excludes logging gaps and time between rides.

The exhibition data includes 27 recorded minutes in daytime and 14 at night. Importing a log starts a separate comparison using only imported readings. Additional imports contribute to the same two periods. Reset to samples clears the imported session.

## Import

Use one trip per JSON or newline-delimited JSON file, up to 4 MB. See example.json. Epoch timestamps in timestamp_ms are interpreted as Unix milliseconds and converted to WIB. For elapsed times the app asks for the WIB time of the first reading. For an untimed log, choose a period only if you know it covers the entire ride. Untimed readings can contribute alert counts, but disable rate comparisons for that period. Imported readings stay in memory for the current tab.
