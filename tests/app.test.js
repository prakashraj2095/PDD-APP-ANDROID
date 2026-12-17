const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const frontendDir = path.join(rootDir, 'frontend');

test('Frontend files and PWA manifest exist and are valid', () => {
  const required = ['index.html', 'styles.css', 'app.js', 'firebase-config.js', 'manifest.json', 'sw.js', 'assets/logo.png'];
  for (const file of required) {
    assert.ok(fs.existsSync(path.join(frontendDir, file)), `Missing frontend/${file}`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(frontendDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.length > 0);
});

test('HTML has balanced tags, modal, real analytics, AI planner, and no demo buttons', () => {
  const html = fs.readFileSync(path.join(frontendDir, 'index.html'), 'utf8');
  const openDivs = (html.match(/<div\b/g) || []).length;
  const closeDivs = (html.match(/<\/div>/g) || []).length;
  assert.equal(openDivs, closeDivs, 'Unbalanced <div> tags in index.html');

  const openSections = (html.match(/<section\b/g) || []).length;
  const closeSections = (html.match(/<\/section>/g) || []).length;
  assert.equal(openSections, closeSections, 'Unbalanced <section> tags in index.html');

  assert.ok(html.includes('id="subject-modal"'), 'Missing Subject modal');
  assert.ok(html.includes('id="an-daily-avg"'), 'Missing real Analytics IDs');
  assert.ok(html.includes('id="planner-targets-list"'), 'Missing AI Planner targets list');
  assert.ok(!html.includes('Preview Dashboard'), 'Demo Preview Dashboard button should be removed');
  assert.ok(!html.includes('Demo Complete'), 'Demo Complete button should be removed');
  assert.ok(!html.includes('Simulated Restriction Mode'), 'Simulated Restriction banner should be removed');
});

test('JavaScript files pass Node syntax check', () => {
  for (const file of ['frontend/app.js', 'frontend/firebase-config.js', 'frontend/sw.js', 'backend/server.js']) {
    execFileSync(process.execPath, ['--check', path.join(rootDir, file)]);
  }
});

test('Firebase config targets focus-study-a659b', () => {
  const cfg = fs.readFileSync(path.join(frontendDir, 'firebase-config.js'), 'utf8');
  assert.ok(cfg.includes('focus-study-a659b'));
  assert.ok(cfg.includes('getFirestore'));
  assert.ok(cfg.includes('getAuth'));
});
