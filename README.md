# 🐦 Canary Config

**GitHub Action that catches missing env vars before they break CI, onboarding, or fresh deploys.**

Canary Config scans your repo for env vars referenced in code, compares them to `.env.example`, and comments on pull requests when required vars are missing. It catches the "worked locally, broke in CI or for the next developer" class of config bugs before merge. Runs entirely in your workflow — no external calls, no API key, and no code leaves your runner.

---

## Why Canary Config?

Every active codebase with environment variables will hit this:

1. Developer adds `process.env.NEW_SECRET` to the code
2. Tests pass locally (their `.env` has it)
3. PR gets merged
4. New developer clones the repo → startup fails
5. Staging deploy → missing var crashes the service
6. Hours of debugging to find: "we forgot to document an env var"

**Canary Config fails your CI when code references undocumented env vars.** Think of it like a linter for your config surface area.

---

## Quickstart

Add to your GitHub Actions workflow:

```yaml
name: CI

on: [pull_request]

jobs:
  canary-config:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Check env var drift
        uses: patchwork-sh/canary-config@v1
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
```

That's it. Canary Config will:
- Scan your codebase for env var references (`process.env.X`, `os.environ['X']`, etc.)
- Compare against `.env.example`
- Post a PR comment if anything is missing
- Fail the check (exit 1) if drift is detected

---

## What Gets Checked

**Languages supported:**
- JavaScript / TypeScript (Node.js, Vite, Next.js, CRA)
- Python
- Go (including viper config patterns)
- Ruby
- PHP
- Java / Kotlin
- Rust
- Shell / Bash
- Dockerfile
- YAML (CI configs)

**Patterns detected:**
```javascript
process.env.VARNAME
process.env['VARNAME']
import.meta.env.VITE_API_URL
```

```python
os.environ['VARNAME']
os.getenv('VARNAME')
```

```go
os.Getenv("VARNAME")
viper.GetString("db.host") // → DB_HOST
```

