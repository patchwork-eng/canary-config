const { extractVarsFromContent } = require('./src/languages');
const { computeDiff, determineConfidence } = require('./src/diff');
const { scanSourceFiles } = require('./src/scanner');
const { parseTemplateFile } = require('./src/template');
const { generatePRComment } = require('./src/output');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Test 1: Shell ${#MY_VAR} - should NOT be detected
const r1 = extractVarsFromContent('len=${#MY_VAR}', 'shell');
console.log('Shell ${#MY_VAR} vars:', JSON.stringify(r1.vars.map(v=>v.name)));
// Test 2: Shell ${MY_VAR:-default} - MY_VAR should be detected
const r2 = extractVarsFromContent('listen ${PORT:-3000}', 'shell');
console.log('Shell ${PORT:-default}:', JSON.stringify(r2.vars.map(v=>v.name)));

// Test 3: Dockerfile ARG BUILD_VER + RUN echo $BUILD_VER - should NOT detect BUILD_VER
const dockerContent = 'FROM ubuntu\nARG BUILD_VER\nRUN echo $BUILD_VER';
const r3 = extractVarsFromContent(dockerContent, 'dockerfile');
console.log('Dockerfile ARG BUILD_VER:', JSON.stringify(r3.vars.map(v=>v.name)));

// Test 4: JS process.env?.KEY
const r4 = extractVarsFromContent('const k = process.env?.API_KEY;', 'javascript');
console.log('JS optional chaining:', JSON.stringify(r4.vars.map(v=>v.name)));

// Test 5: Confidence with mixed HIGH/LOW paths (multi-file = never LOW)
const refs = [
  { file: 'src/optional/feature.js', line: 1, pattern: 'process.env.MY_VAR' },
  { file: 'src/api.js', line: 1, pattern: 'process.env.MY_VAR' }
];
console.log('Mixed path confidence:', determineConfidence('MY_VAR', refs));

// Test 6: Confidence with single LOW-confidence path file
const refs2 = [{ file: 'src/optional/auth.js', line: 1, pattern: 'process.env.MY_VAR' }];
console.log('Single optional path confidence:', determineConfidence('MY_VAR', refs2));

// Test 7: Confidence with 'feature' in path
const refs3 = [{ file: 'src/features/auth.js', line: 1, pattern: 'process.env.FEATURE_FLAG' }];
console.log('Feature path confidence:', determineConfidence('FEATURE_FLAG', refs3));

// Test 8: PR comment with 1 LOW missing var (copy-paste block should NOT appear)
const result = {
  missingFromTemplate: [{
    name: 'LOW_VAR',
    confidence: 'LOW',
    refs: [{ file: 'src/optional/feature.js', line: 1, pattern: 'process.env.LOW_VAR' }]
  }],
  orphanedInTemplate: [],
  dynamicRefs: [],
  config: {}
};
const comment = generatePRComment(result);
console.log('LOW-only copy-paste block present?', comment.includes('```env'));
console.log('LOW-only "To fix" block present?', comment.includes('### To fix'));

// Test 9: JS process.env['KEY'] - bracket notation, HIGH confidence
const r9 = extractVarsFromContent("const k = process.env['STRIPE_KEY'];", 'javascript');
console.log('JS bracket notation:', JSON.stringify(r9.vars.map(v=>v.name)));

// Test 10: .env.example with trailing space in var name (MY_VAR )
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
const envPath = path.join(tempDir, '.env.example');
fs.writeFileSync(envPath, 'MY_VAR \nOTHER_VAR=\n');
const vars = parseTemplateFile(envPath);
console.log('Trailing space var set size:', vars.size);
console.log('Has MY_VAR:', vars.has('MY_VAR'));
console.log('Vars:', Array.from(vars));
fs.rmSync(tempDir, { recursive: true, force: true });

// Test 11: ignore_vars: 123 (number instead of array)
const { loadConfig } = require('./src/config');
const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'probe2-'));
fs.writeFileSync(path.join(tmpDir2, '.canary.yml'), 'ignore_vars: 123\n');
const origWarn = console.warn;
const warns = [];
console.warn = (...args) => warns.push(args[0]);
const cfg = loadConfig(path.join(tmpDir2, '.canary.yml'));
console.warn = origWarn;
console.log('ignore_vars:123 result:', JSON.stringify(cfg.ignore_vars));
console.log('Warning emitted?', warns.some(w => w.includes('ignore_vars')));
fs.rmSync(tmpDir2, { recursive: true, force: true });

// Test 12: Python os.environ.get with dynamic arg
const r12 = extractVarsFromContent('key = os.environ.get(var_name)', 'python');
console.log('Python dynamic get vars:', r12.vars.length, 'dynRefs:', r12.dynamicRefs.length);

// Test 13: walkDirectory with unreadable dir - test readdirSync error catching
const tmpDir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'probe3-'));
const badDir = path.join(tmpDir3, 'bad_dir');
fs.mkdirSync(badDir);
fs.writeFileSync(path.join(badDir, 'app.js'), 'const k = process.env.BAD_DIR_VAR;');
// Can't easily test permission errors on Windows, but test that normal behavior works
const { usedVars: uv13 } = scanSourceFiles(tmpDir3, '.', [], false);
console.log('Normal scan works:', uv13.has('BAD_DIR_VAR'));
fs.rmSync(tmpDir3, { recursive: true, force: true });

// Test 14: Very long var name (80+ chars) in PR comment
const longVarName = 'A'.repeat(80);
const resultLong = {
  missingFromTemplate: [{
    name: longVarName,
    confidence: 'HIGH',
    refs: [{ file: 'src/app.js', line: 1, pattern: 'process.env.' + longVarName }]
  }],
  orphanedInTemplate: [],
  dynamicRefs: [],
  config: {}
};
const commentLong = generatePRComment(resultLong);
console.log('Long var name rendered without error:', commentLong.includes(longVarName));
console.log('Comment length:', commentLong.length);

// Test 15: 50+ missing vars - check if comment exceeds 65536 chars
const manyVars = Array.from({length: 60}, (_, i) => ({
  name: 'VAR_' + i.toString().padStart(3, '0'),
  confidence: 'HIGH',
  refs: [{ file: 'src/app.js', line: i+1, pattern: 'process.env.VAR_' + i.toString().padStart(3, '0') }]
}));
const resultMany = {
  missingFromTemplate: manyVars,
  orphanedInTemplate: [],
  dynamicRefs: [],
  config: {}
};
const commentMany = generatePRComment(resultMany);
console.log('50+ vars comment length:', commentMany.length);
console.log('50+ vars exceeds GitHub limit?', commentMany.length > 65536);
