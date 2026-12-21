/**
 * ContextPack — AI Code Context & Token Bundler
 * Central product / licensing / network configuration.
 */

export const EXTENSION_ID = "ohtoson.contextpack";
export const PRODUCT_NAME = "ContextPack";
export const PRODUCT_VERSION = "1.0.3";
export const AUTHOR = "Ohtoson";
export const AUTHOR_URL = "https://github.com/gaiceson";

/** Free tier: bundle at most this many files per copy. */
export const FREE_MAX_FILES = 15;

/** Default per-file size limit (KB) — files bigger than this are skipped. */
export const DEFAULT_MAX_FILE_SIZE_KB = 256;

/** Gumroad product (Pro, $19 one-time lifetime license). */
export const GUMROAD_PRODUCT_PERMALINK = "contextpack-pro";
export const GUMROAD_PRODUCT_URL = `https://gaiceson.gumroad.com/l/${GUMROAD_PRODUCT_PERMALINK}`;
/**
 * Filled in after creating the Gumroad product.
 * Kept in one place so license verification, tests and docs use the same value.
 */
export const GUMROAD_PRODUCT_ID = "xmHGcTbch9NrY0tLiu_tFw==";
export const GUMROAD_VERIFY_URL = "https://api.gumroad.com/v2/licenses/verify";
export const PRO_PRICE_LABEL = "$19 one-time lifetime license";

/** 7-day offline grace cache for a previously verified Pro license. */
export const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
/** Re-check a stored license with Gumroad at most once every 24 hours. */
export const REVERIFY_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** License HTTP request timeout. */
export const LICENSE_REQUEST_TIMEOUT_MS = 15000;

/** Storage keys (VS Code SecretStorage / globalState). */
export const SECRET_LICENSE_KEY = "contextpack.licenseKey";
export const STATE_LICENSE = "contextpack.licenseState";
export const STATE_PRESETS = "contextpack.presets";
export const STATE_LAST_BUNDLE = "contextpack.lastBundle";

/** Directories that are always skipped while collecting folders. */
export const ALWAYS_IGNORED_DIRS = [".git", "node_modules"];

/** Standard .gitignore fallback lines that are always applied. */
export const ALWAYS_IGNORED_PATTERNS = [".git/", "node_modules/", ".DS_Store", ".gitignore"];
