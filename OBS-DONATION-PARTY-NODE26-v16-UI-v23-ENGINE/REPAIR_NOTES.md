# OBS DONATION PARTY — Repair Notes

Base: latest user-provided `obs-donation-party (8).zip`
Runtime: Node.js 26 x64 (kept as requested)

## Repairs included
- Added `membership_renewal` to the protected test-event allowlist.
- Unknown test event types now return an explicit HTTP 400 error instead of silently falling back to Super Chat.
- Test Center now checks the API response and renders the returned test event locally, while the server broadcasts it to the OBS overlay.
- Test Center preview uses a true 16:9 stage so canvas coordinates no longer stretch or overlap vertically.
- Dashboard settings saves now return a real success/failure result; the editor no longer claims a layout was saved if the server rejected it.
- Corrected the production overlay's conflicting `relative`/`absolute` positioning classes.
- Fixed the Test Center preview viewport to preserve the 16:9 canvas ratio instead of forcing a 440px height.
- Fixed the visual editor canvas maximum sizing so it preserves the selected output aspect ratio.
- Switched drag/resize interactions to Pointer Events and added final-position persistence when the pointer is released.
- Applied the configured panel width AND height to custom-positioned production overlays.
- Improved long Arabic name/message wrapping.
- Changed bundled image references to Vite imports so they resolve in production builds.
- Added a built-in SVG sticker artwork for Super Sticker test events.

## Important verification status
The source archive and patch operations were checked. A production build and an actual OBS Browser Source test were NOT completed in this environment because dependency installation timed out and the available runtime here is Node.js 22, not the project's required Node.js 26.

## First-run / safe test
1. Keep a backup of the current project folder and its local data.
2. Extract this ZIP into a NEW folder.
3. Copy your existing `.env` only if you need the same local passcode/OAuth configuration. Do not share it.
4. Keep your existing local database backup separate; do not overwrite it.
5. Run `start.bat` with Node.js 26 x64.
6. Test the event buttons, then test drag/resize in the editor and confirm the saved position in the actual OBS Browser Source.

## Follow-up repair for the undersized alert in OBS
- Removed scale-down/scale-up transforms from all alert entrance animations. The previous `epic_gold`, `crazy_party`, and `cartoon_pop` entrances began at 45%, 30%, and 35% scale respectively; screenshots taken during the entrance therefore showed the complete alert panel at a fraction of its saved dimensions. Entrances now animate opacity, position, rotation, and light while preserving the panel's configured width and height.
- Explicitly set the rendered celebration card to `width: 100%` and `height: 100%` inside its positioned panel wrapper, so the solid card fills the exact editor dimensions rather than relying on intrinsic block sizing.

## OBS size check
- In the OBS Browser Source properties, set Width = 1920 and Height = 1080 to match the landscape canvas.
- In OBS, right-click the Browser Source → Transform → Fit to Screen. This fits the source itself to the OBS canvas; it does not replace the app's panel width/height settings.
- The alert card now keeps the full configured dimensions throughout its entrance. Its saved editor position and width/height remain authoritative.

## Verification note
- Source-level changes were reviewed. `npm ci` did not finish within the available build window in this environment, so a production build and live OBS verification are still required on the user's Node.js 26 machine.


## Follow-up repair v4 — Fill the OBS news rectangle
The screenshots showed that OBS was shrinking the entire 1920x1080 browser page into a narrow portrait-shaped source. The alert panel remained positioned/sized in the full landscape coordinate system, so it appeared as a small card inside the OBS source bounds.

Added an explicit viewport-fill mode for the alerts overlay:
- Use `/overlay/alerts?token=YOUR_EXISTING_TOKEN&fit=1`.
- In this mode, the solid alert panel fills 100% of the Browser Source viewport (left/top 0, width/height 100%).
- Name, amount, title, emblem, and message typography scale with viewport size.
- The normal `/overlay/alerts?token=...` route still uses the visual editor's saved x/y/width/height, preserving the movable layout workflow.
- To place it over the right-side news rectangle, size the OBS Browser Source to the rectangle's aspect ratio (start with 600x900) and position/resize the source in OBS. Do not keep a 1920x1080 page compressed into a tall narrow source.

