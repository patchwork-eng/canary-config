const fs = require('fs');
const core = require('@actions/core');
const github = require('@actions/github');

/**
 * Known semantic domains for context hints
 * Each entry: [namePattern, pathPattern, hintText]
 * namePattern: substring to find in var name (case-insensitive)
 * pathPattern: substring to find in file path (case-insensitive), null = any path
 * hintText: short label (max 40 chars, no period)
 */
const SEMANTIC_DOMAINS = [
  // Stripe (most specific first)
  ['stripe', 'webhook', 'Stripe webhook verification'],
  ['stripe', 'payment', 'Stripe payment processing'],
  ['stripe', 'checkout', 'Stripe payment processing'],
  ['stripe', 'price', 'Stripe payment processing'],
  ['stripe', 'product', 'Stripe payment processing'],
  ['stripe', null, 'Stripe API'],

  // AWS (most specific first)
  ['aws_access', 's3', 'AWS S3 access'],
  ['aws_secret', 's3', 'AWS S3 access'],
  ['aws_access', 'upload', 'AWS S3 access'],
  ['aws_secret', 'upload', 'AWS S3 access'],
  ['aws_access', 'storage', 'AWS S3 access'],
  ['aws_secret', 'storage', 'AWS S3 access'],
  ['aws_access', null, 'AWS credentials'],
  ['aws_secret', null, 'AWS credentials'],

  // Database
  ['database_url', null, 'Database connection'],
  ['db_url', null, 'Database connection'],
  ['postgres', null, 'Database connection'],
  ['mysql', null, 'Database connection'],
  ['mongo', null, 'Database connection'],

  // Redis (most specific first)
  ['redis', 'session', 'Redis session/cache'],
  ['redis', 'cache', 'Redis session/cache'],
  ['redis', 'queue', 'Redis queue'],
  ['redis', 'worker', 'Redis queue'],
  ['redis', 'job', 'Redis queue'],
  ['redis', null, 'Redis connection'],

  // JWT
  ['jwt', 'auth', 'JWT signing key'],
  ['jwt_secret', 'auth', 'JWT signing key'],
  ['jwt', 'middleware', 'JWT signing key'],
  ['jwt_secret', 'middleware', 'JWT signing key'],
  ['jwt', 'token', 'JWT signing key'],
  ['jwt_secret', 'token', 'JWT signing key'],

  // Auth0
  ['auth0', null, 'Auth0 integration'],

  // Email services
  ['sendgrid', 'mail', 'Email service'],
  ['mailgun', 'mail', 'Email service'],
  ['ses', 'mail', 'Email service'],
  ['smtp', 'mail', 'Email service'],
  ['sendgrid', 'email', 'Email service'],
  ['mailgun', 'email', 'Email service'],
  ['ses', 'email', 'Email service'],
  ['smtp', 'email', 'Email service'],
  ['sendgrid', 'notify', 'Email service'],
  ['mailgun', 'notify', 'Email service'],
  ['ses', 'notify', 'Email service'],
  ['smtp', 'notify', 'Email service'],

  // Twilio (most specific first)
  ['twilio', 'sms', 'Twilio SMS'],
  ['twilio', 'phone', 'Twilio SMS'],
  ['twilio', 'message', 'Twilio SMS'],
  ['twilio', null, 'Twilio API'],

  // AI
  ['openai', null, 'AI API key'],
  ['anthropic', null, 'AI API key'],

  // GitHub
  ['github_token', null, 'GitHub API access'],
  ['gh_token', null, 'GitHub API access'],

  // Monitoring
  ['sentry', null, 'Sentry error tracking'],
  ['datadog', null, 'Datadog monitoring'],

  // Other services
  ['cloudflare', null, 'Cloudflare API'],
  ['algolia', null, 'Algolia search'],
  ['pusher', null, 'Pusher realtime'],
  ['firebase', null, 'Firebase integration'],

  // Google (most specific first)
  ['google', 'oauth', 'Google OAuth'],
  ['google', 'client', 'Google OAuth'],
  ['google', 'credential', 'Google OAuth'],
  ['google', 'api', 'Google API'],
];

