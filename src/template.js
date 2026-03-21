const fs = require('fs');
const path = require('path');

/**
 * Parses a .env.example style template file
 * Returns a Set of variable names (normalized to uppercase)
 */
function parseTemplateFile(filePath) {
  const vars = new Set();

  if (!fs.existsSync(filePath)) {
    return vars;
  }

  // Strip UTF-8 BOM if present (U+FEFF) — Node.js preserves it when reading 'utf-8',
  // which would corrupt the first line and silently miss the first variable.
  const content = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  const lines = content.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip blank lines
    if (!trimmed) continue;

    // Comments count as declarations (per spec Q2)
    // Extract var names from comments like: # PORT=3000
    if (trimmed.startsWith('#')) {
      const commentMatch = trimmed.match(/^#\s*([A-Z_][A-Z0-9_]*)\s*=/);
      if (commentMatch) {
        vars.add(commentMatch[1].toUpperCase());
      }
      continue;
    }

    // Strip 'export ' prefix
    let processedLine = trimmed;
    if (processedLine.startsWith('export ')) {
      processedLine = processedLine.substring(7).trim();
    }

    // Match KEY=value or KEY= or just KEY (allow spaces before =)
    const match = processedLine.match(/^([A-Z_][A-Z0-9_]*)\s*(?:=.*)?$/i);
    if (match) {
      vars.add(match[1].toUpperCase());
    }
  }

  return vars;
}

/**
 * Finds and parses all template files matching the patterns
 * Returns a merged Set of all declared vars and list of found files
 */
function discoverAndParseTemplates(rootDir, patterns) {
  const declaredVars = new Set();
  const foundFiles = [];

  const patternList = patterns.split(',').map(p => p.trim());

  for (const pattern of patternList) {
    const filePath = path.join(rootDir, pattern);

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      foundFiles.push(pattern);
      const vars = parseTemplateFile(filePath);
      vars.forEach(v => declaredVars.add(v));
    }
  }

  return { declaredVars, foundFiles };
}

module.exports = {
  parseTemplateFile,
  discoverAndParseTemplates,
};
