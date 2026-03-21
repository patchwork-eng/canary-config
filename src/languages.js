// Language-specific patterns for detecting environment variable references

const LANGUAGE_PATTERNS = {
  // JavaScript / TypeScript
  javascript: {
    extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'],
    patterns: [
      // process.env.VARNAME
      // process.env?.VARNAME    (optional chaining on env object)
      // process.env['VARNAME']
      // process.env["VARNAME"]
      // process.env?.["VARNAME"] (optional chaining + bracket)
      /process\.env\??(?:\.([A-Z_][A-Z0-9_]*)|\??\.?\[['"]([A-Z_][A-Z0-9_]*)['"]\])/g,
      // import.meta.env.VARNAME (Vite/ESM)
      /import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g,
    ],
    dynamicPatterns: [
      /process\.env\[(?!['"]).+?\]/g, // dynamic lookups
    ],
  },

  // Python
  python: {
    extensions: ['.py', '.pyw'],
    patterns: [
      // os.environ['VARNAME'], os.environ["VARNAME"]
      // os.environ.get('VARNAME'), os.environ.get("VARNAME")
      // os.getenv('VARNAME'), os.getenv("VARNAME")
      /(?:os\.environ(?:\.get)?\s*[\[(]|os\.getenv\s*\()\s*['"]([A-Z_][A-Z0-9_]*)['"][\])]?/g,
    ],
    dynamicPatterns: [
      /os\.environ\[(?!['"]).+?\]/g,
      /os\.environ\.get\s*\((?!['"]).+?\)/g,
    ],
  },

  // Go
  go: {
    extensions: ['.go'],
    patterns: [
      // os.Getenv("VARNAME"), os.LookupEnv("VARNAME")
      /os\.(?:Getenv|LookupEnv)\s*\(\s*"([A-Z_][A-Z0-9_]*)"\s*\)/g,
      // viper.Get("varname") - lowercase to uppercase with _ for dots
      /viper\.(?:Get|GetString|GetInt|GetBool|GetFloat64|GetDuration|GetStringSlice|GetStringMap)\s*\(\s*"([a-z_][a-z0-9_.]*?)"\s*\)/g,
    ],
    dynamicPatterns: [],
  },

  // Ruby
  ruby: {
    extensions: ['.rb', '.rake', '.gemspec'],
    patterns: [
      // ENV['VARNAME'], ENV["VARNAME"]
      // ENV.fetch('VARNAME'), ENV.fetch("VARNAME")
      /ENV(?:\[|\.fetch\s*\()\s*['"]([A-Z_][A-Z0-9_]*)['"][\])]?/g,
    ],
    dynamicPatterns: [
      /ENV\[(?!['"]).+?\]/g,
    ],
  },

  // PHP
  php: {
    extensions: ['.php'],
    patterns: [
      // getenv('VARNAME'), env('VARNAME')
      /(?:getenv|env)\s*\(\s*['"]([A-Z_][A-Z0-9_]*)['"]\s*\)/g,
      // $_ENV['VARNAME'], $_SERVER['VARNAME']
      /(?:\$_ENV|\$_SERVER)\s*\[\s*['"]([A-Z_][A-Z0-9_]*)['"]\s*\]/g,
    ],
    dynamicPatterns: [],
  },

  // Shell / Bash
  shell: {
    extensions: ['.sh', '.bash', '.zsh', '.fish'],
    patterns: [
      // $VARNAME, ${VARNAME}, ${VARNAME:-default}
      /\$\{?([A-Z_][A-Z0-9_]*)\}?/g,
    ],
    dynamicPatterns: [],
  },

  // Dockerfile
  dockerfile: {
    extensions: ['Dockerfile', '.dockerfile'],
    patterns: [
      // $VARNAME, ${VARNAME} in RUN, CMD, ENTRYPOINT contexts
      // Skip ENV declarations and ARG declarations
      /\$\{?([A-Z_][A-Z0-9_]*)\}?/g,
    ],
    dynamicPatterns: [],
    // Skip ENV KEY=VAL declaration lines (ARG names are tracked separately via argPattern)
    skipLinePatterns: [/^\s*ENV\s+[A-Z_][A-Z0-9_]*\s*=/i],
    // Pattern to collect declared ARG names (these are build-time, not runtime env vars)
    argPattern: /^\s*ARG\s+([A-Z_][A-Z0-9_]*)(?:\s*=.*)?$/i,
  },

  // Java / Kotlin
  java: {
    extensions: ['.java', '.kt', '.kts'],
    patterns: [
      // System.getenv("VARNAME")
      /System\.getenv\s*\(\s*"([A-Z_][A-Z0-9_]*)"\s*\)/g,
    ],
    dynamicPatterns: [],
  },

  // Rust
  rust: {
    extensions: ['.rs'],
    patterns: [
      // std::env::var("VARNAME"), env::var("VARNAME")
      // std::env::var_os("VARNAME"), env::var_os("VARNAME")
      /(?:std::)?env::(?:var|var_os)\s*\(\s*"([A-Z_][A-Z0-9_]*)"\s*\)/g,
      // env!("VARNAME"), option_env!("VARNAME")
      /(?:option_)?env!\s*\(\s*"([A-Z_][A-Z0-9_]*)"\s*\)/g,
    ],
    dynamicPatterns: [],
  },

  // YAML (for CI configs like GitHub Actions, GitLab CI, etc.)
  yaml: {
    extensions: ['.yml', '.yaml'],
    patterns: [
      // ${{ env.VARNAME }}, ${{ secrets.VARNAME }}, ${VARNAME}
      /\$\{\{?\s*(?:env|secrets)\.([A-Z_][A-Z0-9_]*)\s*\}\}?/g,
      /\$\{([A-Z_][A-Z0-9_]*)\}/g,
    ],
    dynamicPatterns: [],
  },
};

function getLanguageForFile(filePath) {
  const fileName = filePath.split(/[/\\]/).pop();

  for (const [lang, config] of Object.entries(LANGUAGE_PATTERNS)) {
    for (const ext of config.extensions) {
      if (fileName.endsWith(ext) || fileName === ext) {
        return lang;
      }
    }
  }

  return null;
}

function extractVarsFromContent(content, language) {
  const config = LANGUAGE_PATTERNS[language];
  if (!config) return { vars: [], dynamicRefs: [] };

  const vars = [];
  const dynamicRefs = [];
  const lines = content.split('\n');

  // Pre-pass: collect Dockerfile ARG names so we don't flag them as missing env vars.
  // ARG instructions declare build-time variables, not runtime environment variables.
  const dockerfileArgNames = new Set();
  if (config.argPattern) {
    for (const line of lines) {
      const argMatch = line.match(config.argPattern);
      if (argMatch) {
        dockerfileArgNames.add(argMatch[1].toUpperCase());
      }
    }
  }

  lines.forEach((line, lineIndex) => {
    // Skip lines that should be ignored (e.g., ENV declarations in Dockerfile)
    if (config.skipLinePatterns) {
      const shouldSkip = config.skipLinePatterns.some(pattern => pattern.test(line));
      if (shouldSkip) return;
    }

    // Also skip ARG declaration lines themselves
    if (config.argPattern && config.argPattern.test(line)) {
      config.argPattern.lastIndex = 0;
      return;
    }

    // Check for dynamic references
    if (config.dynamicPatterns) {
      for (const pattern of config.dynamicPatterns) {
        const matches = line.matchAll(pattern);
        for (const match of matches) {
          dynamicRefs.push({
            line: lineIndex + 1,
            pattern: match[0],
          });
        }
      }
    }

    // Extract variable names
    for (const pattern of config.patterns) {
      // Reset regex state
      pattern.lastIndex = 0;
      const matches = line.matchAll(pattern);

      for (const match of matches) {
        // match[1] or match[2] contains the captured var name
        let varName = match[1] || match[2];

        if (varName) {
          // Special handling for Go viper patterns (lowercase -> uppercase)
          if (language === 'go' && /^[a-z]/.test(varName)) {
            varName = varName.toUpperCase().replace(/\./g, '_');
          }

          // Normalize to uppercase
          varName = varName.toUpperCase();

          // Skip Dockerfile ARG-declared names — they're build-time, not runtime env vars
          if (dockerfileArgNames.has(varName)) {
            continue;
          }

          vars.push({
            name: varName,
            line: lineIndex + 1,
            pattern: match[0],
          });
        }
      }
    }
  });

  return { vars, dynamicRefs };
}

module.exports = {
  LANGUAGE_PATTERNS,
  getLanguageForFile,
  extractVarsFromContent,
};
