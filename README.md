# Qensus website

A static, multilingual site. The generator is one file, `build.mjs`, with no npm dependencies. You need Node 18 or newer.

    node build.mjs             # writes dist/, which is the whole website
    node build.mjs --serve     # builds, then serves http://localhost:8080
    npm run dev                # the same, including draft courses

There is no file watcher: stop and rerun after a change.

## Add a training

1. Copy `content/courses/_example-course.json` to `content/courses/<name>.json`. The file name becomes the address: `/training/<name>/`.
2. Fill in `en` and `nl`. Only `topic`, and the English `title` and `summary`, are required. Fields you leave out do not appear on the page.
3. Remove `"draft": true` and build. Drafts stay out of `dist/`; `npm run dev` and the preview do show them.

Set `"trending": true` to give a course the Trending label.

The AI section on the homepage links to `ai-security`, `agentic-soc` and `ai-observability`. If you turn one of them back into a draft, its link disappears from the homepage.

The catalog, the topic filter, the course pages and the sitemap update themselves. `order` sets the position (low first). The homepage shows the first six courses.

## Add a news article

1. Add `content/news/<name>.md`. Copy the fields between the `---` lines from an existing article. `title` and `date` are required.
2. Put images in `content/news/images/` and use `![description](file.webp)` in the text. `image` in the fields is the featured image.
3. For a translation, add `<name>.nl.md` with the translated title and text. Without one, the Dutch page shows the English text and search engines are pointed to the English page.

`address` keeps the address an article had on WordPress, so existing links keep working. Without it the address is `/news/<name>/`.
The text supports headings, lists, quotes, code blocks, links, bold and italic. HTML is shown as plain text.

Images can be WebP, PNG or JPEG.

## Add a page

Add `content/pages/<name>.md` with a `title` (and optionally a `description`) between the `---` lines. It appears at `/<name>/`. Translations work as for articles: `<name>.nl.md`.

`privacy.md` is the privacy statement. The footer links to it automatically.

## Change the partners

Partners are under `partners.items` in `content/<language>.json`, with a `name` and a `text`. `size` is `large`, `medium` or `small` and shows how close the partnership is. For a link, add `link` (the text) and `page` (a page of this site) or `anchor` (a part of the homepage). Colors follow the order; from the twelfth partner on they repeat.

The partners also form an interactive cube, built by `src/main.js`. `face` puts a partner on one of its six faces: `elastic`, `microsoft`, `eduvision`, `open`, `tech` or `qensus`. The faces, their order (front, right, back, left, top, bottom) and the cube's texts are under `partners.cube`. Visitors who prefer less motion, and browsers without 3D, see the partner blocks instead.

## Add a language

1. Copy `content/en.json` to, for example, `content/de.json` and translate it.
2. Add `"de"` to `languages` in `site.config.json`.
3. Add a `"de"` block to each course.

Missing texts use the default language, and the build lists them. The default language is at `/`, the others at `/nl/`, `/de/` and so on.

## Before going live

- **Contact form**: set `contactFormEndpoint` to a URL that accepts a JSON POST with `name`, `email` and `message`. While it is empty, the form opens the visitor's email app. If you set it, update the privacy statement too: it says that the website does not store or send messages.
- **Privacy statement**: `content/pages/privacy.md` and `privacy.nl.md` are a draft. Have them checked before going live. `privacyUrl` overrides them with another address.
- **Images**: the article images are captures of up to 1211 pixels wide. For the originals, copy them from the WordPress uploads folder over the files in `content/news/images/`.
- **Other files**: files in `public/` are copied to the site root. The terms are in `public/docs/`.

## Old addresses

`redirects` in `site.config.json` sends old WordPress addresses to their new place with a permanent redirect. `"/tag/*"` covers everything below `/tag/`; any other address must match exactly. The test checks that each target exists. Do not put files under `wp-content/`: the deploy script would take that folder for WordPress and stop.

## Photos

Photos are in `content/photos/`. To change one, replace the file and keep its name. Their descriptions are under `about.alt` in `content/<language>.json`. Remove location data from photos before you add them: this repository is public.

## Attack the agent

The simulation is in `src/main.js`, its texts are under `attack` in `content/<language>.json`. It follows fixed rules, uses no AI model and sends nothing.

## Test

    npm test

This builds the site and checks every page: links and images resolve, translations are complete, drafts stay out, and there are no inline scripts, hidden blocks or insecure links.

## CI and deployment

`.github/workflows/ci-cd.yml` does two things:

- **test** runs on every pull request and every push to `main`.
- **deploy** uploads the tested build to Vimexx over FTPS. It runs only from `main`, and only when you start it by hand (Actions > CI/CD > Run workflow). To deploy after every push to `main`, set the variable `AUTO_DEPLOY` to `true`.

### Set up once

1. In DirectAdmin, make a separate FTP account that can reach only the folder of this website. Do not use your main login.
2. In GitHub, open Settings > Environments and create `qensus.com`. Under deployment branches allow only `main`, and add yourself as required reviewer.
3. In that environment, add four **secrets**:
   - `VIMEXX_USERNAME` and `VIMEXX_PASSWORD`: the login of that FTP account.
   - `VIMEXX_HOST`: the server name from the email with your DirectAdmin details, without `https://` and `:2222`. It starts with `web0`. Use this name and not `ftp.qensus.com`, because it must match the TLS certificate of the server.
   - `VIMEXX_TARGET_DIR`: the folder as the FTP account sees it, for example `/domains/test.qensus.com/public_html`.

Or with the GitHub CLI, which asks for each secret without showing it:

    gh secret set VIMEXX_USERNAME --env qensus.com
    gh secret set VIMEXX_PASSWORD --env qensus.com
    gh secret set VIMEXX_HOST --env qensus.com
    gh secret set VIMEXX_TARGET_DIR --env qensus.com

The host and folder are secrets too, so they do not appear in logs. GitHub hides every secret value in logs, so do not use a folder of just `/`: every slash in the log would be hidden. Use the full path instead.

`AUTO_DEPLOY` is a repository variable (Settings > Secrets and variables > Actions > Variables), not one of the environment.

### How the login is protected

- Only the upload step of the deploy job receives the four secrets. The test job and pull requests never do.
- `scripts/deploy.sh` passes the password through the environment and the username through a temporary file that only the runner can read. Neither is on a command line.
- The script never prints the output of the FTP program, only its own messages. GitHub masks secrets in logs as well.
- The connection must be encrypted and the certificate valid, otherwise the script stops before logging in.

### What the script refuses to do

It stops without changing anything when the target folder contains WordPress, or contains files it does not recognise. After the first deployment it puts a file `.qensus-site` in the folder. From then on it also removes files that are no longer part of the site. `.well-known` and `cgi-bin` are never touched.

### Going live

1. Deploy to a test subdomain first and check it.
2. Make a backup of WordPress (files and database) and store it outside the web folder.
3. Empty `public_html` of the live domain, set `VIMEXX_TARGET_DIR` to it, and run the workflow.

`dist/.htaccess` sets the 404 page, HTTPS, caching and the security headers. The Content-Security-Policy allows only files from the site itself.

## Fonts

Martian Mono and Hanken Grotesk, both under the SIL Open Font License, hosted with the site.
