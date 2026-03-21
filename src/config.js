const fs = require('fs');
const yaml = require('js-yaml');

/**
 * Loads and parses .canary.yml config file
 * Returns config object with defaults
 */
function loadConfig(configPath) {
  const defaultConfig = {
    ignore_vars: [],
    optional_vars: [],
    legacy_vars: [],
    test_only_vars: [],
    ignore_paths: [],
    platform_vars: [],
  };

  if (!fs.existsSync(configPath)) {
    return defaultConfig;
  }

  try {
    const content = fs.readFileSync(configPath, 'utf-8');
    const parsed = yaml.load(content);

    if (!parsed || typeof parsed !== 'object') {
      return defaultConfig;
    }

    // Normalize all var names to uppercase
    const normalizeVarList = (list) => {
      if (!Array.isArray(list)) return [];
      return list.map(v => String(v).toUpperCase());
    };

    return {
      ignore_vars: normalizeVarList(parsed.ignore_vars || []),
      optional_vars: normalizeVarList(parsed.optional_vars || []),
      legacy_vars: normalizeVarList(parsed.legacy_vars || []),
      test_only_vars: normalizeVarList(parsed.test_only_vars || []),
      ignore_paths: Array.isArray(parsed.ignore_paths) ? parsed.ignore_paths : [],
      platform_vars: normalizeVarList(parsed.platform_vars || []),
    };
  } catch (error) {
    console.warn(`Warning: Failed to parse ${configPath}: ${error.message}`);
    return defaultConfig;
  }
}

/**
 * Generates a .canary.yml file with legacy_vars for baseline mode
 */
function generateBaselineConfig(missingVars) {
  const config = {
    legacy_vars: missingVars.sort(),
  };

  const yamlContent = yaml.dump(config, {
    lineWidth: -1,
    noRefs: true,
  });

  const header = `# Canary Config - Baseline Configuration
# Generated automatically to establish a baseline for existing env var drift
#
# legacy_vars: These vars are used in the codebase but not yet documented in .env.example
# They are currently ignored by Canary Config checks.
# Gradually move these to .env.example and remove from this list.
#
`;

  return header + yamlContent;
}

module.exports = {
  loadConfig,
  generateBaselineConfig,
};
