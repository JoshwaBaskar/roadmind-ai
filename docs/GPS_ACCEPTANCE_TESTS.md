# RoadMind Physical GPS Acceptance Test Protocol

Desktop browser simulation or headless API tests **must not** be treated as verification of real smartphone GPS accuracy. Run the following 10 checks on a physical GPS-enabled iOS or Android device before releasing to production:

| # | Test Case | Expected Behavior |
|---|---|---|
| 1 | **Grant location permission** | Expo prompts for foreground permission via `requestForegroundPermissionsAsync()` and acquires a live fix using `Accuracy.BestForNavigation`. |
| 2 | **Capture current coordinates** | Actual device `latitude`, `longitude`, `horizontal_accuracy_meters`, and `location_timestamp` populate the Location Quality summary. |
| 3 | **Verify accuracy metadata** | Accuracy indicator displays exact meters and status (`High accuracy` 0–10m, `Good accuracy` 11–25m, `Moderate accuracy` 26–50m, `Low accuracy` >50m). Values >25m display a retry warning. |
| 4 | **Retry location acquisition** | Tapping **Retry GPS** clears stale readings, waits for a fresh fix, and updates timestamp and measured accuracy. |
| 5 | **Confirm location on map / form** | Moving the damaged road marker preserves `original_gps_latitude` and `original_gps_longitude` separately from the confirmed `latitude` and `longitude`. |
| 6 | **Denied permissions** | Denying permission displays a clear notice, never substitutes IP geolocation, and activates manual entry so reporting is never blocked. |
| 7 | **GPS disabled** | Turning off device Location Services triggers `hasServicesEnabledAsync() === false`, prompts the citizen, and unlocks manual address/coordinate entry. |
| 8 | **Manual location entry** | Searching an address or entering street/locality/city/district/coordinates sets `location_source = 'MANUAL'` and `horizontal_accuracy_meters = null`. |
| 9 | **Verify stored vs submitted coordinates** | Inspect `GET /api/reports/:id` and confirm stored `latitude`, `longitude`, `horizontal_accuracy_meters`, `location_timestamp`, `country: India`, `state`, `district`, `city`, `taluk`, `pin_code`, and `original_gps_*` match submitted readings without reverse-geocode coordinate drift. |
| 10 | **No IP-based location spoofed as GPS** | Confirm offline/denied/desktop sessions never invent GPS accuracy or fall back to IP-derived latitude/longitude labeled `GPS`. |
| 11 | **India-first map & multi-state search** | Confirm map defaults to India (`20.5937, 78.9629`, zoom 5), searches states/districts/towns/villages across Tamil Nadu, Kerala, Karnataka, Andhra Pradesh, Telangana, and other states/UTs, formats addresses in Indian order, and renders markers at stored coordinates. |
