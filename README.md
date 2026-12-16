# Meeting canvas

A live meeting planner with two sides. Your side shows what the microphone hears and what you write. Claude's side turns it into a plan while people are still talking.

![Meeting canvas during a made-up meeting](docs/screenshot.png)

![The canvas fills in while people talk](docs/demo.gif)

[Watch the 52 second film](docs/demo.mp4). The meeting is made up. The answers are real ones from Claude, shortened and in softer colours.

## Why I made it

In a meeting you have to listen, take notes and think about what to say next, all at the same time. Something always gets lost. You leave with half a page of notes, and nobody is sure who said yes to what.

Anthropic has a feature called Claude Meetings, and I like the idea behind it. In December 2026 it is only for Team and Enterprise plans, so I have not tried it. I use Claude on my own, so I built a version for myself and put the code here for anyone who wants it.

## What it does

1. **It listens.** What the microphone hears shows up on your side in pink. Your own notes are purple.
2. **It plans.** After a few full sentences, Claude adds steps, to-dos, decisions and open questions on its own side in blue and yellow. It also suggests good questions to ask.
3. **It looks things up.** When somebody says "we should look that up", it searches the web and shows the sources.
4. **It checks itself.** When you press Finish, the strongest model reads everything once and marks what holds up and what does not.
5. **It writes the report.** A client call gets a different report than a meeting about numbers. You also get a follow-up email to edit.

You can move, edit, duplicate and connect every note, ask questions in the chat, and add templates that Claude fills from the meeting (timeline, process, bar chart, key numbers, comparison, priority grid, agenda and slides).

## Start

There are two ways to run it.

### In Claude, without an API key

This uses your own Claude plan. I run it this way.

1. Download this repository (the green **Code** button, then **Download ZIP**).
2. Open a new chat in Claude, attach the ZIP file and send this message.

   > Unzip this and publish index.html with its css and js folders as one private artifact. Keep the folders as they are. The page needs these capabilities: `db`, `user`, `dictation`, `downloads`, `desktop` and `sample` with `webSearch` turned on.

3. Open the artifact in Chrome on your computer and press the microphone.

Mine runs inside Claude like this. I have only tried it on my own account, so please open an issue if a step does not work for you.

### On your own computer, with an API key

You need [Node.js](https://nodejs.org) 22.9 or newer, Chrome, and a key from the [Claude Console](https://platform.claude.com). Every question to Claude costs a little money this way.

```bash
git clone https://github.com/camzymb/meeting-canvas.git
cd meeting-canvas
cp .env.example .env     # then open .env and paste your key
npm start
```

Open <http://localhost:4173> in Chrome. There is nothing to install, because the app has no dependencies.

## Hear the other people on a call

The microphone hears your room. To get everyone on an online call, play the call on your speakers, or paste the captions from the call. On Linux with headphones, `scripts/meeting-mix.sh` makes one microphone out of your voice and the call.

## Which model does what

Cheap models do the work that happens often, and the expensive one works once.

| Job                            | Model      | How often                   |
| ------------------------------ | ---------- | --------------------------- |
| Planning while people talk     | Haiku 5.5  | After a few full sentences  |
| Chat, web research, the report | Sonnet 5.5 | When needed                 |
| The final fact check           | Fable 5.2  | Once, when you press Finish |

The names are for the version on your own computer. Inside Claude, the first two are the fast and the standard model that Claude picks. You can change all of this in [`js/config.js`](js/config.js).

## Your data

- **Nothing is sent to me.** There are no analytics and no accounts.
- **Meetings** are saved in the private part of your Claude artifact, or in your own browser when you run it on your computer. You can download a backup.
- **The sound** is not saved by this app. Inside Claude, the speech is turned into text by Claude's own dictation. On your own computer the browser does it, and a browser can send the sound to an online service for that.
- **The text** of the meeting goes to Claude. Web searches during the meeting only get the question, not the transcript. The final check reads the transcript and can search the web too.
- **Your API key** stays in `.env` on your computer. The page never sees it.

## Ask before you listen

Tell everyone that the meeting is being turned into text, and only start when they agree. In many countries that is the law. How you use the app is your own responsibility.

## How the code is organised

There is no framework and no build step, so you can open any file and read it.

| File                                       | What it does                                      |
| ------------------------------------------ | ------------------------------------------------- |
| `js/config.js`                             | Settings, templates and meeting types             |
| `js/prompts.js`                            | Every instruction Claude gets                     |
| `js/planner.js`                            | Turns what was said into steps and notes          |
| `js/research.js`, `js/finish.js`           | Web research, the final check and the report      |
| `js/canvas.js`, `js/you.js`, `js/panel.js` | The two sides and the side panel                  |
| `js/platform-*.js`                         | What differs between Claude and your own computer |
| `server.mjs`                               | The small local server that keeps the API key     |

To use another AI, change `askModel()` in `server.mjs`.

```bash
npm install      # only for the checks
npm run check    # style, common mistakes and the automatic tests
```

## Known limits

- It can be wrong. Open the sources before you act on something important.
- With the microphone it does not know who is speaking. Captions with names solve that.
- The microphone works in Chrome on a computer. On a phone you can follow along and write.
- I tested the version on your own computer with stand-in answers, not with a paid API key yet.

## Make it better

Copy it, change it, and send a pull request if you made something useful. Please do not put real meetings in issues or screenshots.

Made by [Camille Nicole Brattli](https://bycamillenicole.com) with Claude. Free to use under the [MIT licence](LICENSE).

This is an independent project. It is not made or approved by Anthropic, Google or Figma. Claude is a trademark of Anthropic.
