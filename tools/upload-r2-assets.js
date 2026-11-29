'use strict';

// upload-r2-assets.js
// Uploads all files from app/public/ to Cloudflare R2 bucket.
// Usage: node tools/upload-r2-assets.js
// Env: R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'MSP-win32-x64', 'resources', 'app', 'public');

// Try to load AWS SDK from node_modules
let S3Client, PutObjectCommand;
try {
  ({ S3Client, PutObjectCommand } = require('@aws-sdk/client-s3'));
} catch (e) {
  console.error('AWS SDK not found. Install: npm install @aws-sdk/client-s3');
  process.exit(1);
}

const endpoint = process.env.R2_ENDPOINT;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const bucket = process.env.R2_BUCKET || 'msp-assets';
const prefix = '2016';

if (!endpoint || !accessKeyId || !secretAccessKey) {
  console.error('Missing R2 credentials. Set R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY');
  process.exit(1);
}

const client = new S3Client({
  region: 'auto',
  endpoint,
  credentials: { accessKeyId, secretAccessKey },
});

function walkDir(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkDir(full));
    else files.push(full);
  }
  return files;
}

async function uploadFile(filePath) {
  const relative = path.relative(PUBLIC_DIR, filePath).replace(/\\/g, '/');
  const key = `${prefix}/${relative}`;
  const body = fs.readFileSync(filePath);
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: guessContentType(filePath),
  }));
  console.log(`[R2] uploaded ${key} (${body.length} bytes)`);
}

function guessContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.swf': 'application/x-shockwave-flash',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.mp3': 'audio/mpeg',
    '.txt': 'text/plain',
    '.xml': 'text/xml',
    '.json': 'application/json',
    '.css': 'text/css',
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.mp4': 'video/mp4',
    '.otf': 'font/otf',
    '.ttf': 'font/ttf',
  };
  return map[ext] || 'application/octet-stream';
}

async function main() {
  if (!fs.existsSync(PUBLIC_DIR)) {
    console.error(`Public dir not found: ${PUBLIC_DIR}`);
    process.exit(1);
  }
  const files = walkDir(PUBLIC_DIR);
  console.log(`[R2] found ${files.length} files to upload`);
  let uploaded = 0;
  for (const f of files) {
    try {
      await uploadFile(f);
      uploaded++;
    } catch (e) {
      console.error(`[R2] failed ${f}: ${e.message}`);
    }
  }
  console.log(`[R2] done: ${uploaded}/${files.length} uploaded`);
}

main().catch(e => { console.error(e); process.exit(1); });
