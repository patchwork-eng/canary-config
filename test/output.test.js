const { formatTextOutput, formatJsonOutput, generatePRComment } = require('../src/output');

describe('output.js', () => {
  describe('formatTextOutput', () => {
    test('formats missing vars with confidence levels', () => {
      const result = {
        missingFromTemplate: [
          {
            name: 'DATABASE_URL',
            confidence: 'HIGH',
            refs: [
              { file: 'src/db.js', line: 10, pattern: 'process.env.DATABASE_URL' },
            ],
          },
        ],
        orphanedInTemplate: [],
        dynamicRefs: [],
      };

      const output = formatTextOutput(result);

      expect(output).toContain('1 missing env var');
      expect(output).toContain('[HIGH]');
      expect(output).toContain('DATABASE_URL');
      expect(output).toContain('src/db.js:10');
    });

    test('formats orphaned vars', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: ['OLD_VAR', 'LEGACY_KEY'],
        dynamicRefs: [],
      };

      const output = formatTextOutput(result);

      expect(output).toContain('2 orphaned var');
      expect(output).toContain('OLD_VAR');
      expect(output).toContain('LEGACY_KEY');
    });

    test('formats dynamic refs', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [
          { file: 'src/config.js', line: 5, pattern: 'process.env[key]' },
        ],
      };

      const output = formatTextOutput(result);

      expect(output).toContain('dynamic env var reference');
      expect(output).toContain('src/config.js');
    });

    test('shows success message when clean', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [],
      };

      const output = formatTextOutput(result);

      expect(output).toContain('All env vars are documented');
    });
  });

  describe('formatJsonOutput', () => {
    test('generates valid JSON', () => {
      const result = {
        status: 'pass',
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [],
        templateFiles: ['.env.example'],
        scannedFiles: 10,
        scanDurationMs: 150,
      };

      const json = formatJsonOutput(result);
      const parsed = JSON.parse(json);

      expect(parsed.status).toBe('pass');
      expect(parsed.scanned_files).toBe(10);
      expect(parsed.template_files).toEqual(['.env.example']);
    });

    test('includes confidence field in missing vars', () => {
      const result = {
        status: 'fail',
        missingFromTemplate: [
          {
            name: 'DATABASE_URL',
            confidence: 'HIGH',
            refs: [{ file: 'src/db.js', line: 10, pattern: 'process.env.DATABASE_URL' }],
          },
        ],
        orphanedInTemplate: [],
        dynamicRefs: [],
        templateFiles: ['.env.example'],
        scannedFiles: 10,
        scanDurationMs: 150,
      };

      const json = formatJsonOutput(result);
      const parsed = JSON.parse(json);

      expect(parsed.missing_from_template[0].confidence).toBe('HIGH');
    });
  });

  describe('generatePRComment', () => {
    test('generates comment with confidence-based grouping', () => {
      const result = {
        missingFromTemplate: [
          {
            name: 'DATABASE_URL',
            confidence: 'HIGH',
            refs: [{ file: 'src/db.js', line: 10, pattern: 'process.env.DATABASE_URL' }],
          },
          {
            name: 'API_KEY',
            confidence: 'MEDIUM',
            refs: [{ file: 'src/api.js', line: 5, pattern: 'process.env[key]' }],
          },
        ],
        orphanedInTemplate: [],
        dynamicRefs: [],
        config: {},
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('2 vars referenced in code but missing');
      expect(comment).toContain('DATABASE_URL');
      expect(comment).toContain('API_KEY');
      expect(comment).toContain('**HIGH confidence**');
      expect(comment).toContain('**MEDIUM confidence**');
    });

    test('groups LOW confidence vars in collapsed section', () => {
      const result = {
        missingFromTemplate: [
          {
            name: 'FEATURE_FLAG',
            confidence: 'LOW',
            refs: [{ file: 'src/optional/feature.js', line: 1, pattern: 'process.env.FEATURE_FLAG' }],
          },
        ],
        orphanedInTemplate: [],
        dynamicRefs: [],
        config: {},
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('<details>');
      expect(comment).toContain('LOW confidence');
      expect(comment).toContain('FEATURE_FLAG');
    });

    test('includes copy-paste block with HIGH and MEDIUM vars only', () => {
      const result = {
        missingFromTemplate: [
          {
            name: 'DATABASE_URL',
            confidence: 'HIGH',
            refs: [{ file: 'src/db.js', line: 10, pattern: 'process.env.DATABASE_URL' }],
          },
          {
            name: 'LOW_VAR',
            confidence: 'LOW',
            refs: [{ file: 'src/optional/test.js', line: 1, pattern: 'process.env.LOW_VAR' }],
          },
        ],
        orphanedInTemplate: [],
        dynamicRefs: [],
        config: {},
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('```env');
      expect(comment).toContain('DATABASE_URL=');
      expect(comment).not.toContain('LOW_VAR=');
    });

    test('includes manual_vars section when config has them', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [],
        config: {
          manual_vars: [
            { name: 'DYNAMIC_KEY', description: 'Set at runtime', required: true },
          ],
        },
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('Manual / runtime vars');
      expect(comment).toContain('DYNAMIC_KEY');
      expect(comment).toContain('Declared in .canary.yml via manual_vars');
      // Descriptions are no longer shown in the new format
      expect(comment).not.toContain('Set at runtime');
    });

    test('orphaned vars section removed from new spec', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: ['OLD_VAR', 'LEGACY_KEY'],
        dynamicRefs: [],
        config: {},
      };

      const comment = generatePRComment(result);

      // Orphaned section no longer rendered in new spec
      expect(comment).not.toContain('Orphaned variables');
    });

    test('shows success message when clean', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [],
        config: {},
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('Canary Config found no env drift');
    });

    test('includes correct Patchwork footer', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [],
        config: {},
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('[Canary Config](https://canaryconfig.dev)');
      expect(comment).toContain('[Patchwork](https://github.com/patchwork-eng)');
      expect(comment).toContain('[Difflog](https://difflog.io)');
      expect(comment).toContain('[AutoPR](https://autopr.dev)');
      expect(comment).toContain('[Fragile](https://usefragile.dev)');
      expect(comment).not.toContain('also in the suite');
    });

    test('shows one-line summary for missing vars', () => {
      const result = {
        missingFromTemplate: [
          {
            name: 'DATABASE_URL',
            confidence: 'HIGH',
            refs: [{ file: 'src/db.js', line: 10, pattern: 'process.env.DATABASE_URL' }],
          },
        ],
        orphanedInTemplate: [],
        dynamicRefs: [],
        config: {},
      };

      const comment = generatePRComment(result);

      expect(comment).toMatch(/^⚠️ Canary Config found 1 var/);
    });
  });
});
