/**
 * Context Hints Tests — 3-gate system for HIGH confidence vars
 *
 * Rule: All 3 gates must pass to show a hint
 *   Gate 1: HIGH confidence only
 *   Gate 2: Var name matches a known semantic domain
 *   Gate 3: File path supports the domain (lightweight check)
 *
 * If any gate fails: no hint shown
 */

'use strict';

const { generatePRComment } = require('../src/output');

describe('[Hints] Context hints for HIGH confidence vars', () => {

  // ═══════════════════════════════════════════════════════════════════════════
  // GATE 1: HIGH confidence only
  // ═══════════════════════════════════════════════════════════════════════════

  test('Gate 1: HIGH confidence gets hint when all gates pass', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('STRIPE_WEBHOOK_SECRET');
    expect(comment).toContain('Stripe webhook verification');
  });

  test('Gate 1: MEDIUM confidence never gets hint (even with matching patterns)', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'MEDIUM',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('STRIPE_WEBHOOK_SECRET');
    expect(comment).not.toContain('Stripe webhook verification');
  });

  test('Gate 1: LOW confidence never gets hint', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'DATABASE_URL',
          confidence: 'LOW',
          refs: [{ file: 'src/db/connection.ts', line: 10 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('DATABASE_URL');
    expect(comment).not.toContain('Database connection');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GATE 2: Var name pattern matching
  // ═══════════════════════════════════════════════════════════════════════════

  test('Gate 2: No hint when var name does not match any domain', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'MY_CUSTOM_VAR',
          confidence: 'HIGH',
          refs: [{ file: 'src/config.ts', line: 10 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('MY_CUSTOM_VAR');
    // Should show var line but no hint line
    expect(comment).not.toContain('Database');
    expect(comment).not.toContain('API');
    expect(comment).not.toContain('verification');
  });

  test('Gate 2: Case-insensitive pattern matching', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'stripe_webhook_secret',
          confidence: 'HIGH',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe webhook verification');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GATE 3: File path supports domain
  // ═══════════════════════════════════════════════════════════════════════════

  test('Gate 3: JWT var without auth/middleware/token in path — path check fails, no hint', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'JWT_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/config.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('JWT_SECRET');
    expect(comment).not.toContain('JWT signing key');
    // Should show var but no hint (path doesn't contain auth/middleware/token)
    const lines = comment.split('\n');
    const varLineIndex = lines.findIndex(l => l.includes('- JWT_SECRET'));
    expect(varLineIndex).toBeGreaterThan(-1);
    // Line 2 should be "used in" line
    expect(lines[varLineIndex + 1]).toContain('used in');
    // Line 3 should NOT be a hint (should be empty or another var)
    const line3 = lines[varLineIndex + 2];
    if (line3 && line3.trim()) {
      // If line 3 exists and is not empty, it should not be an indented hint starting with capital letter
      expect(line3).not.toMatch(/^\s{2}[A-Z]/);
    }
  });

  test('Gate 3: Null path pattern allows any file path', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'DATABASE_URL',
          confidence: 'HIGH',
          refs: [{ file: 'src/config.ts', line: 10 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Database connection');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SEMANTIC DOMAINS: Stripe
  // ═══════════════════════════════════════════════════════════════════════════

  test('Stripe: webhook path → webhook verification', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe webhook verification');
  });

  test('Stripe: payment path → payment processing', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_SECRET_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/payment/checkout.ts', line: 15 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe payment processing');
  });

  test('Stripe: checkout path → payment processing', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_API_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/checkout/session.ts', line: 8 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe payment processing');
  });

  test('Stripe: generic path → Stripe API', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_API_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/integrations/stripe.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe API');
    expect(comment).not.toContain('payment processing');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SEMANTIC DOMAINS: AWS
  // ═══════════════════════════════════════════════════════════════════════════

  test('AWS: S3 path → AWS S3 access', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'AWS_ACCESS_KEY_ID',
          confidence: 'HIGH',
          refs: [{ file: 'src/storage/s3.ts', line: 12 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('AWS S3 access');
  });

  test('AWS: upload path → AWS S3 access', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'AWS_SECRET_ACCESS_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/upload/handler.ts', line: 20 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('AWS S3 access');
  });

  test('AWS: generic path → AWS credentials', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'AWS_ACCESS_KEY_ID',
          confidence: 'HIGH',
          refs: [{ file: 'src/config/aws.ts', line: 7 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('AWS credentials');
    expect(comment).not.toContain('S3');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SEMANTIC DOMAINS: Database
  // ═══════════════════════════════════════════════════════════════════════════

  test('Database: DATABASE_URL → Database connection', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'DATABASE_URL',
          confidence: 'HIGH',
          refs: [{ file: 'src/db/client.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Database connection');
  });

  test('Database: POSTGRES_URL → Database connection', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'POSTGRES_CONNECTION_STRING',
          confidence: 'HIGH',
          refs: [{ file: 'src/db/pool.ts', line: 8 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Database connection');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SEMANTIC DOMAINS: Redis
  // ═══════════════════════════════════════════════════════════════════════════

  test('Redis: session path → Redis session/cache', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'REDIS_URL',
          confidence: 'HIGH',
          refs: [{ file: 'src/session/store.ts', line: 10 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Redis session/cache');
  });

  test('Redis: cache path → Redis session/cache', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'REDIS_HOST',
          confidence: 'HIGH',
          refs: [{ file: 'src/cache/redis.ts', line: 15 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Redis session/cache');
  });

  test('Redis: queue path → Redis queue', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'REDIS_URL',
          confidence: 'HIGH',
          refs: [{ file: 'src/queue/worker.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Redis queue');
  });

  test('Redis: generic path → Redis connection', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'REDIS_URL',
          confidence: 'HIGH',
          refs: [{ file: 'src/config/redis.ts', line: 3 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Redis connection');
    expect(comment).not.toContain('queue');
    expect(comment).not.toContain('session');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SEMANTIC DOMAINS: JWT
  // ═══════════════════════════════════════════════════════════════════════════

  test('JWT: auth path → JWT signing key', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'JWT_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/auth/jwt.ts', line: 12 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('JWT signing key');
  });

  test('JWT: middleware path → JWT signing key', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'JWT_SECRET_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/middleware/auth.ts', line: 20 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('JWT signing key');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SEMANTIC DOMAINS: Other services
  // ═══════════════════════════════════════════════════════════════════════════

  test('OpenAI: AI API key', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'OPENAI_API_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/ai/client.ts', line: 8 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('AI API key');
  });

  test('Anthropic: AI API key', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'ANTHROPIC_API_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/claude/client.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('AI API key');
  });

  test('GitHub: GitHub API access', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'GITHUB_TOKEN',
          confidence: 'HIGH',
          refs: [{ file: 'src/integrations/github.ts', line: 10 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('GitHub API access');
  });

  test('Sentry: Sentry error tracking', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'SENTRY_DSN',
          confidence: 'HIGH',
          refs: [{ file: 'src/monitoring/sentry.ts', line: 3 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Sentry error tracking');
  });

  test('Twilio: SMS path → Twilio SMS', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'TWILIO_AUTH_TOKEN',
          confidence: 'HIGH',
          refs: [{ file: 'src/sms/sender.ts', line: 15 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Twilio SMS');
  });

  test('Twilio: generic path → Twilio API', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'TWILIO_ACCOUNT_SID',
          confidence: 'HIGH',
          refs: [{ file: 'src/integrations/twilio.ts', line: 7 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Twilio API');
    expect(comment).not.toContain('SMS');
  });

  test('SendGrid: Email service', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'SENDGRID_API_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/email/sender.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Email service');
  });

  test('Google: OAuth path → Google OAuth', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'GOOGLE_CLIENT_ID',
          confidence: 'HIGH',
          refs: [{ file: 'src/auth/google-oauth.ts', line: 8 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Google OAuth');
  });

  test('Google: API path → Google API', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'GOOGLE_API_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/maps/google-api.ts', line: 12 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Google API');
    expect(comment).not.toContain('OAuth');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MULTIPLE VARS: mix of hints and no hints
  // ═══════════════════════════════════════════════════════════════════════════

  test('Multiple HIGH vars: some get hints, some do not', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
        {
          name: 'MY_CUSTOM_VAR',
          confidence: 'HIGH',
          refs: [{ file: 'src/config.ts', line: 10 }],
        },
        {
          name: 'DATABASE_URL',
          confidence: 'HIGH',
          refs: [{ file: 'src/db/client.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);

    // First var: gets hint
    expect(comment).toContain('STRIPE_WEBHOOK_SECRET');
    expect(comment).toContain('Stripe webhook verification');

    // Second var: no hint (no pattern match)
    expect(comment).toContain('MY_CUSTOM_VAR');
    const lines = comment.split('\n');
    const customVarLineIndex = lines.findIndex(l => l.includes('- MY_CUSTOM_VAR'));
    expect(customVarLineIndex).toBeGreaterThan(-1);
    // Line 1: var name
    expect(lines[customVarLineIndex]).toBe('- MY_CUSTOM_VAR');
    // Line 2: used in location
    expect(lines[customVarLineIndex + 1]).toContain('used in');
    // Line 3: should not be a hint for MY_CUSTOM_VAR (should be next var or empty)
    const line3 = lines[customVarLineIndex + 2];
    // DATABASE_URL will be next, so line 3 should start with '- DATABASE_URL' not be a hint
    expect(line3).toMatch(/^- [A-Z]/);

    // Third var: gets hint
    expect(comment).toContain('DATABASE_URL');
    expect(comment).toContain('Database connection');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // EDGE CASES
  // ═══════════════════════════════════════════════════════════════════════════

  test('Edge: hint text has no trailing period', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    // Hint should not end with a period
    expect(comment).toContain('Stripe webhook verification');
    expect(comment).not.toMatch(/verification\./);
  });

  test('Edge: hint text is short (max 40 chars)', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    const lines = comment.split('\n');
    const hintLine = lines.find(l => l.trim() === 'Stripe webhook verification');
    expect(hintLine).toBeDefined();
    expect(hintLine.trim().length).toBeLessThanOrEqual(40);
  });

  test('Edge: Windows backslash paths work', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src\\webhooks\\stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe webhook verification');
  });

  test('Edge: partial var name match works', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'MY_STRIPE_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/stripe/client.ts', line: 5 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe API');
  });

  test('Edge: partial path match works', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_KEY',
          confidence: 'HIGH',
          refs: [{ file: 'src/api/webhook-handler.ts', line: 10 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    expect(comment).toContain('Stripe webhook verification');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // FORMAT: 3-line format for HIGH confidence vars
  // ═══════════════════════════════════════════════════════════════════════════

  test('Format: 3-line format with hint (line 1: var, line 2: used in, line 3: hint)', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'STRIPE_WEBHOOK_SECRET',
          confidence: 'HIGH',
          refs: [{ file: 'src/webhooks/stripe.ts', line: 42 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    const lines = comment.split('\n');

    // Find var line
    const varLineIndex = lines.findIndex(l => l.includes('- STRIPE_WEBHOOK_SECRET'));
    expect(varLineIndex).toBeGreaterThan(-1);

    // Line 1: - VAR_NAME
    expect(lines[varLineIndex]).toBe('- STRIPE_WEBHOOK_SECRET');
    // Line 2: used in location
    expect(lines[varLineIndex + 1]).toBe('  used in src/webhooks/stripe.ts:42');
    // Line 3: hint
    expect(lines[varLineIndex + 2]).toBe('  Stripe webhook verification');
  });

  test('Format: 2-line format without hint (line 1: var, line 2: used in)', () => {
    const result = {
      status: 'missing',
      missingFromTemplate: [
        {
          name: 'MY_CUSTOM_VAR',
          confidence: 'HIGH',
          refs: [{ file: 'src/config.ts', line: 10 }],
        },
      ],
      orphanedInTemplate: [],
      dynamicRefs: [],
    };

    const comment = generatePRComment(result);
    const lines = comment.split('\n');

    // Find var line
    const varLineIndex = lines.findIndex(l => l.includes('- MY_CUSTOM_VAR'));
    expect(varLineIndex).toBeGreaterThan(-1);

    // Line 1: - VAR_NAME
    expect(lines[varLineIndex]).toBe('- MY_CUSTOM_VAR');
    // Line 2: used in location
    expect(lines[varLineIndex + 1]).toBe('  used in src/config.ts:10');
    // Line 3: should NOT be a hint (should be empty or another var)
    const line3 = lines[varLineIndex + 2];
    if (line3 && line3.trim()) {
      // If not empty, should be another var starting with '-' or a section marker
      expect(line3).not.toMatch(/^\s{2}[A-Z]/);
    }
  });
});
