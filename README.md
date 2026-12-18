# Apron Pocket

A phone notebook for a restaurant shift. You log hours, wage, guest tips, sales, and tip-out. The app estimates earnings before withholding and shows how tips, shares and tip-outs affect each shift.

It is a personal record of what you type. It is not payroll, tax, or legal advice. There is no account, and the app does not upload shifts.

## Use it on an iPhone

**https://carlsonmichael6453.github.io/tiptracker/**

Open that address in Safari, then use Share → Add to Home Screen. Shifts are stored in that browser (IndexedDB). They are not uploaded, and they are not the same book as a copy running in Expo Go or a future App Store build. Clearing Safari website data deletes them. GitHub Pages cannot turn on the special headers the native SQLite file needs in a browser, so this copy uses browser storage instead of `expo-sqlite`.

This version includes every planning tool for free. There are no trials, charges or caps on bills, envelopes and savings goals. Earlier versions and this release share the same backup format and browser storage names.

## Everyday use

- A five-hour shift at $16.50 per hour plus `12,50` in guest tips gives $95.00 before withholding. Enter `12.50` or `12,50`. The app checks whole amounts, including grouped values like `1,234.56`. Use Cash & card to see the split between cash kept and the estimated paycheck before withholding.
- **Repeat shift setup** starts a new draft with the role’s current defaults. Check the new date and fill in hours, tips and sales. The original shift stays unchanged.
- In Budget, save the weekly floor or tax percentage after editing. A spend can be assigned to an envelope or entered outside envelopes. The breakdown counts purchases, remaining reserves and the current week’s buffer transfer. You can undo that transfer. These entries never move money at a bank.
- Enter pay stubs manually on every platform. The browser can also read photos and text PDFs. A photo of a page works for an image-only PDF. The first use downloads reader files from this site. Review dates, hours and amounts before saving. Photo retention starts off. A saved photo can be viewed or removed separately from the numbers.
- **Settings → Save a backup** exports an unencrypted JSON file with all profiles, financial records and any saved stub photos. Store it privately. A CSV is for reporting. To move devices, keep the old app intact, save any records on the destination first, then use **Restore from backup** there. Check the counts before replacing the destination. On native builds, confirm a file was saved only after locating it. Removing a photo or a record leaves previous exported copies unchanged.
- A stalled startup offers Retry. Keep site data and the original app until records have been checked. On an iPhone the Home Screen installation and a Safari tab can have separate storage.

## Open it on your phone with Expo Go

This copy is the source project. It is not a store build and it does not have a standing QR code, because the shifts are meant to stay on the phone that is running it. Whoever has the repo starts it on a computer, then opens it in Expo Go.

1. Install **Expo Go** from the App Store (iPhone) or Play Store (Android).
2. Install **Node.js 22.13 or newer** on the computer: [https://nodejs.org](https://nodejs.org).
3. Download this project and open a terminal in its folder.
4. Install and start:

   ```bash
   npm ci
   npx expo start
   ```

5. The terminal shows a QR code.
   - **iPhone:** open the Camera app and scan the code. It offers to open Expo Go.
   - **Android:** open Expo Go and use **Scan QR code**.
6. The phone and the computer need to be on the same Wi-Fi. If they are not, stop the server and run:

   ```bash
   npx expo start --tunnel
   ```

   Tunnel needs a network connection on the computer while you are using the app. The shifts themselves are still stored only on the phone.

7. The first screen asks for a profile name, the usual role (Server, Bartender, Busser, Host, or Other), the hourly wage, and the day the week starts. Wednesday is already selected. Tip-out fields start empty. A percent saved on a role is reused on the next shift.

After that, **Log shift** is the close-out. On a normal server night the fields already filled in are the role, the wage, and the tip-out rule. You type hours, guest tips, and sales, then Save.

## What’s in v1

- Profiles, roles, and shifts stored in SQLite on the device.
- Tip-out as dollars, a percent of sales, or a percent of tips. Nothing is prefilled. A percent saved on a role is reused on the next shift.
- Tip share for bussers, bartenders, and hosts. Servers can open it when they need it.
- A per-role choice, overridable on a shift: tip-out paid in cash, or taken from the paycheck. That choice splits “cash tonight” from the paycheck when guest tips were entered as cash and card. It does not change take-home.
- Week starts on Wednesday unless the profile changes it.
- Lunch is a start before 4:00pm. A double / all-day is longer than 8 hours. Either one can be corrected on the shift.
- Home, history, and a summary with weekday totals and plain-language Insights.
- Light, dark, or follow the phone.

A PIN or Face ID lock is not in this version. The phone’s own passcode is the lock.

## Development and verification

`npm ci` stages the browser reader under `public/stub-reader/` from locked dependencies, including the English recognition data. If install scripts were disabled run `node scripts/stage-reader.cjs` before web export. Generated reader files are ignored by Git. Keep the worker and language files on the same origin as the web build.

```bash
npm ci
npm run typecheck
npm test -- --runInBand
npx expo export --platform web
```

The tests exercise the actual SQLite schema with `node:sqlite`, browser storage adapters, rollback, cross-platform restore, money parsing, budgets, goals, roles and shifts. The phone browser suite in `e2e/` runs against a web export stamped as in `.github/workflows/check.yml`. It includes synthetic photo and PDF scans and a reload after removing a saved photo. See [release checks](RELEASE.md) for the remaining device and human checks.

Use `npm start` for Expo Go or `npm run web` for the browser dev server. For release testing, use a signed build with the matching native dependencies.
