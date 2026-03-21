const { parseTemplateFile } = require('../src/template');
const fs = require('fs');
const path = require('path');
const os = require('os');

describe('template.js', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-test-'));
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test('parses standard KEY=value format', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, 'DATABASE_URL=postgres://localhost\nAPI_KEY=test123');

    const vars = parseTemplateFile(filePath);

    expect(vars.has('DATABASE_URL')).toBe(true);
    expect(vars.has('API_KEY')).toBe(true);
    expect(vars.size).toBe(2);
  });

  test('parses KEY= (empty value)', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, 'EMPTY_VAR=\nANOTHER_VAR=');

    const vars = parseTemplateFile(filePath);

    expect(vars.has('EMPTY_VAR')).toBe(true);
    expect(vars.has('ANOTHER_VAR')).toBe(true);
  });

  test('parses export KEY=value', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, 'export DATABASE_URL=postgres://localhost\nexport API_KEY=test');

    const vars = parseTemplateFile(filePath);

    expect(vars.has('DATABASE_URL')).toBe(true);
    expect(vars.has('API_KEY')).toBe(true);
  });

  test('parses KEY (no equals sign)', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, 'DATABASE_URL\nAPI_KEY');

    const vars = parseTemplateFile(filePath);

    expect(vars.has('DATABASE_URL')).toBe(true);
    expect(vars.has('API_KEY')).toBe(true);
  });

  test('skips comment lines', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, '# This is a comment\nDATABASE_URL=test\n# Another comment');

    const vars = parseTemplateFile(filePath);

    expect(vars.size).toBe(1);
    expect(vars.has('DATABASE_URL')).toBe(true);
  });

  test('parses commented-out vars (counts as declared)', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, '# PORT=3000\n# DEBUG=true');

    const vars = parseTemplateFile(filePath);

    expect(vars.has('PORT')).toBe(true);
    expect(vars.has('DEBUG')).toBe(true);
  });

  test('skips blank lines', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, 'VAR1=test\n\n\nVAR2=test');

    const vars = parseTemplateFile(filePath);

    expect(vars.size).toBe(2);
  });

  test('normalizes to uppercase', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, 'database_url=test\napi_key=test');

    const vars = parseTemplateFile(filePath);

    expect(vars.has('DATABASE_URL')).toBe(true);
    expect(vars.has('API_KEY')).toBe(true);
  });

  test('handles file not found gracefully', () => {
    const vars = parseTemplateFile('/nonexistent/path/.env.example');
    expect(vars.size).toBe(0);
  });

  test('deduplicates duplicate keys', () => {
    const filePath = path.join(tempDir, '.env.example');
    fs.writeFileSync(filePath, 'DATABASE_URL=first\nDATABASE_URL=second');

    const vars = parseTemplateFile(filePath);

    expect(vars.size).toBe(1);
    expect(vars.has('DATABASE_URL')).toBe(true);
  });
});