Verification: code-level patch only. A production build and actual OBS Browser Source verification were not run in this environment (available Node.js runtime is v22, project deployment target is Node.js 26).

## Follow-up repair v5 — Make editor settings apply to actual alerts
The previous implementation displayed “Default for All Events” but saved edits only under the `default` key. The production overlay selects event-specific layouts first and selects `large_vip` for large-intensity events, so editing the default layout could appear to have no effect on real test events.

Repairs in this version:
- Saving or dragging the `Default for All Events` layout now copies that layout to every event key, including `large_vip`, so test alerts and real alerts use the edited position and dimensions.
- Editing a specific event still changes only that event's layout.
- When the editor's selected canvas resolution differs from a saved layout's original canvas resolution, the editor scales every layer's X/Y/width/height to the selected canvas before editing, preventing portrait coordinates from being interpreted as landscape coordinates (or vice versa).
- OBS guide and README now clearly distinguish the two supported workflows: full-canvas 1920×1080 Browser Source controlled by the Visual Layout Editor, versus optional `fit=1` viewport-fill mode that ignores editor coordinates.

Verification:
- TypeScript/TSX syntax transpilation passed for the modified React components.
- Full dependency install timed out in this environment, so `npm run build`, full type-check, security tests, and live OBS Browser Source verification could not be completed here. Run those checks on the user's Node.js 26 machine.

## Follow-up repair v7 — Independent event colors and typography
- Wired each event's existing `Background` and `Text Color` controls in the Events & Audio tab into the actual OBS celebration card. The selected event background now colors the solid main panel, and the selected text color is used for the event title, supporter name, and message text.
- Added an independent font selector to every event card: Alexandria, Cairo, Tajawal, Rubik, and Outfit. If an event-specific font is not selected, the global font remains the fallback.
- Added Google Fonts stylesheet loading for the selectable families. These web fonts require internet access on the PC running the dashboard/OBS Browser Source; system fallback fonts remain in place if the font service is unavailable.
- The controls are under Events & Audio → Independent Event Configuration Cards → each event's Text Color, Background, and Event Font fields.
- Existing settings databases remain compatible because the event-specific font is optional and falls back to the existing global font.

Verification status: source-level changes reviewed. Dependency installation (`npm ci`) timed out in this environment, so a full TypeScript/build run and live OBS test could not be completed here. Please test the new version in a separate folder with Node.js 26 before replacing the working v6 folder.

## Manual YouTube broadcast check (v9)
- The dashboard check button now shows a loading state and a visible result/error instead of silently swallowing failed requests.
- The server awaits a fresh broadcast discovery and clears cached broadcast/chat IDs before checking, so the manual action does not merely restart a background timer.
- YouTube LiveBroadcasts API error responses now retain Google's response message for diagnosis (including HTTP 400 details).
- Runtime build/integration test was not run in this environment: the available Node runtime is v22.16.0, while this project is explicitly configured for Node.js 26, and npm dependencies were not cached offline. Use the existing Node.js 26 installation on the user's PC for the final build/run check.


## Follow-up repair v10 — Correct YouTube broadcast list filter
- Fixed `liveBroadcasts.list`: YouTube requires exactly one of `broadcastStatus`, `id`, or `mine`; the previous request incorrectly sent both `broadcastStatus=active` and `mine=true`, which can cause HTTP 400.
- The app now requests the authenticated channel's broadcasts with `mine=true` and `maxResults=50`, then selects the item whose `status.lifeCycleStatus` is `live`.
- Existing OAuth scope and local database are unchanged.
- Verification: source-level patch and archive integrity checked. A full build and live API test still need to be run on the user's Node.js 26 machine.


## Follow-up repair v11 — Preserve Google 403 diagnostics
- The v10 broadcast-filter correction is retained.
- The `liveBroadcasts.list` 403 handler now parses Google's JSON error response and preserves the API reason/status and message in the app's `lastError`, instead of replacing every 403 with the generic `Forbidden YouTube API request`.
- Quota errors remain classified as quota errors.
- This is a diagnostic build: after running it, the dashboard should show a more specific 403 reason if Google provides one. No OAuth credentials or local database are included or changed.
- Archive integrity and source patch were checked; runtime/API behavior still requires testing on the user's machine.
