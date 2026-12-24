# Release procedure — Tekton 2.00

> Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.

Package/tag version: **2.0.0 / v2.0.0**. Display version: **2.00**.

Windows x64 is the release target. This source candidate is not a verified Windows installer. Do not publish a release until the Windows workflow, packaged smoke checks and manual tests pass.

## 1. Prepare the existing repository

Keep the existing Git history and origin. Make a backup of local code and designs. Extract the source archive into a temporary directory, compare its contents against the current local Tekton source, and merge the candidate files into a release branch (do not overwrite uncommitted changes or copy a new .git directory).

From the existing repository on Windows PowerShell:

```powershell
git status
git remote -v
git switch -c release/2.0.0
```

Confirm the origin is the intended Tekton repository, not upstream DabbleCAD. Copy/merge the candidate files before the following checks.

## 2. Validate and package

Use Node.js 24.x with the checked-in lockfile. Do not blindly upgrade dependencies.

```powershell
npm ci
npm run build
node tools/test-source.mjs
npm run test:all
npm run package:win
npm run test:packaged
```

The preparation environment passed the renderer production build and 86 source-level checks (0 failures). Windows packaging and interactive desktop checks have not been run there.

Stop on failure and investigate. The source sweep excludes three tests requiring external local fixtures and one superseded historical check; the exclusions are explicitly listed in the harness. Review `npm audit` and third-party notices before publishing.

Check `release/2.0.0/` on a clean Windows PC: installer and portable ZIP. Run each offline, test uninstall without deleting designs, and confirm the About dialogue shows the new version.

## 3. Manual checks (existing and new features)

- Open a backup of an older design, save/reopen, change tabs, and test undo/redo.
- Create split parts with pins and sockets; transfer a pattern to a second part; identify and preview alignment.
- Scale a linked assembly and verify fit and position. Create a magnet recess.
- Split a complex model with a lasso; inspect each mating surface.
- Move a shape towards a second shape: clear, touching, overlapping. Repeat with a rotated/hollow shape.
- Import a PNG/JPEG, switch planes, enter a known calibration distance, lock/hide, save/reopen and undo. Send a shape to another open project containing reference images and undo/redo there.
- Use Iris Spools and confirm the full library and four slots. Send a coloured selection to Iris; import a supported multicolour Iris 3MF back into Tekton.
- Send to the configured slicer, check colours and filament assignments, and ensure the active printer/profile stays correct. Verify STL/3MF exports omit reference images.
- Test texture preview/repeat-size search, Custom menu layout persistence, and Craft box SVG export.

## 4. Review and push

Review the complete diff; retain original Apache-2.0 licence, notices and modification attribution. Remove personal models, logs and credentials from staged files.

```powershell
git add .
git diff --cached --check
git diff --cached --stat
git commit -m "Prepare Tekton 2.00 release"
git push -u origin release/2.0.0
```

Open a pull request into main. The Windows build workflow runs without publishing a release. Download the candidate artifact after the checks succeed, verify the SHA-256 checksums, and test the installer and portable build.

## 5. Publish

After approving the tested commit, merge the release branch. Create a **draft** GitHub release tagged `v2.0.0` at that exact commit. Use RELEASE_NOTES.md for the release description; attach the setup EXE, portable ZIP and SHA256SUMS.txt. Verify checksums and assets before making the release public.

Do not reuse DabbleCAD's package identity, signing identity, Android ID or updater. Android, macOS and Linux releases are not validated.

## Screenshot shortlist

Capture genuine screenshots from the tested build, with a consistent window size and theme:

1. Assembled model plus separated parts, with pins and sockets visible.
2. Reference image with two calibration points and a model being traced.
3. Contact detection showing a green touching state and/or red overlap.
4. Iris palette beneath Tekton's default palette, beside a coloured model.
5. A finished Craft layout or completed printable object as an overview.

Do not publish screenshots that show private projects or personal information.
