const fs = require('fs');
const core = require('@actions/core');
const github = require('@actions/github');

/**
 * Formats output as plain text for console
 */
function formatTextOutput(result) {
  const lines = [];

  if (result.missingFromTemplate.length > 0) {
    lines.push(`❌ Canary Config: ${result.missingFromTemplate.length} missing env var(s)\n`);

    for (const item of result.missingFromTemplate) {
      lines.push(`  ${item.name}`);
      // Show up to 3 references
      const refsToShow = item.refs.slice(0, 3);
      for (const ref of refsToShow) {
        lines.push(`    → ${ref.file}:${ref.line}`);
      }
      if (item.refs.length > 3) {
        lines.push(`    ... and ${item.refs.length - 3} more`);
      }
      lines.push('');
    }
  }

  if (result.orphanedInTemplate.length > 0) {
    lines.push(`⚠️  Canary Config: ${result.orphanedInTemplate.length} orphaned var(s) in template (advisory)\n`);
    lines.push(`  ${result.orphanedInTemplate.join(', ')}\n`);
  }

  if (result.dynamicRefs.length > 0) {
    lines.push(`⚠️  Canary Config: ${result.dynamicRefs.length} dynamic env var reference(s) detected\n`);
    const uniqueFiles = [...new Set(result.dynamicRefs.map(r => r.file))].slice(0, 5);
    for (const file of uniqueFiles) {
      lines.push(`  ${file}`);
    }
    if (result.dynamicRefs.length > uniqueFiles.length) {
      lines.push(`  ... and ${result.dynamicRefs.length - uniqueFiles.length} more`);
    }
    lines.push('\nCannot statically analyze dynamic references. Manually verify these vars are documented.\n');
  }

  if (result.missingFromTemplate.length === 0 && result.orphanedInTemplate.length === 0) {
    lines.push('✅ Canary Config: All env vars are documented\n');
  }

  return lines.join('\n');
}

/**
 * Formats output as JSON
 */
function formatJsonOutput(result) {
  return JSON.stringify(
    {
      status: result.status,
      missing_from_template: result.missingFromTemplate,
      orphaned_in_template: result.orphanedInTemplate,
      dynamic_refs: result.dynamicRefs,
      template_files: result.templateFiles,
      scanned_files: result.scannedFiles,
      scan_duration_ms: result.scanDurationMs,
    },
    null,
    2
  );
}

/**
 * Emits GitHub Actions annotations
 */
function emitGitHubAnnotations(result) {
  for (const item of result.missingFromTemplate) {
    const firstRef = item.refs[0];
    core.error(
      `Environment variable '${item.name}' used but not in .env.example`,
      {
        file: firstRef.file,
        startLine: firstRef.line,
      }
    );
  }

  for (const dynRef of result.dynamicRefs) {
    core.warning(
      `Dynamic environment variable reference detected: ${dynRef.pattern}`,
      {
        file: dynRef.file,
        startLine: dynRef.line,
      }
    );
  }
}

/**
 * Generates PR comment markdown
 */
function generatePRComment(result) {
  const lines = [];

  lines.push('## 🐦 Canary Config\n');

  if (result.missingFromTemplate.length > 0) {
    lines.push(`**${result.missingFromTemplate.length} env var(s) missing from \`.env.example\`**\n`);
    lines.push('| Variable | First seen in | Line |');
    lines.push('|----------|--------------|------|');

    for (const item of result.missingFromTemplate) {
      const firstRef = item.refs[0];
      lines.push(`| \`${item.name}\` | \`${firstRef.file}\` | ${firstRef.line} |`);
    }

    lines.push('');
    lines.push('These vars are referenced in the code but not documented in `.env.example`.');
    lines.push('Deployments and new developer setups will fail silently without them.\n');
    lines.push('**To fix:** Add them to `.env.example` with placeholder values.\n');
    lines.push('Or, if these vars are optional (have fallback behavior), add them to `.canary.yml`:');
    lines.push('```yaml');
    lines.push('optional_vars:');
    for (const item of result.missingFromTemplate.slice(0, 3)) {
      lines.push(`  - ${item.name}`);
    }
    lines.push('```\n');
  }

  if (result.orphanedInTemplate.length > 0) {
    lines.push('---');
    lines.push('<details>');
    lines.push(`<summary>⚠️ ${result.orphanedInTemplate.length} var(s) in \`.env.example\` not found in codebase (advisory)</summary>\n`);
    lines.push(`\`${result.orphanedInTemplate.join('`, `')}\`\n`);
    lines.push('These may be safe to remove from `.env.example`, or may be referenced indirectly.');
    lines.push('This is advisory only and does not fail the check.');
    lines.push('</details>\n');
  }

  if (result.dynamicRefs.length > 0) {
    lines.push('---');
    lines.push('<details>');
    lines.push(`<summary>⚠️ ${result.dynamicRefs.length} dynamic env var reference(s) detected</summary>\n`);
    lines.push('Dynamic references cannot be statically analyzed. Please verify these manually:\n');
    const uniqueFiles = [...new Set(result.dynamicRefs.map(r => r.file))].slice(0, 10);
    for (const file of uniqueFiles) {
      lines.push(`- \`${file}\``);
    }
    lines.push('</details>\n');
  }

  if (result.missingFromTemplate.length === 0 && result.orphanedInTemplate.length === 0) {
    lines.push('✅ **All env vars are properly documented**\n');
  }

  lines.push('---');
  lines.push('_Part of the [Openclaw Suite](https://github.com/openclaw) — also check out [Difflog](https://github.com/openclaw/difflog), [AutoPR](https://github.com/openclaw/autopr), and [Fragile](https://github.com/openclaw/fragile)_');

  return lines.join('\n');
}

