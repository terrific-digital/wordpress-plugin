# Installing Terrific Digital on a new WordPress site

The plugin lives in a **public** GitHub repo
(`terrific-digital/wordpress-plugin`) and updates itself on each WordPress
site via the standard WP "Update available" flow — **no token, no
configuration required.**

## Install the plugin

Grab the latest ZIP from the [Releases page](https://github.com/terrific-digital/wordpress-plugin/releases)
(`terrific-digital.zip`) and upload it on the site:

**Plugins → Add New → Upload Plugin → Activate.**

That's it. From this point the site will show "Update available for Terrific
Digital" within ~12 hours of every new release (or instantly if you hit
**Dashboard → Updates → Check again** in WP admin). Turn on **Enable
auto-updates** on the Plugins row and the site upgrades itself overnight.

## Optional: a GitHub token (rate-limit only)

You do **not** need a token — the repo is public and the updater runs
anonymously. GitHub allows 60 unauthenticated API requests per hour per
outbound IP; the updater checks about twice a day, so this is essentially
never a factor. Only if you host many sites behind one shared IP and hit the
limit would you add:

```php
define( 'TERRIFIC_DIGITAL_GH_TOKEN', 'github_pat_…' );
```

above the `/* That's all, stop editing! */` line in `wp-config.php`, using
any fine-grained PAT with public-repo read access. It just raises the rate
limit; nothing else depends on it.

> **Migrating from the private-repo era:** older sites carry a
> `TERRIFIC_DIGITAL_GH_TOKEN` constant that was mandatory when the repo was
> private. It's now harmless but unnecessary — you can leave it or delete it.
> If the token was ever leaked, delete it; the plugin updates fine without it.

## Cutting a release (for maintainers)

**Merging a new version number to `main` releases it to every site.** There is
no later step to stop it, so merge a version bump only after an explicit release
approval. Every other change merges without a bump and ships with the next
approved version.

1. In one PR, set the same new `X.Y.Z` version, higher than the latest release,
   in the plugin header `Version:` and in `TD_VERSION` (both in
   `terrific-digital.php`), and in **Current version** in `PROJECT.md`.
2. Once the release is approved, merge the PR. Nobody pushes tags by hand.
3. The `release.yml` workflow builds `terrific-digital.zip` and creates the
   `vX.Y.Z` tag and the GitHub release. Every site sees the update within hours.

If the header and `TD_VERSION` differ, or the version was never released and is
lower than the latest release, the run fails and nothing is released. If the
version is already tagged or released, the run ends green and does nothing.