...and more. See [language support](#language-support) for full list.

---

## Full Configuration

```yaml
- uses: patchwork-sh/canary-config@v1
  with:
    # GitHub token for posting PR comments
    github_token: ${{ secrets.GITHUB_TOKEN }}

    # Template files to check against (comma-separated globs)
    # Default: '.env.example,.env.sample,.env.template'
    template_files: '.env.example,.env.production.example'

    # Directories to scan (comma-separated)
    # Default: '.'
    source_dirs: 'src,lib,api'

    # Additional paths to ignore (comma-separated globs)
    # Default: '' (built-in ignores: node_modules, .git, dist, etc.)
    ignore_paths: 'src/legacy,vendor'

    # Whether to scan test files
    # Default: 'false'
    scan_test_files: 'false'

    # Fail when .env.example has vars not found in code (orphaned vars)
    # Default: 'false' (orphaned vars are advisory only)
    fail_on_orphaned: 'false'

    # Path to .canary.yml config file
    # Default: '.canary.yml'
    config_file: '.canary.yml'

    # Output format: text, json, github-annotations
    # Default: 'text'
    output_format: 'github-annotations'

    # Write JSON report to this path
    # Default: '' (no report file)
    report_path: 'canary-report.json'

    # Post PR comment (requires github_token and pull_request event)
    # Default: 'true'
    comment_on_pr: 'true'

    # Update existing comment instead of creating new ones
    # Default: 'true'
    update_existing_comment: 'true'

    # Run mode: 'check' (default) or 'baseline'
    # Baseline mode generates .canary.yml with existing drift as legacy_vars
    # Default: 'check'
    mode: 'check'
```

---

## `.canary.yml` Reference

Create a `.canary.yml` at your repo root to customize behavior:

```yaml
# Vars to completely ignore (won't trigger missing or orphaned warnings)
ignore_vars:
  - INTERNAL_DEBUG_FLAG
  - TEMP_MIGRATION_VAR

# Vars that are optional (have fallback values in code)
# These won't trigger missing-var errors
optional_vars:
  - PORT              # defaults to 3000
  - LOG_LEVEL         # defaults to 'info'
  - CACHE_TTL         # defaults to 3600

# Legacy vars from baseline mode
# Existing drift that you haven't fixed yet
legacy_vars:
  - OLD_API_KEY
  - DEPRECATED_ENDPOINT

# Test-only vars (alternative to scan_test_files: false)
test_only_vars:
  - TEST_DATABASE_URL
  - MOCK_API_KEY

# Additional paths to exclude from scanning
ignore_paths:
  - src/legacy/**
  - vendor/**

# Custom platform vars (extends built-in list)
# These are injected by hosting platforms, not app config
platform_vars:
  - RAILWAY_SERVICE_ID
  - FLY_APP_NAME
```

---

## Common Patterns

### Monorepo Setup

Run once per package:

```yaml
- name: Check API env vars
  uses: patchwork-sh/canary-config@v1
  with:
    github_token: ${{ secrets.GITHUB_TOKEN }}
    template_files: 'packages/api/.env.example'
    source_dirs: 'packages/api/src'

- name: Check Web env vars
  uses: patchwork-sh/canary-config@v1
  with:
    github_token: ${{ secrets.GITHUB_TOKEN }}
    template_files: 'packages/web/.env.example'
    source_dirs: 'packages/web/src'
```

### First-Time Adoption (Baseline Mode)

If your repo already has undocumented env vars, use baseline mode to establish a starting point without failing CI:

```yaml
- uses: patchwork-sh/canary-config@v1
  with:
    github_token: ${{ secrets.GITHUB_TOKEN }}
    mode: baseline
```

This generates a `.canary.yml` with all currently-missing vars under `legacy_vars`. Commit it, then gradually move vars from `legacy_vars` to `.env.example`.

### Multiple Environment Files

```yaml
- uses: patchwork-sh/canary-config@v1
  with:
    template_files: '.env.example,.env.production.example,.env.staging.example'
```

Vars declared in *any* of these files count as documented.

---

## Language Support

### JavaScript / TypeScript
- `process.env.VARNAME`
- `process.env['VARNAME']`
- `import.meta.env.VARNAME` (Vite)

### Python
- `os.environ['VARNAME']`
- `os.environ.get('VARNAME')`
- `os.getenv('VARNAME')`

### Go
- `os.Getenv("VARNAME")`
- `os.LookupEnv("VARNAME")`
- `viper.GetString("db.host")` → `DB_HOST`

### Ruby
- `ENV['VARNAME']`
- `ENV.fetch('VARNAME')`

### PHP
- `getenv('VARNAME')`
- `$_ENV['VARNAME']`
- `env('VARNAME')` (Laravel)

### Shell / Bash
- `$VARNAME`
- `${VARNAME}`

### Dockerfile
- `$VARNAME`, `${VARNAME}` (in RUN, CMD, ENTRYPOINT)
- Skips `ENV` and `ARG` declarations

### Java / Kotlin
- `System.getenv("VARNAME")`

### Rust
- `std::env::var("VARNAME")`
- `env!("VARNAME")`

---

## Built-in Platform Vars

These are automatically suppressed (no need to add to `.env.example`):

- `PORT`, `NODE_ENV`, `DATABASE_URL`, `REDIS_URL` (Heroku/Railway/Render)
- `VERCEL_*`, `VERCEL_URL`, `VERCEL_ENV` (Vercel)
- `K_SERVICE`, `GOOGLE_CLOUD_PROJECT` (Google Cloud)
- `AWS_REGION`, `AWS_LAMBDA_FUNCTION_NAME` (AWS)
- Standard shell vars: `PATH`, `HOME`, `USER`, `SHELL`

[See full list](./src/platform-vars.js)

---

## Exit Codes

| Code | Meaning |
|------|---------|
| `0`  | Pass (all vars documented) or warn (orphaned vars only) |
| `1`  | Fail (missing vars found, or orphaned vars with `fail_on_orphaned: true`) |
| `2`  | Internal tool error (doesn't block merges) |

---

## Known Limitations

**Dynamic env var references:**
```javascript
const key = isProduction ? 'PROD_KEY' : 'DEV_KEY';
process.env[key]; // ⚠️ Cannot statically analyze
```
These emit a warning but don't fail the check.

**Config abstraction libraries:**
```javascript
config.get('database.url') // node-config maps this to DATABASE_URL
```
We don't parse framework config schemas in v1. Add these vars to `.canary.yml` if needed.

---

## Outputs

Access step outputs in subsequent workflow steps:

```yaml
- id: canary
  uses: patchwork-sh/canary-config@v1
  with:
    github_token: ${{ secrets.GITHUB_TOKEN }}

- name: Check result
  run: |
    echo "Status: ${{ steps.canary.outputs.status }}"
    echo "Missing: ${{ steps.canary.outputs.missing_count }}"
    echo "Orphaned: ${{ steps.canary.outputs.orphaned_count }}"
```

**Outputs:**
- `status`: `"pass"`, `"fail"`, or `"warn"`
- `missing_count`: Number of missing vars
- `orphaned_count`: Number of orphaned vars

---

## Development

```bash
# Install dependencies
npm install

# Run tests
npm test

# Build for distribution
npm run build

# Test locally (from repo root)
node src/index.js
```

---

## BYOK (Bring Your Own Knowledge)

Canary Config follows the **BYOK model**: no AI, no external API calls, no telemetry. Pure static analysis. Runs entirely in your CI, reads your files, exits with a status code. That's it.

Your code and secrets never leave your infrastructure.

---

## Part of the Openclaw Suite

Canary Config is one of four focused tools for production readiness:

- **[Difflog](https://github.com/openclaw/difflog)** — Changelog generation from git history
- **[AutoPR](https://github.com/openclaw/autopr)** — Automated PR descriptions
- **[Fragile](https://github.com/openclaw/fragile)** — Flaky test detection
- **[Canary Config](https://github.com/openclaw/canary-config)** — Env var drift detection (this tool)

---

## License

MIT

---

## Contributing

Issues and PRs welcome at [github.com/patchwork-sh/canary-config](https://github.com/patchwork-sh/canary-config)

Built by [Patchwork](https://patchwork.sh) | Spec by KAI (CTO)
