const { extractVarsFromContent } = require('./src/languages');
const { computeDiff, determineConfidence } = require('./src/diff');
const { scanSourceFiles } = require('./src/scanner');
const { parseTemplateFile } = require('./src/template');
const { generatePRComment } = require('./src/output');
const { loadConfig, generateBaselineConfig, mergeWithExistingConfig } = require('./src/config');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Test: walkDirectory readdirSync error propagation
// Verify the error is NOT caught and crashes
console.log('\n--- Testing readdirSync error propagation ---');
const { walkDirectory } = (() => {
  // Read the source to check
  const src = fs.readFileSync('./src/scanner.js', 'utf8');
  const hasTryCatch = src.includes('readdirSync') && (
    src.split('readdirSync')[1].substring(0, 50).includes('try') === false
  );
  console.log('readdirSync has NO try/catch?', !src.includes('try {\n    const entries = fs.readdirSync'));
  return {};
})();

// Test: listComments has no per_page parameter
const outputSrc = fs.readFileSync('./src/output.js', 'utf8');
const hasPerPage = outputSrc.includes('per_page');
console.log('\n--- Testing listComments pagination ---');
console.log('listComments has per_page parameter?', hasPerPage);

// Test: Baseline log message bug
console.log('\n--- Testing baseline log message bug ---');
const indexSrc = fs.readFileSync('./src/index.js', 'utf8');
// Check if existsSync is checked AFTER writeFileSync (bug) or BEFORE (correct)
const writeIdx = indexSrc.indexOf('writeFileSync(configPath');
const existsIdx = indexSrc.indexOf('existsSync(configPath)', writeIdx);
const existsIdxBefore = indexSrc.lastIndexOf('existsSync(configPath)', writeIdx);
console.log('existsSync after writeFileSync (=bug)?', existsIdx > writeIdx);
console.log('existsSync before writeFileSync (=correct)?', existsIdxBefore > 0 && existsIdxBefore < writeIdx);

// Test: nonexistent source_dirs - does it warn?
console.log('\n--- Testing nonexistent source_dirs warning ---');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'probe3-'));
const warns = [];
const origWarn = console.warn;
console.warn = (...args) => warns.push(args[0]);
const { usedVars, scannedFiles } = scanSourceFiles(tmpDir, 'does-not-exist', [], false);
console.warn = origWarn;
console.log('Warns when dir nonexistent?', warns.length > 0);
console.log('scannedFiles:', scannedFiles);
fs.rmSync(tmpDir, { recursive: true });

// Test: template_files documentation vs actual behavior
console.log('\n--- Testing template_files glob vs exact path ---');
const { discoverAndParseTemplates } = require('./src/template');
const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'probe4-'));
fs.writeFileSync(path.join(tmpDir2, '.env.development'), 'DEV_VAR=\n');
fs.writeFileSync(path.join(tmpDir2, '.env.example'), 'EXAMPLE_VAR=\n');
// Try glob pattern
const result1 = discoverAndParseTemplates(tmpDir2, '.env.*');
console.log('Glob .env.* matches:', result1.foundFiles.length, 'files');
// Try exact path
const result2 = discoverAndParseTemplates(tmpDir2, '.env.development');
console.log('Exact .env.development matches:', result2.foundFiles.length, 'files');
fs.rmSync(tmpDir2, { recursive: true });

// Test: generateBaselineConfig on clean repo (no missing vars, no dynamic refs)
console.log('\n--- Testing baseline mode on clean repo ---');
const tmpDir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'probe5-'));
const baselineContent = generateBaselineConfig([], [], null);
console.log('Baseline on clean repo returns content?', baselineContent.length > 0);
console.log('Contains header?', baselineContent.includes('# Canary Config'));
console.log('Has empty legacy_vars?', baselineContent.includes('legacy_vars: []'));
fs.rmSync(tmpDir3, { recursive: true });

// Test: manual_vars in ignore_vars - acknowledged section still shows?
console.log('\n--- Testing manual_vars + ignore_vars interaction ---');
const resultAcknowledged = {
  missingFromTemplate: [],
  orphanedInTemplate: [],
  dynamicRefs: [],
  config: {
    manual_vars: [{ name: 'SHARED_VAR', description: 'in both', required: true }],
    ignore_vars: ['SHARED_VAR']
  }
};
const commentAcknowledged = generatePRComment(resultAcknowledged);
console.log('Acknowledged section shows var in both manual+ignore?', commentAcknowledged.includes('SHARED_VAR'));

// Test: Process.env lower case - not detected (JS limitation)
console.log('\n--- Testing JS lowercase env var (known limitation) ---');
const r = extractVarsFromContent('const k = process.env.stripe_key;', 'javascript');
console.log('process.env.stripe_key detected?', r.vars.length > 0);

// Test: JS destructuring - not detected (known limitation)
const r2 = extractVarsFromContent('const { API_KEY, DB_URL } = process.env;', 'javascript');
console.log('JS destructuring detected?', r2.vars.length > 0);

// Test: Go os.Getenv with lowercase - not detected (known limitation)
const r3 = extractVarsFromContent('host := os.Getenv("db_host")', 'go');
console.log('Go lowercase Getenv detected?', r3.vars.length > 0);

// Test: Go os.Getenv with uppercase - detected
const r4 = extractVarsFromContent('host := os.Getenv("DB_HOST")', 'go');
console.log('Go uppercase Getenv detected?', r4.vars.length > 0, r4.vars[0]?.name);

// Test: NODE_ENV and PORT should NOT be flagged (platform vars)
const { isPlatformVar } = require('./src/platform-vars');
console.log('\n--- Testing platform vars suppression ---');
console.log('NODE_ENV is platform var?', isPlatformVar('NODE_ENV'));
console.log('PORT is platform var?', isPlatformVar('PORT'));

// Test: Confidence when var is in 2 fallback files
console.log('\n--- Testing confidence with 2 low-confidence path files ---');
const refs = [
  { file: 'src/optional/feature.js', line: 1, pattern: 'process.env.MY_VAR' },
  { file: 'src/fallback/default.js', line: 2, pattern: 'process.env.MY_VAR' }
];
const conf = determineConfidence('MY_VAR', refs);
console.log('2 low-confidence-path files → confidence:', conf, '(expected HIGH or MEDIUM, NOT LOW)');

// Test: Confidence when var is static in single fallback path
const refs2 = [{ file: 'src/fallback.js', line: 1, pattern: 'process.env.MY_VAR' }];
const conf2 = determineConfidence('MY_VAR', refs2);
console.log('Single fallback file → confidence:', conf2, '(expected LOW)');

// Test: source_dirs with spaces - should work
console.log('\n--- Testing source_dirs with spaces in path ---');
const tmpDirSpaces = fs.mkdtempSync(path.join(os.tmpdir(), 'probe space-'));
const srcDir = path.join(tmpDirSpaces, 'src folder');
fs.mkdirSync(srcDir, { recursive: true });
fs.writeFileSync(path.join(srcDir, 'app.js'), 'const k = process.env.SPACE_TEST;');
const { usedVars: uv } = scanSourceFiles(tmpDirSpaces, 'src folder', [], false);
console.log('source_dirs with spaces works?', uv.has('SPACE_TEST'));
fs.rmSync(tmpDirSpaces, { recursive: true });
