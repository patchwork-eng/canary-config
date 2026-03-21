const fs = require('fs');
const path = require('path');
const { minimatch } = require('minimatch');
const { getLanguageForFile, extractVarsFromContent } = require('./languages');

// Skip files larger than 1 MB to avoid OOM on minified bundles / binary blobs
const MAX_FILE_SIZE_BYTES = 1 * 1024 * 1024; // 1 MB

// Built-in ignore patterns (always excluded)
const BUILT_IN_IGNORES = [
  'node_modules/**',
  '.git/**',
  'dist/**',
  'build/**',
  'coverage/**',
  'vendor/**',
  '.next/**',
  '.nuxt/**',
  'out/**',
  'target/**', // Rust
  '__pycache__/**',
  '*.pyc',
  '.pytest_cache/**',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'poetry.lock',
  'Gemfile.lock',
  'composer.lock',
  'go.sum',
  'Cargo.lock',
];

// Test file patterns
const TEST_FILE_PATTERNS = [
  '**/*.test.js',
  '**/*.spec.js',
  '**/*.test.ts',
  '**/*.spec.ts',
  '**/*.test.jsx',
  '**/*.spec.jsx',
  '**/*.test.tsx',
  '**/*.spec.tsx',
  '**/*_test.go',
  '**/*_spec.rb',
  '**/test/**',
  '**/tests/**',
  '**/__tests__/**',
  '**/spec/**',
];

function isIgnored(filePath, ignorePatterns, scanTestFiles) {
  const allIgnores = [...BUILT_IN_IGNORES, ...ignorePatterns];

  // Check built-in and custom ignore patterns
  for (const pattern of allIgnores) {
    if (minimatch(filePath, pattern, { dot: true, matchBase: true })) {
      return true;
    }
  }

  // Check test file patterns if scanning test files is disabled
  if (!scanTestFiles) {
    for (const pattern of TEST_FILE_PATTERNS) {
      if (minimatch(filePath, pattern, { dot: true, matchBase: true })) {
        return true;
      }
    }
  }

  return false;
}

function walkDirectory(dir, ignorePatterns, scanTestFiles, rootDir, results = [], visited = new Set()) {
  if (!fs.existsSync(dir)) {
    return results;
  }

  // Protect against circular symlinks by tracking visited real paths
  let realPath;
  try {
    realPath = fs.realpathSync(dir);
  } catch (error) {
    // Skip directories we can't resolve (permission issues, broken symlinks, etc.)
    return results;
  }

  if (visited.has(realPath)) {
    // Already visited this directory (circular symlink or duplicate path)
    return results;
  }
  visited.add(realPath);

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    // Use rootDir-relative path for ignore pattern matching (normalise Windows seps)
    const relativePath = path.relative(rootDir, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      // Check if directory should be ignored
      if (!isIgnored(relativePath + '/', ignorePatterns, scanTestFiles)) {
        walkDirectory(fullPath, ignorePatterns, scanTestFiles, rootDir, results, visited);
      }
    } else if (entry.isFile()) {
      // Check if file should be ignored
      if (!isIgnored(relativePath, ignorePatterns, scanTestFiles)) {
        const language = getLanguageForFile(entry.name);
        if (language) {
          results.push({ path: fullPath, relativePath, language });
        }
      }
    }
  }

  return results;
}

/**
 * Scans source directories for environment variable references
 * Returns: { usedVars: Map<string, VarRef[]>, dynamicRefs: DynamicRef[], scannedFiles: number }
 */
function scanSourceFiles(rootDir, sourceDirs, ignorePatterns, scanTestFiles) {
  const usedVars = new Map(); // varName -> array of { file, line, pattern }
  const dynamicRefs = []; // array of { file, line, pattern }
  let scannedFiles = 0;

  const dirList = sourceDirs.split(',').map(d => d.trim());

  for (const dir of dirList) {
    const fullDir = path.join(rootDir, dir);
    const files = walkDirectory(fullDir, ignorePatterns, scanTestFiles, rootDir);

    for (const fileInfo of files) {
      scannedFiles++;

      try {
        // Guard: skip files that exceed the size limit
        const stat = fs.statSync(fileInfo.path);
        if (stat.size > MAX_FILE_SIZE_BYTES) {
          console.warn(
            `Warning: Skipping ${fileInfo.relativePath} (${Math.round(stat.size / 1024)} KB exceeds ${MAX_FILE_SIZE_BYTES / 1024} KB limit)`
          );
          continue;
        }

        // Strip UTF-8 BOM if present — preserves detection on line 1 of BOM-encoded files.
        const content = fs.readFileSync(fileInfo.path, 'utf-8').replace(/^\uFEFF/, '');
        const { vars, dynamicRefs: fileDynamicRefs } = extractVarsFromContent(
          content,
          fileInfo.language
        );

        // Collect var references
        for (const varRef of vars) {
          if (!usedVars.has(varRef.name)) {
            usedVars.set(varRef.name, []);
          }

          usedVars.get(varRef.name).push({
            file: fileInfo.relativePath,
            line: varRef.line,
            pattern: varRef.pattern,
          });
        }

        // Collect dynamic references
        for (const dynRef of fileDynamicRefs) {
          dynamicRefs.push({
            file: fileInfo.relativePath,
            line: dynRef.line,
            pattern: dynRef.pattern,
          });
        }
      } catch (error) {
        // Skip files that can't be read (permissions, encoding issues, etc.)
        console.warn(`Warning: Could not read ${fileInfo.relativePath}: ${error.message}`);
      }
    }
  }

  return { usedVars, dynamicRefs, scannedFiles };
}

module.exports = {
  scanSourceFiles,
  isIgnored,
  BUILT_IN_IGNORES,
  TEST_FILE_PATTERNS,
  MAX_FILE_SIZE_BYTES,
};
