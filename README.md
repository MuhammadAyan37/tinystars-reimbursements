# Tiny Stars Reimbursement Sheets

[![Receipt reader tests](https://github.com/MuhammadAyan37/tinystars-reimbursements/actions/workflows/tests.yml/badge.svg)](https://github.com/MuhammadAyan37/tinystars-reimbursements/actions/workflows/tests.yml)

A small web app for **Tiny Stars Daycare & OSC** (Grande Prairie, AB) that turns receipt photos and PDFs into the centre's **Expense Reimbursement Form**.

Add the receipts in order, and the app reads each one and fills one row per receipt: **the first receipt becomes row 1**. Check anything it highlights, then print the form or save it as a PDF, with the receipts on the pages after it.

## What it does

- **Photos, scans and digital invoices.** Take a photo, add photos or CamScanner JPG/PDF scans, or add digital invoices (PDF). Big files are fine: a 24 MB, 39-page scan goes through.
- **Digital invoices are read exactly.** When a PDF has real text (Calendly, Anthropic, Amazon and other emailed invoices), the words come straight from the PDF in the browser. There's no OCR, so nothing is guessed.
- **Scanned PDFs are split.** A CamScanner PDF with several pages becomes one row per page, in page order, each cropped to the receipt photo. There's a setting for a scan that is one long receipt.
- **Photos and scans are read by Google.** Each picture is sized to stay under Drive's 2 MB reading limit, then read with Drive's text recognition (OCR).
- **Keeps your order.** Rows follow the order the receipts were added. Drag a row, or use ↑ ↓, to move it.
- **US dollars converted.** Invoices charged in USD are converted to Canadian dollars with the Bank of Canada rate for the invoice date. The USD amount is kept in the description and flagged so it can be matched to the card statement.
- **Shows what to check.** Anything it isn't sure about is shown in yellow. Tap the receipt picture to see it big next to the text that was read.
- **One Drive folder per sheet, kept tidy.** Every receipt is saved in **Tiny Stars reimbursements** in the reception account's Drive and named in row order, for example `03 - 2026-10-18 - Costco - $101.84.jpg`. Names update when rows move or change. Removing a row moves its file to a **Removed** folder; nothing is deleted. Each file's text is searchable in Drive.
- **Prints the exact form, then every receipt.** Same layout as the Excel form, with up to about 28 rows on one page. Each receipt follows on its own page, and long receipts are cut into side-by-side strips so they stay readable.
- **Budgets and summary.** Set each row to Operational or Administration. The boxes at the top and the summary update by themselves.
- **GST.** By default the full amount goes in *Amount* and *Tax* stays empty, like the paper form. Tick **Put GST in the Tax column** to split it out.
- **Learns supplier names, skips duplicates.** Fix a supplier once and it's recognised next time. Adding the same file twice is ignored.
- The sheet stays on the device until **New sheet** is pressed, so a refresh doesn't lose work.

## How it works

```
Phone or computer browser                    Google Apps Script (runs as reception@tinystars.ca)
┌─────────────────────────────┐  receipt   ┌──────────────────────────────────────────────┐
│ index.html                  │ ─────────▶ │ readReceipt(): save in the sheet's folder,     │
│  · pdf.js: text from digital │            │   read photos/scans with Drive OCR             │
│    PDFs, crops scanned pages │ ◀───────── │ fxRate(): Bank of Canada USD→CAD               │
│  · shrinks photos (< 2 MB)   │    text    │ organize() / removeReceipt(): tidy the folder  │
│  · parser fills the form     │            │ receiptFile(): pictures back after a reload    │
│  · prints form + receipts    │            └──────────────────────────────────────────────┘
└─────────────────────────────┘
```

| File | What it is |
| --- | --- |
| `apps-script/Code.gs` | Server side: saves receipts to Drive, reads them with Drive OCR |
| `apps-script/index.html` | The whole page: receipt parser, PDF reading (pdf.js from jsDelivr), editor, and the printed form |
| `tests/parser.test.js` | Tests for the receipt parser (dates, totals, GST, suppliers, USD invoices, PDF text lines) |
| `samples/` | Made-up receipt photos and PDFs used for testing |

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
