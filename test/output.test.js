const { formatTextOutput, formatJsonOutput, generatePRComment } = require('../src/output');

describe('output.js', () => {
  describe('formatTextOutput', () => {
    test('formats missing vars', () => {
      const result = {
        missingFromTemplate: [
          {
            name: 'DATABASE_URL',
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
  });

  describe('generatePRComment', () => {
    test('generates comment with missing vars table', () => {
      const result = {
        missingFromTemplate: [
          {
            name: 'DATABASE_URL',
            refs: [{ file: 'src/db.js', line: 10, pattern: 'process.env.DATABASE_URL' }],
          },
        ],
        orphanedInTemplate: [],
        dynamicRefs: [],
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('🐦 Canary Config');
      expect(comment).toContain('1 env var(s) missing');
      expect(comment).toContain('DATABASE_URL');
      expect(comment).toContain('src/db.js');
      expect(comment).toContain('| Variable | First seen in | Line |');
    });

    test('includes orphaned vars in collapsible section', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: ['OLD_VAR', 'LEGACY_KEY'],
        dynamicRefs: [],
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('<details>');
      expect(comment).toContain('not found in codebase');
      expect(comment).toContain('OLD_VAR');
      expect(comment).toContain('LEGACY_KEY');
    });

    test('shows success message when clean', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [],
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('All env vars are properly documented');
    });

    test('includes Openclaw suite footer', () => {
      const result = {
        missingFromTemplate: [],
        orphanedInTemplate: [],
        dynamicRefs: [],
      };

      const comment = generatePRComment(result);

      expect(comment).toContain('Openclaw Suite');
      expect(comment).toContain('Difflog');
      expect(comment).toContain('AutoPR');
      expect(comment).toContain('Fragile');
    });
  });
});
