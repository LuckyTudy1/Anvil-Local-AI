#!/usr/bin/env bash
# Puts the files in bin/ on the GitHub release for the CLI's version.
#
# With no release for the version yet, it creates a *draft*, with that
# version's section of CHANGELOG.md as the notes. Publishing the draft
# creates the tag at the commit this workflow ran on. When the release
# already exists, for example because someone published it from the web
# page and its new tag started this workflow, the files are added to it.
set -euo pipefail

version=$(node -p "require('./packages/cli/package.json').version")
tag="v$version"

(cd bin && sha256sum anvil-* > SHA256SUMS && cat SHA256SUMS)

if gh release view "$tag" > /dev/null 2>&1; then
  echo "Release $tag exists; adding the files to it."
  gh release upload "$tag" bin/* --clobber
  exit 0
fi

# This version's section of CHANGELOG.md, without its heading.
awk -v v="$version" '
  /^## / { if (found) exit; if (index($0, v)) { found = 1; next } }
  found' CHANGELOG.md > notes.md
test -s notes.md || { echo "CHANGELOG.md has no section for $version"; exit 1; }

# 0.x versions are marked as pre-releases.
pre=()
case "$version" in 0.*) pre=(--prerelease) ;; esac

gh release create "$tag" bin/* "${pre[@]}" --draft \
  --target "$GITHUB_SHA" --title "$tag" --notes-file notes.md
