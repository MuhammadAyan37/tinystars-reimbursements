/**
 * Tiny Stars reimbursement sheets
 * --------------------------------
 * A small web app that turns receipt photos and PDFs into the Tiny Stars
 * Expense Reimbursement Form. Each receipt is saved to Google Drive, read with
 * Drive's text recognition (OCR), and the page fills one row per receipt.
 *
 * Files in this Apps Script project:
 *   Code.gs     this file (server side)
 *   index.html  the page (form, receipt reader and print layout)
 *
 * Deploy: Deploy > New deployment > Web app
 *   Execute as:     Me (reception@tinystars.ca)
 *   Who has access: Only myself (only the reception account can open it)
 *
 * Receipts are kept in the Drive folder "Tiny Stars reimbursements", one
 * subfolder per sheet.
 */

const ROOT_FOLDER = 'Tiny Stars reimbursements';
const MAX_UPLOAD = 10 * 1024 * 1024;   // 10 MB per receipt
const DRIVE = 'https://www.googleapis.com/drive/v3/files/';

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Tiny Stars · Reimbursement sheets')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Save one receipt to Drive and read its text.
 * r = { name, type, data (base64), batch (sheet folder name), index (row number) }
 * Returns { fileId, url, folderUrl, text, error }.
 */
function readReceipt(r) {
  if (!r || !r.data) throw new Error('No file was received.');
  const bytes = Utilities.base64Decode(r.data);
  if (bytes.length > MAX_UPLOAD) throw new Error('This file is over 10 MB. Please use a smaller photo or PDF.');
  const type = r.type || 'application/octet-stream';
  const name = String(r.name || 'receipt').replace(/[\\/]/g, '-').slice(0, 120);
  const blob = Utilities.newBlob(bytes, type, name);

  const folder = sheetFolder_(r.batch);
  const saved = folder.createFile(blob).setName(('0' + (Number(r.index) || 0)).slice(-2) + ' - ' + name);

  let text = '', error = '';
  try { text = ocr_(blob); } catch (e) { error = String((e && e.message) || e); }
  return { fileId: saved.getId(), url: saved.getUrl(), folderUrl: folder.getUrl(), text: text, error: error };
}

/**
 * A picture of a saved receipt, for the thumbnails and the pages printed after
 * the form. Photos are returned as they are; PDFs as Drive's preview of page 1.
 * Returns { type, data (base64) } or null.
 */
function receiptImage(fileId) {
  const file = DriveApp.getFileById(fileId);
  if (!isOurs_(file)) throw new Error('That file is not a saved receipt.');
  const type = file.getMimeType();
  if (/^image\/(jpeg|png|gif|webp)$/.test(type) && file.getSize() < 4 * 1024 * 1024) {
    return { type: type, data: Utilities.base64Encode(file.getBlob().getBytes()) };
  }
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  for (let i = 0; i < 5; i++) {   // Drive makes the preview a few seconds after upload
    const meta = UrlFetchApp.fetch(DRIVE + fileId + '?fields=thumbnailLink', { headers: auth, muteHttpExceptions: true });
    const link = meta.getResponseCode() === 200 ? JSON.parse(meta.getContentText()).thumbnailLink : '';
    if (link) {
      const img = UrlFetchApp.fetch(link.replace(/=s\d+$/, '=s1600'), { headers: auth, muteHttpExceptions: true });
      if (img.getResponseCode() === 200) {
        const b = img.getBlob();
        return { type: b.getContentType() || 'image/png', data: Utilities.base64Encode(b.getBytes()) };
      }
    }
    Utilities.sleep(2000);
  }
  return null;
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

/** True when the file sits in a sheet folder inside "Tiny Stars reimbursements". */
function isOurs_(file) {
  const rootId = rootFolder_().getId();
  const parents = file.getParents();
  while (parents.hasNext()) {
    const p = parents.next();
    if (p.getId() === rootId) return true;
    const up = p.getParents();
    while (up.hasNext()) if (up.next().getId() === rootId) return true;
  }
  return false;
}

/**
 * Run from the editor to check everything end to end: reads the made-up sample
 * receipts from GitHub with Drive OCR, then runs the page's own parser on the
 * text and logs what it found. Nothing is saved to Drive.
 */
function testReceipts() {
  const html = HtmlService.createTemplateFromFile('index').getRawContent();
  const code = html.split('// ==== RECEIPT PARSER START ====')[1].split('// ==== RECEIPT PARSER END ====')[0];
  const parser = new Function(code + '\nreturn ReceiptParser;')();
  ['receipt-1', 'receipt-2', 'receipt-3'].forEach(name => {
    const url = 'https://raw.githubusercontent.com/MuhammadAyan37/tinystars-reimbursements/main/samples/' + name + '.jpg';
    const text = ocr_(UrlFetchApp.fetch(url).getBlob().setName(name + '.jpg'));
    Logger.log(name + ' text:\n' + text);
    Logger.log(name + ' found: ' + JSON.stringify(parser.parse(text)));
  });
  Logger.log('Receipts folder: ' + rootFolder_().getUrl());
}
