// Built-in suppression list for platform-injected environment variables
// These are provided by hosting platforms/runtimes, not application config

const BUILT_IN_PLATFORM_VARS = [
  // Node.js runtime
  'NODE_ENV',
  'NODE_PATH',
  'npm_package_version',
  'npm_package_name',

  // Heroku
  'PORT',
  'DYNO',
  'DATABASE_URL',
  'REDIS_URL',
  'MONGODB_URI',

  // Google Cloud
  'K_SERVICE',
  'K_REVISION',
  'K_CONFIGURATION',
  'GOOGLE_CLOUD_PROJECT',
  'GCLOUD_PROJECT',
  'GCP_PROJECT',

  // Vercel
  'VERCEL',
  'VERCEL_URL',
  'VERCEL_ENV',
  'VERCEL_GIT_PROVIDER',
  'VERCEL_GIT_REPO_SLUG',
  'VERCEL_GIT_REPO_OWNER',
  'VERCEL_GIT_REPO_ID',
  'VERCEL_GIT_COMMIT_REF',
  'VERCEL_GIT_COMMIT_SHA',
  'VERCEL_GIT_COMMIT_MESSAGE',
  'VERCEL_GIT_COMMIT_AUTHOR_LOGIN',
  'VERCEL_GIT_COMMIT_AUTHOR_NAME',

  // AWS
  'AWS_REGION',
  'AWS_DEFAULT_REGION',
  'AWS_EXECUTION_ENV',
  'AWS_LAMBDA_FUNCTION_NAME',
  'AWS_LAMBDA_FUNCTION_VERSION',

  // Railway
  'RAILWAY_ENVIRONMENT',
  'RAILWAY_SERVICE_NAME',
  'RAILWAY_GIT_COMMIT_SHA',

  // Render
  'RENDER',
  'RENDER_SERVICE_ID',
  'RENDER_SERVICE_NAME',
  'RENDER_GIT_COMMIT',

  // Common shell vars (to reduce noise in shell script scanning)
  'PATH',
  'HOME',
  'USER',
  'SHELL',
  'TERM',
  'PWD',
  'OLDPWD',
  'LANG',
  'LC_ALL',
  'PS1',
  'PS2',
  'IFS',
  'BASH',
  'BASH_VERSION',
  'HOSTNAME',
  'TMPDIR',
  'TMP',
  'TEMP',
  // Additional bash/POSIX special variables
  'EUID',
  'UID',
  'PPID',
  'BASHPID',
  'GROUPS',
  'SHLVL',
  'FUNCNAME',
  'LINENO',
  'RANDOM',
  'SECONDS',
  'PIPESTATUS',
  'DIRSTACK',
  'HISTFILE',
  'HISTSIZE',
  'HISTFILESIZE',
  'REPLY',
  'OPTIND',
  'OPTARG',
  'LOGNAME',
  'MAIL',
  'MAILPATH',
  'MANPATH',
  'EDITOR',
  'VISUAL',
  'PAGER',
  'DISPLAY',
  'XAUTHORITY',
  'SSH_AUTH_SOCK',
  'SSH_AGENT_PID',
  'SUDO_USER',
  'SUDO_UID',
  'SUDO_GID',
  'DBUS_SESSION_BUS_ADDRESS',
  'XDG_RUNTIME_DIR',
  'XDG_SESSION_ID',
  'XDG_DATA_DIRS',
  'XDG_CONFIG_DIRS',
];

// Prefix patterns for client-side bundler vars
// These are suppressed only if NO such vars exist in .env.example
const BUNDLER_PREFIX_PATTERNS = [
  'VITE_',
  'REACT_APP_',
  'NEXT_PUBLIC_',
  'VUE_APP_',
  'NUXT_PUBLIC_',
];

function isPlatformVar(varName, userPlatformVars = []) {
  const allPlatformVars = [...BUILT_IN_PLATFORM_VARS, ...userPlatformVars];
  return allPlatformVars.includes(varName);
}

function isBundlerVar(varName) {
  return BUNDLER_PREFIX_PATTERNS.some(prefix => varName.startsWith(prefix));
}

module.exports = {
  BUILT_IN_PLATFORM_VARS,
  BUNDLER_PREFIX_PATTERNS,
  isPlatformVar,
  isBundlerVar,
};
