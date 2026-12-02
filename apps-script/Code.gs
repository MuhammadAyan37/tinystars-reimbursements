/**
 * Tiny Stars reimbursement sheets
 * --------------------------------
 * A small web app that turns receipt photos, scanned PDFs and digital invoices
 * into the Tiny Stars Expense Reimbursement Form.
 *
 *  - Photos and scanned pages are read with Drive's text recognition (OCR).
 *  - Digital invoices (PDFs with real text) are read straight from the PDF in
 *    the browser, so nothing is guessed.
 *  - Every receipt for a sheet is kept in one Drive folder, named in row order:
 *    "01 - 2026-10-18 - Costco - $101.84.jpg".
 *
 * Files in this Apps Script project:
 *   Code.gs     this file (server side)
 *   index.html  the page (form, receipt reader, PDF reader and print layout)
 *
 * Deploy: Deploy > New deployment > Web app
 *   Execute as:     Me (reception@tinystars.ca)
 *   Who has access: Only myself (only the reception account can open it)
 *
 * Receipts are kept in the Drive folder "Tiny Stars reimbursements", one
 * subfolder per sheet. Removed receipts move to a "Removed" folder inside it.
 */

const ROOT_FOLDER = 'Tiny Stars reimbursements';
const MAX_UPLOAD = 30 * 1024 * 1024;   // one file per call; photos arrive already shrunk to under 2 MB
const DRIVE = 'https://www.googleapis.com/drive/v3/files/';

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Tiny Stars · Reimbursement sheets')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Save one receipt in the sheet's folder, and read its text when asked.
 * r = { batch, name, type, data (base64), ocr (true for photos and scans), text (for digital PDFs) }
 * Returns { fileId, url, folderUrl, name, ext, text, error }.
 */
function readReceipt(r) {
  if (!r || !r.data) throw new Error('No file was received.');
  const bytes = Utilities.base64Decode(r.data);
  if (bytes.length > MAX_UPLOAD) throw new Error('This file is over 30 MB. Please split it into smaller PDFs.');
  const type = r.type || 'application/octet-stream';
  const name = String(r.name || 'receipt').replace(/[\\/]/g, '-').slice(0, 150);
  const blob = Utilities.newBlob(bytes, type, name);

  const folder = sheetFolder_(r.batch);
  const saved = folder.createFile(blob).setName(name);
  let text = r.text || '', error = '';
  if (r.ocr) {
    try { text = ocr_(blob); } catch (e) { error = String((e && e.message) || e); }
  }
  if (text) {   // the receipt's words become searchable in Drive
    try { saved.setDescription(String(text).slice(0, 3900)); } catch (e) {}
  }
  const ext = (name.match(/\.([a-z0-9]{2,4})$/i) || [, type === 'application/pdf' ? 'pdf' : 'jpg'])[1].toLowerCase();
  return { fileId: saved.getId(), url: saved.getUrl(), folderUrl: folder.getUrl(), name: name, ext: ext, text: text, error: error };
}

/** Read the text of one picture without saving it (pages of a multi-page receipt). */
function ocrImage(r) {
  if (!r || !r.data) return '';
  return ocr_(Utilities.newBlob(Utilities.base64Decode(r.data), r.type || 'image/jpeg', 'page.jpg'));
}

/** A saved receipt, so the page can show and print it again after a reload. */
function receiptFile(fileId) {
  const file = DriveApp.getFileById(fileId);
  if (!isOurs_(file)) throw new Error('That file is not a saved receipt.');
  if (file.getSize() > MAX_UPLOAD) return null;
  return { type: file.getMimeType(), name: file.getName(), data: Utilities.base64Encode(file.getBlob().getBytes()) };
}

/** Rename receipts to match the sheet: [{ id, name }]. */
function organize(list) {
  (list || []).forEach(x => {
    try {
      const f = DriveApp.getFileById(x.id);
      if (isOurs_(f) && f.getName() !== x.name) f.setName(String(x.name).replace(/[\\/]/g, '-').slice(0, 150));
    } catch (e) {}
  });
  return true;
}

/** A receipt taken off the sheet moves to a "Removed" folder (nothing is deleted). */
function removeReceipt(fileId) {
  const file = DriveApp.getFileById(fileId);
  if (!isOurs_(file)) return false;
  const parent = file.getParents().next();
  const found = parent.getFoldersByName('Removed');
  file.moveTo(found.hasNext() ? found.next() : parent.createFolder('Removed'));
  return true;
}

/** Bank of Canada USD→CAD rate for a date (the last published rate on or before it). */
function fxRate(date) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? String(date) : Utilities.formatDate(new Date(), 'America/Edmonton', 'yyyy-MM-dd');
  const cache = CacheService.getScriptCache(), key = 'fx_' + day;
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const start = new Date(day + 'T12:00:00Z');
  start.setUTCDate(start.getUTCDate() - 10);
  const url = 'https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?start_date=' +
    Utilities.formatDate(start, 'UTC', 'yyyy-MM-dd') + '&end_date=' + day;
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  const obs = (JSON.parse(res.getContentText()).observations || []).filter(o => o.FXUSDCAD && o.FXUSDCAD.v);
  if (!obs.length) return null;
  const last = obs[obs.length - 1];
  const out = { rate: Number(last.FXUSDCAD.v), date: last.d };
  cache.put(key, JSON.stringify(out), 21600);
  return out;
}

