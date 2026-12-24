# Roadmap

What is planned for StudyBuddy, roughly in order. This file is updated as items land.

## Done

- The first version: PDF library, reader, ink, highlighter, text notes, eraser, bookmarks, backup.
- Tool colours that are remembered, and image sources.
- Homework tracking, and Geovanna, the study companion with a timer.
- Manga image folders, the Renshuu dictionary, remembered zoom, and a Geovanna you can move and
  resize (21 December 2026).

## Now

What's waiting on you, then the work queue, ranked in tiers A to E.

The order was proposed on 21 December 2026 from reading the code and trying the app. You answered
the questions and said to continue the same day, so it is worked as it stands until you move
something.

Size: **S** is up to a day, **M** a few days, **L** a week or more.

### Waiting on you
The questions for you are in [QUESTIONS.md](QUESTIONS.md). Answer there.

### Work queue (proposed 21 December 2026)
Work goes **top to bottom, one task at a time**. An item that builds on another waits for it.
Fixes and improvements come first; new features come last.

**Claiming.** Before starting an item, add `(being built: <name>)` to its line under **Open
items**, commit and push. Skip items already marked.

**The version** (`package.json`'s `version`) goes up with every landing on main: a new feature
raises the middle number and sets the last to 0 (1.0.3 → 1.1.0); a fix or a small change raises
the last (1.1.0 → 1.1.1). Docs-only and test-only changes don't bump.

**Effort follows size.** Small changes: make the change, run the tests that cover it, update the
item here, commit and report. Bigger ones (L, or across many systems) are reviewed before they're
reported. Anything that touches stored data ships with a test, whatever its size.

#### Open items
The queue at a glance, in its order.

**Tier A**
- N29 (M) - the dictionary finds conjugated words and several at once

**Tier B**
- N30 (S) - a button that clears done homework
- N31 (S) - picking homework from the list stops the timer
- N32 (S) - how long until Geovanna calls you back (after N31)

**Tier C**
- N33 (M) - how long each homework page took (after N30, N31)

**Tier D**
- N34 (M) - Google Translate in the reader (after N29)

**Tier E**

#### Added, by date

**Added 21 December 2026:** the first 18 items, N1–N18, from a read of all the code and a trial in
a separate copy with made-up books. Data loss and broken controls are in A, with the tests first
because the fixes after them need tests. Each item says whether the problem was **seen** in the
trial or only **read** in the code. New features aren't listed: they are questions in
QUESTIONS.md.

**Added 21 December 2026, from your answers and the dashboard:** N19–N26. The key (N19), resetting
progress (N20) and the credits (N21) are small and went to B; the dictionary in PDFs (N22), your
request for tabs (N23), CBZ (N24) and kept study time (N25) are new features, in D. You use
StudyBuddy only on the computer, so N11 moved to E, next to the phone app (N26). The fonts stay as
they are, and a book still counts as Done at its last page.

**Added 22 December 2026:** N27, from Claude's choice on N7's question, for you to review, and N28,
from a review of all the code by a second reader.

**Added 23 December 2026, from the dashboard:** six requests, as N29–N34. The dictionary search that
finds nothing is a bug, so it is first, in A (N29). Clearing done homework (N30), stopping the timer
(N31) and Geovanna's time (N32) are small and went to B. The time a homework takes (N33) reaches the
timer, storage and the backup, so it is in C. Translation (N34) is a new feature, in D.

#### A. Top priority: performance, bugs and broken controls
- N1. First automated tests. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n1)).
- N2. A backup restores into a new browser or a re-added book. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n2)).
- N3. A damaged backup changes nothing. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n3)).
- N4. The library never seems to vanish because the port was taken. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n4)).
- N5. The last stroke is kept when the page closes. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n5)).
- N6. Continuous scroll stops using gigabytes on long PDFs. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n6)).
- N7. A palm or second finger doesn't spoil a pen stroke. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n7)).
- N8. Books open from the keyboard. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n8)).
- N28. What a review of the code found. ✅ Built 23 December 2026 ([notes](docs/roadmap-built.md#n28)).
- <a id="n29"></a>N29. **The dictionary finds conjugated words and several at once (M).** Added 23 December
  2026, from the dashboard: "I tried searching for はきます、かぶります　and got no results, then I
  searched for かぶり and I got results but none of the mhad definitions available."
  - A conjugated form leads to its dictionary word: はきます to 履く and 穿く, かぶります and かぶり to 被る.
  - Several words, separated by commas or spaces, are each looked up.
  - A result shows its definition, or says why it has none.
  - **Done when:** each of those searches shows the dictionary words with their definitions.

#### B. Small improvements
- N9. Ask the browser to keep the library. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n9)).
- N10. Safe ground for database changes. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n10)).
- N12. Ctrl shortcuts don't switch tools. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n12)).
- N13. One bad image doesn't stop a whole folder. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n13)).
- N14. Exported PNGs wrap notes like the screen does. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n14)).
- N15. Contrast and screen reader names. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n15)).
- N16. Lighter start. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n16)).
- N17. README covers the whole app. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n17)).
- N19. The Renshuu key isn't kept as plain text. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n19)).
- N20. Reset a book's progress. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n20)).
- N21. Credits. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n21)).
- N27. Once a pen is used, a finger scrolls. ✅ Built 23 December 2026 ([notes](docs/roadmap-built.md#n27)).
- <a id="n30"></a>N30. **Clear done homework (S).** Added 23 December 2026, from the dashboard: "Add a button
  to clear all done homework from the homework list".
  - One button in **Homework** takes every ticked page off the list. Unfinished pages stay.
  - **Done when:** after pressing it, only unfinished pages are listed, also after a reload.
- <a id="n31"></a>N31. **Picking homework stops the timer (S).** Added 23 December 2026, from the dashboard:
  "When selecting from the homework list, the timer should automatically stop".
  - Opening a page from the homework list, or **Open next**, pauses a running timer.
  - **Done when:** the timer is paused after a page is opened from the list, and can be resumed.
- <a id="n32"></a>N32. **How long until Geovanna calls you back (S).** Added 23 December 2026, from the
  dashboard: "The time for Geo to ask for attention should be configurable".
  - Her settings take any number of minutes away, not only the six in the list, and say in plain
    words that this is when she calls you back.
  - **Done when:** a time of your own is kept after a reload and used by the timer.

#### C. Bigger improvements
- N18. Big PDFs open with less memory. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n18)).
- <a id="n33"></a>N33. **How long each homework page took (M).** Added 23 December 2026, from the dashboard:
  "Would be interesting to see how much time I took to complete a homework".
  - The time the timer counts while a homework page is open is added to that page until it is ticked
    done. **Homework** shows it beside each page, and each book's total.
  - It is kept in the library and in backups.
  - **Done when:** a page worked on with the timer shows its time in the list after a reload and
    after a restore.

