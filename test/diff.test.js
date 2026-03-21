const { computeDiff, determineStatus } = require('../src/diff');

describe('diff.js', () => {
  describe('computeDiff', () => {
    test('identifies vars missing from template', () => {
      const declaredVars = new Set(['VAR1', 'VAR2']);
      const usedVars = new Map([
        ['VAR1', [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR1' }]],
        ['VAR3', [{ file: 'src/app.js', line: 2, pattern: 'process.env.VAR3' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(1);
      expect(missingFromTemplate[0].name).toBe('VAR3');
    });

    test('identifies orphaned vars in template', () => {
      const declaredVars = new Set(['VAR1', 'VAR2', 'VAR3']);
      const usedVars = new Map([
        ['VAR1', [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR1' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
      };

      const { orphanedInTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(orphanedInTemplate.length).toBe(2);
      expect(orphanedInTemplate).toContain('VAR2');
      expect(orphanedInTemplate).toContain('VAR3');
    });

    test('excludes vars in ignore_vars', () => {
      const declaredVars = new Set(['VAR1']);
      const usedVars = new Map([
        ['VAR2', [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR2' }]],
      ]);
      const config = {
        ignore_vars: ['VAR2'],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(0);
    });

    test('excludes vars in optional_vars', () => {
      const declaredVars = new Set(['VAR1']);
      const usedVars = new Map([
        ['VAR2', [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR2' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: ['VAR2'],
        legacy_vars: [],
        platform_vars: [],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(0);
    });

    test('excludes vars in legacy_vars', () => {
      const declaredVars = new Set(['VAR1']);
      const usedVars = new Map([
        ['VAR2', [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR2' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: ['VAR2'],
        platform_vars: [],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(0);
    });

    test('excludes platform vars', () => {
      const declaredVars = new Set([]);
      const usedVars = new Map([
        ['PORT', [{ file: 'src/app.js', line: 1, pattern: 'process.env.PORT' }]],
        ['NODE_ENV', [{ file: 'src/app.js', line: 2, pattern: 'process.env.NODE_ENV' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(0);
    });

    test('clean case: all vars match', () => {
      const declaredVars = new Set(['VAR1', 'VAR2']);
      const usedVars = new Map([
        ['VAR1', [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR1' }]],
        ['VAR2', [{ file: 'src/app.js', line: 2, pattern: 'process.env.VAR2' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
      };

      const { missingFromTemplate, orphanedInTemplate } = computeDiff(
        declaredVars,
        usedVars,
        config
      );

      expect(missingFromTemplate.length).toBe(0);
      expect(orphanedInTemplate.length).toBe(0);
    });
  });

  describe('determineStatus', () => {
    test('returns fail when missing vars exist', () => {
      const { status, exitCode } = determineStatus(1, 0, false);

      expect(status).toBe('fail');
      expect(exitCode).toBe(1);
    });

    test('returns fail when orphaned and fail_on_orphaned is true', () => {
      const { status, exitCode } = determineStatus(0, 1, true);

      expect(status).toBe('fail');
      expect(exitCode).toBe(1);
    });

    test('returns warn when orphaned but fail_on_orphaned is false', () => {
      const { status, exitCode } = determineStatus(0, 1, false);

      expect(status).toBe('warn');
      expect(exitCode).toBe(0);
    });

    test('returns pass when no issues', () => {
      const { status, exitCode } = determineStatus(0, 0, false);

      expect(status).toBe('pass');
      expect(exitCode).toBe(0);
    });
  });
});