/**
 * Posts or updates a PR comment
 */
async function postPRComment(githubToken, commentBody, updateExisting) {
  if (!githubToken) {
    console.log('No GitHub token provided, skipping PR comment');
    return;
  }

  const context = github.context;

  // Only post on pull_request events
  if (context.eventName !== 'pull_request') {
    console.log(`Not a pull_request event (${context.eventName}), skipping PR comment`);
    return;
  }

  const octokit = github.getOctokit(githubToken);
  const { owner, repo } = context.repo;
  const pullNumber = context.payload.pull_request.number;

  try {
    if (updateExisting) {
      // Try to find existing comment
      const { data: comments } = await octokit.rest.issues.listComments({
        owner,
        repo,
        issue_number: pullNumber,
      });

      const existingComment = comments.find(
        comment => comment.user.type === 'Bot' && comment.body.includes('🐦 Canary Config')
      );

      if (existingComment) {
        await octokit.rest.issues.updateComment({
          owner,
          repo,
          comment_id: existingComment.id,
          body: commentBody,
        });
        console.log('Updated existing PR comment');
        return;
      }
    }

    // Create new comment
    await octokit.rest.issues.createComment({
      owner,
      repo,
      issue_number: pullNumber,
      body: commentBody,
    });
    console.log('Posted new PR comment');
  } catch (error) {
    console.error(`Failed to post PR comment: ${error.message}`);
  }
}

/**
 * Writes GitHub Actions job summary
 */
function writeJobSummary(result) {
  try {
    const markdown = generatePRComment(result);
    core.summary.addRaw(markdown).write();
  } catch (error) {
    console.warn(`Failed to write job summary: ${error.message}`);
  }
}

/**
 * Main output handler
 */
async function handleOutput(result, options) {
  const {
    outputFormat,
    reportPath,
    githubToken,
    commentOnPr,
    updateExistingComment,
  } = options;

  // Console output
  if (outputFormat === 'text') {
    console.log(formatTextOutput(result));
  } else if (outputFormat === 'json') {
    console.log(formatJsonOutput(result));
  } else if (outputFormat === 'github-annotations') {
    emitGitHubAnnotations(result);
    console.log(formatTextOutput(result));
  }

  // Write JSON report if path specified
  if (reportPath) {
    try {
      fs.writeFileSync(reportPath, formatJsonOutput(result));
      console.log(`Report written to ${reportPath}`);
    } catch (error) {
      console.error(`Failed to write report: ${error.message}`);
    }
  }

  // GitHub Actions outputs
  if (process.env.GITHUB_ACTIONS) {
    core.setOutput('missing_count', result.missingFromTemplate.length);
    core.setOutput('orphaned_count', result.orphanedInTemplate.length);
    core.setOutput('status', result.status);

    // Write job summary
    writeJobSummary(result);

    // PR comment
    if (commentOnPr && githubToken) {
      const commentBody = generatePRComment(result);
      await postPRComment(githubToken, commentBody, updateExistingComment);
    }
  }
}

module.exports = {
  formatTextOutput,
  formatJsonOutput,
  emitGitHubAnnotations,
  generatePRComment,
  postPRComment,
  writeJobSummary,
  handleOutput,
};
