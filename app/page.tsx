import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Reveal from "@/components/Reveal";
import LiveCallDemo from "@/components/LiveCallDemo";
import FaqAccordion from "@/components/FaqAccordion";
import JsonLd from "@/components/JsonLd";

const FEATURES = [
  {
    icon: "📅",
    title: "Books into a real calendar",
    body: "Checks opening hours, holidays, service length and conflicts before it promises anything. Two callers can't get the same slot.",
  },
  {
    icon: "🍽️",
    title: "Takes orders",
    body: "Item by item, pickup or delivery, with the total worked out from your menu and sold-out dishes refused.",
  },
  {
    icon: "🔁",
    title: "Moves and cancels bookings",
    body: "Callers manage their own appointments, and only their own. A cancelled slot goes to the next person on the waitlist.",
  },
  {
    icon: "🌍",
    title: "Speaks 8 languages",
    body: "It notices when a caller switches language and follows, voice and speech recognition included.",
  },
  {
    icon: "🧠",
    title: "Writes up every call",
    body: "Summary, mood, follow-up tasks for staff and ideas for the owner, waiting in the dashboard after the hang-up.",
  },
  {
    icon: "🙋",
    title: "Knows when to stop",
    body: "It hands over to a person, or leaves your team a callback task when nobody can pick up.",
  },
];

const CHANNELS = [
  {
    icon: "📞",
    name: "Phone",
    body: "Point a Twilio number at AIVA. In realtime mode it starts talking on the model's first word and stops when the caller cuts in.",
  },
  {
    icon: "💬",
    name: "Your website",
    body: "One script tag adds a chat bubble that books and answers, with a microphone for people who'd rather talk.",
  },
  {
    icon: "📱",
    name: "SMS and WhatsApp",
    body: "Customers write the way they write to friends. Same calendar, same memory, same rules.",
  },
  {
    icon: "🗓️",
    name: "Your own calendar",
    body: "Subscribe from Google, Apple or Outlook calendar and every booking AIVA takes shows up there.",
  },
];

const OPEN_SOURCE_POINTS = [
  {
    icon: "🔓",
    title: "MIT licensed",
    body: "No paid tier, no locked features, no per-minute markup. You pay your own phone and model bills, and nothing to us.",
  },
  {
    icon: "🧩",
    title: "Any model",
    body: "Claude, OpenAI, Gemini, Groq, OpenRouter, or a local model through Ollama. Then transcripts never leave your building.",
  },
  {
    icon: "🏠",
    title: "Your data, your server",
    body: "A JSON file to try it, Postgres when you mean it. No telemetry. The dashboard stays locked until you set a token.",
  },
];

const LANGS = ["English", "हिन्दी", "Español", "Français", "Deutsch", "Italiano", "Português", "日本語"];

