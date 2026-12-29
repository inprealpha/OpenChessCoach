# Releasing OpenChessCoach

Use **Actions → Release → Run workflow** on the default branch when you intend to publish.
A pull request runs the same package checks without publishing, on an Intel Mac only. Every push to
`main` that touches the package runs them on Apple silicon too, and so does a run by hand on a branch.

1. Choose a new version with `npm version 0.6.0-rc.1 -w packages/backend`, substituting the
   intended version. Commit both the manifest and lockfile. A version with a dash goes to
   npm `next` and a GitHub prerelease. A stable version updates both `latest` links.
   With the first stable version that has the standalone archives, also show the README's
   hidden **Install** section and take out its line that says there is no installer yet.
   `INSTALL.md` and the one-line install use the `latest` links, so they work from then on.
2. Test the release candidate before publishing a stable version. The workflow checks
   Node.js 22.19.0 and 24, runs the npm tarball on Windows, macOS and Linux, and builds
   six standalone archives. The npm check also fills a data folder with the version npm
   offers today, updates it to the candidate and checks that nothing is lost. The native
   installer checks run on Windows x64, macOS arm64 and x64, and Linux x64. They install with the
   lines in `INSTALL.md` from a local copy of the release, open the desktop without system
   Node or a terminal, open it again from its icon, save the sample Review, stop it to
   update, remove, reinstall and reopen the Review.
3. Check the public download step. It compares the bytes from npm and GitHub with the
   checked artifacts, including the scripts, archives and checksum list. Stable releases
   must also pass via GitHub's `latest/download`. If this fails, hold the announcement.
   Some files may already be public. Inspect the release before retrying. An npm version
   cannot be overwritten.
4. Try the signed-out links on a clean device. Check an update with an old browser tab
   open. Run the other architectures on matching hardware before advertising them.
   Provider discovery uses test credentials in CI. Check a real reply on any provider
   you plan to recommend and disclose costs or limits.
5. Advertise release downloads only after the corresponding release works.
   For prereleases, use the exact npm version and the installer from the tagged
   release, with `--version <tag>` on macOS/Linux or `-Version <tag>` on Windows.
6. The README and welcome page link to the ZIP of `main`. Before announcing a source
   preview, link both to the tested commit's ZIP and check it downloads signed out. Keep
   standalone links off the page until the corresponding public release passes step 3.
7. Publish only the contents of `site/` at the root of the `gh-pages` branch.
   In Settings → Pages, select that branch and `/(root)`. A push to a QA branch
   does not deploy the site. Check [the puzzle](https://inprealpha.github.io/OpenChessCoach/)
   and [the preview image](https://inprealpha.github.io/OpenChessCoach/og.png)
   both return HTTP 200 signed out. Solve both positions on a phone and follow
   the desktop instructions from that page on a clean device.

The workflow uses npm trusted publishing for `inprealpha/OpenChessCoach` and
`release.yml`. Pushing a matching `v<version>` tag also publishes.
