# Grocery App

**Grocery App** is a simple, mobile-friendly grocery verification checklist and home inventory ledger designed for weekly and monthly kitchen audits. It pairs clean Verdana/Arial typography and a warm parchment-and-olive layout with automatic inventory restocking, permanent item memory caching, AI kitchen helpers, and portable purchase-list exports.

---

## Key Features

- **Weekly & Monthly Grocery Verification**: Switch between `Weekly` and `Monthly` checklists, check off verified items, adjust needed quantities inline, filter by category, and log completed audits to reset recurring staples for the next cycle.
- **Home Inventory & Low-Stock Alerts**: Track stock levels across `Pantry`, `Fridge`, `Freezer`, and `Household` with minimum par thresholds, live search by item name, location/status filters, and automatic `Out of Stock` / `Low Stock` detection.
- **Two-Way Auto-Sync**: Dropping an inventory item below its minimum par level automatically queues the shortage on its assigned Weekly or Monthly grocery list; completing a grocery verification automatically restocks verified quantities back into Home Inventory.
- **Verification History**: Browse past Weekly and Monthly verification audits, inspect item snapshots, re-queue items onto your active checklist, or save `.txt` verification receipts.
- **Export, Google Keep & `Documents/Grocery` Permanent Cache**:
  - Export purchase lists or inventory as formatted **`.txt`** checklists or multi-sheet **`.xlsx`** Excel workbooks (`Purchase List` + `Home Inventory`).
  - Send checklists directly to **Google Keep** via Android Share Sheet or one-click clipboard formatting.
  - Persist all lists, history, and a remembered item catalog automatically via `localStorage` + IndexedDB, with direct **`Documents/Grocery`** folder linking (File System Access API) and JSON cache backup/restore.
- **AI Kitchen Tools & Item Categorization** *(powered server-side via `@google/genai`)*:
  - **Auto-Categorize Item**: Automatically assigns category, storage location, unit, and Weekly/Monthly cycle when adding or editing items, or batch-categorizes an entire list at once.
  - **Smart Text Add**: Parses plain-English grocery notes into structured Weekly/Monthly items.
  - **Receipt & Pantry Photo Scanner**: Extracts purchased items from receipt photos or scans fridge/pantry shelf photos to update inventory.
  - **Inventory Meals, Restock Predictions & Recipe Diff**: Suggests meals from in-stock ingredients, predicts upcoming restocks from history, and diffs pasted recipes against Home Inventory.
- **Confirm Exit Protection**: Guards accidental tab closes, reloads (`beforeunload`), browser/Android back navigation (`popstate`), and in-app `Exit App` actions with an option to export `.txt` before leaving.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, SheetJS (`xlsx`)
- **Backend**: Node.js, Express (`server.ts`) with `@google/genai` (`gemini-4-hydrogen`)
- **Mobile Packaging**: Capacitor 8 (`android/` project)

---

## Environment Variables

Copy `.env.example` or configure the following variables in your environment:

| Variable | Description |
| :--- | :--- |
| `GEMINI_API_KEY` | Required on the server (`server.ts`) for AI categorization, photo scanning, meal suggestions, and recipe parsing. |
| `APP_URL` | Optional runtime URL of the hosted service. |
| `VITE_API_BASE_URL` | Optional build-time API origin used when packaging the static bundle inside the Android APK so AI requests reach your hosted backend. |

---

## Running Locally (Web + AI Server)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the full-stack development server (Express API + Vite middleware on port `3323`):
   ```bash
   npm run dev
   ```
3. Build and run in production:
   ```bash
   npm run build
   npm start
   ```
4. Type-check the codebase:
   ```bash
   npm run lint
   ```

---

## Building the Android APK (`MyGroceryApp.apk`)

Requires a **JDK 21+** and the **Android SDK** (Platform 36 / Build Tools 36); `scripts/android.mjs` locates the JDK itself, so no `org.gradle.java.home` override is needed.

1. Rebuild everything (frontend assets, Capacitor sync, APK) in one command:
   ```bash
   npm run android:apk
   ```
   The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`; copy it over `MyGroceryApp.apk` in the project root to update the bundled build.
2. Run the steps separately when needed:
   ```bash
   npm run android:sync    # vite build + cap sync android
   npm run android:build   # gradlew assembleDebug only
   ```

`cap sync` runs under Node 22+ when available and falls back to Bun on older Node versions, which Capacitor 8's CLI rejects.
