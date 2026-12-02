// Terms versions a candidate sign-up can record on accounts.terms_version.
// The sign-up page (src/sign-in.html) and verify.html carry the same string;
// a test fails if they drift. Add a new entry (never edit an old one) when the
// sign-up wording changes, so each account points at what it actually saw.
export const CURRENT_SIGNUP_TERMS_VERSION = "2026-12-02-coaching";
export const KNOWN_SIGNUP_TERMS_VERSIONS = ["2026-08-26-draft", CURRENT_SIGNUP_TERMS_VERSION];
