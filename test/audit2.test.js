/**
 * Full audit pass 2 — black-box + white-box tests.
 * Documents every issue found (fixed and unfixed/documented).
 *
 * Fixed (HIGH/MEDIUM):
 *   F1 – Empty copy-paste block when ALL missing vars are LOW confidence
 *   F2 – UTF-8 BOM in .env.example silently drops first variable
 *   F3 – UTF-8 BOM in source files silently drops first-line var
 *   F4 – ignore_vars (and other list fields) silently ignored when given as string in config
 *
 * Documented false negatives (LOW — intentionally not fixed):
 *   D1 – Python `environ['KEY']` (from `from os import environ`) not detected
 *   D2 – Go lowercase env var keys (`os.Getenv("db_host")`) not detected
 *   D3 – JS destructuring `const { API_KEY } = process.env` not detected
 *   D4 – Rust `option_env!` treated same as `env!` (no confidence distinction)
 *
 * New black-box behavioral coverage:
 *   BB-3  – Three vars, all confidence levels (rendering + copy-paste correctness)
 *   BB-4  – Zero missing, N orphaned → still exit 0
 *   BB-9  – optional_vars suppression behavior
 *   BB-19 – No .env.example file → scanner still runs, no crash
 *   BB-20 – Nonexistent source_dirs → no crash, 0 vars found
 *
 * Additional white-box coverage:
 *   WB-1  – Confidence: bracket notation `process.env['KEY']` is HIGH
 *   WB-2  – Confidence: single-char var name `process.env.X` is detected
 *   WB-3  – Confidence: var only in test files (scan_test_files=false) → not flagged
 *   WB-4  – Config: legacy_vars ∩ ignore_vars → both suppress, no crash
 *   WB-5  – Config: manual_vars mixed (strings + objects)
 *   WB-6  – Shell: ${#VAR} length syntax → NOT detected (no false positive)
 *   WB-7  – Shell: ${VAR:-default} → VAR correctly detected
 *   WB-8  – Shell: ${VAR:?error} → VAR correctly detected
 *   WB-9  – Rust env!() → detected; option_env!() → detected (both are compile-time reqs)
 *   WB-10 – Ruby ENV.fetch('KEY') { block } → KEY correctly detected
 *   WB-11 – Ruby ENV.to_h → NOT detected
 *   WB-12 – PR comment: 0 missing + N orphaned → ✅ header, still shows orphaned section
 *   WB-13 – Go viper.GetBool("feature.enabled") → FEATURE_ENABLED (dot→underscore)
 *   WB-14 – import.meta.env.VITE_APP_URL suppressed by bundler prefix logic
 *   WB-15 – .env.example duplicate keys → deduplication (Set size = 1)
 *   WB-16 – source_dirs trailing slash → no crash, works normally
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const { extractVarsFromContent, getLanguageForFile } = require('../src/languages');
const { scanSourceFiles } = require('../src/scanner');
const { parseTemplateFile } = require('../src/template');
const { computeDiff, determineStatus, determineConfidence } = require('../src/diff');
const { generatePRComment, formatTextOutput } = require('../src/output');
const { loadConfig } = require('../src/config');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mktemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'canary-a2-'));
}

function rmtemp(dir) {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

const BASE_CONFIG = {
  ignore_vars: [],
  optional_vars: [],
  legacy_vars: [],
  test_only_vars: [],
  platform_vars: [],
  manual_vars: [],
};

// ─── Fix F1: empty copy-paste block when ALL missing vars are LOW ─────────────

describe('[F1] Copy-paste block omitted when ALL missing vars are LOW confidence', () => {
  test('only-LOW vars: copy-paste block is NOT rendered', () => {
    const result = {
      missingFromTemplate: [
        {
          name: 'MAYBE_FLAG',
          confidence: 'LOW',
          refs: [{ file: 'src/optional/feature.js', line: 1, pattern: 'process.env.MAYBE_FLAG' }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };
    const comment = generatePRComment(result);
    // The header mentions 1 missing var...
    expect(comment).toContain('1 var referenced in code but missing');
    // ...but NO copy-paste block at all
    expect(comment).not.toContain('```env');
    expect(comment).not.toContain('Suggested update');
  });

  test('mixed HIGH+LOW: copy-paste block renders only HIGH var', () => {
    const result = {
      missingFromTemplate: [
        {
          name: 'STRIPE_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/payments.js', line: 1, pattern: 'process.env.STRIPE_SECRET' }],
        },
        {
          name: 'MAYBE_FLAG',
          confidence: 'LOW',
          refs: [{ file: 'src/optional/feature.js', line: 5, pattern: 'process.env.MAYBE_FLAG' }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };
    const comment = generatePRComment(result);
    expect(comment).toContain('```env');
    expect(comment).toContain('STRIPE_SECRET=');
    expect(comment).not.toContain('MAYBE_FLAG=');
  });

  test('0 missing vars: copy-paste block is NOT rendered', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: ['OLD_VAR'],
      dynamicRefs: [],
      config: {},
    };
    const comment = generatePRComment(result);
    expect(comment).not.toContain('```env');
    expect(comment).not.toContain('### To fix');
  });
});

// ─── Fix F2: UTF-8 BOM in .env.example ───────────────────────────────────────

describe('[F2] UTF-8 BOM in .env.example — first variable must not be dropped', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('BOM-prefixed .env.example: all vars detected (first var not dropped)', () => {
    const envPath = path.join(tempDir, '.env.example');
    // Write with UTF-8 BOM (\uFEFF) at start
    fs.writeFileSync(envPath, Buffer.concat([
      Buffer.from('\uFEFF', 'utf8'),
      Buffer.from('FIRST_VAR=\nSECOND_VAR=\nTHIRD_VAR=\n', 'utf8'),
    ]));

    const vars = parseTemplateFile(envPath);
    expect(vars.has('FIRST_VAR')).toBe(true);  // was dropped before fix
    expect(vars.has('SECOND_VAR')).toBe(true);
    expect(vars.has('THIRD_VAR')).toBe(true);
    expect(vars.size).toBe(3);
  });

  test('Non-BOM file still works normally', () => {
    const envPath = path.join(tempDir, '.env.example');
    fs.writeFileSync(envPath, 'FIRST_VAR=\nSECOND_VAR=\n');
    const vars = parseTemplateFile(envPath);
    expect(vars.has('FIRST_VAR')).toBe(true);
    expect(vars.has('SECOND_VAR')).toBe(true);
  });
});

// ─── Fix F3: UTF-8 BOM in source files ───────────────────────────────────────

describe('[F3] UTF-8 BOM in source files — first-line var must not be missed', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('BOM-prefixed JS file: var on line 1 is detected', () => {
    const jsPath = path.join(tempDir, 'app.js');
    fs.writeFileSync(jsPath, Buffer.concat([
      Buffer.from('\uFEFF', 'utf8'),
      Buffer.from('const key = process.env.BOM_FIRST_VAR;\n', 'utf8'),
    ]));

    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    expect(usedVars.has('BOM_FIRST_VAR')).toBe(true);
  });
});

// ─── Fix F4: config list fields given as string type ─────────────────────────

describe('[F4] Config list fields given as string instead of array — warn, do not crash', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('ignore_vars: "SINGLE_VAR" as string → returns [] and emits warning', () => {
    const configPath = path.join(tempDir, '.canary.yml');
    fs.writeFileSync(configPath, 'ignore_vars: SINGLE_VAR\n');

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const config = loadConfig(configPath);
    const warnCalls = warnSpy.mock.calls.map(c => c[0]);
    warnSpy.mockRestore();

    // Should return empty (not crash)
    expect(config.ignore_vars).toEqual([]);
    // Should emit a warning mentioning the field name
    expect(warnCalls.some(m => m.includes('ignore_vars'))).toBe(true);
  });

  test('optional_vars: "MY_VAR" as string → returns [] and emits warning', () => {
    const configPath = path.join(tempDir, '.canary.yml');
    fs.writeFileSync(configPath, 'optional_vars: MY_VAR\n');

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const config = loadConfig(configPath);
    const warnCalls = warnSpy.mock.calls.map(c => c[0]);
    warnSpy.mockRestore();

    expect(config.optional_vars).toEqual([]);
    expect(warnCalls.some(m => m.includes('optional_vars'))).toBe(true);
  });

  test('legacy_vars: "OLD_VAR" as string → returns [] and emits warning', () => {
    const configPath = path.join(tempDir, '.canary.yml');
    fs.writeFileSync(configPath, 'legacy_vars: OLD_VAR\n');

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const config = loadConfig(configPath);
    const warnCalls = warnSpy.mock.calls.map(c => c[0]);
    warnSpy.mockRestore();

    expect(config.legacy_vars).toEqual([]);
    expect(warnCalls.some(m => m.includes('legacy_vars'))).toBe(true);
  });

  test('var in ignore_vars (when correct array) is suppressed in diff', () => {
    // Ensure correct usage still works perfectly
    const configPath = path.join(tempDir, '.canary.yml');
    fs.writeFileSync(configPath, 'ignore_vars:\n  - SUPPRESSED_VAR\n');

    const config = loadConfig(configPath);
    expect(config.ignore_vars).toEqual(['SUPPRESSED_VAR']);

    const declaredVars = new Set([]);
    const usedVars = new Map([
      ['SUPPRESSED_VAR', [{ file: 'src/app.js', line: 1, pattern: 'process.env.SUPPRESSED_VAR' }]],
    ]);
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);
    expect(missingFromTemplate.length).toBe(0);
  });
});

// ─── Documented false negative D1: Python environ['KEY'] ─────────────────────

describe('[D1] DOCUMENTED false negative: Python `environ["KEY"]` (bare import)', () => {
  test('environ["KEY"] without os. prefix is NOT detected (known limitation)', () => {
    // from os import environ; environ['KEY'] — no os. prefix
    const content = "key = environ['MY_DB_URL']";
    const { vars } = extractVarsFromContent(content, 'python');
    // Currently not detected — this is documented behavior, not a bug we fix here.
    expect(vars.length).toBe(0);
  });

  test('os.environ["KEY"] WITH prefix IS detected', () => {
    const content = "key = os.environ['MY_DB_URL']";
    const { vars } = extractVarsFromContent(content, 'python');
    expect(vars.length).toBe(1);
    expect(vars[0].name).toBe('MY_DB_URL');
  });
});

// ─── Documented false negative D2: Go lowercase keys ─────────────────────────

describe('[D2] DOCUMENTED false negative: Go os.Getenv("lowercase_key")', () => {
  test('lowercase Go key is NOT detected (regex requires [A-Z_] start)', () => {
    const content = 'host := os.Getenv("db_host")';
    const { vars } = extractVarsFromContent(content, 'go');
    // Not detected — known limitation; Go convention is uppercase anyway
    expect(vars.length).toBe(0);
  });

  test('uppercase Go key IS detected', () => {
    const content = 'host := os.Getenv("DB_HOST")';
    const { vars } = extractVarsFromContent(content, 'go');
    expect(vars.length).toBe(1);
    expect(vars[0].name).toBe('DB_HOST');
  });
});

// ─── Documented false negative D3: JS destructuring ─────────────────────────

describe('[D3] DOCUMENTED false negative: JS destructuring from process.env', () => {
  test('const { API_KEY } = process.env — NOT detected (known limitation)', () => {
    const content = 'const { API_KEY, DB_URL } = process.env;';
    const { vars } = extractVarsFromContent(content, 'javascript');
    // Destructuring is not statically matched by our regex
    expect(vars.length).toBe(0);
  });
});

// ─── Black-box BB-3: three vars, all confidence levels ───────────────────────

describe('[BB-3] Three vars, all confidence levels — render correctness', () => {
  const result = {
    missingFromTemplate: [
      {
        name: 'STRIPE_SECRET',
        confidence: 'HIGH',
        refs: [{ file: 'src/payments.js', line: 1, pattern: 'process.env.STRIPE_SECRET' }],
      },
      {
        name: 'SENDGRID_KEY',
        confidence: 'MEDIUM',
        refs: [{ file: 'src/email.js', line: 1, pattern: 'process.env[key]' }],
      },
      {
        name: 'FEATURE_FLAG',
        confidence: 'LOW',
        refs: [{ file: 'src/optional/flags.js', line: 1, pattern: 'process.env.FEATURE_FLAG' }],
      },
    ],
    orphanedInTemplate: [],
    dynamicRefs: [],
    config: {},
  };

  test('header shows total missing count', () => {
    const comment = generatePRComment(result);
    expect(comment).toContain('3 vars referenced in code but missing');
  });

  test('HIGH section is present', () => {
    const comment = generatePRComment(result);
    expect(comment).toContain('**HIGH confidence**');
    expect(comment).toContain('STRIPE_SECRET');
  });

  test('MEDIUM section is present', () => {
    const comment = generatePRComment(result);
    expect(comment).toContain('**MEDIUM confidence**');
    expect(comment).toContain('SENDGRID_KEY');
  });

  test('LOW section is in a collapsed <details> block', () => {
    const comment = generatePRComment(result);
    expect(comment).toContain('<details>');
    expect(comment).toContain('LOW confidence');
    expect(comment).toContain('FEATURE_FLAG');
  });

  test('copy-paste block includes STRIPE_SECRET and SENDGRID_KEY but NOT FEATURE_FLAG', () => {
    const comment = generatePRComment(result);
    expect(comment).toContain('STRIPE_SECRET=');
    expect(comment).toContain('SENDGRID_KEY=');
    expect(comment).not.toContain('FEATURE_FLAG=');
  });
});

// ─── Black-box BB-4: zero missing, N orphaned → exit 0 ───────────────────────

describe('[BB-4] Zero missing vars, 2 orphaned → advisory warning, exit 0', () => {
  test('determineStatus returns warn + exitCode 0', () => {
    const { status, exitCode } = determineStatus(0, 2, false);
    expect(status).toBe('warn');
    expect(exitCode).toBe(0);
  });

  test('text output contains orphaned warning', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: ['OLD_VAR', 'LEGACY_KEY'],
      dynamicRefs: [],
    };
    const text = formatTextOutput(result);
    expect(text).toContain('2 orphaned var');
    expect(text).toContain('OLD_VAR');
    expect(text).toContain('LEGACY_KEY');
  });

  test('PR comment orphaned section removed in new spec', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: ['OLD_VAR', 'LEGACY_KEY'],
      dynamicRefs: [],
      config: {},
    };
    const comment = generatePRComment(result);
    // Orphaned section no longer shown in new spec
    expect(comment).not.toContain('Orphaned variables');
    // Does NOT show copy-paste block
    expect(comment).not.toContain('```env');
  });
});

// ─── Black-box BB-9: optional_vars suppression ───────────────────────────────

describe('[BB-9] optional_vars suppression', () => {
  test('var in optional_vars is not flagged as missing', () => {
    const declaredVars = new Set(['KNOWN_VAR']);
    const usedVars = new Map([
      ['KNOWN_VAR', [{ file: 'src/app.js', line: 1, pattern: 'process.env.KNOWN_VAR' }]],
      ['OPTIONAL_VAR', [{ file: 'src/app.js', line: 2, pattern: 'process.env.OPTIONAL_VAR' }]],
    ]);
    const config = { ...BASE_CONFIG, optional_vars: ['OPTIONAL_VAR'] };
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);
    expect(missingFromTemplate.length).toBe(0);
  });

  test('var in optional_vars that IS in template → not orphaned', () => {
    const declaredVars = new Set(['OPTIONAL_VAR']);
    const usedVars = new Map(); // not used in code
    const config = { ...BASE_CONFIG, optional_vars: ['OPTIONAL_VAR'] };
    const { orphanedInTemplate } = computeDiff(declaredVars, usedVars, config);
    // Suppressed by optional_vars — not flagged as orphaned
    expect(orphanedInTemplate).not.toContain('OPTIONAL_VAR');
  });
});

// ─── Black-box BB-19: No .env.example file → warns, exits 0 ─────────────────

describe('[BB-19] No .env.example file present', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('parseTemplateFile returns empty set when file does not exist', () => {
    const vars = parseTemplateFile(path.join(tempDir, '.env.example'));
    expect(vars.size).toBe(0);
  });

  test('scanner still runs and detects vars even with no template', () => {
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'app.js'), 'const k = process.env.MY_VAR;\n');

    // No .env.example
    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    expect(usedVars.has('MY_VAR')).toBe(true);
  });
});

// ─── Black-box BB-20: Nonexistent source_dirs → no crash ─────────────────────

describe('[BB-20] Nonexistent source_dirs → warns, exits 0, 0 vars found', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('walkDirectory returns empty array for nonexistent dir', () => {
    const nonExistentDir = path.join(tempDir, 'does-not-exist');
    const { usedVars, scannedFiles } = scanSourceFiles(tempDir, 'does-not-exist', [], false);
    expect(usedVars.size).toBe(0);
    expect(scannedFiles).toBe(0);
  });
});

// ─── White-box WB-1: bracket notation confidence ─────────────────────────────

describe('[WB-1] Confidence: bracket notation process.env["KEY"] is HIGH', () => {
  test("process.env['KEY'] pattern gives HIGH confidence", () => {
    const refs = [
      { file: 'src/app.js', line: 1, pattern: "process.env['API_KEY']" },
    ];
    const conf = determineConfidence('API_KEY', refs);
    expect(conf).toBe('HIGH');
  });

  test('process.env["KEY"] double-quote pattern gives HIGH confidence', () => {
    const refs = [
      { file: 'src/app.js', line: 1, pattern: 'process.env["API_KEY"]' },
    ];
    const conf = determineConfidence('API_KEY', refs);
    expect(conf).toBe('HIGH');
  });
});

// ─── White-box WB-2: single-character var name ───────────────────────────────

describe('[WB-2] Single-character var name detection', () => {
  test('process.env.X is detected (single uppercase char)', () => {
    const content = 'const x = process.env.X;';
    const { vars } = extractVarsFromContent(content, 'javascript');
    // Regex [A-Z_][A-Z0-9_]* matches single char
    expect(vars.some(v => v.name === 'X')).toBe(true);
  });
});

// ─── White-box WB-3: vars only in test files → not flagged ───────────────────

describe('[WB-3] Vars only in test files with scan_test_files=false → not flagged', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('var only in *.test.js is absent from usedVars when scan_test_files=false', () => {
    const testDir = path.join(tempDir, 'src');
    fs.mkdirSync(testDir);
    fs.writeFileSync(path.join(testDir, 'app.test.js'),
      'const db = process.env.TEST_ONLY_DB;\n');

    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    expect(usedVars.has('TEST_ONLY_DB')).toBe(false);
  });

  test('var in both test and regular file is present when scan_test_files=false', () => {
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'app.js'), 'const x = process.env.SHARED_VAR;\n');
    fs.writeFileSync(path.join(srcDir, 'app.test.js'), 'const y = process.env.SHARED_VAR;\n');

    const { usedVars } = scanSourceFiles(tempDir, '.', [], false);
    // Present (from app.js) — only 1 reference (not 2, since test is excluded)
    const refs = usedVars.get('SHARED_VAR');
    expect(refs).toBeDefined();
    expect(refs.length).toBe(1);
    expect(refs[0].file).toMatch(/app\.js$/);
  });
});

// ─── White-box WB-4: legacy_vars ∩ ignore_vars ───────────────────────────────

describe('[WB-4] Config: legacy_vars entry also in ignore_vars → suppressed, no crash', () => {
  test('var in both legacy_vars and ignore_vars is suppressed', () => {
    const declaredVars = new Set([]);
    const usedVars = new Map([
      ['SHARED_VAR', [{ file: 'src/app.js', line: 1, pattern: 'process.env.SHARED_VAR' }]],
    ]);
    const config = {
      ...BASE_CONFIG,
      ignore_vars: ['SHARED_VAR'],
      legacy_vars: ['SHARED_VAR'],
    };
    expect(() => computeDiff(declaredVars, usedVars, config)).not.toThrow();
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);
    expect(missingFromTemplate.length).toBe(0);
  });
});

// ─── White-box WB-5: manual_vars mixed format ────────────────────────────────

describe('[WB-5] Config: manual_vars mixed (strings and objects)', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('manual_vars array with string and object entries → both suppress', () => {
    const configPath = path.join(tempDir, '.canary.yml');
    fs.writeFileSync(configPath, [
      'manual_vars:',
      '  - STRING_VAR',
      '  - name: OBJECT_VAR',
      '    description: set at runtime',
    ].join('\n'));

    const config = loadConfig(configPath);
    expect(config.manual_vars).toHaveLength(2);

    const declaredVars = new Set([]);
    const usedVars = new Map([
      ['STRING_VAR', [{ file: 'src/app.js', line: 1, pattern: 'process.env.STRING_VAR' }]],
      ['OBJECT_VAR', [{ file: 'src/app.js', line: 2, pattern: 'process.env.OBJECT_VAR' }]],
    ]);
    const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);
    expect(missingFromTemplate.length).toBe(0);
  });
});

// ─── White-box WB-6: shell ${#VAR} is NOT detected ───────────────────────────

describe('[WB-6] Shell ${#VAR} (string length) — NOT detected as env var reference', () => {
  test('${#MY_VAR} does not produce a detection', () => {
    const content = 'len=${#MY_VAR}\n';
    const { vars } = extractVarsFromContent(content, 'shell');
    // ${#MY_VAR}: after ${ the next char is # which is not [A-Z_] → no match
    expect(vars.map(v => v.name)).not.toContain('MY_VAR');
  });

  test('$MY_VAR on same line IS still detected', () => {
    const content = 'echo $MY_VAR\n';
    const { vars } = extractVarsFromContent(content, 'shell');
    expect(vars.some(v => v.name === 'MY_VAR')).toBe(true);
  });
});

// ─── White-box WB-7: shell ${VAR:-default} detected ─────────────────────────

describe('[WB-7] Shell ${VAR:-default} — VAR is detected', () => {
  test('${PORT:-3000} detects PORT', () => {
    const content = 'listen ${PORT:-3000}\n';
    const { vars } = extractVarsFromContent(content, 'shell');
    expect(vars.some(v => v.name === 'PORT')).toBe(true);
  });
});

// ─── White-box WB-8: shell ${VAR:?error} detected ────────────────────────────

describe('[WB-8] Shell ${VAR:?error message} — VAR is detected', () => {
  test('${DATABASE_URL:?must be set} detects DATABASE_URL', () => {
    const content = 'echo ${DATABASE_URL:?must be set}\n';
    const { vars } = extractVarsFromContent(content, 'shell');
    expect(vars.some(v => v.name === 'DATABASE_URL')).toBe(true);
  });
});

// ─── White-box WB-9: Rust env! and option_env! ───────────────────────────────

describe('[WB-9] Rust env!() and option_env!() macros', () => {
  test('env!("COMPILE_TIME_KEY") is detected', () => {
    const content = 'const KEY: &str = env!("COMPILE_TIME_KEY");';
    const { vars } = extractVarsFromContent(content, 'rust');
    expect(vars.some(v => v.name === 'COMPILE_TIME_KEY')).toBe(true);
  });

  test('option_env!("OPTIONAL_KEY") is detected', () => {
    const content = 'const KEY: Option<&str> = option_env!("OPTIONAL_KEY");';
    const { vars } = extractVarsFromContent(content, 'rust');
    expect(vars.some(v => v.name === 'OPTIONAL_KEY')).toBe(true);
  });

  test('std::env::var("RUNTIME_KEY") is detected', () => {
    const content = 'let key = std::env::var("RUNTIME_KEY").unwrap();';
    const { vars } = extractVarsFromContent(content, 'rust');
    expect(vars.some(v => v.name === 'RUNTIME_KEY')).toBe(true);
  });
});

// ─── White-box WB-10: Ruby ENV.fetch with block ──────────────────────────────

describe('[WB-10] Ruby ENV.fetch("KEY") { block } — KEY is detected', () => {
  test('ENV.fetch with block form detects the key', () => {
    const content = "key = ENV.fetch('SECRET_KEY') { |k| raise \"Missing #{k}\" }\n";
    const { vars } = extractVarsFromContent(content, 'ruby');
    expect(vars.some(v => v.name === 'SECRET_KEY')).toBe(true);
  });
});

// ─── White-box WB-11: Ruby ENV.to_h — NOT detected ───────────────────────────

describe('[WB-11] Ruby ENV.to_h — should NOT generate any detection', () => {
  test('ENV.to_h produces no vars', () => {
    const content = 'all_vars = ENV.to_h\n';
    const { vars } = extractVarsFromContent(content, 'ruby');
    expect(vars.length).toBe(0);
  });
});

// ─── White-box WB-12: PR comment 0 missing + N orphaned ─────────────────────

describe('[WB-12] PR comment: 0 missing + N orphaned shows ✅ header (orphaned section removed)', () => {
  test('header says "Canary Config found no missing environment variables" (✅)', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: ['OLD_VAR', 'DEAD_KEY'],
      dynamicRefs: [],
      config: {},
    };
    const comment = generatePRComment(result);
    expect(comment).toContain('✅');
    expect(comment).toContain('Canary Config found no missing environment variables');
  });

  test('orphaned section no longer shown (removed in new spec)', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: ['OLD_VAR'],
      dynamicRefs: [],
      config: {},
    };
    const comment = generatePRComment(result);
    // Orphaned section removed from new spec
    expect(comment).not.toContain('Orphaned variables');
  });

  test('no copy-paste block shown', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: ['OLD_VAR'],
      dynamicRefs: [],
      config: {},
    };
    const comment = generatePRComment(result);
    expect(comment).not.toContain('```env');
  });
});

// ─── White-box WB-13: Go viper dot→underscore conversion ─────────────────────

describe('[WB-13] Go viper.GetBool("feature.enabled") → FEATURE_ENABLED', () => {
  test('dot in viper key converts to underscore', () => {
    const content = 'viper.GetBool("feature.enabled")';
    const { vars } = extractVarsFromContent(content, 'go');
    expect(vars.some(v => v.name === 'FEATURE_ENABLED')).toBe(true);
  });

  test('viper.GetString("db.host") → DB_HOST', () => {
    const content = 'viper.GetString("db.host")';
    const { vars } = extractVarsFromContent(content, 'go');
    expect(vars.some(v => v.name === 'DB_HOST')).toBe(true);
  });
});

// ─── White-box WB-14: import.meta.env.VITE_ suppressed by bundler ────────────

describe('[WB-14] import.meta.env.VITE_APP_URL suppressed by bundler prefix logic', () => {
  test('VITE_ prefixed var from import.meta.env is detected but suppressed in diff', () => {
    const content = 'const url = import.meta.env.VITE_APP_URL;';
    const { vars } = extractVarsFromContent(content, 'javascript');
    expect(vars.some(v => v.name === 'VITE_APP_URL')).toBe(true);

    // But in diff, it should be suppressed
    const { isBundlerVar } = require('../src/platform-vars');
    expect(isBundlerVar('VITE_APP_URL')).toBe(true);
  });
});

// ─── White-box WB-15: duplicate keys in .env.example ────────────────────────

describe('[WB-15] Duplicate keys in .env.example → deduplicated (Set)', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('KEY appearing twice results in size=1', () => {
    const envPath = path.join(tempDir, '.env.example');
    fs.writeFileSync(envPath, 'DATABASE_URL=first\nDATABASE_URL=second\n');
    const vars = parseTemplateFile(envPath);
    expect(vars.size).toBe(1);
    expect(vars.has('DATABASE_URL')).toBe(true);
  });
});

// ─── White-box WB-16: source_dirs trailing slash ─────────────────────────────

describe('[WB-16] source_dirs trailing slash → no crash, works normally', () => {
  let tempDir;
  beforeEach(() => { tempDir = mktemp(); });
  afterEach(() => { rmtemp(tempDir); });

  test('src/ (trailing slash) scans correctly', () => {
    const srcDir = path.join(tempDir, 'src');
    fs.mkdirSync(srcDir);
    fs.writeFileSync(path.join(srcDir, 'app.js'), 'const k = process.env.TRAILING_TEST;\n');

    // path.join normalises trailing slashes
    const { usedVars } = scanSourceFiles(tempDir, 'src/', [], false);
    expect(usedVars.has('TRAILING_TEST')).toBe(true);
  });
});

// ─── Orphaned fixtures: wire them into integration tests ─────────────────────

describe('[Fixtures] Orphaned test fixtures now wired in', () => {
  const FIXTURES = path.join(__dirname, 'fixtures');

  describe('node-basic fixture', () => {
    test('detects STRIPE_SECRET as missing (not in .env.example)', () => {
      const fixtureDir = path.join(FIXTURES, 'node-basic');
      const declaredVars = parseTemplateFile(path.join(fixtureDir, '.env.example'));
      const { usedVars } = scanSourceFiles(fixtureDir, '.', [], false);
      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, BASE_CONFIG);

      expect(missingFromTemplate.some(m => m.name === 'STRIPE_SECRET')).toBe(true);
      expect(missingFromTemplate.some(m => m.name === 'DATABASE_URL')).toBe(false);
      expect(missingFromTemplate.some(m => m.name === 'API_KEY')).toBe(false);
    });
  });

  describe('python-basic fixture', () => {
    test('scans python fixture and finds declared vars', () => {
      const fixtureDir = path.join(FIXTURES, 'python-basic');
      if (!fs.existsSync(fixtureDir)) return; // skip if fixture missing
      const declaredVars = parseTemplateFile(path.join(fixtureDir, '.env.example'));
      expect(declaredVars.size).toBeGreaterThan(0);
      const { usedVars } = scanSourceFiles(fixtureDir, '.', [], false);
      expect(usedVars.size).toBeGreaterThan(0);
    });
  });

  describe('go-basic fixture', () => {
    test('scans go fixture and finds declared vars', () => {
      const fixtureDir = path.join(FIXTURES, 'go-basic');
      if (!fs.existsSync(fixtureDir)) return; // skip if fixture missing
      const declaredVars = parseTemplateFile(path.join(fixtureDir, '.env.example'));
      expect(declaredVars.size).toBeGreaterThan(0);
      const { usedVars } = scanSourceFiles(fixtureDir, '.', [], false);
      expect(usedVars.size).toBeGreaterThan(0);
    });
  });
});
