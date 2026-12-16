#!/usr/bin/env bash
# Puts the files in bin/ on the GitHub release for the CLI's version.
#
# With no release for the version yet, it creates a *draft*, with that
# version's section of CHANGELOG.md as the notes. Publishing the draft
# creates the tag at the commit this workflow ran on, and that tag starts
# this workflow again: the release then has its files, so they are left as
# they are. A release that exists without files, for example one written on
# the web page, gets them added.
set -euo pipefail

version=$(node -p "require('./packages/cli/package.json').version")
tag="v$version"

(cd bin && sha256sum anvil-* > SHA256SUMS && cat SHA256SUMS)

if gh release view "$tag" > /dev/null 2>&1; then
  files=$(gh release view "$tag" --json assets --jq '.assets | length')
  if [ "$files" -gt 0 ]; then
    echo "Release $tag already has $files files; leaving them as they are."
    exit 0
  fi
  echo "Release $tag has no files yet; adding them."
  gh release upload "$tag" bin/*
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
