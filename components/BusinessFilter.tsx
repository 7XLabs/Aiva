"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";
import { formatMoney } from "@/lib/money";
import type { Business } from "@/lib/types";

interface FilterState {
  businessId: string | null; // null = all businesses
  businesses: Business[];
  setBusinessId: (id: string | null) => void;
}

const Ctx = createContext<FilterState>({
  businessId: null,
  businesses: [],
  setBusinessId: () => {},
});

export function useBusinessFilter() {
  return useContext(Ctx);
}

// Amounts in the currency of the business they belong to. Totals over several
// businesses never add dollars to euros: they read "$120 + €45".
export function useMoney() {
  const { businesses } = useBusinessFilter();
  const of = (id: string) => businesses.find((b) => b.id === id);
  return {
    money: (amount: number, businessId: string) => formatMoney(amount, of(businessId)),
    totals: (rows: { businessId: string; total: number }[]) => {
      const sums = new Map<string, number>();
      for (const r of rows) {
        const currency = of(r.businessId)?.currency ?? "USD";
        sums.set(currency, (sums.get(currency) ?? 0) + r.total);
      }
      if (!sums.size) return formatMoney(0, businesses[0]);
      return [...sums]
        .map(([currency, sum]) => formatMoney(Math.round(sum * 100) / 100, { currency }))
        .join(" + ");
    },
  };
}

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const [businessId, setBusinessIdState] = useState<string | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);

  useEffect(() => {
    fetch("/api/businesses")
      .then((r) => (r.ok ? r.json() : []))
      .then(setBusinesses)
      .catch(() => {});
    const saved = localStorage.getItem("aiva.businessFilter");
    if (saved) setBusinessIdState(saved === "all" ? null : saved);
  }, []);

  function setBusinessId(id: string | null) {
    setBusinessIdState(id);
    localStorage.setItem("aiva.businessFilter", id ?? "all");
  }

  return (
    <Ctx.Provider value={{ businessId, businesses, setBusinessId }}>
      {children}
    </Ctx.Provider>
  );
}

export function BusinessSelect() {
  const { businessId, businesses, setBusinessId } = useBusinessFilter();
  return (
    <select
      value={businessId ?? "all"}
      onChange={(e) =>
        setBusinessId(e.target.value === "all" ? null : e.target.value)
      }
      className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-sm outline-none transition focus:border-brand-500"
      title="Filter dashboard by business"
    >
      <option value="all">All businesses</option>
      {businesses.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </select>
  );
}
