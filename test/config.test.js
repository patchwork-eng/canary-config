const { loadConfig, generateBaselineConfig } = require('../src/config');
const fs = require('fs');
const path = require('path');
const os = require('os');

describe('config.js', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-test-'));
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('loadConfig', () => {
    test('returns default config when file does not exist', () => {
      const config = loadConfig('/nonexistent/.canary.yml');

      expect(config.ignore_vars).toEqual([]);
      expect(config.optional_vars).toEqual([]);
      expect(config.legacy_vars).toEqual([]);
    });

    test('parses valid config file', () => {
      const configPath = path.join(tempDir, '.canary.yml');
      const configContent = `
ignore_vars:
  - VAR1
  - VAR2
optional_vars:
  - VAR3
legacy_vars:
  - VAR4
ignore_paths:
  - src/legacy/**
platform_vars:
  - CUSTOM_PLATFORM_VAR
`;
      fs.writeFileSync(configPath, configContent);

      const config = loadConfig(configPath);

      expect(config.ignore_vars).toEqual(['VAR1', 'VAR2']);
      expect(config.optional_vars).toEqual(['VAR3']);
      expect(config.legacy_vars).toEqual(['VAR4']);
      expect(config.ignore_paths).toEqual(['src/legacy/**']);
      expect(config.platform_vars).toEqual(['CUSTOM_PLATFORM_VAR']);
    });

    test('normalizes var names to uppercase', () => {
      const configPath = path.join(tempDir, '.canary.yml');
      const configContent = `
ignore_vars:
  - var_lowercase
optional_vars:
  - another_var
`;
      fs.writeFileSync(configPath, configContent);

      const config = loadConfig(configPath);

      expect(config.ignore_vars).toEqual(['VAR_LOWERCASE']);
      expect(config.optional_vars).toEqual(['ANOTHER_VAR']);
    });

    test('handles malformed YAML gracefully', () => {
      const configPath = path.join(tempDir, '.canary.yml');
      fs.writeFileSync(configPath, '{ invalid yaml content [[[');

      const config = loadConfig(configPath);

      expect(config.ignore_vars).toEqual([]);
    });

    test('handles empty file', () => {
      const configPath = path.join(tempDir, '.canary.yml');
      fs.writeFileSync(configPath, '');

      const config = loadConfig(configPath);

      expect(config.ignore_vars).toEqual([]);
    });
  });

  describe('generateBaselineConfig', () => {
    test('generates config with sorted vars', () => {
      const missingVars = ['ZEBRA_VAR', 'APPLE_VAR', 'BANANA_VAR'];

      const yamlContent = generateBaselineConfig(missingVars);

      expect(yamlContent).toContain('legacy_vars:');
      expect(yamlContent).toContain('- APPLE_VAR');
      expect(yamlContent).toContain('- BANANA_VAR');
      expect(yamlContent).toContain('- ZEBRA_VAR');
      expect(yamlContent.indexOf('APPLE_VAR')).toBeLessThan(yamlContent.indexOf('BANANA_VAR'));
    });

    test('includes helpful header comment', () => {
      const yamlContent = generateBaselineConfig(['VAR1']);

      expect(yamlContent).toContain('Baseline Configuration');
      expect(yamlContent).toContain('legacy_vars');
    });
  });
});
