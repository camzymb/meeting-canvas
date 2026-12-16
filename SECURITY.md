# Security

## Found a problem?

Please use **Security**, then **Report a vulnerability** on this GitHub page, so it stays private until it is fixed. Do not open a public issue, and do not include real meetings or keys.

## What the app does to stay safe

- The API key lives in `.env`, which Git ignores. Only `server.mjs` reads it, and the page never gets it.
- The local server only answers this computer. It refuses requests from other websites, only opens the files of the app, and limits the size and the number of questions.
- Everything that comes from a meeting, from Claude or from the web is shown as plain text, never as code. Only normal web links can be clicked.
- A source link is only shown when the web search really returned that page.
- Claude cannot send, delete or buy anything from this app. It can only suggest changes on the canvas, and you can undo them.
- Someone in a meeting could try to trick Claude with what they say. The worst result is a wrong note, so read the plan before you use it.
- `npm test` checks the points above that can be tested automatically.
