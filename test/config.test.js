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

    test('parses manual_vars as objects', () => {
      const configPath = path.join(tempDir, '.canary.yml');
      const configContent = `
manual_vars:
  - name: DYNAMIC_KEY
    description: 'Set at runtime'
    required: true
  - name: OPTIONAL_KEY
    description: 'Optional dynamic var'
    required: false
`;
      fs.writeFileSync(configPath, configContent);

      const config = loadConfig(configPath);

      expect(config.manual_vars).toHaveLength(2);
      expect(config.manual_vars[0]).toEqual({
        name: 'DYNAMIC_KEY',
        description: 'Set at runtime',
        required: true,
      });
      expect(config.manual_vars[1]).toEqual({
        name: 'OPTIONAL_KEY',
        description: 'Optional dynamic var',
        required: false,
      });
    });

    test('parses manual_vars as strings', () => {
      const configPath = path.join(tempDir, '.canary.yml');
      const configContent = `
manual_vars:
  - DYNAMIC_KEY
  - ANOTHER_KEY
`;
      fs.writeFileSync(configPath, configContent);

      const config = loadConfig(configPath);

      expect(config.manual_vars).toHaveLength(2);
      expect(config.manual_vars[0]).toEqual({
        name: 'DYNAMIC_KEY',
        description: '',
        required: true,
      });
      expect(config.manual_vars[1]).toEqual({
        name: 'ANOTHER_KEY',
        description: '',
        required: true,
      });
    });

    test('normalizes manual_vars names to uppercase', () => {
      const configPath = path.join(tempDir, '.canary.yml');
      const configContent = `
manual_vars:
  - name: dynamic_key
    description: 'lowercase name'
`;
      fs.writeFileSync(configPath, configContent);

      const config = loadConfig(configPath);

      expect(config.manual_vars[0].name).toBe('DYNAMIC_KEY');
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

    test('generates manual_vars from dynamic refs', () => {
      const missingVars = ['STATIC_VAR'];
      const dynamicRefs = [
        { file: 'src/config.js', line: 5, pattern: 'process.env[key]' },
        { file: 'src/app.js', line: 10, pattern: 'process.env[varName]' },
      ];

      const yamlContent = generateBaselineConfig(missingVars, dynamicRefs);

      expect(yamlContent).toContain('manual_vars:');
      expect(yamlContent).toContain('DYNAMIC_VAR_');
    });

    test('merges with existing config', () => {
      const missingVars = ['NEW_VAR'];
      const dynamicRefs = [];
      const existingConfig = {
        legacy_vars: ['OLD_VAR'],
        ignore_vars: ['IGNORE_ME'],
      };

      const yamlContent = generateBaselineConfig(missingVars, dynamicRefs, existingConfig);

      expect(yamlContent).toContain('OLD_VAR');
      expect(yamlContent).toContain('NEW_VAR');
      expect(yamlContent).toContain('IGNORE_ME');
    });
  });
});
