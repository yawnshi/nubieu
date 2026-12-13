import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8'));
}

function collectFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.length >= 24, `PNG too small: ${filePath}`);
  assert.ok(buf.subarray(0, 8).equals(PNG_SIG), `Invalid PNG signature: ${filePath}`);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', `Missing IHDR chunk: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('manifest.json is strict MV3 with ONLY storage permission (zero browsing-history access)', () => {
  const manifest = readJson('manifest.json');

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'Nubieu');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.background?.service_worker, 'src/background.js');
  assert.equal(manifest.background?.type, 'module');
  assert.ok(manifest.action, 'manifest must declare action');
  assert.ok(manifest.options_ui?.page, 'manifest must declare options_ui');

  const cmdKeys = Object.keys(manifest.commands || {});
  assert.deepEqual(cmdKeys, [
    'quick_switch',
    'cycle_backward',
    'cycle_forward',
    'quick_switch_window',
  ]);
});

test('all manifest-referenced files and exact-dimension PNG icons exist', () => {
  const manifest = readJson('manifest.json');

  const pathsToCheck = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    manifest.options_ui.page,
  ];

  for (const rel of pathsToCheck) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing file referenced in manifest: ${rel}`);
  }

  for (const [sizeStr, rel] of Object.entries(manifest.icons)) {
    const expected = Number(sizeStr);
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing icon file: ${rel}`);
    const dims = readPngDimensions(abs);
    assert.equal(dims.width, expected, `${rel} width mismatch`);
    assert.equal(dims.height, expected, `${rel} height mismatch`);
  }

  for (const [sizeStr, rel] of Object.entries(manifest.action.default_icon)) {
    const expected = Number(sizeStr);
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing action icon file: ${rel}`);
    const dims = readPngDimensions(abs);
    assert.equal(dims.width, expected, `${rel} width mismatch`);
    assert.equal(dims.height, expected, `${rel} height mismatch`);
  }
});

test('all __MSG_*__ placeholders in manifest.json exist in _locales/en/messages.json', () => {
  const rawManifest = fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8');
  const messages = readJson('_locales/en/messages.json');

  const matches = [...rawManifest.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)];
  assert.ok(matches.length > 0, 'Expected at least one __MSG_*__ placeholder');

  for (const match of matches) {
    const key = match[1];
    assert.ok(
      messages[key] && typeof messages[key].message === 'string' && messages[key].message.length > 0,
      `Missing locale message key: ${key}`
    );
  }
});

test('static privacy & MV3 CSP audit across src/: no history/URL/title reads, eval, or inline scripts', () => {
  const jsFiles = collectFiles(path.join(ROOT, 'src'), ['.js']);
  const htmlFiles = collectFiles(path.join(ROOT, 'src'), ['.html']);

  assert.ok(jsFiles.length >= 4);
  assert.ok(htmlFiles.length >= 2);

  const forbiddenJsPatterns = [
    { name: 'chrome.history API', regex: /\bchrome\.history\b/ },
    { name: 'tab.url read', regex: /\btab\.url\b/ },
    { name: 'tab.pendingUrl read', regex: /\btab\.pendingUrl\b/ },
    { name: 'tab.title read', regex: /\btab\.title\b/ },
    { name: 'tab.favIconUrl read', regex: /\btab\.favIconUrl\b/ },
    { name: 'chrome.windows.query (nonexistent API)', regex: /\bchrome\.windows\.query\b/ },
    { name: 'eval()', regex: /\beval\s*\(/ },
    { name: 'new Function()', regex: /\bnew\s+Function\s*\(/ },
  ];

  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    for (const rule of forbiddenJsPatterns) {
      assert.equal(rule.regex.test(content), false, `Forbidden ${rule.name} found in ${rel}`);
    }
  }

  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);

    // Must declare color-scheme meta tag
    assert.ok(
      /<meta\s+name="color-scheme"\s+content="light dark">/i.test(content),
      `Missing color-scheme meta tag in ${rel}`
    );

    // No inline <script> bodies (only <script ... src="..."></script>)
    const scriptTags = [...content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (const tag of scriptTags) {
      assert.ok(/\bsrc=/.test(tag[1]), `Inline <script> without src in ${rel}`);
      assert.equal(tag[2].trim(), '', `Non-empty inline <script> body in ${rel}`);
    }

    // No inline event handlers like onclick= / onchange=
    assert.equal(/\son[a-z]+\s*=/i.test(content), false, `Inline HTML event handler found in ${rel}`);
  }
});
