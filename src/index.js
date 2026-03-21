const core = require('@actions/core');
const fs = require('fs');
const path = require('path');
const { discoverAndParseTemplates } = require('./template');
const { scanSourceFiles } = require('./scanner');
const { computeDiff, determineStatus } = require('./diff');
const { handleOutput } = require('./output');
const { loadConfig, mergeWithExistingConfig } = require('./config');

async function run() {
  const startTime = Date.now();

  try {
    // Get inputs
    const templateFiles = core.getInput('template_files') || '.env.example,.env.sample,.env.template';
    const sourceDirs = core.getInput('source_dirs') || '.';
    const ignorePathsInput = core.getInput('ignore_paths') || '';
    const scanTestFiles = core.getInput('scan_test_files') === 'true';
    const failOnMissing = core.getInput('fail_on_missing') === 'true';
    const failOnOrphaned = core.getInput('fail_on_orphaned') === 'true';
    const configFile = core.getInput('config_file') || '.canary.yml';
    const outputFormat = core.getInput('output_format') || 'text';
    const reportPath = core.getInput('report_path') || '';
    const githubToken = core.getInput('github_token') || '';
    const commentOnPr = core.getInput('comment_on_pr') !== 'false';
    const updateExistingComment = core.getInput('update_existing_comment') !== 'false';
    const mode = core.getInput('mode') || 'check';

    const rootDir = process.cwd();
    const configPath = path.join(rootDir, configFile);

    // Load config
    const config = loadConfig(configPath);

    // Parse ignore paths
    const ignorePaths = ignorePathsInput
      ? ignorePathsInput.split(',').map(p => p.trim())
      : [];
    const allIgnorePaths = [...config.ignore_paths, ...ignorePaths];

    // Step 1: Discover and parse template files
    const { declaredVars, foundFiles } = discoverAndParseTemplates(rootDir, templateFiles);

    if (foundFiles.length === 0) {
      console.log('⚠️  No template files found (.env.example, .env.sample, etc.)');
      console.log('Skipping env drift check.');
      console.log('');
      console.log('To fix: Create a .env.example file or configure template_files input.');

      if (process.env.GITHUB_ACTIONS) {
        core.setOutput('missing_count', 0);
        core.setOutput('orphaned_count', 0);
        core.setOutput('status', 'warn');
      }

      process.exit(0);
    }

    console.log(`Found ${foundFiles.length} template file(s): ${foundFiles.join(', ')}`);
    console.log(`Declared vars: ${declaredVars.size}`);

    // Step 2: Scan source files
    console.log(`Scanning source directories: ${sourceDirs}`);
    const { usedVars, dynamicRefs, scannedFiles } = scanSourceFiles(
      rootDir,
      sourceDirs,
      allIgnorePaths,
      scanTestFiles
    );

    console.log(`Scanned ${scannedFiles} file(s), found ${usedVars.size} unique var(s)`);

    // Step 3: Compute diff
    const { missingFromTemplate, orphanedInTemplate } = computeDiff(
      declaredVars,
      usedVars,
      config
    );

    // Step 4: Handle baseline mode
    if (mode === 'baseline') {
      if (missingFromTemplate.length === 0 && dynamicRefs.length === 0) {
        console.log('✅ No missing vars or dynamic refs. Baseline mode not needed.');
        process.exit(0);
      }

      const missingVarNames = missingFromTemplate.map(m => m.name);
      const baselineContent = mergeWithExistingConfig(configPath, missingVarNames, dynamicRefs);

      fs.writeFileSync(configPath, baselineContent);

      if (fs.existsSync(configPath)) {
        console.log(`✅ Baseline generated at ${configFile}`);
      } else {
        console.log(`✅ Baseline updated at ${configFile}`);
      }

      console.log('');
      console.log('Next steps:');
      console.log('  1. Review legacy_vars and add them to .env.example when ready');
      console.log('  2. Update manual_vars placeholders with actual dynamic var names and descriptions');
      console.log(`  3. Re-run without mode: baseline to enforce (remove the 'mode: baseline' input)`);
      console.log('');

      // Always exit 0 in baseline mode (never fail)
      process.exit(0);
    }

    // Step 5: Determine status
    const { status, exitCode } = determineStatus(
      missingFromTemplate,
      orphanedInTemplate.length,
      failOnMissing,
      failOnOrphaned
    );

    const scanDurationMs = Date.now() - startTime;

    // Step 6: Generate output
    const result = {
      status,
      missingFromTemplate,
      orphanedInTemplate,
      dynamicRefs,
      templateFiles: foundFiles,
      scannedFiles,
      scanDurationMs,
      config, // Include config for output formatting
    };

    await handleOutput(result, {
      outputFormat,
      reportPath,
      githubToken,
      commentOnPr,
      updateExistingComment,
    });

    console.log(`\nStatus: ${status}`);
    console.log(`Exit code: ${exitCode}`);

    process.exit(exitCode);
  } catch (error) {
    // Internal tool error - exit with code 2
    console.error('❌ Canary Config internal error:');
    console.error(error.message);
    console.error(error.stack);

    if (process.env.GITHUB_ACTIONS) {
      core.setFailed(`Internal tool error: ${error.message}`);
      core.setOutput('missing_count', 0);
      core.setOutput('orphaned_count', 0);
      core.setOutput('status', 'error');
    }

    process.exit(2);
  }
}

// Only run if this is the main module
if (require.main === module) {
  run();
}

module.exports = { run };
