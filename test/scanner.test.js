const { extractVarsFromContent } = require('../src/languages');
const { isIgnored } = require('../src/scanner');

describe('scanner.js', () => {
  describe('JavaScript/TypeScript', () => {
    test('detects process.env.VARNAME', () => {
      const content = 'const db = process.env.DATABASE_URL;';
      const { vars } = extractVarsFromContent(content, 'javascript');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('DATABASE_URL');
    });

    test('detects process.env["VARNAME"]', () => {
      const content = 'const key = process.env["API_KEY"];';
      const { vars } = extractVarsFromContent(content, 'javascript');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('API_KEY');
    });

    test('detects process.env[\'VARNAME\']', () => {
      const content = "const key = process.env['API_KEY'];";
      const { vars } = extractVarsFromContent(content, 'javascript');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('API_KEY');
    });

    test('detects import.meta.env.VARNAME', () => {
      const content = 'const url = import.meta.env.VITE_API_URL;';
      const { vars } = extractVarsFromContent(content, 'javascript');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('VITE_API_URL');
    });

    test('detects dynamic reference', () => {
      const content = 'const key = process.env[varName];';
      const { dynamicRefs } = extractVarsFromContent(content, 'javascript');

      expect(dynamicRefs.length).toBe(1);
    });

    test('detects multiple vars in one line', () => {
      const content = 'const x = process.env.VAR1 || process.env.VAR2;';
      const { vars } = extractVarsFromContent(content, 'javascript');

      expect(vars.length).toBe(2);
      expect(vars[0].name).toBe('VAR1');
      expect(vars[1].name).toBe('VAR2');
    });
  });

  describe('Python', () => {
    test('detects os.environ["VARNAME"]', () => {
      const content = 'db_url = os.environ["DATABASE_URL"]';
      const { vars } = extractVarsFromContent(content, 'python');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('DATABASE_URL');
    });

    test('detects os.environ.get("VARNAME")', () => {
      const content = 'key = os.environ.get("API_KEY")';
      const { vars } = extractVarsFromContent(content, 'python');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('API_KEY');
    });

    test('detects os.getenv("VARNAME")', () => {
      const content = 'port = os.getenv("PORT")';
      const { vars } = extractVarsFromContent(content, 'python');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('PORT');
    });
  });

  describe('Go', () => {
    test('detects os.Getenv("VARNAME")', () => {
      const content = 'dbURL := os.Getenv("DATABASE_URL")';
      const { vars } = extractVarsFromContent(content, 'go');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('DATABASE_URL');
    });

    test('detects os.LookupEnv("VARNAME")', () => {
      const content = 'key, exists := os.LookupEnv("API_KEY")';
      const { vars } = extractVarsFromContent(content, 'go');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('API_KEY');
    });

    test('transforms viper lowercase to uppercase', () => {
      const content = 'port := viper.GetInt("server.port")';
      const { vars } = extractVarsFromContent(content, 'go');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('SERVER_PORT');
    });
  });

  describe('Ruby', () => {
    test('detects ENV["VARNAME"]', () => {
      const content = 'db_url = ENV["DATABASE_URL"]';
      const { vars } = extractVarsFromContent(content, 'ruby');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('DATABASE_URL');
    });

    test('detects ENV.fetch("VARNAME")', () => {
      const content = 'key = ENV.fetch("API_KEY")';
      const { vars } = extractVarsFromContent(content, 'ruby');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('API_KEY');
    });
  });

  describe('PHP', () => {
    test('detects getenv("VARNAME")', () => {
      const content = '$dbUrl = getenv("DATABASE_URL");';
      const { vars } = extractVarsFromContent(content, 'php');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('DATABASE_URL');
    });

    test('detects $_ENV["VARNAME"]', () => {
      const content = '$key = $_ENV["API_KEY"];';
      const { vars } = extractVarsFromContent(content, 'php');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('API_KEY');
    });

    test('detects env() Laravel helper', () => {
      const content = '$url = env("APP_URL");';
      const { vars } = extractVarsFromContent(content, 'php');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('APP_URL');
    });
  });

  describe('Java', () => {
    test('detects System.getenv("VARNAME")', () => {
      const content = 'String dbUrl = System.getenv("DATABASE_URL");';
      const { vars } = extractVarsFromContent(content, 'java');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('DATABASE_URL');
    });
  });

  describe('Rust', () => {
    test('detects std::env::var("VARNAME")', () => {
      const content = 'let db_url = std::env::var("DATABASE_URL")?;';
      const { vars } = extractVarsFromContent(content, 'rust');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('DATABASE_URL');
    });

    test('detects env!("VARNAME") macro', () => {
      const content = 'const API_KEY: &str = env!("API_KEY");';
      const { vars } = extractVarsFromContent(content, 'rust');

      expect(vars.length).toBe(1);
      expect(vars[0].name).toBe('API_KEY');
    });
  });

  describe('isIgnored', () => {
    test('ignores node_modules', () => {
      expect(isIgnored('node_modules/package/index.js', [], false)).toBe(true);
    });

    test('ignores .git directory', () => {
      expect(isIgnored('.git/config', [], false)).toBe(true);
    });

    test('ignores dist and build directories', () => {
      expect(isIgnored('dist/bundle.js', [], false)).toBe(true);
      expect(isIgnored('build/output.js', [], false)).toBe(true);
    });

    test('ignores test files when scan_test_files is false', () => {
      expect(isIgnored('src/app.test.js', [], false)).toBe(true);
      expect(isIgnored('src/app.spec.ts', [], false)).toBe(true);
    });

    test('includes test files when scan_test_files is true', () => {
      expect(isIgnored('src/app.test.js', [], true)).toBe(false);
    });

    test('respects custom ignore patterns', () => {
      expect(isIgnored('src/legacy/old.js', ['src/legacy/**'], false)).toBe(true);
    });
  });
});
