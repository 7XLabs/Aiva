import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EmbedChat from "@/components/EmbedChat";
import { getBusiness } from "@/lib/db";

export const metadata: Metadata = { title: "Chat", robots: { index: false } };
export const dynamic = "force-dynamic";

// What public/widget.js shows inside its frame on someone else's website.
export default async function EmbedPage({ params }: { params: Promise<{ businessId: string }> }) {
  const business = await getBusiness((await params).businessId);
  if (!business) notFound();
  return (
    <EmbedChat
      businessId={business.id}
      name={business.name}
      greeting={
        business.greeting?.replace("{name}", () => business.name) ??
        `Hi! This is AIVA at ${business.name}. How can I help?`
      }
    />
  );
}
