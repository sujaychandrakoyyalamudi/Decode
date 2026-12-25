# Decode

A free, private practice app for everyday influence: holding your ground, getting your point across, telling a fair request from pressure, and asking for what you want honestly.

It is a static website. It runs on GitHub Pages, installs to an iPhone Home Screen, and works offline. There is no account, no server, no tracking and no cost.

## What is in it

**28 days, about 15 minutes a day, in four weeks**

| Week | Name | What you practice |
| --- | --- | --- |
| 1 | Hold | Buying time, a clean no, keeping your answer when pushed, reopening a yes |
| 2 | Say | Point first, one reason and one proof, speaking early, credit for your work |
| 3 | See | Checking a request (not the person), deadlines, small steps, crowds, blame |
| 4 | Ask | Small asks, learning from customers, knowing your numbers, trading, a short pitch |

**A day** has a short lesson, drills where you answer out loud *before* you see a model answer, a recall card from earlier days, and one small mission with a real person. You pick an arena (tech, sales, student, office, founder, or home and relationships) and the drills are written for it. Everyday scenes and one scene a day from another arena are mixed in, in an order that changes from day to day, so an answer has to come from reading the scene. You can switch arena at any time.

**Tools for real conversations:** a line for eight tight spots, a five-question check for a request, a three-minute plan before a conversation, a short write-up after one, a work log, a breathing reset and a voice check.

**Tracking that tries to be honest**

- The numbers that count are things you did with real people. The key one is "Quick yes I regretted", which should fall.
- Check-ins on days 1, 2, 14 and 28 report pressure you caught and fair requests you wrongly flagged as two separate numbers, so suspicion cannot pass as skill. Small changes are labeled as noise.
- Before each mission you write down what "badly" would look like and how likely it is. Afterward you record whether it happened.
- There is no streak, no points and no badges.

## What it is not

- It does not teach how to deceive or pressure people. It teaches how to notice pressure, answer it calmly, and ask fairly.
- It is not therapy or legal advice. The Help page lists free US hotlines for situations this app is the wrong tool for.
- It does not claim that body language reveals lies or that NLP works. The Library has a myths page that says what the evidence shows.
- The self-checks are scored by you. They show what you noticed, not what a listener heard.

## Put it on your iPhone

1. Merge the pull request into `main`.
2. In the repository on GitHub: **Settings → Pages → Build and deployment**. Set **Source** to "Deploy from a branch", **Branch** to `main` and the folder to `/ (root)`. Save.
3. After a minute or two the site is live at `https://<your-github-username>.github.io/Decode/`.
4. Open that address in **Safari** on the iPhone. Tap **Share → Add to Home Screen**.
5. Open Decode **from the Home Screen icon** and do the setup there. The Home Screen app keeps its own storage, separate from Safari, so anything you entered in Safari first will not carry over.
6. For a daily reminder, open **Settings** in the app and tap **Add a daily reminder to my calendar**. A web app on iOS cannot schedule its own notifications without a server.

GitHub Pages is free for public repositories. The site address is public, but anyone who opens it sees an empty app. Your data never leaves your phone.

## Privacy

- Everything you enter is stored only on the device, in the browser's local storage.
- The app makes no network requests except to load its own files. A content security policy in `index.html` blocks everything else.
- Links to other sites, and to an AI app for optional role-play, open only when you tap them. Text you typed is never placed in a link.
- Nothing is synced or backed up for you. Safari clears a site's storage after about a week without a visit. The Home Screen app is treated more gently, but iOS can still clear its storage, and removing the icon may delete the data with it. Use **Settings → Save a backup file** every couple of weeks. The app reminds you.

## Run it on a computer

No dependencies and no build step are needed to run the app.

```
npm run serve       # http://127.0.0.1:4173/
npm test            # unit tests (Node 20 or newer)
npm run validate    # checks every content file against the writing rules
npm run build       # refreshes sw-assets.js, the offline file list
npm run e2e         # full run in a phone-sized browser (needs Playwright and Chromium)
```

Run `npm run build` after changing any file and commit the new `sw-assets.js`. Phones that already have the app pick up the change the next time they open it online and show an "Update ready" banner on the Today screen. The unit tests fail if the file is out of date.

## Layout

```
index.html              page shell, content security policy, iOS meta tags
css/app.css             the design system (dark and light)
js/app.js               router, tabs, update handling
js/engine.js            program logic and every number on the Progress screen
js/srs.js               spaced recall
js/player.js            the session player (check-in, recall, lesson, drills, mission)
js/views/               one file per screen
content/program.json    28 days: lessons, recall cards, missions
content/arenas/*.json   drills for six arenas and a shared everyday bank
content/assess.json     the check-ins
content/tactics.json    59 pressure tactics with a fair look-alike and a reply
content/lines.json      lines to say
content/extras.json     tight-spot cards, myths, free resources
sw.js, sw-assets.js     offline support
tools/                  content validator, test fixture, local server, browser test
tests/                  unit tests
```

## Changing the content

The content is plain JSON. `tools/validate-content.mjs` enforces the structure and the writing rules: US spelling, plain punctuation, word limits, a fixed mix of fair and pressure scenes per day, and a balanced order in the check-in forms. Run it before committing.

Claims about research carry a label in the app (strong, moderate, weak, contested, practitioner advice or myth) and a short citation. Treat them as pointers to read, not as settled fact.
