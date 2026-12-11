// Re-export the vendored Rapier build. Imported via a relative path so the
// exact same module resolves both in the browser (served from vendor/) and
// in the Node headless verification tests.
export * from "../../vendor/rapier/rapier.esm.js";
