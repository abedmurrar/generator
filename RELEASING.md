# Releasing

The generator is published as `@abedmurrar/express-generator`. Its command is still `express`:

```sh
npx @abedmurrar/express-generator myapp
npm install -g @abedmurrar/express-generator   # then: express myapp
```

The flow and its two scripts (`scripts/release.js`, `scripts/changelog.js`) are abedmurrar/express's, with `HISTORY.md` in place of `History.md`.

## One-time setup (before the first publish)

npm lets you add a trusted publisher only to a package that exists, so the first version is published by hand, as `@abedmurrar/express`'s was:

1. Make the first release commit and tag as in "Each release" below (`npm run release -- 5.0.0`), and push them. The release workflow fails at the publish step, because no trusted publisher exists yet; that's expected.
2. From that tag, signed in to npm as `abedmurrar` (`npm login`):

   ```sh
   git checkout v5.0.0
   npm install --ignore-scripts && npm run build
   npm publish --access public
   git checkout master
   ```

3. On npmjs.com, open the settings of `@abedmurrar/express-generator` and add a trusted publisher: GitHub Actions, user `abedmurrar`, repository `generator`, workflow `release.yml`, no environment. The fields are case-sensitive. A new trusted publisher must be used by a release within 2 days, or it expires and has to be created again.

From then on, the release workflow publishes with a short-lived token npm issues for that run, with provenance, and no npm token is stored in GitHub.

## Each release

1. Make sure the `Unreleased (fork)` section of `HISTORY.md` describes the changes. The script refuses to release an empty one.
2. From an up-to-date `master` with a clean working tree:

   ```sh
   npm run release -- patch --dry-run   # shows the version and notes, changes nothing
   npm run release -- patch             # or minor, major, prerelease, or an exact version
   ```

   This bumps the version, turns `Unreleased (fork)` into `<version> / <date>`, commits `Release v<version>` and tags `v<version>`. Nothing is pushed.
3. Push the commit and the tag:

   ```sh
   git push origin master v<version>
   ```

   Push the tag by name. GitHub starts no workflow for tags when more than three arrive in one push, and `--follow-tags` also pushes any of upstream's annotated tags the remote lacks. Pushing v5.0.0 with `--follow-tags` made no tag event in the repository's event list, and no release run.

4. `.github/workflows/release.yml` runs CI on the tag (every test job, the Docker images job, lint and types), checks that the tag matches `package.json`, builds `bin/express-cli.js`, checks the package holds it and the templates, publishes with provenance (to the `next` dist-tag for prereleases, `latest` otherwise), and creates the GitHub release, whose text links to that version's section of HISTORY.md at the tag.

To undo before pushing: `git tag -d v<version> && git reset --hard HEAD~1`.
