# Architecture

```mermaid
flowchart TB
  subgraph Channels
    A1["/api/voice/*<br>turn by turn"]
    A2["/ws/voice<br>realtime"]
    A3["/api/sms/incoming<br>SMS, WhatsApp"]
    A4["/api/chat<br>demo, widget"]
  end
  A1 & A2 & A3 & A4 --> B["lib/conversation.ts<br>transcript, caller memory, ending"]
  B --> C["lib/agent<br>prompt, loop, 13 tools"]
  C <--> D["lib/llm<br>anthropic, openai, demo"]
  C --> E["lib/slots.ts, lib/bookings.ts<br>the rules"]
  E --> F["lib/store<br>file or Postgres"]
  B --> G["lib/insights.ts<br>after the call"]
  G --> F
```

## A turn, step by step

1. A channel receives what the caller said and passes it to `takeTurn()`.
2. `lib/conversation.ts` loads the stored transcript, adds what is known about the caller and calls the agent.
3. `lib/agent` asks the model. If the model wants a tool, the agent runs it and hands back the result, up to a fixed number of rounds.
4. The reply is stored, then spoken or sent by the channel.
5. When the conversation ends, `lib/insights.ts` writes the summary and creates tasks.

## Decisions worth knowing

**The model talks, the code decides.** A tool never assumes that the model checked something first. `book_appointment` looks at the calendar again while holding a lock, `take_order` reads prices from the menu, `cancel_appointment` needs a booking id, which only comes from a lookup that matched the caller. Refusals are written for the model ("closed on that date, offer the next open day"), so it recovers in the same turn.

**One set of rules for slots.** `checkSlot()` in `lib/slots.ts` is used by callers, the dashboard, repeat bookings and the waitlist. Opening hours are parsed from the text the owner typed (`lib/hours.ts`), in the business's own time zone.

**The server's transcript is the history.** For logged conversations the client sends only the new message. Nobody can put words into AIVA's mouth by editing the history.

**The demo brain is a real provider.** `lib/llm/demo.ts` is a rule-based stand-in that implements the same interface as Claude. It makes AIVA usable right after cloning and gives the tests a receptionist that always behaves the same.

**Interrupting is safe.** When a caller cuts in, the stream stops, but a booking that has started is finished and recorded. The next turn knows what the caller actually heard.

**Prompts are split for caching.** Knowledge about the business comes first and stays the same between calls. Time, caller and language follow, so providers with prompt caching can reuse the large part.

**Private unless listed.** `proxy.ts` blocks every API route that isn't on its short public list. A new route is private by default.

## Storage

Records are stored as JSON under a small interface in `lib/store/types.ts`: `list`, `get`, `put` and `withLock`. Two adapters ship with AIVA:

- **File** (`data/store.json`): no setup, one server.
- **Postgres** (`DATABASE_URL`): creates its table on first use. Locks are held in the database, so several instances can take bookings at once.

To add another, implement `StoreAdapter`. `tests/postgres.test.ts` shows what it has to survive, including ten callers going for the same slot.

## Adding a model provider

Most need no code: set `LLM_BASE_URL`. For a different protocol, implement `Brain` from `lib/llm/types.ts` and add it in `lib/llm/index.ts`.
