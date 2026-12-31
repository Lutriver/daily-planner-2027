/**
 * 2027 Daily Planner — Google Sheets Sync Backend (Google Apps Script)
 *
 * Setup (takes ~2 minutes):
 * 1. Create a new Google Sheet (e.g. "2027 Daily Planner Data").
 * 2. Open Extensions -> Apps Script.
 * 3. Delete any default code and paste this entire file.
 * 4. (Optional) Set a secret PASSPHRASE below for extra privacy.
 * 5. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Click Deploy, authorize when prompted, and copy the Web App URL.
 * 7. Paste the Web App URL into Settings -> Google Sheets Sync in the planner.
 *
 * For two different people:
 * - Best (most private): each person repeats steps 1–7 in their own Google account.
 * - Single shared Sheet: both people use the same Web App URL, with different
 *   "Profile / Tab Name" values in Settings (e.g. "sathish" and "partner").
 */

const PASSPHRASE = ''; // Optional: set e.g. 'my-secret-2027' to require a passphrase
const CHUNK_SIZE = 40000; // Stays safely under Google Sheets' 50,000 char cell limit
const DEFAULT_TAB = 'planner_data';

function sanitizeTabName_(name) {
  const cleaned = String(name || DEFAULT_TAB)
    .trim()
    .replace(/[\\/?*\[\]:]/g, '_')
    .slice(0, 80);
  return cleaned || DEFAULT_TAB;
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function authorized_(token) {
  if (!PASSPHRASE) return true;
  return String(token || '') === PASSPHRASE;
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!authorized_(params.token)) {
      return jsonOut_({ ok: false, error: 'Unauthorized: invalid passphrase.' });
    }
    const tabName = sanitizeTabName_(params.profile);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      return jsonOut_({ ok: true, profile: tabName, empty: true, updatedAt: '', data: null });
    }
    const lastRow = sheet.getLastRow();
    if (lastRow < 1) {
      return jsonOut_({ ok: true, profile: tabName, empty: true, updatedAt: '', data: null });
    }
    const values = sheet.getRange(1, 1, lastRow, 1).getValues();
    const raw = values.map((r) => String(r[0] || '')).join('');
    const updatedAt = String(sheet.getRange(1, 2).getValue() || '');
    if (!raw) {
      return jsonOut_({ ok: true, profile: tabName, empty: true, updatedAt: '', data: null });
    }
    return jsonOut_({ ok: true, profile: tabName, updatedAt: updatedAt, data: JSON.parse(raw) });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    const bodyText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(bodyText);
    if (!authorized_(body.token)) {
      return jsonOut_({ ok: false, error: 'Unauthorized: invalid passphrase.' });
    }
    const tabName = sanitizeTabName_(body.profile);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }

    const payloadJson = JSON.stringify(body.data || {});
    const chunks = [];
    for (let i = 0; i < payloadJson.length; i += CHUNK_SIZE) {
      chunks.push([payloadJson.slice(i, i + CHUNK_SIZE)]);
    }
    if (chunks.length === 0) chunks.push(['{}']);

    sheet.clearContents();
    sheet.getRange(1, 1, chunks.length, 1).setValues(chunks);
    const updatedAt = body.updatedAt || new Date().toISOString();
    sheet.getRange(1, 2).setValue(updatedAt);
    sheet.getRange(2, 2).setValue('Do not edit column A manually');

    return jsonOut_({ ok: true, profile: tabName, updatedAt: updatedAt, chunks: chunks.length });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
