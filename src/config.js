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
    manual_vars: [],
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

    // Normalize all var names to uppercase.
    // Warns when the caller provides a scalar (string) instead of an array — a common
    // YAML authoring mistake (e.g.  ignore_vars: "MY_VAR"  instead of  ignore_vars: [MY_VAR]).
    // Returns [] in that case so the rest of the pipeline still runs cleanly.
    const normalizeVarList = (list, fieldName) => {
      if (list === undefined || list === null) return [];
      if (!Array.isArray(list)) {
        console.warn(
          `Warning: '${fieldName}' in ${configPath} should be a YAML list (array), ` +
          `got ${typeof list}. The value will be ignored. ` +
          `Wrap it in square brackets: ${fieldName}: [${list}]`
        );
        return [];
      }
      return list.map(v => String(v).toUpperCase());
    };

    // Parse manual_vars (can be array of objects with name/description or strings)
    let manualVars = [];
    if (Array.isArray(parsed.manual_vars)) {
      manualVars = parsed.manual_vars.map(v => {
        if (typeof v === 'object' && v.name) {
          return {
            name: String(v.name).toUpperCase(),
            description: v.description || '',
            required: v.required !== false,
          };
        } else if (typeof v === 'string') {
          return {
            name: String(v).toUpperCase(),
            description: '',
            required: true,
          };
        }
        return null;
      }).filter(v => v !== null);
    }

    return {
      ignore_vars: normalizeVarList(parsed.ignore_vars, 'ignore_vars'),
      optional_vars: normalizeVarList(parsed.optional_vars, 'optional_vars'),
      legacy_vars: normalizeVarList(parsed.legacy_vars, 'legacy_vars'),
      test_only_vars: normalizeVarList(parsed.test_only_vars, 'test_only_vars'),
      ignore_paths: Array.isArray(parsed.ignore_paths) ? parsed.ignore_paths : [],
      platform_vars: normalizeVarList(parsed.platform_vars, 'platform_vars'),
      manual_vars: manualVars,
    };
  } catch (error) {
    console.warn(`Warning: Failed to parse ${configPath}: ${error.message}`);
    return defaultConfig;
  }
}

/**
 * Generates a .canary.yml file with legacy_vars for baseline mode
 * @param {string[]} missingVars - Static missing var names
 * @param {Array} dynamicRefs - Dynamic reference objects
 * @param {object} existingConfig - Existing config to merge with (optional)
 */
function generateBaselineConfig(missingVars, dynamicRefs = [], existingConfig = null) {
  const config = existingConfig || {};

  // Merge legacy_vars (avoid duplicates)
  const existingLegacy = new Set(config.legacy_vars || []);
  const newLegacy = missingVars.filter(v => !existingLegacy.has(v));
  config.legacy_vars = [...existingLegacy, ...newLegacy].sort();

  // Generate manual_vars suggestions from dynamic refs
  if (dynamicRefs.length > 0) {
    const existingManual = config.manual_vars || [];
    const existingManualNames = new Set(
      existingManual.map(m => (typeof m === 'object' ? m.name : m).toUpperCase())
    );

    // Group dynamic refs by file for better context
    const dynamicByFile = {};
    for (const ref of dynamicRefs) {
      if (!dynamicByFile[ref.file]) {
        dynamicByFile[ref.file] = [];
      }
      dynamicByFile[ref.file].push(ref);
    }

    // Add up to 5 examples as manual_vars placeholders
    const manualVarSuggestions = [];
    let count = 0;
    for (const file of Object.keys(dynamicByFile).slice(0, 5)) {
      if (count >= 5) break;
      manualVarSuggestions.push({
        name: `DYNAMIC_VAR_${count + 1}`,
        description: `Found in ${file} - update this placeholder with actual var name`,
        required: true,
      });
      count++;
    }

    config.manual_vars = [...existingManual, ...manualVarSuggestions];
  }

  const yamlContent = yaml.dump(config, {
    lineWidth: -1,
    noRefs: true,
  });

  const header = `# Canary Config - Baseline Configuration
# Generated automatically to establish a baseline for existing env var drift
#
# legacy_vars: These vars exist in your codebase but are not yet documented.
#              Add them to .env.example when you get a chance.
#
# manual_vars: Dynamic/runtime-injected vars that cannot be statically detected.
#              Update the placeholder names with actual var names and descriptions.
#
`;

  return header + yamlContent;
}

/**
 * Merges new vars into existing config
 */
function mergeWithExistingConfig(configPath, missingVars, dynamicRefs) {
  let existingConfig = {};

  if (fs.existsSync(configPath)) {
    try {
      const content = fs.readFileSync(configPath, 'utf-8');
      existingConfig = yaml.load(content) || {};
    } catch (error) {
      console.warn(`Warning: Could not parse existing config: ${error.message}`);
    }
  }

  return generateBaselineConfig(missingVars, dynamicRefs, existingConfig);
}

module.exports = {
  loadConfig,
  generateBaselineConfig,
  mergeWithExistingConfig,
};