/** Read the text of a photo or PDF with Drive's OCR (via a temporary Google Doc). */
function ocr_(blob) {
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const boundary = 'tsr' + Utilities.getUuid().replace(/-/g, '');
  const meta = { name: 'Receipt text (temporary)', mimeType: 'application/vnd.google-apps.document' };
  const head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: ' + blob.getContentType() + '\r\n\r\n';
  const tail = '\r\n--' + boundary + '--';
  const body = Utilities.newBlob(head).getBytes().concat(blob.getBytes(), Utilities.newBlob(tail).getBytes());

  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=en&fields=id', {
    method: 'post', contentType: 'multipart/related; boundary=' + boundary,
    payload: body, headers: auth, muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Drive could not read this file (' + res.getResponseCode() + ').');
  const docId = JSON.parse(res.getContentText()).id;
  try {
    const txt = UrlFetchApp.fetch(DRIVE + docId + '/export?mimeType=text/plain', { headers: auth, muteHttpExceptions: true });
    if (txt.getResponseCode() >= 300) throw new Error('Drive could not read this file (' + txt.getResponseCode() + ').');
    return txt.getContentText('UTF-8').replace(/^﻿/, '');
  } finally {
    try { DriveApp.getFileById(docId).setTrashed(true); } catch (e) {}   // the temporary Doc goes to the bin
  }
}

/** The Drive folder for one sheet, inside "Tiny Stars reimbursements". */
function sheetFolder_(batch) {
  const name = String(batch || 'Receipts').replace(/[\\/]/g, '-').slice(0, 100);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);   // receipts arrive in parallel; make the folder once
  try {
    const root = rootFolder_();
    const found = root.getFoldersByName(name);
    return found.hasNext() ? found.next() : root.createFolder(name);
  } finally {
    lock.releaseLock();
  }
}

function rootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ROOT_FOLDER_ID');
  if (id) {
    try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {}
  }
  const found = DriveApp.getFoldersByName(ROOT_FOLDER);
  const folder = found.hasNext() ? found.next() : DriveApp.createFolder(ROOT_FOLDER);
  props.setProperty('ROOT_FOLDER_ID', folder.getId());
  return folder;
}

/** True when the file sits (up to two folders deep) inside "Tiny Stars reimbursements". */
function isOurs_(file) {
  const rootId = rootFolder_().getId();
  const parents = file.getParents();
  while (parents.hasNext()) {
    const p = parents.next();
    if (p.getId() === rootId) return true;
    const up = p.getParents();
    while (up.hasNext()) {
      const q = up.next();
      if (q.getId() === rootId) return true;
      const up2 = q.getParents();
      while (up2.hasNext()) if (up2.next().getId() === rootId) return true;
    }
  }
  return false;
}

/**
 * Run from the editor to check everything end to end: reads the made-up sample
 * receipts from GitHub with Drive OCR, then runs the page's own parser on the
 * text and logs what it found. Nothing is saved to Drive.
 */
function testReceipts() {
  const parser = parser_();
  ['receipt-1', 'receipt-2', 'receipt-3'].forEach(name => {
    const url = 'https://raw.githubusercontent.com/MuhammadAyan37/tinystars-reimbursements/main/samples/' + name + '.jpg';
    const text = ocr_(UrlFetchApp.fetch(url).getBlob().setName(name + '.jpg'));
    Logger.log(name + ' text:\n' + text);
    Logger.log(name + ' found: ' + JSON.stringify(parser.parse(text)));
  });
  Logger.log('Receipts folder: ' + rootFolder_().getUrl());
}

/** Run from the editor: shows what was read from each receipt in the newest sheet folder. */
function checkLatestSheet() {
  const parser = parser_();
  const folders = rootFolder_().getFolders();
  let latest = null;
  while (folders.hasNext()) { const f = folders.next(); if (!latest || f.getDateCreated() > latest.getDateCreated()) latest = f; }
  if (!latest) return Logger.log('No sheets yet.');
  Logger.log('Sheet: ' + latest.getName());
  const files = [];
  const it = latest.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort((a, b) => a.getName() < b.getName() ? -1 : 1).forEach(f => {
    const p = parser.parse(f.getDescription() || '');
    Logger.log(f.getName() + ' → ' + JSON.stringify({ date: p.date, supplier: p.supplier, total: p.total, tax: p.tax, currency: p.currency, conf: p.conf }));
  });
}

function parser_() {
  const html = HtmlService.createTemplateFromFile('index').getRawContent();
  const code = html.split('// ==== RECEIPT PARSER START ====')[1].split('// ==== RECEIPT PARSER END ====')[0];
  return new Function(code + '\nreturn ReceiptParser;')();
}
