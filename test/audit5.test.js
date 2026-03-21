/**
 * Audit Pass 5 — White-box + Black-box tests for recent output format changes
 *
 * Recent changes verified:
 *   - Removed "used in" prefix — location line is now just backtick-wrapped path
 *   - Summary line: "found N env vars used in code but missing from .env.example"
 *   - Footer simplified to just "_[Canary Config](https://canaryconfig.dev)_"
 *   - 3-gate hint system added (HIGH only, known pattern, path context)
 *
 * CRITICAL BUGS FOUND AND FIXED:
 *   Bug 1: generatePRComment crashes if result.missingFromTemplate is undefined
 *   Bug 2: generatePRComment crashes if item.refs is empty array
 *   Bug 3: getHint crashes if varName is undefined/null
 *   Bug 4: getHint crashes if filePath is undefined/null
 *   Bug 5: No validation that item.name is a string in copy-paste block
 */

'use strict';

const { generatePRComment, truncatePRComment } = require('../src/output');

// ═══════════════════════════════════════════════════════════════════════════
// WHITE-BOX BUG TESTS — Input validation failures
// ═══════════════════════════════════════════════════════════════════════════

describe('[Audit5 Bug 1] generatePRComment with undefined missingFromTemplate', () => {
  test('CRITICAL: result.missingFromTemplate = undefined should not crash', () => {
    const result = {
      missingFromTemplate: undefined,
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    // This should not throw
    expect(() => generatePRComment(result)).not.toThrow();
  });

  test('CRITICAL: result with no missingFromTemplate key should not crash', () => {
    const result = {
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });
});

describe('[Audit5 Bug 2] generatePRComment with empty refs array', () => {
  test('CRITICAL: item with empty refs array should not crash', () => {
    const result = {
      missingFromTemplate: [
        { name: 'MY_VAR', confidence: 'HIGH', refs: [] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    // This should not throw (firstRef would be undefined)
    expect(() => generatePRComment(result)).not.toThrow();
  });

  test('CRITICAL: item with undefined refs should not crash', () => {
    const result = {
      missingFromTemplate: [
        { name: 'MY_VAR', confidence: 'HIGH', refs: undefined },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });
});

describe('[Audit5 Bug 3] getHint with undefined varName', () => {
  test('CRITICAL: HIGH var with undefined name should not crash getHint', () => {
    const result = {
      missingFromTemplate: [
        { name: undefined, confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });

  test('CRITICAL: HIGH var with null name should not crash getHint', () => {
    const result = {
      missingFromTemplate: [
        { name: null, confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });
});

describe('[Audit5 Bug 4] getHint with undefined filePath', () => {
  test('CRITICAL: HIGH var with undefined file in firstRef should not crash getHint', () => {
    const result = {
      missingFromTemplate: [
        { name: 'MY_VAR', confidence: 'HIGH', refs: [{ file: undefined, line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });

  test('CRITICAL: HIGH var with null file in firstRef should not crash getHint', () => {
    const result = {
      missingFromTemplate: [
        { name: 'MY_VAR', confidence: 'HIGH', refs: [{ file: null, line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });
});

describe('[Audit5 Bug 5] Copy-paste block with non-string names', () => {
  test('MEDIUM: item.name as number should not break copy-paste block', () => {
    const result = {
      missingFromTemplate: [
        { name: 123, confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    // Should convert to string gracefully
    expect(comment).toContain('123=');
  });

  test('MEDIUM: item.name as object should not crash', () => {
    const result = {
      missingFromTemplate: [
        { name: { toString: () => 'OBJECT_VAR' }, confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// PR COMMENT OUTPUT CORRECTNESS (15 tests)
// ═══════════════════════════════════════════════════════════════════════════

describe('[Audit5] PR comment output format verification', () => {
  test('1. HIGH var location line contains backtick-wrapped path (location line has no "used in" prefix)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'HIGH_VAR', confidence: 'HIGH', refs: [{ file: 'src/app.ts', line: 42 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    // Location line should be just the backtick-wrapped path, no "used in" prefix
    expect(comment).toContain('`src/app.ts:42`');
    const lines = comment.split('\n');
    const pathLineIndex = lines.findIndex(l => l.includes('`src/app.ts:42`'));
    expect(pathLineIndex).toBeGreaterThan(-1);
    // The line with the path should start with whitespace + backtick, not "used in"
    expect(lines[pathLineIndex]).toMatch(/^\s+`src\/app\.ts:42`/);
  });

  test('2. MEDIUM var location line contains backtick-wrapped path (no "used in" prefix)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'MED_VAR', confidence: 'MEDIUM', refs: [{ file: 'src/lib.ts', line: 10 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    // Location line should be just the backtick-wrapped path
    expect(comment).toContain('`src/lib.ts:10`');
    const lines = comment.split('\n');
    const pathLineIndex = lines.findIndex(l => l.includes('`src/lib.ts:10`'));
    expect(pathLineIndex).toBeGreaterThan(-1);
    // The line with the path should start with whitespace + backtick
    expect(lines[pathLineIndex]).toMatch(/^\s+`src\/lib\.ts:10`/);
  });

  test('3. LOW var location line contains backtick-wrapped path', () => {
    const result = {
      missingFromTemplate: [
        { name: 'LOW_VAR', confidence: 'LOW', refs: [{ file: 'src/optional/feat.ts', line: 5 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('`src/optional/feat.ts:5`');
  });

  test('4. Footer is exactly "_[Canary Config](https://canaryconfig.dev)_" — nothing else', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('_[Canary Config](https://canaryconfig.dev)_');
    expect(comment).not.toContain('Patchwork');
    expect(comment).not.toContain('Difflog');
    expect(comment).not.toContain('AutoPR');
    expect(comment).not.toContain('Fragile');
  });

  test('5. Footer present in every non-empty output', () => {
    const result = {
      missingFromTemplate: [
        { name: 'VAR', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('[Canary Config](https://canaryconfig.dev)');
  });

  test('6. Summary: 1 missing var says "1 env var" (singular) not "1 env vars"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'SINGLE_VAR', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toMatch(/1 env var[^s]/);
    expect(comment).not.toContain('1 env vars');
  });

  test('7. Summary: 2 missing vars says "2 env vars" (plural)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'VAR1', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
        { name: 'VAR2', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 2 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('2 env vars');
  });

  test('8. Copy-paste block contains HIGH var name with = suffix', () => {
    const result = {
      missingFromTemplate: [
        { name: 'HIGH_VAR', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('HIGH_VAR=');
  });

  test('9. Copy-paste block does NOT contain LOW var name', () => {
    const result = {
      missingFromTemplate: [
        { name: 'HIGH_VAR', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
        { name: 'LOW_VAR', confidence: 'LOW', refs: [{ file: 'src/optional/feat.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('HIGH_VAR=');
    expect(comment).not.toContain('LOW_VAR=');
  });

  test('10. Copy-paste block uses ```env fence (not ```sh or ```)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'MY_VAR', confidence: 'HIGH', refs: [{ file: 'src/app.js', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('```env');
    expect(comment).not.toContain('```sh');
    expect(comment).not.toContain('```bash');
  });

  test('11. HIGH hint appears after path line (not before)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'STRIPE_WEBHOOK_SECRET', confidence: 'HIGH', refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    const lines = comment.split('\n');
    const varLineIndex = lines.findIndex(l => l.includes('- STRIPE_WEBHOOK_SECRET'));
    expect(varLineIndex).toBeGreaterThan(-1);
    // Line after var name should be the path
    expect(lines[varLineIndex + 1]).toContain('`src/webhooks/stripe.ts:42`');
    // Line after path should be the hint
    expect(lines[varLineIndex + 2]).toContain('Stripe webhook verification');
  });

  test('12. HIGH hint does not appear for MEDIUM confidence vars', () => {
    const result = {
      missingFromTemplate: [
        { name: 'STRIPE_KEY', confidence: 'MEDIUM', refs: [{ file: 'src/webhooks/stripe.ts', line: 10 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).not.toContain('Stripe webhook');
  });

  test('13. HIGH hint does not appear when path check fails (e.g. test file)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'STRIPE_KEY', confidence: 'HIGH', refs: [{ file: 'test/utils.ts', line: 5 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    // Should show var but not hint (no webhook in path)
    expect(comment).toContain('STRIPE_KEY');
    expect(comment).not.toContain('Stripe webhook');
  });

  test('14. Clean output: "✅ Canary Config found no env drift" — verify exact wording', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('✅ Canary Config found no env drift');
  });

  test('15. Output with only orphaned vars: summary is ✅ not ⚠️', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: ['OLD_VAR'],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('✅');
    expect(comment).not.toMatch(/^⚠️.*found 0/);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// HINT SYSTEM (10 tests)
// ═══════════════════════════════════════════════════════════════════════════

describe('[Audit5] Hint system verification', () => {
  test('16. STRIPE_WEBHOOK_SECRET + src/webhooks/stripe.ts → "Stripe webhook verification"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'STRIPE_WEBHOOK_SECRET', confidence: 'HIGH', refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe webhook verification');
  });

  test('17. JWT_SECRET + test/utils.ts → no hint (test path fails gate 3)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'JWT_SECRET', confidence: 'HIGH', refs: [{ file: 'test/utils.ts', line: 5 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('JWT_SECRET');
    // JWT requires specific paths (auth/middleware/token), so test path gets no hint
    expect(comment).not.toContain('JWT signing key');
  });

  test('18. DATABASE_URL + any path → "Database connection"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'DATABASE_URL', confidence: 'HIGH', refs: [{ file: 'src/config.ts', line: 10 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Database connection');
  });

  test('19. OPENAI_API_KEY + any path → "AI API key"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'OPENAI_API_KEY', confidence: 'HIGH', refs: [{ file: 'src/ai/client.ts', line: 8 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('AI API key');
  });

  test('20. REDIS_URL + src/session/store.ts → "Redis session/cache"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'REDIS_URL', confidence: 'HIGH', refs: [{ file: 'src/session/store.ts', line: 10 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Redis session/cache');
  });

  test('21. REDIS_URL + src/queue/worker.ts → "Redis queue"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'REDIS_URL', confidence: 'HIGH', refs: [{ file: 'src/queue/worker.ts', line: 5 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Redis queue');
  });

  test('22. MY_RANDOM_VAR + any path → no hint', () => {
    const result = {
      missingFromTemplate: [
        { name: 'MY_RANDOM_VAR', confidence: 'HIGH', refs: [{ file: 'src/app.ts', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('MY_RANDOM_VAR');
    // Verify no hint appears (next line after path should not be an indented capital letter)
    const lines = comment.split('\n');
    const varLineIndex = lines.findIndex(l => l.includes('- MY_RANDOM_VAR'));
    const pathLine = lines[varLineIndex + 1];
    const nextLine = lines[varLineIndex + 2];
    expect(pathLine).toContain('`src/app.ts:1`');
    // If nextLine exists and is not empty, it should not be a hint (hints start with 2 spaces + capital)
    if (nextLine && nextLine.trim()) {
      expect(nextLine).not.toMatch(/^\s{2}[A-Z]/);
    }
  });

  test('23. SENDGRID_API_KEY + src/mail/sender.ts → "Email service"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'SENDGRID_API_KEY', confidence: 'HIGH', refs: [{ file: 'src/mail/sender.ts', line: 5 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Email service');
  });

  test('24. SENTRY_DSN + any path → "Sentry error tracking"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'SENTRY_DSN', confidence: 'HIGH', refs: [{ file: 'src/monitoring/sentry.ts', line: 3 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Sentry error tracking');
  });

  test('25. MEDIUM confidence var with known pattern → no hint (gate 1 fails)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'STRIPE_KEY', confidence: 'MEDIUM', refs: [{ file: 'src/payments/stripe.ts', line: 10 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('STRIPE_KEY');
    expect(comment).not.toContain('Stripe payment');
    expect(comment).not.toContain('Stripe API');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// INPUT VALIDATION (5 tests)
// ═══════════════════════════════════════════════════════════════════════════

describe('[Audit5] Input validation edge cases', () => {
  test('26. result.missingFromTemplate = [] → clean output, no crash', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Canary Config found no env drift');
  });

  test('27. result.missingFromTemplate = undefined → graceful fallback', () => {
    const result = {
      missingFromTemplate: undefined,
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    // Should not crash
    expect(() => generatePRComment(result)).not.toThrow();
  });

  test('28. result with var that has refs: [] → no crash (no firstRef)', () => {
    const result = {
      missingFromTemplate: [
        { name: 'ORPHAN_VAR', confidence: 'HIGH', refs: [] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });

  test('29. result.orphanedInTemplate = undefined → graceful fallback', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: undefined,
      dynamicRefs: [],
      config: {},
    };

    expect(() => generatePRComment(result)).not.toThrow();
  });

  test('30. result.manualVars = undefined → no acknowledged section, no crash', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: { manual_vars: undefined },
    };

    const comment = generatePRComment(result);
    expect(comment).not.toContain('Manual / runtime vars');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// EDGE CASES FROM RECENT CHANGES (10 tests)
// ═══════════════════════════════════════════════════════════════════════════

describe('[Audit5] Edge cases from recent output changes', () => {
  test('31. Truncation preserves simplified footer (not old full footer)', () => {
    const longBody = '⚠️ test\n' + 'A'.repeat(70000) + '\n---\n_[Canary Config](https://canaryconfig.dev)_';
    const truncated = truncatePRComment(longBody, 65536);

    expect(truncated).toContain('[Canary Config]');
    expect(truncated).not.toContain('Patchwork');
  });

  test('32. Truncation removes LOW section first, not HIGH', () => {
    // Create a large comment with HIGH, MEDIUM, and LOW sections that exceeds 65k
    const highSection = '**HIGH confidence**\n' + '- VAR1\n  `src/file.ts:1`\n'.repeat(100);
    const medSection = '**MEDIUM confidence**\n' + '- VAR2\n  `src/file.ts:2`\n'.repeat(100);
    const lowSection = '<details>\n<summary>LOW confidence</summary>\n' + '- VAR3\n  `src/file.ts:3`\n'.repeat(10000) + '</details>\n';
    const copyPaste = 'Suggested update to .env.example:\n\n```env\n' + 'VAR1=\n'.repeat(200) + '```\n';
    const longBody = '⚠️ Summary\n\n' + highSection + '\n' + medSection + '\n' + copyPaste + '\n' + lowSection + '\n---\n_[Canary Config](https://canaryconfig.dev)_';

    // Verify the body actually exceeds the limit
    expect(longBody.length).toBeGreaterThan(65536);

    const truncated = truncatePRComment(longBody, 65536);

    // HIGH and MEDIUM should be preserved
    expect(truncated).toContain('**HIGH confidence**');
    expect(truncated).toContain('**MEDIUM confidence**');
    // LOW section should be removed (check for <details> tag, not just "LOW confidence" string which appears in notice)
    expect(truncated).not.toContain('<details>');
    expect(truncated).not.toContain('- VAR3');
    // Should have truncation notice
    expect(truncated).toContain('Output truncated');
    expect(truncated).toContain('Removed sections: LOW confidence vars');
  });

  test('33. Comment over 65k chars gets truncation notice', () => {
    const longBody = '⚠️ test\n' + 'A'.repeat(70000);
    const truncated = truncatePRComment(longBody, 65536);

    expect(truncated).toContain('Output truncated');
  });

  test('34. Comment under 65k chars does not get truncation notice', () => {
    const shortBody = '⚠️ test\nShort comment';
    const truncated = truncatePRComment(shortBody, 65536);

    expect(truncated).not.toContain('Output truncated');
    expect(truncated).toBe(shortBody);
  });

  test('35. update_existing_comment=true: searches for "Canary Config" not old emoji string', () => {
    // This is tested in the postPRComment function
    // Here we verify the comment body contains the search string
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Canary Config');
    // Should not have old emoji format
    expect(comment).not.toMatch(/🐦.*Canary Config/);
  });

  test('36. 0 missing, 0 orphaned, 0 manual_vars → exactly one line of output + footer', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    const lines = comment.split('\n').filter(l => l.trim());

    // Should have: summary line + footer
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(comment).toContain('✅');
    expect(comment).toContain('[Canary Config]');
  });

  test('37. Only manual_vars (no missing, no orphaned) → clean summary + acknowledged section', () => {
    const result = {
      missingFromTemplate: [],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {
        manual_vars: [{ name: 'MANUAL_VAR', description: 'Runtime var', required: true }],
      },
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('✅');
    expect(comment).toContain('Manual / runtime vars');
    expect(comment).toContain('MANUAL_VAR');
  });

  test('38. MEDIUM var with 2+ refs still gets no hint', () => {
    const result = {
      missingFromTemplate: [
        {
          name: 'STRIPE_KEY',
          confidence: 'MEDIUM',
          refs: [
            { file: 'src/payments/checkout.ts', line: 10 },
            { file: 'src/webhooks/stripe.ts', line: 20 },
          ],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('STRIPE_KEY');
    expect(comment).not.toContain('Stripe payment');
    expect(comment).not.toContain('Stripe webhook');
  });

  test('39. LOW var with dynamic=true gets "dynamic or indirect reference; review recommended"', () => {
    const result = {
      missingFromTemplate: [
        { name: 'DYNAMIC_VAR', confidence: 'LOW', isDynamic: true, refs: [{ file: 'src/config.ts', line: 5 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('DYNAMIC_VAR');
    expect(comment).toContain('dynamic or indirect reference; review recommended');
  });

  test('40. LOW var with dynamic=false (rare LOW) gets just path, no dynamic message', () => {
    const result = {
      missingFromTemplate: [
        { name: 'LOW_VAR', confidence: 'LOW', isDynamic: false, refs: [{ file: 'src/optional/feat.ts', line: 1 }] },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
      config: {},
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('LOW_VAR');
    expect(comment).not.toContain('dynamic or indirect reference');
  });
});
