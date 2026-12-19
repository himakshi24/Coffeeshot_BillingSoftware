# CoffeeShot local helper

The local helper exposes Windows printer discovery and starts/stops a POS web server bound to the local network. It does not scan other devices on the network. The browser device picker uses WebHID and requires user permission.

## Run on Windows

Run these commands from the `Coffeeshot_BillingSoftware` folder:

1. Build the POS frontend:
   ```powershell
   Set-Location .\frontend
   npm run build
   ```
2. Start the helper:
   ```powershell
   Set-Location ..\local-agent
   npm start
   ```
3. Keep the helper terminal open, then open **Settings → Local server** in the POS.

The helper listens on `127.0.0.1:4318`. Starting the local server exposes the built POS on port `4173` on the computer's network interfaces. Other devices can use the displayed local IP and port.

To let a deployed POS website call the helper, set `ALLOWED_ORIGINS` to a comma-separated list of exact trusted website origins before starting the helper. The local development origins and local POS server origins are allowed by default. Do not expose helper port `4318` to the public internet.

Optional environment variables: `HELPER_HOST`, `HELPER_PORT`, and `POS_PORT`.
