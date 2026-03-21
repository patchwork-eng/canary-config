/**
 * Full audit tests — added after ruthless black-box + white-box audit pass.
 * Each test is anchored to a specific bug found and fixed.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

// ─── Fix A: walkDirectory absolute-path ignore matching ──────────────────────
const { scanSourceFiles, isIgnored } = require('../src/scanner');

describe('[Fix A] walkDirectory — relative path for ignore matching', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-fa-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('node_modules inside scan root is ignored', () => {
    // Create a nested node_modules with a JS file that uses an env var
    const nmDir = path.join(tempDir, 'node_modules', 'some-pkg');
    fs.mkdirSync(nmDir, { recursive: true });
    fs.writeFileSync(path.join(nmDir, 'index.js'), 'const x = process.env.PACKAGE_SECRET;\n');

    // Also create a legit source file
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'app.js'), 'const y = process.env.APP_KEY;\n');

    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);

    // PACKAGE_SECRET is inside node_modules and must be ignored
    expect(usedVars.has('PACKAGE_SECRET')).toBe(false);
    // APP_KEY is in src/ and must be detected
    expect(usedVars.has('APP_KEY')).toBe(true);
  });

  test('dist/ inside scan root is ignored', () => {
    const distDir = path.join(tempDir, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'bundle.js'), 'const x = process.env.DIST_SECRET;\n');

    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    expect(usedVars.has('DIST_SECRET')).toBe(false);
  });

  test('.git/ inside scan root is ignored', () => {
    const gitDir = path.join(tempDir, '.git', 'hooks');
    fs.mkdirSync(gitDir, { recursive: true });
    fs.writeFileSync(path.join(gitDir, 'pre-commit.sh'), 'echo $GIT_HOOK_SECRET\n');

    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    expect(usedVars.has('GIT_HOOK_SECRET')).toBe(false);
  });

  test('custom ignore_paths pattern works against relative path', () => {
    const legacyDir = path.join(tempDir, 'src', 'legacy');
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.writeFileSync(path.join(legacyDir, 'old.js'), 'const x = process.env.LEGACY_VAR;\n');

    const srcDir = path.join(tempDir, 'src');
    fs.writeFileSync(path.join(srcDir, 'app.js'), 'const y = process.env.CURRENT_VAR;\n');

    const { usedVars } = scanSourceFiles(tempDir, '.', ['src/legacy/**'], false);
    expect(usedVars.has('LEGACY_VAR')).toBe(false);
    expect(usedVars.has('CURRENT_VAR')).toBe(true);
  });

  test('relativePath stored in results is workspace-relative, not absolute', () => {
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'app.js'), 'const x = process.env.MY_VAR;\n');

    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    const refs = usedVars.get('MY_VAR');
    expect(refs).toBeDefined();
    // Path must NOT be absolute — should be workspace-relative like 'src/app.js'
    expect(refs[0].file).not.toMatch(/^[A-Z]:\\/); // Windows absolute path
    expect(refs[0].file).not.toMatch(/^\//);        // POSIX absolute path
    expect(refs[0].file).toBe('src/app.js');
  });
});

// ─── Fix B: postPRComment update_existing_comment search string ───────────────
const { generatePRComment } = require('../src/output');

describe('[Fix B] generatePRComment — comment body matchable by update search', () => {
  test('generated comment body contains "Canary Config" for update detection', () => {
    const result = { missingFromTemplate: [], orphanedInTemplate: [], dynamicRefs: [], config: {} };
    const comment = generatePRComment(result);
    // The postPRComment function searches for 'Canary Config' (fixed from '🐦 Canary Config')
    expect(comment).toContain('Canary Config');
  });

  test('bird emoji 🐦 is NOT required to be present (was the broken search term)', () => {
    const result = { missingFromTemplate: [], orphanedInTemplate: [], dynamicRefs: [], config: {} };
    const comment = generatePRComment(result);
    // We document that 🐦 was removed from the search; the comment may or may not contain it
    // The important thing is that 'Canary Config' IS present for matching
    const hasCanaryConfig = comment.includes('Canary Config');
    expect(hasCanaryConfig).toBe(true);
  });
});

// ─── Fix C: JS optional chaining process.env?.VAR ────────────────────────────
const { extractVarsFromContent } = require('../src/languages');

describe('[Fix C] JavaScript optional chaining detection', () => {
  test('process.env?.VARNAME is detected', () => {
    const content = 'const key = process.env?.API_KEY;';
    const { vars } = extractVarsFromContent(content, 'javascript');
    expect(vars.length).toBe(1);
    expect(vars[0].name).toBe('API_KEY');
  });

  test('process.env?.["VARNAME"] is detected', () => {
    const content = 'const key = process.env?.["STRIPE_SECRET"];';
    const { vars } = extractVarsFromContent(content, 'javascript');
    expect(vars.length).toBe(1);
    expect(vars[0].name).toBe('STRIPE_SECRET');
  });

  test('process.env.VARNAME (without optional chaining) still detected', () => {
    const content = 'const key = process.env.DATABASE_URL;';
    const { vars } = extractVarsFromContent(content, 'javascript');
    expect(vars.length).toBe(1);
    expect(vars[0].name).toBe('DATABASE_URL');
  });

  test('mixed optional and non-optional chaining in same file', () => {
    const content = 'const a = process.env?.API_KEY;\nconst b = process.env.DB_URL;';
    const { vars } = extractVarsFromContent(content, 'javascript');
    const names = vars.map(v => v.name);
    expect(names).toContain('API_KEY');
    expect(names).toContain('DB_URL');
  });
});

// ─── Fix D: shell EUID, UID and other bash specials are not false positives ───
const { isPlatformVar } = require('../src/platform-vars');

describe('[Fix D] Shell bash special vars are platform-suppressed', () => {
  const bashSpecials = [
    'EUID', 'UID', 'PPID', 'BASHPID', 'GROUPS', 'SHLVL', 'FUNCNAME',
    'LINENO', 'RANDOM', 'SECONDS', 'PIPESTATUS', 'HISTFILE', 'HISTSIZE',
    'REPLY', 'LOGNAME', 'SUDO_USER', 'SSH_AUTH_SOCK',
  ];

  for (const varName of bashSpecials) {
    test(`${varName} is a platform var (suppressed)`, () => {
      expect(isPlatformVar(varName)).toBe(true);
    });
  }

  test('shell script using $EUID does not produce false positives in diff', () => {
    const { computeDiff } = require('../src/diff');
    const declaredVars = new Set(['APP_SECRET']);
    // EUID and HOME would be detected in shell files; they must be suppressed
    const usedVars = new Map([
      ['APP_SECRET', [{ file: 'run.sh', line: 1, pattern: '$APP_SECRET' }]],
      ['EUID', [{ file: 'run.sh', line: 2, pattern: '$EUID' }]],
      ['UID', [{ file: 'run.sh', line: 3, pattern: '$UID' }]],
      ['HOME', [{ file: 'run.sh', line: 4, pattern: '$HOME' }]],
    ]);
    const config = { ignore_vars: [], optional_vars: [], legacy_vars: [], platform_vars: [] };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);
    expect(missingFromTemplate.length).toBe(0);
  });
});

// ─── Fix E: Python os.environ.get(var) detected as dynamic ───────────────────

describe('[Fix E] Python dynamic detection — os.environ.get(var)', () => {
  test('os.environ.get(var) is detected as a dynamic reference', () => {
    const content = 'key = os.environ.get(var_name)';
    const { vars, dynamicRefs } = extractVarsFromContent(content, 'python');
    expect(vars.length).toBe(0);
    expect(dynamicRefs.length).toBe(1);
  });

  test('os.environ.get("KEY") (static) is NOT treated as dynamic', () => {
    const content = 'key = os.environ.get("MY_KEY")';
    const { vars, dynamicRefs } = extractVarsFromContent(content, 'python');
    expect(vars.length).toBe(1);
    expect(vars[0].name).toBe('MY_KEY');
    expect(dynamicRefs.length).toBe(0);
  });

  test('os.environ.get("KEY", "default") is detected as static', () => {
    const content = 'key = os.environ.get("API_KEY", "default_value")';
    const { vars, dynamicRefs } = extractVarsFromContent(content, 'python');
    expect(vars.length).toBe(1);
    expect(vars[0].name).toBe('API_KEY');
    expect(dynamicRefs.length).toBe(0);
  });

  test('os.environ[key] (bracket dynamic) still works', () => {
    const content = 'val = os.environ[key]';
    const { dynamicRefs } = extractVarsFromContent(content, 'python');
    expect(dynamicRefs.length).toBe(1);
  });
});

// ─── Black-box: Test 1 — Node.js clean repo ──────────────────────────────────
const { computeDiff } = require('../src/diff');
const { parseTemplateFile } = require('../src/template');

describe('[BB-1] Node.js clean repo — no missing vars', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-bb1-'));
  });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  test('clean repo produces no missing vars', () => {
    fs.writeFileSync(path.join(tempDir, '.env.example'), 'DATABASE_URL=\nAPI_KEY=\n');
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'app.js'),
      'const db = process.env.DATABASE_URL;\nconst key = process.env.API_KEY;\n');

    const declaredVars = parseTemplateFile(path.join(tempDir, '.env.example'));
    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    const config = { ignore_vars: [], optional_vars: [], legacy_vars: [], platform_vars: [], manual_vars: [] };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

    expect(missingFromTemplate.length).toBe(0);
  });
});

// ─── Black-box: Test 2 — Node.js with 1 missing HIGH var ─────────────────────
const { determineStatus } = require('../src/diff');

describe('[BB-2] Node.js with 1 missing HIGH var', () => {
  let tempDir;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-bb2-')); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  test('1 missing var produces fail exit code', () => {
    fs.writeFileSync(path.join(tempDir, '.env.example'), 'DATABASE_URL=\n');
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'app.js'),
      'const db = process.env.DATABASE_URL;\nconst s = process.env.STRIPE_SECRET;\n');

    const declaredVars = parseTemplateFile(path.join(tempDir, '.env.example'));
    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    const config = { ignore_vars: [], optional_vars: [], legacy_vars: [], platform_vars: [], manual_vars: [] };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

    expect(missingFromTemplate.length).toBe(1);
    expect(missingFromTemplate[0].name).toBe('STRIPE_SECRET');
    expect(missingFromTemplate[0].confidence).toBe('HIGH');

    // Default behavior: exit 0
    const { status: defaultStatus, exitCode: defaultCode } = determineStatus(missingFromTemplate, 0, false, false);
    expect(defaultStatus).toBe('warn');
    expect(defaultCode).toBe(0);

    // With fail_on_missing=true: exit 1 for HIGH confidence
    const { status, exitCode } = determineStatus(missingFromTemplate, 0, true, false);
    expect(status).toBe('fail');
    expect(exitCode).toBe(1);
  });
});

// ─── Black-box: Test 3 — dynamic reference warning ───────────────────────────
describe('[BB-3] Dynamic reference produces warning, not error', () => {
  let tempDir;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-bb3-')); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  test('process.env[dynamicKey] produces dynamic ref, not missing var', () => {
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'config.js'), 'const val = process.env[dynamicKey];\n');

    const { usedVars, dynamicRefs } = scanSourceFiles(tempDir, '.', [], false);
    expect(dynamicRefs.length).toBe(1);
    // Dynamic key should NOT appear as a named static var
    expect(usedVars.has('DYNAMICKEY')).toBe(false);
  });
});

// ─── Black-box: Test 5 — manual_vars suppression ─────────────────────────────
describe('[BB-5] manual_vars suppression in .canary.yml', () => {
  test('var in manual_vars is not flagged as missing', () => {
    const declaredVars = new Set(['KNOWN_VAR']);
    const usedVars = new Map([
      ['KNOWN_VAR', [{ file: 'src/app.js', line: 1, pattern: 'process.env.KNOWN_VAR' }]],
      ['DYNAMIC_VAR', [{ file: 'src/app.js', line: 2, pattern: 'process.env[key]' }]],
    ]);
    const config = {
      ignore_vars: [], optional_vars: [], legacy_vars: [],
      platform_vars: [],
      manual_vars: [{ name: 'DYNAMIC_VAR', description: 'Set at runtime', required: true }],
    };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);
    expect(missingFromTemplate.length).toBe(0);
  });

  test('acknowledged manual_vars appear in PR comment', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: { manual_vars: [{ name: 'INJECTED_SECRET', description: 'CI injected', required: true }] },
    };
    const comment = generatePRComment(result);
    expect(comment).toContain('Manual / runtime vars');
    expect(comment).toContain('INJECTED_SECRET');
    // Descriptions no longer shown in new format
    expect(comment).not.toContain('CI injected');
  });
});

// ─── Black-box: Test 6 — shell false positive check ──────────────────────────
describe('[BB-6] Shell script — PATH, HOME, USER, EUID not flagged', () => {
  let tempDir;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-bb6-')); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  test('common shell vars do not generate false positives', () => {
    const scriptLines = [
      '#!/bin/bash',
      'echo $PATH',
      'echo $HOME',
      'echo $USER',
      'if [ $EUID -ne 0 ]; then',
      '  echo "not root, uid=$UID"',
      'fi',
      'export MY_APP_VAR=something',
    ];
    fs.writeFileSync(path.join(tempDir, 'setup.sh'), scriptLines.join('\n'));
    fs.writeFileSync(path.join(tempDir, '.env.example'), 'MY_APP_VAR=\n');

    const declaredVars = parseTemplateFile(path.join(tempDir, '.env.example'));
    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    const config = { ignore_vars: [], optional_vars: [], legacy_vars: [], platform_vars: [], manual_vars: [] };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

    expect(missingFromTemplate.length).toBe(0);
  });
});

// ─── Black-box: Test 7 — Dockerfile ARG false positive ───────────────────────
describe('[BB-7] Dockerfile ARG false positive', () => {
  let tempDir;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-bb7-')); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  test('ARG BUILD_VERSION not flagged as missing env var', () => {
    const dockerContent = [
      'FROM ubuntu:22.04',
      'ARG BUILD_VERSION',
      'ARG COMMIT_SHA=abc123',
      'RUN echo $BUILD_VERSION',
      'RUN echo $COMMIT_SHA',
      'RUN echo $RUNTIME_SECRET',
    ].join('\n');
    fs.writeFileSync(path.join(tempDir, 'Dockerfile'), dockerContent);
    fs.writeFileSync(path.join(tempDir, '.env.example'), 'RUNTIME_SECRET=\n');

    const declaredVars = parseTemplateFile(path.join(tempDir, '.env.example'));
    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    const config = { ignore_vars: [], optional_vars: [], legacy_vars: [], platform_vars: [], manual_vars: [] };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

    // BUILD_VERSION and COMMIT_SHA are ARG vars, not runtime env vars
    expect(missingFromTemplate.map(m => m.name)).not.toContain('BUILD_VERSION');
    expect(missingFromTemplate.map(m => m.name)).not.toContain('COMMIT_SHA');
    expect(missingFromTemplate.length).toBe(0);
  });
});

// ─── Black-box: Test 8 — CRLF .env.example ───────────────────────────────────
describe('[BB-8] CRLF line endings in .env.example', () => {
  let tempDir;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-bb8-')); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  test('CRLF .env.example is parsed correctly', () => {
    // Write file with Windows CRLF line endings
    fs.writeFileSync(path.join(tempDir, '.env.example'),
      Buffer.from('DATABASE_URL=\r\nAPI_KEY=\r\nSECRET_TOKEN=\r\n'));

    const vars = parseTemplateFile(path.join(tempDir, '.env.example'));
    expect(vars.has('DATABASE_URL')).toBe(true);
    expect(vars.has('API_KEY')).toBe(true);
    expect(vars.has('SECRET_TOKEN')).toBe(true);
    expect(vars.size).toBe(3);
  });
});

// ─── Black-box: Test 9 — file size limit ─────────────────────────────────────
// (Already covered in audit-fixes.test.js Fix 3 — no duplicate needed)

// ─── Black-box: Test 10 — empty .env.example ─────────────────────────────────
describe('[BB-10] Empty .env.example', () => {
  let tempDir;
  beforeEach(() => { tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-bb10-')); });
  afterEach(() => { fs.rmSync(tempDir, { recursive: true, force: true }); });

  test('empty .env.example + 3 used vars = 3 missing vars, exit 1', () => {
    fs.writeFileSync(path.join(tempDir, '.env.example'), '');
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'app.js'), [
      'const a = process.env.STRIPE_KEY;',
      'const b = process.env.SENDGRID_KEY;',
      'const c = process.env.JWT_SECRET;',
    ].join('\n'));

    const declaredVars = parseTemplateFile(path.join(tempDir, '.env.example'));
    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    const config = { ignore_vars: [], optional_vars: [], legacy_vars: [], platform_vars: [], manual_vars: [] };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

    expect(missingFromTemplate.length).toBe(3);

    // Default behavior: exit 0
    const { exitCode: defaultCode } = determineStatus(missingFromTemplate, 0, false, false);
    expect(defaultCode).toBe(0);

    // With fail_on_missing=true: exit 1 for missing vars
    const { exitCode } = determineStatus(missingFromTemplate, 0, true, false);
    expect(exitCode).toBe(1);
  });
});

// ─── Output format correctness ────────────────────────────────────────────────
describe('Output format correctness', () => {
  test('0 missing vars: shows ONLY success message, no copy-paste block', () => {
    const result = { missingFromTemplate: [], orphanedInTemplate: [], dynamicRefs: [], config: {} };
    const comment = generatePRComment(result);
    expect(comment).toContain('Canary Config found no env drift');
    expect(comment).not.toContain('```env');
    expect(comment).not.toContain('**HIGH confidence**');
    expect(comment).not.toContain('**MEDIUM confidence**');
  });

  test('0 HIGH + 2 MEDIUM: no HIGH header, only MEDIUM header', () => {
    const result = {
      missingFromTemplate: [
        { name: 'VAR1', confidence: 'MEDIUM', refs: [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR1' }] },
        { name: 'VAR2', confidence: 'MEDIUM', refs: [{ file: 'src/app.js', line: 2, pattern: 'process.env.VAR2' }] },
      ],
      orphanedInTemplate: [], dynamicRefs: [], config: {},
    };
    const comment = generatePRComment(result);
    expect(comment).not.toContain('**HIGH confidence**');
    expect(comment).toContain('**MEDIUM confidence**');
  });

  test('copy-paste block does NOT include LOW confidence vars', () => {
    const result = {
      missingFromTemplate: [
        { name: 'HIGH_VAR', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1, pattern: 'process.env.HIGH_VAR' }] },
        { name: 'LOW_VAR', confidence: 'LOW', refs: [{ file: 'src/optional/feature.js', line: 1, pattern: 'process.env.LOW_VAR' }] },
      ],
      orphanedInTemplate: [], dynamicRefs: [], config: {},
    };
    const comment = generatePRComment(result);
    expect(comment).toContain('HIGH_VAR=');
    expect(comment).not.toContain('LOW_VAR=');
  });

  test('orphaned vars section absent when orphaned count = 0', () => {
    const result = { missingFromTemplate: [], orphanedInTemplate: [], dynamicRefs: [], config: {} };
    const comment = generatePRComment(result);
    expect(comment).not.toContain('Orphaned variables');
  });

  test('manual_vars section absent when manual_vars is empty', () => {
    const result = { missingFromTemplate: [], orphanedInTemplate: [], dynamicRefs: [], config: { manual_vars: [] } };
    const comment = generatePRComment(result);
    expect(comment).not.toContain('Manual / runtime vars');
  });
});

// ─── Baseline mode edge cases ─────────────────────────────────────────────────
const { generateBaselineConfig } = require('../src/config');

describe('Baseline mode edge cases', () => {
  test('merge [A, B] + [B, C] = [A, B, C] (never removes existing)', () => {
    const existingConfig = { legacy_vars: ['A', 'B'] };
    const yaml = generateBaselineConfig(['B', 'C'], [], existingConfig);
    expect(yaml).toContain('- A');
    expect(yaml).toContain('- B');
    expect(yaml).toContain('- C');
  });

  test('dynamic refs in baseline produce manual_vars placeholder', () => {
    const dynamicRefs = [{ file: 'src/config.js', line: 5, pattern: 'process.env[key]' }];
    const yaml = generateBaselineConfig([], dynamicRefs);
    expect(yaml).toContain('manual_vars:');
    expect(yaml).toContain('DYNAMIC_VAR_');
    expect(yaml).toContain('src/config.js');
  });

  test('ignore_vars in same var as manual_vars does not error (both suppress)', () => {
    const declaredVars = new Set([]);
    const usedVars = new Map([
      ['SHARED_VAR', [{ file: 'src/app.js', line: 1, pattern: 'process.env.SHARED_VAR' }]],
    ]);
    const config = {
      ignore_vars: ['SHARED_VAR'],
      optional_vars: [], legacy_vars: [], platform_vars: [],
      manual_vars: [{ name: 'SHARED_VAR', description: 'also in manual', required: true }],
    };
    // Should not throw, and should suppress the var
    expect(() => computeDiff(declaredVars, usedVars, config)).not.toThrow();
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);
    expect(missingFromTemplate.length).toBe(0);
  });
});
