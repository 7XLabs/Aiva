import { ImageResponse } from "next/og";

export const alt = "AIVA, the open-source AI receptionist";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const line = (from: "caller" | "aiva", text: string) => (
  <div
    style={{
      display: "flex",
      alignSelf: from === "caller" ? "flex-end" : "flex-start",
      background: from === "caller" ? "#3d3ff0" : "#1b1f30",
      borderRadius: 22,
      padding: "16px 24px",
      fontSize: 25,
      lineHeight: 1.35,
      maxWidth: 400,
    }}
  >
    {text}
  </div>
);

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 72px",
          color: "#f1f5f9",
          background: "linear-gradient(120deg, #07080f 40%, #191a4e)",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                width: 76,
                height: 76,
                borderRadius: 22,
                background: "linear-gradient(135deg, #748cff, #a855f7)",
              }}
            >
              {[16, 34, 48, 26].map((h) => (
                <div key={h} style={{ width: 7, height: h, borderRadius: 4, background: "white" }} />
              ))}
            </div>
            <div style={{ fontSize: 56, fontWeight: 700 }}>AIVA</div>
          </div>
          <div style={{ marginTop: 36, fontSize: 60, lineHeight: 1.12, fontWeight: 700 }}>
            The open-source AI receptionist
          </div>
          <div style={{ marginTop: 28, fontSize: 29, lineHeight: 1.4, color: "#94a3b8" }}>
            Phone, web chat, SMS and WhatsApp. Any LLM. Self-hosted. MIT.
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, width: 440 }}>
          {line("caller", "Can I get a haircut on Saturday?")}
          {line("aiva", "I have 10 AM, 3:30 PM or 7 PM. Which would you like?")}
          {line("caller", "3:30 please")}
          {line("aiva", "Booked. See you Saturday at 3:30 PM.")}
        </div>
      </div>
    ),
    size
  );
}
