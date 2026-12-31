# Tiny Clock Machine: notes for agents

- **Always commit and push to `origin main` when a change is done, without
  asking** (decided 2026-12-28). A push deploys to GitHub Pages, so run the
  checks first: `node --test tests/clock.test.js tests/sync.test.js tests/crypto.test.js` and
  `tests/ui.html` in a browser (see "UI checks" in the README). Then confirm
  that the live `sw.js` carries the new commit SHA.
- This repository is public: no punch data, tokens or personal details in it.
