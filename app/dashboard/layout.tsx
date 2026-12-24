import type { Metadata } from "next";
import { BusinessProvider, BusinessSelect } from "@/components/BusinessFilter";
import CommandPalette from "@/components/CommandPalette";
import Navbar from "@/components/Navbar";
import Sidebar from "@/components/Sidebar";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false },
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <BusinessProvider>
      <CommandPalette />
      <Navbar />
      <div className="container-page flex flex-col gap-6 py-6 md:flex-row md:gap-8 md:py-8">
        <aside className="shrink-0 print:hidden md:w-52">
          <div className="md:sticky md:top-24">
            <div className="mb-4">
              <BusinessSelect />
            </div>
            <Sidebar />
          </div>
        </aside>
        <main className="min-w-0 flex-1 animate-fade-up">{children}</main>
      </div>
    </BusinessProvider>
  );
}
