# Contributing to Flagproof

A useful contribution can be a single source sentence, a translation and the outcome you expect. Include only text you have permission to share. To report a false positive, explain which alias or local convention makes the translation valid.

## Local checks

Use Node.js 20 or later. There is no dependency install step.

1. Edit `flagproof.mjs` for detection and parsing or `viewer.html.in` for the offline interface.
2. Add a minimal regression case to `test.mjs`. For a new rule include a change that should trigger it and a valid translation that should pass.
3. Run `node build.mjs`, then `npm run check`. Commit the regenerated `flagproof.html` with any related source changes.
4. Open the standalone file in a browser. Check the built-in example, both interface languages, a matching text pair, a changed pair, filters and JSON download.
5. Keep the audit snapshot separate from new runs. If changing the detector changes counts, explain the difference and how to reproduce it.

## Useful first tasks

- Add a documented example of a correct alias that would currently produce a false positive.
- Test punctuation next to long options in another writing system.
- Check keyboard navigation and screen-reader labels in the offline viewer.
- Propose an opt-in policy for reviewed aliases with tests showing that an unrelated typo still gets flagged.

Use small, focused pull requests. Do not attach full third-party catalogs or exported reports containing private text. Contributions are covered by this project's MIT license.