#### D. New features (last)
- N22. Look up words selected in a PDF. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n22)).
- N23. Library tabs with your own names. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n23)).
- N24. CBZ manga files. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n24)).
- N25. Study time is kept. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n25)).
- <a id="n34"></a>N34. **Google Translate in the reader (M).** Added 23 December 2026, from the dashboard: "Also
  add google translate built in if possible".
  - Only what needs no account, key or payment. Selected or typed text is translated in the
    dictionary panel where the browser can do it on the computer; a button opens the same text in
    Google Translate.
  - Nothing is sent anywhere until you press for it.
  - **Done when:** a Japanese sentence can be translated from the reader.

#### E. Lower priority for now
- N11. Zoom and reading mode on phones and small tablets. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n11)).
- N26. StudyBuddy as a phone app. ✅ Built 21 December 2026 ([notes](docs/roadmap-built.md#n26)).

### Loose ends
Bugs and gaps found while building something else, not fixed on the way.

- The Renshuu lookup has not been tried against the real service: whether it accepts calls from a
  browser page is for you to check with your key.
- With the pen, a stroke can't begin on top of a text note on a PDF page: the note takes the press.
  On an answer sheet it can. Drawing on both would mean moving notes only with the other tools.
- Pressing **Update** in the installed app reloads its other windows too, so a book being added in
  one of them would have to be added again.
- On a very slow connection the installed app may stay blank while Google's fonts are waited for.
- After a note is finished from the keyboard, the focus isn't on it any more.
- Restoring a backup in one tab while a book is open in another: what you write next on a page of
  that book replaces what the backup had for that page.

## Later
Ideas outside the queue, not to be started until you say so.

**Proposed by Claude, 22 December 2026:** what I think would improve StudyBuddy most, best first.
Say which you want and each becomes an item. None needs a new package.

- **Backups that make themselves (M).** The library lives in one browser, and today nothing reminds
  you to export. You would pick a folder once, and StudyBuddy would keep a dated backup there after
  each day you study. Only Chrome and Edge can write to a folder; elsewhere it would show how long
  ago the last export was.
- **Your own word list (M).** Words you look up are gone when the panel closes. Keep them with the
  book and page they came from, jump back to that page, and export the list as a file.
- **Manga reads right to left (S for the keys, M with two pages).** A setting per book: the left
  arrow goes forward, and on a wide screen two pages can stand side by side.
- **Find text (M).** Search inside a PDF, and through the notes you typed in every book. Scans and
  manga have no text to find, only your notes.
- **A PDF's own table of contents (S).** Textbooks often have one; it would be a list in the reader's
  sidebar, next to the thumbnails.
- **Homework with a date (S).** An optional due date per page, sorted by it, with what is late first.
