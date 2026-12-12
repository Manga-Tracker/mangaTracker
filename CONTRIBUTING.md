# Contributing to Manga Tracker

Thanks for wanting to help. Manga Tracker is built by one person, so small, clear changes are the easiest to say yes to.

## Before you start

- **Pick an open issue**, or open one first to ask. A change nobody asked for may not be merged.
- **Comment on the issue** to say you're working on it, and check that nobody else is.
- **Ask if anything is unclear.** A question costs less than a rewrite.

## Set up

Follow [Getting started](README.md#getting-started). No store keys are needed: series, volumes and covers come from free sources.

## Make the change

- Keep it to the one issue. Leave unrelated code, formatting and dependencies alone.
- Put a rule in one place and reuse what's there. The volume to buy next, for example, is decided by `buyNextOf` in `client/src/lib/ownedVolumes.ts`.
- Add a test when you change a rule. Tests live in `server/src/tests`, including those for the client's own logic.
- Never commit keys, passwords or a `.env` file.

## Check it

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

Then open the page you changed and look at it, at laptop and phone width.

## Open the pull request

- Say what was wrong, what you changed and how you checked it.
- Link the issue (`Fixes #15`).
- For anything visible, add a before and an after screenshot.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), such as `fix(shelf): keep the gap first`.
- **AI tools are fine.** Say that you used them, and understand, run and test the code yourself before you send it.

A pull request may be changed, or closed with a reason. If two people fix the same issue, the one that fits best is merged.

## Your contribution

By sending a contribution, you confirm that:

- you wrote it, or have the right to send it;
- you keep the copyright to your work, and give Manga Tracker permanent, worldwide, royalty-free permission to use, change, distribute and license it as part of Manga Tracker, including in its paid features and apps;
- contributions are unpaid, unless agreed in writing beforehand.

The code itself stays under the [license](LICENSE): it's public to read and improve, not to copy into another product.

## Security problems

Please don't open a public issue. Write to support@mangatracker.xyz with the steps to reproduce it.
