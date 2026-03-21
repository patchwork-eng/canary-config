const { isPlatformVar, isBundlerVar } = require('./platform-vars');

/**
 * Computes the difference between declared and used environment variables
 * Returns: { missingFromTemplate: VarRef[], orphanedInTemplate: string[] }
 */
function computeDiff(declaredVars, usedVars, config) {
  const missingFromTemplate = [];
  const orphanedInTemplate = [];

  // Build suppression sets
  const suppressionSet = new Set([
    ...config.ignore_vars,
    ...config.optional_vars,
    ...config.legacy_vars,
    ...(config.test_only_vars || []),
  ]);

  // Check which used vars are missing from template
  for (const [varName, refs] of usedVars.entries()) {
    // Skip if in suppression list
    if (suppressionSet.has(varName)) {
      continue;
    }

    // Skip if platform var
    if (isPlatformVar(varName, config.platform_vars)) {
      continue;
    }

    // Skip bundler-prefix vars (VITE_, REACT_APP_, NEXT_PUBLIC_, etc.)
    if (isBundlerVar(varName)) {
      continue;
    }

    // Skip if declared in template
    if (declaredVars.has(varName)) {
      continue;
    }

    // This var is missing from template
    missingFromTemplate.push({
      name: varName,
      refs: refs,
    });
  }

  // Check which declared vars are not used (orphaned)
  for (const varName of declaredVars) {
    // Skip if in suppression list
    if (suppressionSet.has(varName)) {
      continue;
    }

    // Skip if platform var (though unlikely to be in template)
    if (isPlatformVar(varName, config.platform_vars)) {
      continue;
    }

    // Skip if used in code
    if (usedVars.has(varName)) {
      continue;
    }

    // This var is orphaned
    orphanedInTemplate.push(varName);
  }

  // Sort for consistent output
  missingFromTemplate.sort((a, b) => a.name.localeCompare(b.name));
  orphanedInTemplate.sort();

  return { missingFromTemplate, orphanedInTemplate };
}

/**
 * Determines the overall status and exit code
 */
function determineStatus(missingCount, orphanedCount, failOnOrphaned) {
  if (missingCount > 0) {
    return { status: 'fail', exitCode: 1 };
  }

  if (failOnOrphaned && orphanedCount > 0) {
    return { status: 'fail', exitCode: 1 };
  }

  if (orphanedCount > 0) {
    return { status: 'warn', exitCode: 0 };
  }

  return { status: 'pass', exitCode: 0 };
}

module.exports = {
  computeDiff,
  determineStatus,
};
