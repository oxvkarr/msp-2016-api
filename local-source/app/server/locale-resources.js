





const fs = require('fs');
const path = require('path');

const RAW_PATH = path.join(__dirname, 'data', 'myResources.txt');
const raw = fs.readFileSync(RAW_PATH, 'utf-8');

const dict = {};
for (const line of raw.split(/\r?\n/)) {
  const idx = line.indexOf('=');
  if (idx === -1) continue;
  let key = line.slice(0, idx).trim();
  const value = line.slice(idx + 1).trim();



  key = key.replace(/^[^A-Za-z0-9_]+/, '');
  if (key) dict[key] = value;
}

module.exports = dict;