/**
 * Gets context hint for a HIGH confidence var
 * Returns null if any gate fails:
 *   Gate 1: Must be HIGH confidence (checked by caller)
 *   Gate 2: Var name matches a known semantic domain
 *   Gate 3: File path supports the domain
 */
function getHint(varName, filePath) {
  const lowerName = varName.toLowerCase();
  const lowerPath = filePath.toLowerCase();

  for (const [namePattern, pathPattern, hint] of SEMANTIC_DOMAINS) {
    // Gate 2: Check if var name matches domain
    if (!lowerName.includes(namePattern)) {
      continue;
    }

    // Gate 3: Check if file path supports domain
    if (pathPattern !== null && !lowerPath.includes(pathPattern)) {
      continue;
    }

    // All gates passed
    return hint;
  }

  // No domain matched
  return null;
}

/**
 * Formats output as plain text for console
 */
function formatTextOutput(result) {
  const lines = [];

  if (result.missingFromTemplate.length > 0) {
    lines.push(`❌ Canary Config: ${result.missingFromTemplate.length} missing env var(s)\n`);

    for (const item of result.missingFromTemplate) {
      const confidence = item.confidence || 'MEDIUM';
      lines.push(`  [${confidence}] ${item.name}`);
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
  // Ensure confidence is included in missing vars
  const missingWithConfidence = result.missingFromTemplate.map(item => ({
    name: item.name,
    confidence: item.confidence || 'MEDIUM',
    refs: item.refs,
  }));

  return JSON.stringify(
    {
      status: result.status,
      missing_from_template: missingWithConfidence,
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
 * Generates PR comment markdown with clean, trust-earning format
 * Returns object with sections for intelligent truncation
 */
function generatePRComment(result) {
  const sections = {};
  const config = result.config || {};

  // One-line summary (CRITICAL - always include)
  const summaryLines = [];
  if (result.missingFromTemplate.length === 0 && result.orphanedInTemplate.length === 0) {
    summaryLines.push('## ✅ No env drift detected\n');
    summaryLines.push('All environment variables are properly documented.\n');
  } else {
    const missingCount = result.missingFromTemplate.length;
    if (missingCount > 0) {
      summaryLines.push(`## ⚠️ ${missingCount} var${missingCount === 1 ? '' : 's'} missing from .env.example\n`);
    } else {
      summaryLines.push('## ✅ No missing environment variables\n');
    }
  }
  sections.summary = summaryLines.join('\n');

  // Group by confidence level
  const highConfidence = result.missingFromTemplate.filter(v => v.confidence === 'HIGH');
  const mediumConfidence = result.missingFromTemplate.filter(v => v.confidence === 'MEDIUM');
  const lowConfidence = result.missingFromTemplate.filter(v => v.confidence === 'LOW');

  // HIGH confidence vars (HIGH priority - keep if possible)
  if (highConfidence.length > 0) {
    const highLines = [];
    highLines.push('**HIGH**\n');
    for (const item of highConfidence) {
      const firstRef = item.refs[0];
      highLines.push(`\`${item.name}\` — ${firstRef.file}:${firstRef.line}`);

      // Add context hint if all 3 gates pass
      const hint = getHint(item.name, firstRef.file);
      if (hint) {
        highLines.push(`  ${hint}`);
      }
    }
    highLines.push('');
    sections.high = highLines.join('\n');
  }

  // MEDIUM confidence vars (HIGH priority - keep if possible)
  if (mediumConfidence.length > 0) {
    const medLines = [];
    medLines.push('**MEDIUM**\n');
    for (const item of mediumConfidence) {
      const firstRef = item.refs[0];
      medLines.push(`\`${item.name}\` — ${firstRef.file}:${firstRef.line}`);
    }
    medLines.push('');
    sections.medium = medLines.join('\n');
  }

  // Copy-paste fix block — only HIGH + MEDIUM (CRITICAL - always include if HIGH/MEDIUM exist)
  const varsToAdd = [...highConfidence, ...mediumConfidence];
  if (varsToAdd.length > 0) {
    const copyPasteLines = [];
    copyPasteLines.push('### To fix: Add to .env.example\n');
    copyPasteLines.push('```env');
    for (const item of varsToAdd) {
      copyPasteLines.push(`${item.name}=`);
    }
    copyPasteLines.push('```\n');
    sections.copyPaste = copyPasteLines.join('\n');
  }

  // LOW confidence vars (LOW priority - can truncate)
  if (lowConfidence.length > 0) {
    const lowLines = [];
    lowLines.push('<details>');
    lowLines.push('<summary>Low-confidence detections (verify before adding)</summary>\n');
    for (const item of lowConfidence) {
      const firstRef = item.refs[0];
      lowLines.push(`- **\`${item.name}\`** — ${firstRef.file}:${firstRef.line}`);
    }
    lowLines.push('</details>\n');
    sections.low = lowLines.join('\n');
  }

  // manual_vars section (MEDIUM priority)
  if (config.manual_vars && config.manual_vars.length > 0) {
    const manualLines = [];
    manualLines.push('<details>');
    manualLines.push('<summary>Acknowledged dynamic vars (manual_vars)</summary>\n');
    manualLines.push('These vars are set at runtime and excluded from checks:\n');
    for (const manualVar of config.manual_vars) {
      const name = typeof manualVar === 'object' ? manualVar.name : manualVar;
      const description = typeof manualVar === 'object' && manualVar.description ? manualVar.description : '';
      if (description) {
        manualLines.push(`- **\`${name}\`** — ${description}`);
      } else {
        manualLines.push(`- **\`${name}\`**`);
      }
    }
    manualLines.push('</details>\n');
    sections.manualVars = manualLines.join('\n');
  }

  // Orphaned vars (LOW priority - can truncate)
  if (result.orphanedInTemplate.length > 0) {
    const orphanedLines = [];
    orphanedLines.push('<details>');
    orphanedLines.push('<summary>Orphaned variables in .env.example</summary>\n');
    orphanedLines.push(`These are declared in \`.env.example\` but not found in code. Safe to remove if intentional:\n`);
    orphanedLines.push(`\`${result.orphanedInTemplate.join('`, `')}\``);
    orphanedLines.push('</details>\n');
    sections.orphaned = orphanedLines.join('\n');
  }

  // Dynamic refs (LOW priority - can truncate)
  if (result.dynamicRefs.length > 0) {
    const dynamicLines = [];
    dynamicLines.push('<details>');
    dynamicLines.push(`<summary>⚠️ ${result.dynamicRefs.length} dynamic env var reference(s) detected</summary>\n`);
    dynamicLines.push('Dynamic references cannot be statically analyzed. Consider adding them to `manual_vars` in `.canary.yml`:\n');
    const uniqueFiles = [...new Set(result.dynamicRefs.map(r => r.file))].slice(0, 10);
    for (const file of uniqueFiles) {
      dynamicLines.push(`- \`${file}\``);
    }
    dynamicLines.push('</details>\n');
    sections.dynamic = dynamicLines.join('\n');
  }

  // Footer (CRITICAL - always include)
  sections.footer = '---\n_[Canary Config](https://canaryconfig.dev) by [Patchwork](https://github.com/patchwork-eng) · [Difflog](https://difflog.io) · [AutoPR](https://autopr.dev) · [Fragile](https://usefragile.dev)_';

  // Assemble full comment
  const fullComment = [
    sections.summary,
    sections.high,
    sections.medium,
    sections.copyPaste,
    sections.low,
    sections.manualVars,
    sections.orphaned,
    sections.dynamic,
    sections.footer,
  ].filter(Boolean).join('\n');

  return fullComment;
}

/**
 * Intelligently truncates PR comment to fit GitHub's character limit
 * Preserves critical sections (summary, HIGH/MEDIUM vars, copy-paste) and removes low-priority content
 */
function truncatePRComment(commentBody, maxLength = 65536) {
  if (commentBody.length <= maxLength) {
    return commentBody;
  }

  // Parse comment into sections by detecting markdown boundaries
  const criticalSections = [];
  const optionalSections = [];

  // Extract summary (first ## header)
  const summaryMatch = commentBody.match(/^##[^\n]*\n[^\n]*\n/);
  if (summaryMatch) {
    criticalSections.push(summaryMatch[0]);
  }

  // Extract HIGH section
  const highMatch = commentBody.match(/\*\*HIGH\*\*\n([\s\S]*?)(?=\n\*\*|###|<details>|---)/);
  if (highMatch) {
    criticalSections.push(`**HIGH**\n${highMatch[1]}`);
  }

  // Extract MEDIUM section
  const mediumMatch = commentBody.match(/\*\*MEDIUM\*\*\n([\s\S]*?)(?=\n<details>|###|---)/);
  if (mediumMatch) {
    criticalSections.push(`**MEDIUM**\n${mediumMatch[1]}`);
  }

  // Extract copy-paste block (critical for user action)
  const copyPasteMatch = commentBody.match(/### To fix: Add to \.env\.example\n\n```env\n[\s\S]*?```\n/);
  if (copyPasteMatch) {
    criticalSections.push(copyPasteMatch[0]);
  }

  // Extract footer
  const footerMatch = commentBody.match(/---\n_\[Canary Config\][\s\S]*$/);
  if (footerMatch) {
    criticalSections.push(footerMatch[0]);
  }

  // Build truncated comment with critical sections only
  const truncatedBody = criticalSections.join('\n');

  // Add truncation notice
  const truncatedSections = [];
  if (commentBody.includes('Low-confidence')) truncatedSections.push('LOW confidence vars');
  if (commentBody.includes('Orphaned variables')) truncatedSections.push('orphaned vars');
  if (commentBody.includes('dynamic env var')) truncatedSections.push('dynamic refs');
  if (commentBody.includes('Acknowledged dynamic vars')) truncatedSections.push('manual_vars');

  const truncationNotice = `\n\n---\n⚠️ **Output truncated** — comment exceeded GitHub's 65k character limit.\n\nRemoved sections: ${truncatedSections.join(', ')}. All HIGH and MEDIUM confidence vars are shown above.\n`;

  const finalBody = truncatedBody + truncationNotice;

  // If still over limit, truncate copy-paste block
  if (finalBody.length > maxLength) {
    const withoutCopyPaste = criticalSections.filter(s => !s.includes('```env')).join('\n');
    return withoutCopyPaste + '\n\n---\n⚠️ **Output severely truncated** — see action logs for full output.\n';
  }

  return finalBody;
}

/**
 * Posts or updates a PR comment
 */
async function postPRComment(githubToken, commentBody, updateExisting) {
  if (!githubToken) {
    console.log('No GitHub token provided, skipping PR comment');
    return;
  }

  // Detect unsubstituted GitHub Actions variable syntax (e.g., ${{ secrets.GITHUB_TOKEN }})
  if (githubToken.includes('${{')) {
    console.warn('⚠️  GitHub token appears to be an unsubstituted GitHub Actions variable.');
    console.warn('The literal string was passed instead of the secret value.');
    console.warn('Skipping PR comment to avoid authentication errors.');
    return;
  }

  const context = github.context;

  // Only post on pull_request events
  if (context.eventName !== 'pull_request') {
    console.log(`Not a pull_request event (${context.eventName}), skipping PR comment`);
    return;
  }

  // GitHub has a 65,536 character limit on comments
  const MAX_COMMENT_LENGTH = 65536;
  commentBody = truncatePRComment(commentBody, MAX_COMMENT_LENGTH);

  const octokit = github.getOctokit(githubToken);
  const { owner, repo } = context.repo;
  const pullNumber = context.payload.pull_request.number;

  try {
    if (updateExisting) {
      // Try to find existing comment (paginate to handle >30 comments)
      const comments = await octokit.paginate(octokit.rest.issues.listComments, {
        owner,
        repo,
        issue_number: pullNumber,
      });

      const existingComment = comments.find(
        comment => comment.user.type === 'Bot' && comment.body.includes('Canary Config')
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
  truncatePRComment,
  postPRComment,
  writeJobSummary,
  handleOutput,
};
