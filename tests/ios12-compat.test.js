'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var ROOT = path.join(__dirname, '..');
var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS: ' + name);
  } catch (err) {
    failed++;
    console.error('  FAIL: ' + name);
    console.error('   ', err && err.stack ? err.stack : err);
  }
}

/**
 * Strips comments, string literals, and regex literals in a single left-to-right pass
 * so constructs like `'file://'` or `/pattern/` never corrupt comment/quote boundaries.
 */
function stripCommentsAndStrings(src) {
  var out = [];
  var i = 0;
  var len = src.length;
  var state = 'code'; // 'code' | 'line_comment' | 'block_comment' | 'single' | 'double' | 'regex' | 'regex_class'
  var prevSig = '';   // last non-whitespace char in code

  while (i < len) {
    var ch = src.charAt(i);
    var next = (i + 1 < len) ? src.charAt(i + 1) : '';

    if (state === 'line_comment') {
      if (ch === '\n' || ch === '\r') {
        state = 'code';
        out.push(ch);
      }
      i++;
    } else if (state === 'block_comment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        out.push(' ');
        i += 2;
      } else {
        if (ch === '\n') out.push('\n');
        i++;
      }
    } else if (state === 'single') {
      if (ch === '\\') {
        i += 2;
      } else if (ch === "'") {
        state = 'code';
        out.push("''");
        prevSig = "'";
        i++;
      } else {
        i++;
      }
    } else if (state === 'double') {
      if (ch === '\\') {
        i += 2;
      } else if (ch === '"') {
        state = 'code';
        out.push('""');
        prevSig = '"';
        i++;
      } else {
        i++;
      }
    } else if (state === 'regex' || state === 'regex_class') {
      if (ch === '\\') {
        i += 2;
      } else if (state === 'regex_class') {
        if (ch === ']') state = 'regex';
        i++;
      } else {
        if (ch === '[') {
          state = 'regex_class';
        } else if (ch === '/') {
          state = 'code';
          out.push('/r/');
          prevSig = '/';
        }
        i++;
      }
    } else {
      // state === 'code'
      if (ch === '/' && next === '/') {
        state = 'line_comment';
        i += 2;
      } else if (ch === '/' && next === '*') {
        state = 'block_comment';
        i += 2;
      } else if (ch === "'") {
        state = 'single';
        i++;
      } else if (ch === '"') {
        state = 'double';
        i++;
      } else if (ch === '/' && (prevSig === '' || '(=[,;:!&|?{}~^+-*%<>'.indexOf(prevSig) !== -1)) {
        state = 'regex';
        i++;
      } else {
        out.push(ch);
        if (!/\s/.test(ch)) {
          prevSig = ch;
        }
        i++;
      }
    }
  }
  return out.join('');
}

console.log('Running iOS 12.5.8 (WebKit 605.1.15) Compatibility Audit...\n');

var JS_FILES = [
  'sw.js',
  'js/pieces.js',
  'js/audio.js',
  'js/engine.js',
  'js/ai.js',
  'js/worker.js',
  'js/app.js'
];

// ---------------------------------------------------------------------------
// 1. JS Syntax Parsing & Strict ES5 + iOS-12 API Checks
// ---------------------------------------------------------------------------
console.log('[1. JS ES5 & iOS 12 API Checks]');

