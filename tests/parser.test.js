// Tests for the receipt parser in apps-script/index.html.
// Run: node tests/parser.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'index.html'), 'utf8');
const code = html.split('// ==== RECEIPT PARSER START ====')[1].split('// ==== RECEIPT PARSER END ====')[0];
const ctx = { module: { exports: {} } };
vm.runInNewContext(code, ctx);
const P = ctx.module.exports;
const TODAY = '2026-12-02';

const cases = [
  {
    name: 'Dollarama till slip',
    text: `DOLLARAMA
#1093 GRANDE PRAIRIE AB
10920 100 AVE
STORE 1093 REG 2 TRANS 4471
CRAFT PAPER 4.25
GLUE STICKS 12PK 3.50
PAINT SET 4.00
SUBTOTAL 161.90
GST 5% 8.10
TOTAL 170.00
MASTERCARD 170.00
10/25/26 14:32
GST# 123456789 RT0001
THANK YOU`,
    want: { date: '2026-10-25', supplier: 'Dollarama', total: 170.00, tax: 8.10 },
  },
  {
    name: 'Costco receipt',
    text: `COSTCO
WHOLESALE
Grande Prairie #1314
11222 103 AVE
E 1234567 KS WIPES 24.99
E 9876543 PAPER TOWEL 26.99
E 555555 GOLDFISH 21.69
SUBTOTAL 73.67
TAX 2.64
**** TOTAL 76.31
XXXXXXXXXXXX1234 CHIP Read
AID: A0000000031010
Seq# 1234 App#: 012345
Visa Resp: APPROVED
Tran ID#: 9999 Merchant ID: 1314
APPROVED - Purchase
AMOUNT: $76.31
10/18/2026 13:45 1314 12 233 155
VISA 76.31
CHANGE 0.00
TOTAL NUMBER OF ITEMS SOLD = 3`,
    want: { date: '2026-10-18', supplier: 'Costco', total: 76.31, tax: 2.64 },
  },
  {
    name: 'Amazon.ca invoice (PDF text)',
    text: `Final Details for Order #702-1234567-1234567
Print this page for your records.
Order Placed: October 19, 2026
Amazon.ca order number: 702-1234567-1234567
Order Total: CDN$ 56.68
Items Ordered Price
1 of: Washable Markers, 24 Count CDN$ 53.98
Shipping Address:
Tiny Stars Daycare
Payment information
Item(s) Subtotal: CDN$ 53.98
Shipping & Handling: CDN$ 0.00
Total before tax: CDN$ 53.98
Estimated GST/HST: CDN$ 2.70
Grand Total: CDN$ 56.68`,
    want: { date: '2026-10-19', supplier: 'Amazon', total: 56.68, tax: 2.70 },
  },
  {
    name: 'Esso pay-at-pump',
    text: `ESSO
9601 100 ST
GRANDE PRAIRIE AB
PUMP 04
REGULAR 65.312 L @ 1.531 $/L
FUEL SALE $100.00
GST INCLUDED $4.76
TOTAL $100.00
DEBIT $100.00
DATE 2026/10/12 TIME 08:14
AUTH # 012345
APPROVED THANK YOU`,
    want: { date: '2026-10-12', supplier: 'Esso', total: 100.00, tax: 4.76 },
  },
  {
    name: 'Walmart, labels and prices split into two columns by OCR',
    text: `Walmart
Save money. Live better.
( 780 ) 539 - 0000
ST# 3105 OP# 009 TE# 12 TR# 0456
CRAYONS
PLAY DOH 10PK
SUBTOTAL
GST 5.0000 %
TOTAL
DEBIT TEND
CHANGE DUE
6.97
9.97
16.94
0.85
17.79
17.79
0.00
11/02/26 15:20:11`,
    want: { date: '2026-11-02', supplier: 'Walmart', total: 17.79, tax: 0.85 },
  },
  {
    name: 'Unknown small shop, month-name date',
    text: `NILLKIN CANADA
Unit 4, 220 Main St
Invoice 10045
Date: Oct 11, 2026
Tablet case x3 108.90
Subtotal 108.90
GST 5.45
Total 114.35
Paid by Visa`,
    want: { date: '2026-10-11', supplier: 'Nillkin Canada', total: 114.35, tax: 5.45 },
  },
  {
    name: 'Same shop again, after the user saved the name "Nillkin"',
    text: `NILLKIN CANADA
Date: Oct 11, 2026
Total 114.35`,
    opts: { suppliers: ['Nillkin'] },
    want: { supplier: 'Nillkin', total: 114.35 },
    conf: { supplier: 'known' },
  },
  {
    name: 'RBC service charge slip (no "total" word)',
    text: `RBC Royal Bank
Branch 01234 Grande Prairie
Transaction Record
2026-10-21
Bank draft fee 29.00
Account ending 1234`,
    want: { date: '2026-10-21', supplier: 'RBC', total: 29.00, tax: null },
  },
  {
    name: 'Cash payment: tendered and change must not win',
    text: `DOLLARAMA
SUBTOTAL 190.48
GST 9.52
TOTAL 200.00
CASH 220.00
CHANGE 20.00
23/10/2026`,
    want: { date: '2026-10-23', supplier: 'Dollarama', total: 200.00, tax: 9.52 },
  },
  {
    name: 'French receipt with comma decimals',
    text: `Dollarama
SOUS-TOTAL 15,00
TPS 0,75
TOTAL 15,75
DÉBIT 15,75
2 nov. 2026`,
    want: { date: '2026-11-02', supplier: 'Dollarama', total: 15.75, tax: 0.75 },
  },
  {
    name: 'Apple juice on a Superstore receipt does not make the supplier Apple',
    text: `REAL CANADIAN SUPERSTORE
APPLE JUICE 4.29
BANANAS 2.10
SUBTOTAL 6.39
TOTAL 6.39
11/28/2026`,
    want: { supplier: 'Real Canadian Superstore', total: 6.39 },
  },
  {
    name: 'Real Google Drive OCR output: Dollarama sample (label and price on alternate lines)',
    text: `________________

DOLLARAMA
#1093 GRANDE PRAIRIE AB
10920 100 AVE
CRAFT PAPER
4.25
GLUE STICKS 12PK
3.50
PAINT SET
4.00
TISSUE PAPER
150.15
SUBTOTAL
161.90
GST 5%
8.10
TOTAL
170.00
MASTERCARD
170.00
10/25/26 14:32
THANK YOU`,
    want: { date: '2026-10-25', supplier: 'Dollarama', total: 170.00, tax: 8.10, subtotal: 161.90 },
    conf: { date: 'ok', supplier: 'known', total: 'ok' },
  },
  {
    name: 'Real Google Drive OCR output: Costco sample',
    text: `________________

COSTCO WHOLESALE
Grande Prairie #1314
KS WIPES
24.99
PAPER TOWEL
26.99
GOLDFISH
21.69
SUBTOTAL
73.67
TAX
2.64
**** TOTAL
76.31
VISA
76.31
10/18/2026 13:45
TOTAL NUMBER OF ITEMS SOLD = 3`,
    want: { date: '2026-10-18', supplier: 'Costco', total: 76.31, tax: 2.64, subtotal: 73.67 },
    conf: { date: 'ok', supplier: 'known', total: 'ok' },
  },
  {
    name: 'Empty text',
    text: '',
    want: { date: '', supplier: '', total: null, tax: null },
    conf: { date: 'missing', supplier: 'missing', total: 'missing' },
  },
];

let fails = 0;
for (const c of cases) {
  const got = P.parse(c.text, Object.assign({ today: TODAY }, c.opts || {}));
  const bad = [];
  for (const [k, v] of Object.entries(c.want)) if (got[k] !== v) bad.push(`${k}: got ${JSON.stringify(got[k])}, want ${JSON.stringify(v)}`);
  for (const [k, v] of Object.entries(c.conf || {})) if (got.conf[k] !== v) bad.push(`conf.${k}: got ${got.conf[k]}, want ${v}`);
  if (bad.length) { fails++; console.log('FAIL', c.name, '\n   ' + bad.join('\n   '), '\n   conf', JSON.stringify(got.conf)); }
  else console.log('ok  ', c.name, JSON.stringify(got.conf));
}
console.log(fails ? `\n${fails} failing` : '\nall passed');
process.exit(fails ? 1 : 0);
