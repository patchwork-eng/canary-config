const { computeDiff, determineStatus, determineConfidence } = require('../src/diff');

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
    test('default behavior: exits 0 even with HIGH confidence missing vars', () => {
      const missingVars = [
        { name: 'VAR1', confidence: 'HIGH', refs: [] }
      ];
      const { status, exitCode } = determineStatus(missingVars, 0, false, false);

      expect(status).toBe('warn');
      expect(exitCode).toBe(0);
    });

    test('default behavior: exits 0 even with MEDIUM confidence missing vars', () => {
      const missingVars = [
        { name: 'VAR1', confidence: 'MEDIUM', refs: [] }
      ];
      const { status, exitCode } = determineStatus(missingVars, 0, false, false);

      expect(status).toBe('warn');
      expect(exitCode).toBe(0);
    });

    test('default behavior: exits 0 even with LOW confidence missing vars', () => {
      const missingVars = [
        { name: 'VAR1', confidence: 'LOW', refs: [] }
      ];
      const { status, exitCode } = determineStatus(missingVars, 0, false, false);

      expect(status).toBe('warn');
      expect(exitCode).toBe(0);
    });

    test('fail_on_missing=true: exits 1 with HIGH confidence vars', () => {
      const missingVars = [
        { name: 'VAR1', confidence: 'HIGH', refs: [] }
      ];
      const { status, exitCode } = determineStatus(missingVars, 0, true, false);

      expect(status).toBe('fail');
      expect(exitCode).toBe(1);
    });

    test('fail_on_missing=true: exits 1 with MEDIUM confidence vars', () => {
      const missingVars = [
        { name: 'VAR1', confidence: 'MEDIUM', refs: [] }
      ];
      const { status, exitCode } = determineStatus(missingVars, 0, true, false);

      expect(status).toBe('fail');
      expect(exitCode).toBe(1);
    });

    test('fail_on_missing=true: exits 0 with ONLY LOW confidence vars', () => {
      const missingVars = [
        { name: 'VAR1', confidence: 'LOW', refs: [] }
      ];
      const { status, exitCode } = determineStatus(missingVars, 0, true, false);

      expect(status).toBe('warn');
      expect(exitCode).toBe(0);
    });

    test('fail_on_missing=true: exits 1 when mix of HIGH and LOW confidence vars', () => {
      const missingVars = [
        { name: 'VAR1', confidence: 'HIGH', refs: [] },
        { name: 'VAR2', confidence: 'LOW', refs: [] }
      ];
      const { status, exitCode } = determineStatus(missingVars, 0, true, false);

      expect(status).toBe('fail');
      expect(exitCode).toBe(1);
    });

    test('fail_on_missing=true: exits 0 with 0 missing vars', () => {
      const missingVars = [];
      const { status, exitCode } = determineStatus(missingVars, 0, true, false);

      expect(status).toBe('pass');
      expect(exitCode).toBe(0);
    });

    test('returns fail when orphaned and fail_on_orphaned is true', () => {
      const missingVars = [];
      const { status, exitCode } = determineStatus(missingVars, 1, false, true);

      expect(status).toBe('fail');
      expect(exitCode).toBe(1);
    });

    test('returns warn when orphaned but fail_on_orphaned is false', () => {
      const missingVars = [];
      const { status, exitCode } = determineStatus(missingVars, 1, false, false);

      expect(status).toBe('warn');
      expect(exitCode).toBe(0);
    });

    test('returns pass when no issues', () => {
      const missingVars = [];
      const { status, exitCode } = determineStatus(missingVars, 0, false, false);

      expect(status).toBe('pass');
      expect(exitCode).toBe(0);
    });
  });

  describe('determineConfidence', () => {
    test('returns HIGH for exact static string match', () => {
      const refs = [
        { file: 'src/app.js', line: 1, pattern: 'process.env.STRIPE_KEY' },
        { file: 'src/payments.js', line: 5, pattern: 'process.env.STRIPE_KEY' },
      ];
      const confidence = determineConfidence('STRIPE_KEY', refs);
      expect(confidence).toBe('HIGH');
    });

    test('returns MEDIUM for multiple files', () => {
      const refs = [
        { file: 'src/app.js', line: 1, pattern: 'process.env[key]' },
        { file: 'src/config.js', line: 5, pattern: 'process.env[key]' },
      ];
      const confidence = determineConfidence('SOME_VAR', refs);
      expect(confidence).toBe('MEDIUM');
    });

    test('returns LOW for single file with optional path', () => {
      const refs = [
        { file: 'src/optional/feature.js', line: 1, pattern: 'process.env.FEATURE_FLAG' },
      ];
      const confidence = determineConfidence('FEATURE_FLAG', refs);
      expect(confidence).toBe('LOW');
    });

    test('returns MEDIUM for single file without low-confidence indicators', () => {
      const refs = [
        { file: 'src/app.js', line: 1, pattern: 'process.env[key]' },
      ];
      const confidence = determineConfidence('SOME_VAR', refs);
      expect(confidence).toBe('MEDIUM');
    });
  });

  describe('manual_vars support', () => {
    test('excludes vars in manual_vars (object format)', () => {
      const declaredVars = new Set(['VAR1']);
      const usedVars = new Map([
        ['VAR2', [{ file: 'src/app.js', line: 1, pattern: 'process.env[key]' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
        manual_vars: [
          { name: 'VAR2', description: 'Dynamic var', required: true },
        ],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(0);
    });

    test('excludes vars in manual_vars (string format)', () => {
      const declaredVars = new Set(['VAR1']);
      const usedVars = new Map([
        ['VAR2', [{ file: 'src/app.js', line: 1, pattern: 'process.env[key]' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
        manual_vars: ['VAR2'],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(0);
    });
  });

  describe('confidence in result', () => {
    test('missing vars include confidence field', () => {
      const declaredVars = new Set([]);
      const usedVars = new Map([
        ['VAR1', [{ file: 'src/app.js', line: 1, pattern: 'process.env.VAR1' }]],
      ]);
      const config = {
        ignore_vars: [],
        optional_vars: [],
        legacy_vars: [],
        platform_vars: [],
      };

      const { missingFromTemplate } = computeDiff(declaredVars, usedVars, config);

      expect(missingFromTemplate.length).toBe(1);
      expect(missingFromTemplate[0].confidence).toBeDefined();
      expect(['HIGH', 'MEDIUM', 'LOW']).toContain(missingFromTemplate[0].confidence);
    });
  });
});