JS_FILES.forEach(function (relPath) {
  test(relPath + ' parses cleanly via Node vm and uses strict ES5 only', function () {
    var fullPath = path.join(ROOT, relPath);
    assert.strictEqual(fs.existsSync(fullPath), true, relPath + ' missing on disk');
    var src = fs.readFileSync(fullPath, 'utf8');

    // Verify valid JS compilation via vm.Script
    new vm.Script(src, { filename: relPath });

    // Raw source checks (template literals & regex lookbehind cannot exist anywhere)
    assert.strictEqual(/`/.test(src), false, relPath + ' contains template literal backtick (`)');
    assert.strictEqual(/\(\?<[=!]/.test(src), false, relPath + ' contains regex lookbehind (?<= or (?<!)');

    var code = stripCommentsAndStrings(src);

    var prohibited = [
      { label: 'let keyword', re: /\blet\b/ },
      { label: 'const keyword', re: /\bconst\b/ },
      { label: 'arrow function (=>)', re: /=>/ },
      { label: 'class keyword', re: /\bclass\b/ },
      { label: 'destructuring assignment/declaration', re: /\bvar\s*[\[{]/ },
      { label: 'spread/rest (...)', re: /\.\.\./ },
      { label: 'optional chaining (?.)', re: /\?\./ },
      { label: 'nullish coalescing (??)', re: /\?\?/ },
      { label: 'PointerEvent', re: /\bPointerEvent\b/ },
      { label: 'ResizeObserver', re: /\bResizeObserver\b/ },
      { label: 'crypto.randomUUID', re: /\brandomUUID\b/ },
      { label: 'structuredClone', re: /\bstructuredClone\b/ },
      { label: 'String.prototype.replaceAll', re: /\.replaceAll\s*\(/ },
      { label: 'Array/String.prototype.at()', re: /\.at\s*\(/ },
      { label: 'Object.fromEntries', re: /\bObject\.fromEntries\b/ },
      { label: 'Object.assign', re: /\bObject\.assign\b/ },
      { label: 'Array.from', re: /\bArray\.from\b/ },
      { label: 'async/await', re: /\b(async|await)\b/ },
      { label: 'for..of loop', re: /\bfor\s*\([^;)]*\bof\b/ },
      { label: 'Map/Set', re: /\bnew\s+(Map|Set|WeakMap|WeakSet)\b/ }
    ];

    var i;
    for (i = 0; i < prohibited.length; i++) {
      var rule = prohibited[i];
      assert.strictEqual(
        rule.re.test(code),
        false,
        relPath + ' contains prohibited ES2015+/iOS13+ construct: ' + rule.label
      );
    }

    // Verify any navigator.clipboard usage is explicitly guarded
    if (/\.clipboard\b/.test(code)) {
      assert.strictEqual(
        /navigator\.clipboard\s*&&\s*typeof\s+[^;]*clipboard\.writeText\s*===\s*''/.test(code),
        true,
        relPath + ' uses navigator.clipboard without explicit feature detection guard'
      );
    }

    // Verify any serviceWorker usage is explicitly guarded
    if (/serviceWorker\b/.test(code)) {
      assert.strictEqual(
        /''\s*in\s*navigator/.test(code),
        true,
        relPath + ' uses serviceWorker without feature detection guard'
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 2. CSS WebKit 605.1.15 Compatibility Checks
// ---------------------------------------------------------------------------
console.log('\n[2. CSS WebKit 605.1.15 Checks]');

test('styles.css contains zero prohibited modern CSS features', function () {
  var cssPath = path.join(ROOT, 'styles.css');
  assert.strictEqual(fs.existsSync(cssPath), true, 'styles.css missing');
  var css = fs.readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  var prohibitedCss = [
    { label: 'flexbox/grid gap property', re: /(?:^|[;{\s])(?:row-|column-)?gap\s*:/m },
    { label: 'aspect-ratio property', re: /(?:^|[;{\s])aspect-ratio\s*:/m },
    { label: 'dvh/svh/lvh/dvw/svw/lvw viewport units', re: /\b\d+(?:\.\d+)?(?:dvh|svh|lvh|dvw|svw|lvw)\b/i },
    { label: ':is() pseudo-class', re: /:is\s*\(/i },
    { label: ':where() pseudo-class', re: /:where\s*\(/i },
    { label: ':has() pseudo-class', re: /:has\s*\(/i },
    { label: 'inset shorthand property', re: /(?:^|[;{\s])inset\s*:/m },
    { label: 'color-mix() function', re: /\bcolor-mix\s*\(/i },
    { label: 'oklch() color function', re: /\boklch\s*\(/i }
  ];

  var i;
  for (i = 0; i < prohibitedCss.length; i++) {
    assert.strictEqual(
      prohibitedCss[i].re.test(css),
      false,
      'styles.css contains prohibited CSS feature: ' + prohibitedCss[i].label
    );
  }
});

// ---------------------------------------------------------------------------
// 3. Asset Existence & Manifest / SW / Vercel Config Integrity
// ---------------------------------------------------------------------------
console.log('\n[3. Asset, Manifest, Service Worker & Vercel Config Checks]');

test('All assets referenced in index.html exist on disk', function () {
  var html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  var refs = [];
  var re = /(?:href|src)=["']([^"']+)["']/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var ref = m[1];
    if (!/^https?:\/\//i.test(ref) && ref.indexOf('data:') !== 0) {
      refs.push(ref);
    }
  }
  assert.ok(refs.length > 0, 'Expected local asset references in index.html');
  refs.forEach(function (ref) {
    var resolved = path.join(ROOT, ref);
    assert.strictEqual(fs.existsSync(resolved), true, 'Missing asset referenced in index.html: ' + ref);
  });
});

test('All assets referenced in manifest.json exist on disk', function () {
  var manifestPath = path.join(ROOT, 'manifest.json');
  var manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.ok(manifest.start_url, 'manifest.json missing start_url');
  var cleanStart = manifest.start_url.replace(/^\.\//, '');
  assert.strictEqual(fs.existsSync(path.join(ROOT, cleanStart)), true, 'Missing manifest start_url: ' + manifest.start_url);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, 'manifest.json missing icons');
  manifest.icons.forEach(function (icon) {
    var cleanSrc = icon.src.replace(/^\.\//, '');
    assert.strictEqual(fs.existsSync(path.join(ROOT, cleanSrc)), true, 'Missing manifest icon: ' + icon.src);
  });
});

test('All PRECACHE_ASSETS in sw.js exist on disk', function () {
  var swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  var sandbox = {
    self: {
      addEventListener: function () {},
      location: { origin: 'http://localhost' },
      skipWaiting: function () {},
      clients: { claim: function () {} }
    },
    caches: {}
  };
  vm.runInNewContext(swSrc + '\n;this.__PRECACHE = PRECACHE_ASSETS;', sandbox);
  var assets = sandbox.__PRECACHE;
  assert.ok(Array.isArray(assets) && assets.length > 0, 'sw.js PRECACHE_ASSETS must be a non-empty array');

  assets.forEach(function (asset) {
    var clean = asset.replace(/^\.\//, '');
    var target = clean === '' ? 'index.html' : clean;
    assert.strictEqual(fs.existsSync(path.join(ROOT, target)), true, 'Missing precache asset in sw.js: ' + asset);
  });
});

test('vercel.json exists and sets required Service Worker headers', function () {
  var vercelPath = path.join(ROOT, 'vercel.json');
  assert.strictEqual(fs.existsSync(vercelPath), true, 'vercel.json is missing');
  var cfg = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  assert.ok(Array.isArray(cfg.headers), 'vercel.json must define headers array');
  var swRule = null;
  var i;
  for (i = 0; i < cfg.headers.length; i++) {
    if (cfg.headers[i].source === '/sw.js') {
      swRule = cfg.headers[i];
      break;
    }
  }
  assert.ok(swRule, 'vercel.json must include header rule for /sw.js');
  var map = {};
  swRule.headers.forEach(function (h) { map[h.key] = h.value; });
  assert.strictEqual(map['Cache-Control'], 'no-cache, must-revalidate');
  assert.strictEqual(map['Service-Worker-Allowed'], '/');
});

console.log('\n----------------------------------------');
console.log('iOS 12 Compatibility Checks finished: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) {
  process.exit(1);
}
