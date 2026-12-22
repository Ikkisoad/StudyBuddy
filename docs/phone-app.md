# StudyBuddy on a phone: the choices

A short study for N26, 21 December 2026. **You chose A, and it is built.** It is not online: the host
is yours to choose, and no account was made.

## Putting it online

1. Choose the address with care. The phone's library belongs to it, so moving later means a new,
   empty library (a backup carries the notes).
2. Run `npm run build`. The `dist/` folder is the whole app.
3. Put the contents of `dist/` on the host. For an update, do steps 2 and 3 again; the phone offers
   it by itself.

- **A host that takes an uploaded folder** (Cloudflare Pages and Netlify do) works with a private
  repository.
- **GitHub Pages** needs a public repository, or a paid plan. Every project page of one GitHub
  account also shares one address as far as browsers care, so another page you publish there could
  read StudyBuddy's library and its Renshuu key. Prefer it only if StudyBuddy is alone there.

On an iPhone, add it to the Home screen before adding books: that app's library is separate from
Safari's.

## What is true whichever way

- **The phone has its own library.** Books and notes live in the browser or app that made them.
  A backup carries notes, tabs, homework and study time to the phone, but you add the book files
  there again. Keeping two devices in step by itself would need a server, or a cloud account of
  yours: a separate, bigger item.
- **The PC keeps working as it does now,** at `http://localhost:5173`, with the library it has.
- **Opening the PC's copy from the phone over your Wi-Fi isn't enough.** Browsers give plain `http`
  addresses no offline use and no encryption, so the Renshuu key could not be kept.
- **The screens fit already** (N11). What is left is mostly comfort: Geovanna covers part of a small
  page, and the pen settings scroll sideways.

## The choices

| | A. Web app you install | B. Android app file (APK) | C. Google Play |
|---|---|---|---|
| How you get it | Open a web address, then "Add to Home screen" | Copy a file to the phone and install it | From the store |
| Phones | Android and iPhone | Android only | Android only |
| Works offline | Yes, after the first visit | Yes | Yes |
| New packages | None | Capacitor (MIT), plus Android's build tools (several GB) | The same as B |
| Accounts | Somewhere to host it | Perhaps a free limited one from Google, see below | Google Play developer, about US$25 once |
| Others can see it | Anyone with the address can open the app, never your library | No | Yes |
| Size of the work | M | M, and L with signing and updates | L |

**A. Web app.** The app is about 6 MB of files with no server behind them, so any host for plain
files will do. GitHub Pages is free for a public repository; for a private one it needs a paid plan.
On an iPhone, Safari can delete a site's data after 7 days of not using it. An app added to the Home
screen is counted apart from that, but Apple promises nothing, so backups matter there.

**B. APK.** Since 30 September 2026, Android phones in Brazil only install apps from registered
developers in the normal way. Google has a "limited distribution" account for hobbyists, with no
identity check. Without one, installing takes a cable (ADB) or Android's longer "advanced" steps.

**C. Google Play.** New personal accounts must first run a test with at least 12 people for 14 days
in a row. That is a lot for an app you use yourself.

## Recommendation

**A.** It works on both kinds of phone, adds no package, and is the least work. B can still be built
later from the same code, if you want it.

What was planned for A, and is now built: an icon and an app name, a small script that keeps the app's own files for
offline use, the "Add to Home screen" hint, and a phone-sized place for Geovanna. You would choose
the host and publish it.

## What you need to decide

1. Where it is hosted.
2. Android or iPhone? Both are supported; it says which one to try first.

## Not checked

Nothing was tried on a real phone. Whether Renshuu answers a page at another address is unknown. The
US$25 fee comes from articles, not from Google's own page.

## Sources

- [Google Play: testing rules for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465)
- [Android developer verification](https://developer.android.com/developer-verification/guides), and
  [its start in Brazil](https://androidauthority.com/android-sideloading-developer-verification-first-wave-rollout-3717921)
- [WebKit's storage policy](https://webkit.org/?p=14403), and
  [how long browsers keep data](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
- [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