export default function Home() {
  return (
    <>
      <JsonLd />
      <Navbar />
      <main className="overflow-x-clip">
        {/* ---------- Hero ---------- */}
        <section className="relative pb-24 pt-16 md:pt-24">
          <div className="orb left-[-10%] top-[-5%] h-96 w-96 animate-orb bg-brand-600/50" aria-hidden />
          <div className="orb right-[-12%] top-[30%] h-[28rem] w-[28rem] animate-orb bg-purple-600/40 [animation-delay:-8s]" aria-hidden />

          <div className="container-page relative grid items-center gap-14 lg:grid-cols-2">
            <div>
              <div>
                <p className="eyebrow">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                  </span>
                  Open-source AI receptionist
                </p>
              </div>
              <div>
                <h1 className="mt-6 font-display text-5xl font-semibold leading-[1.05] tracking-tight md:text-6xl">
                  Never miss
                  <br />
                  another call.
                  <br />
                  <em className="text-gradient not-italic">AIVA answers.</em>
                </h1>
              </div>
              <div>
                <p className="mt-6 max-w-md text-lg leading-relaxed text-slate-400">
                  AIVA picks up the phone, answers your website chat, SMS and
                  WhatsApp, and books the appointment or takes the order in your
                  customer&apos;s language. Self-hosted, with the model you choose.
                </p>
              </div>
              <div>
                <div className="mt-9 flex flex-wrap gap-4">
                  <Link href="/demo" className="btn-primary">
                    🎙️ Talk to AIVA now
                  </Link>
                  <Link href="/onboard" className="btn-secondary">
                    Set up your business
                  </Link>
                </div>
              </div>
              <div>
                <div className="mt-9 max-w-md rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-[13px] leading-relaxed text-slate-300">
                  <p className="text-slate-500"># no API key needed to try it</p>
                  <p>git clone https://github.com/7XLabs/aiva</p>
                  <p>cd aiva &amp;&amp; npm install &amp;&amp; npm run dev</p>
                </div>
              </div>
            </div>

            <div className="relative">
              <LiveCallDemo />
            </div>
          </div>

          {/* language marquee */}
          <div className="marquee-mask relative mt-20 overflow-hidden">
            <div className="flex w-max animate-marquee gap-4">
              {[...LANGS, ...LANGS, ...LANGS, ...LANGS].map((l, i) => (
                <span
                  key={i}
                  className="whitespace-nowrap rounded-full border border-white/5 bg-white/[0.03] px-5 py-2 text-sm text-slate-400"
                >
                  {l}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Features ---------- */}
        <section id="features" className="py-24">
          <div className="container-page">
            <Reveal>
              <p className="eyebrow">Capabilities</p>
              <h2 className="mt-4 max-w-xl font-display text-4xl font-semibold tracking-tight md:text-5xl">
                It doesn&apos;t just talk.
                <span className="text-slate-500"> It gets the job done.</span>
              </h2>
            </Reveal>
            <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f, i) => (
                <Reveal key={f.title} delay={i * 80}>
                  <div className="card card-hover h-full">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500/20 to-purple-500/20 text-2xl">
                      {f.icon}
                    </div>
                    <h3 className="mt-5 text-lg font-semibold">{f.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">{f.body}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Channels ---------- */}
        <section id="channels" className="relative py-24">
          <div className="orb left-[40%] top-[10%] h-80 w-80 animate-orb bg-brand-700/30" aria-hidden />
          <div className="container-page relative">
            <Reveal>
              <p className="eyebrow">Channels</p>
              <h2 className="mt-4 font-display text-4xl font-semibold tracking-tight md:text-5xl">
                One receptionist, wherever customers are.
              </h2>
            </Reveal>
            <div className="mt-14 grid gap-5 md:grid-cols-2">
              {CHANNELS.map((ind, i) => (
                <Reveal key={ind.name} delay={i * 100}>
                  <div className="card card-hover flex h-full gap-5">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500/15 to-purple-500/15 text-3xl">
                      {ind.icon}
                    </div>
                    <div>
                      <h3 className="font-display text-xl font-semibold">{ind.name}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-400">{ind.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Open source ---------- */}
        <section id="open-source" className="relative py-24">
          <div className="orb right-[5%] top-[20%] h-72 w-72 animate-orb bg-purple-700/30" aria-hidden />
          <div className="container-page relative">
            <Reveal>
              <div className="text-center">
                <p className="eyebrow">100% free &amp; open source</p>
                <h2 className="mt-4 font-display text-4xl font-semibold tracking-tight md:text-5xl">
                  No pricing page. Just a repo.
                </h2>
                <p className="mx-auto mt-4 max-w-xl text-slate-400">
                  Every feature on this page is in the repository. Clone it, change
                  it, run it for your own clients.
                </p>
              </div>
            </Reveal>
            <div className="mx-auto mt-14 grid max-w-4xl gap-5 lg:grid-cols-3">
              {OPEN_SOURCE_POINTS.map((p, i) => (
                <Reveal key={p.title} delay={i * 100}>
                  <div className="card card-hover h-full">
                    <div className="text-3xl">{p.icon}</div>
                    <h3 className="mt-4 text-lg font-semibold">{p.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">{p.body}</p>
                  </div>
                </Reveal>
              ))}
            </div>
            <Reveal delay={200}>
              <div className="mt-10 flex justify-center">
                <a
                  href="https://github.com/7XLabs/aiva"
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary"
                >
                  ⭐ Star on GitHub
                </a>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ---------- FAQ ---------- */}
        <section className="py-24">
          <div className="container-page">
            <Reveal>
              <div className="text-center">
                <p className="eyebrow">FAQ</p>
                <h2 className="mt-4 font-display text-4xl font-semibold tracking-tight">
                  Questions, answered.
                </h2>
              </div>
            </Reveal>
            <Reveal delay={150}>
              <div className="mt-12">
                <FaqAccordion />
              </div>
            </Reveal>
          </div>
        </section>

        {/* ---------- CTA ---------- */}
        <section className="pb-28">
          <div className="container-page">
            <Reveal>
              <div className="card-glow">
                <div className="relative overflow-hidden !p-14 text-center">
                  <div className="orb left-[20%] top-[-40%] h-64 w-64 animate-orb bg-brand-500/40" aria-hidden />
                  <h2 className="relative font-display text-4xl font-semibold tracking-tight md:text-5xl">
                    Give it a call.
                  </h2>
                  <p className="relative mx-auto mt-4 max-w-xl text-slate-400">
                    Talk to AIVA in your browser and watch every tool it uses
                    while it books.
                  </p>
                  <div className="relative mt-9 flex flex-wrap justify-center gap-4">
                    <Link href="/demo" className="btn-primary">
                      🎙️ Start the demo
                    </Link>
                    <Link href="/onboard" className="btn-secondary">
                      Set up your business
                    </Link>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

