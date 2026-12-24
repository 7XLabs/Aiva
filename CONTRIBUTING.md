# Contributing

Thanks for helping! You don't need an API key, a Twilio account or a database.

```bash
git clone https://github.com/7XLabs/aiva.git
cd aiva
npm install
npm run dev         # scripted receptionist on http://localhost:3000
```

Looking for something to do? [docs/GOOD_FIRST_ISSUES.md](docs/GOOD_FIRST_ISSUES.md) has ideas by size.

## Before you open a pull request

```bash
npm run typecheck
npm test
npm run build
```

- Keep it to one topic and say why the change is needed.
- Add a test for behavior you add or fix. `tests/helpers/world.ts` gives you an AIVA with its own memory, and `tests/demoBrain.test.ts` shows how to test a whole conversation.
- If you changed the prompt or a tool, run `npm run eval` with a real model and paste the result, if you have one.

## House rules

- **Tools check everything themselves.** The model's word is never enough for a booking, a price or a cancellation.
- **When a tool refuses, it says what to do next.** That text is for the model.
- **Replies are short.** Somebody is listening to them on the phone.
- **New API routes are private** unless `proxy.ts` lists them. Only list what a stranger may see.
- **No new dependencies** without a good reason.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains where things live.

## Reporting bugs

Open an issue with what you said, what AIVA did and what you expected. The "Under the hood" panel on `/demo` shows the tool calls, which usually helps most. Remove real names and numbers first.
