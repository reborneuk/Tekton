# Release procedure

> Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.

Windows x64 is the initial release target. Publish nothing before a fresh local or CI build passes, the original licence and notices are checked against upstream, and the maintainer has approved public distribution.

## Clean installation and build

Install Node.js 24.x, Git, and optionally GitHub CLI. Open PowerShell in the clean source folder. The inherited Sharp/libvips lockfile mismatch has been repaired. A clean npm install and renderer production build completed in the preparation environment. Use the checked-in lockfile; do not blindly upgrade dependencies.

```powershell
npm ci
node tests/craft-outline.mjs
node tools/test-craft-integration.mjs
node tools/test-attached-nets.cjs
node tools/test-tekton-slicer.cjs
npm run test:all
npm run package:win
npm run test:packaged
```

If a command returns a non-zero exit code, stop before release. Verify setup and portable ZIP from `release/1.79.0/` on a clean Windows PC. Confirm offline launch, save and reopen, STL/3MF export, slicer launch, Craft export, and the About dialog. Test uninstall without deleting designs. Review dependency advisories (`npm audit`) and third-party notices.

## Outstanding release checks

The repository candidate is not yet a verified Windows distribution. The automated source-level sweep completed 59 of 70 checks successfully; 11 older checks need investigation (including obsolete harnesses and unavailable local fixtures). Review the remaining npm audit findings and confirm the notices for modified source files against upstream before going public. The Windows desktop and packaged application suites remain unverified.

## Create a private GitHub repository first

After inspecting the entire source tree, confirming permissions and selecting a repository owner, initialise Git in the extracted source folder:

```powershell
git init -b main
git add .
git diff --cached --check
git diff --cached --stat
git commit -m "Prepare Tekton 1.79 for its first release"
gh auth login
gh repo create Tekton --private --source=. --remote=origin --push --description "Offline 3D modelling and papercraft design"
```

Do not use the upstream repository as the publication remote. Review private GitHub Actions results; the workflow creates downloadable candidate files and checksums but does not publish a release.

## Prepare the first release

After checks and maintainer approval, download the workflow artifact and extract it. Verify SHA-256 and test both distributions. Create a draft release tagged `v1.79.0` with the setup EXE, portable ZIP and SHA256SUMS.txt. Publish the release and make the repository public only after the final review. Add genuine Tekton screenshots to the README before announcing the project.

Do not reuse DabbleCAD's Winget package, signing identity, Android application ID or updater. Android, Mac and Linux packaging are outside the verified initial release scope. Keep signing credentials out of Git.
