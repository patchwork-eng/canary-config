const { isPlatformVar, isBundlerVar } = require('./platform-vars');

/**
 * Determines confidence level for a missing var
 * HIGH: exact static string match in code (not in optional/conditional path)
 * MEDIUM: found in multiple files OR in non-test file
 * LOW: found once in optional/conditional path
 */
function determineConfidence(varName, refs) {
  // Check if all refs use static access pattern
  const allStatic = refs.every(ref => {
    const pattern = ref.pattern || '';
    // Check for exact static patterns like process.env.VAR_NAME
    return pattern.includes(`.${varName}`) || pattern.includes(`"${varName}"`) || pattern.includes(`'${varName}'`);
  });

  // Check if in multiple files
  const uniqueFiles = new Set(refs.map(r => r.file));
  const multipleFiles = uniqueFiles.size > 1;

  // Check for optional/conditional path indicators in ALL refs (escalation: if ANY ref is high-confidence, use HIGH)
  const lowConfidenceIndicators = ['optional', 'fallback', 'default', 'maybe', '/if/', 'feature'];
  const allRefsLowConfidence = refs.every(ref => {
    const file = ref.file.toLowerCase();
    return lowConfidenceIndicators.some(indicator => file.includes(indicator));
  });

  // LOW: single file with ALL refs in optional/conditional paths
  if (!multipleFiles && allRefsLowConfidence) {
    return 'LOW';
  }

  // HIGH: exact static string match in multiple files OR single file without low-confidence indicators
  if (allStatic) {
    return 'HIGH';
  }

  // MEDIUM: found in multiple files OR single file without low-confidence indicators
  return 'MEDIUM';
}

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

  // Add manual_vars to suppression (they're acknowledged as dynamic/runtime-injected)
  if (config.manual_vars && Array.isArray(config.manual_vars)) {
    for (const manualVar of config.manual_vars) {
      if (typeof manualVar === 'object' && manualVar.name) {
        suppressionSet.add(manualVar.name.toUpperCase());
      } else if (typeof manualVar === 'string') {
        suppressionSet.add(manualVar.toUpperCase());
      }
    }
  }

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

    // Determine confidence level
    const confidence = determineConfidence(varName, refs);

    // This var is missing from template
    missingFromTemplate.push({
      name: varName,
      refs: refs,
      confidence: confidence,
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
function determineStatus(missingFromTemplate, orphanedCount, failOnMissing, failOnOrphaned) {
  const missingCount = Array.isArray(missingFromTemplate) ? missingFromTemplate.length : 0;

  // Check if there are any HIGH or MEDIUM confidence missing vars
  const hasHighOrMediumConfidence = Array.isArray(missingFromTemplate) &&
    missingFromTemplate.some(m => m.confidence === 'HIGH' || m.confidence === 'MEDIUM');

  // Determine if we should fail based on missing vars
  if (missingCount > 0 && failOnMissing) {
    if (hasHighOrMediumConfidence) {
      // Fail if there are HIGH or MEDIUM confidence missing vars
      return { status: 'fail', exitCode: 1 };
    } else {
      // Only LOW confidence vars — warn but don't fail (too noisy to be a hard gate)
      return { status: 'warn', exitCode: 0 };
    }
  }

  // Default behavior: comment-only, non-blocking (even with missing vars)
  if (missingCount > 0 && !failOnMissing) {
    return { status: 'warn', exitCode: 0 };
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
  determineConfidence,
};
