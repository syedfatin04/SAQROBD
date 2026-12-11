# SAQR OBD — Toyota Garage

A red-and-black, installable web app (PWA) that turns an Android head unit into an advanced Bluetooth OBD-II scanner and live dashboard for a **Toyota FJ Cruiser, 4Runner and Tacoma**.

## Features

- **Garage**: one profile per truck, each with its own adapter, colour, gauges, trips, fuel log, alerts and service schedule.
- **Drive dashboard**: a 3D model of the selected truck. The wheels spin at road speed, the brake lights come on when you brake, and the body squats or dives with acceleration. It can also mirror the real pitch and roll. **X-ray mode** shows the engine, transmission, driveshafts, axles, fuel level, battery and catalyst. Each part is coloured by its live temperature or voltage and labelled with its readings.
- **Gauges**: a customisable grid of sports gauges for any supported sensor.
- **Live data**: every PID the ECU supports (SAE J1979 Mode 01, about 120 outputs, including the wide-band A/F sensors), with min/max, sparklines, a multi-series chart and CSV logging.
- **Diagnostics**:
  - Engine codes: stored, pending and permanent.
  - **Full system scan** of the Toyota modules: ECM, transmission, ABS/VSC/TRAC, SRS airbag, meter, A/C, EPS and hybrid. It uses UDS, then KWP2000, then OBD.
  - Clear codes, freeze frame, readiness monitors (with a smog-check verdict), VIN/CALID and scan history.
- **Toyota enhanced PIDs**: transmission fluid temperature presets plus an editor for your own PIDs in Torque format. Use the **Test** button to find the one that matches your model year.
- **Trips & fuel**:
  - Automatic trip logging: distance, fuel, km/L, idle time, hard braking.
  - A running odometer and a fill-up log that gives pump-accurate km/L.
  - **Auto-calibration** of the live fuel estimate against your fill-ups.
  - Maintenance reminders.
- **Off-road**: pitch and roll inclinometer with your truck's silhouette, max angles, a compass and GPS altitude.
- **Performance**: 0–100 km/h, 80–120 km/h, 100–0 km/h braking, 400 m (or the mph equivalents), with history and personal bests.
- **Terminal**: send raw ELM327 commands.
- **Alerts**: spoken and audible warnings for overheating, transmission temperature, low battery or charging faults, over-rev, a speed limit and rollover angle.
- **Demo mode**: a full simulated Toyota ECU, so you can try every screen without the truck.

## Adapter compatibility

| Adapter type | How it connects | Examples |
|---|---|---|
| Bluetooth **LE** | Web Bluetooth (no pairing needed) | Vgate iCar Pro BLE, OBDLink CX, Veepeak BLE+, vLinker MC+/FS BLE, Konnwei, LELink |
| Bluetooth **Classic** (SPP) | Web Serial over RFCOMM (Chrome 137+ on Android) | Blue "OBDII" ELM327 clones, OBDLink LX/MX+, Vgate iCar 2 |
| USB | Web Serial | ELM327 or OBDLink USB cables (desktop Chrome) |

Any ELM327- or STN-compatible adapter works. Pair Classic adapters in Android Bluetooth settings first, using PIN 1234 or 0000.

### Auto-connect

- After you pick the adapter once, the app saves it **per vehicle** and reconnects every time the app opens.
- If the adapter drops (for example when you switch the ignition off and on), the app keeps retrying every 8 seconds.
- Classic adapters reconnect silently.
- BLE adapters reconnect silently only when Chrome's `chrome://flags/#enable-web-bluetooth-new-permissions-backend` flag is enabled. Without the flag, tap **Reconnect** once per session.

## Where is the data stored? (Vercel question)

**Your data is stored on the device, not on Vercel.** Vercel only serves the static app files (HTML, JS and CSS).

- All your data lives in **this browser's local storage** on each head unit:
  - IndexedDB holds trips, fill-ups, scans, the odometer and economy history.
  - localStorage holds settings.
- No server, account or database is needed. The app also works **offline** once installed.
- Each truck's screen keeps its own history.
- Use **Settings → Backup → Export** to save a JSON file, and **Import** it on another screen.
- The app asks the browser for *persistent storage*, so Android won't evict the data.

If you later want to sync across devices, add a backend such as Supabase or Firebase. It isn't required for any current feature.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173 (use --host to open on the head unit over Wi-Fi)
npm run build      # production build in dist/
```

Web Bluetooth and Web Serial require **HTTPS** (or localhost). The Vercel URL is HTTPS, so it works there out of the box.

## Deploy to Vercel

1. Push this folder to a GitHub repo.
2. On vercel.com, choose **New Project** and import the repo. Vercel detects Vite automatically; `vercel.json` is included.
3. Open the `https://…vercel.app` URL in **Chrome on the Android head unit**.
4. In the Chrome menu, choose **Install app** (or **Add to Home screen**). The app now launches full-screen like a native app.

Alternatively, run `npx vercel --prod` from this folder.

## Tips

- Close Torque, Car Scanner and similar apps first: only one app can talk to the adapter at a time.
- To get transmission temperature, open **Settings → Toyota enhanced PIDs**.
  1. Enable a preset and press **Test** with the engine warm.
  2. Keep the preset that reads a believable value.
- Many head units have no accelerometer. If yours doesn't, the inclinometer needs a phone or tablet mounted on the dash.
- To use a more detailed 3D model of your exact truck, upload a `.glb` file in **Settings → Vehicle → Custom 3D model**.

Not affiliated with Toyota. Clearing codes and reading enhanced data is at your own risk. Don't operate the screen while driving.

## Start with the car (no taps)
1. Install the app from Chrome (⋮ → Install app) and connect the adapter once.
2. Head unit: Settings → *Auto-start apps after boot / ACC on* → pick **SAQR OBD**
   (no such setting? use MacroDroid/Tasker: trigger *Device boot* or *Power connected* → launch app,
   or open `https://<your-app>.vercel.app/?autostart=1`).
3. On launch the app opens the Drive screen, reconnects to the remembered adapter (retries every 3 s,
   instantly when the head unit wakes or the Bluetooth port appears) and waits for the ignition.
Classic-Bluetooth adapters reconnect with no flags; BLE adapters need
`chrome://flags/#enable-web-bluetooth-new-permissions-backend`. Settings → **Start with the car** shows a checklist.

## Your trucks in 3D
The 3D models are built after the owner's own trucks (from the photos in the project):
- **Tacoma "SAQR"** – gloss black, TRD Pro front, 7 amber roof pods, tube bumper + aluminium TEAM SAQR skid,
  red long-travel, 35" A/Ts on beadlocks, open bed, purple SAQR livery.
- **FJ Cruiser "SAQR #13"** – red with red roof, platform rack + 8 amber pods, snorkel, vented hood + LED strip,
  halo headlights, steel bumper with amber fogs, pocket flares, #13 race livery, Method wheels on white-letter Yokohamas.
- **4Runner "SAQR"** – silver, TRD Pro grille with heritage stripes, J LED headlights, amber fogs + LED bar,
  red winch hook, ditch lights, platform rack + 8 pods, MOLLE panel, SAQR swoosh livery, black multi-spoke wheels.
Colours stay editable in Settings → Vehicle; a custom `.glb` can still replace any model.
Slow head unit? Settings → **Low-power 3D**.
