# Releasing OpenChessCoach

Use **Actions → Release → Run workflow** on the default branch when you intend to publish.
A pull request runs the same package checks without publishing.

1. Choose a new version with `npm version 0.6.0-rc.1 -w packages/backend`, substituting the
   intended version. Commit both the manifest and lockfile. A version with a dash goes to
   npm `next` and a GitHub prerelease. A stable version updates both `latest` links.
2. Test the release candidate before publishing a stable version. The workflow checks
   Node.js 22.19.0 and 24, runs the npm tarball on Windows, macOS and Linux, and builds
   six standalone archives. The native installer checks run on Windows x64, macOS arm64
   and Linux x64. They open the desktop without system Node, save the sample Review,
   refuse removal while running, update, remove, reinstall and reopen the Review.
3. Check the public download step. It compares the bytes from npm and GitHub with the
   checked artifacts, including the scripts, archives and checksum list. Stable releases
   must also pass via GitHub's `latest/download`. If this fails, hold the announcement.
   Some files may already be public. Inspect the release before retrying. An npm version
   cannot be overwritten.
4. Try the signed-out links on a clean device. Check an upgrade with an old browser tab
   open. Run the other architectures on matching hardware before advertising them.
   Provider discovery uses test credentials in CI. Check a real reply on any provider
   you plan to recommend and disclose costs or limits.
5. Update the README and welcome page only after the corresponding release works.
   For prereleases, use the exact npm version and the installer from the tagged
   release, with `--version <tag>` on macOS/Linux or `-Version <tag>` on Windows.
6. The welcome page is the static `site/` directory. Confirm its actual host matches
   the canonical URL, Open Graph and X image URLs in `site/index.html` before sharing.
   Open the public link signed out on a phone. Solve both positions, check the image
   and follow the desktop instructions from that page on a clean device.

The workflow uses npm trusted publishing for `inprealpha/OpenChessCoach` and
`release.yml`. Pushing a matching `v<version>` tag also publishes.
