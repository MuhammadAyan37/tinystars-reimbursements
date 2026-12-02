# Tiny Stars Reimbursement Sheets

[![Receipt reader tests](https://github.com/MuhammadAyan37/tinystars-reimbursements/actions/workflows/tests.yml/badge.svg)](https://github.com/MuhammadAyan37/tinystars-reimbursements/actions/workflows/tests.yml)

A small web app for **Tiny Stars Daycare & OSC** (Grande Prairie, AB) that turns receipt photos and PDFs into the centre's **Expense Reimbursement Form**.

Add the receipts in order, and the app reads each one and fills one row per receipt: **the first receipt becomes row 1**. Check anything it highlights, then print the form or save it as a PDF, with the receipts on the pages after it.

## What it does

- **Reads receipts automatically.** Photos (JPG, PNG) and PDFs are saved to Google Drive and read with Drive's text recognition. The app picks out the **date**, **supplier**, **total** and **GST**.
- **Keeps your order.** Rows follow the order the receipts were added. Drag a row, or use ↑ ↓, to move it.
- **Shows what to check.** Anything it isn't sure about (a date that could be read two ways, a store it doesn't know, a total with no "TOTAL" label) is shown in yellow.
- **Prints the exact form.** Same layout as the Excel form: logo, Operational / Administration boxes, the 7-column table with totals, the accounting summary, and the signature lines.
- **Budgets and summary.** Set each row to Operational or Administration. The boxes at the top and the summary update by themselves.
- **GST.** By default the full amount goes in *Amount* and *Tax* stays empty, like the paper form. Tick **Put GST in the Tax column** to split it out.
- **Receipts kept in Drive.** Every receipt is saved in **Tiny Stars reimbursements** in the reception account's Drive, one folder per sheet.
- **Learns supplier names.** Fix a supplier once (for example "Nillkin") and it's recognised next time.
- The sheet stays on the device until **New sheet** is pressed, so a refresh doesn't lose work.

## How it works

```
Phone or computer browser                 Google Apps Script (runs as reception@tinystars.ca)
┌──────────────────────────┐   receipt    ┌──────────────────────────────────────────────┐
│ index.html               │ ───────────▶ │ readReceipt(): save to Drive folder,          │
│  · shrinks photos         │              │   convert a copy to a Google Doc (OCR),       │
│  · reads the text (parser)│ ◀─────────── │   return the text, bin the temporary Doc      │
│  · fills the form, prints │     text     │ receiptImage(): picture for PDFs              │
└──────────────────────────┘              └──────────────────────────────────────────────┘
```

| File | What it is |
| --- | --- |
| `apps-script/Code.gs` | Server side: saves receipts to Drive, reads them with Drive OCR |
| `apps-script/index.html` | The whole page: receipt parser, editor, and the printed form |
| `tests/parser.test.js` | Tests for the receipt parser (dates, totals, GST, suppliers) |
| `samples/` | Made-up receipt photos used for testing |

## Setup

1. Create an Apps Script project at [script.google.com](https://script.google.com) while signed in as reception@tinystars.ca.
2. Paste `apps-script/Code.gs` into `Code.gs`, and add an HTML file called `index` with `apps-script/index.html`.
3. **Deploy → New deployment → Web app.** Set *Execute as* to **Me** and *Who has access* to **Only myself**, so it stays for personal use.
4. Open the web app link and allow access to Google Drive the first time.

To update: paste the new files, save, then **Deploy → Manage deployments → Edit → New version**. The link stays the same.

## Tests

```bash
node tests/parser.test.js
```

The tests run on every push (GitHub Actions).

## Privacy

- Only the reception@tinystars.ca account can open the app. It is separate from the reception TV and never appears there.
- Receipts are stored only in the Tiny Stars Google Drive. The temporary text copy Drive makes for each receipt goes to the bin straight away.
- No API keys or passwords are used or stored.
