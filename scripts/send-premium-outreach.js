#!/usr/bin/env node
/**
 * RETIRED (growth plan G15, 2026-11-29).
 * The old script sold the $29 listing with links to dead pages (/claim/{slug}).
 * Store emails now go out from the daily job /api/cron/claim-emails
 * (src/lib/claimMail.js): free claim offer, 30 a day, stop list, bounce/complaint stop rule.
 */
console.error('This script is retired. Use /api/cron/claim-emails (see src/lib/claimMail.js).');
process.exit(1);
