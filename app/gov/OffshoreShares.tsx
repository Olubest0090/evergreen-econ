"use client";

import { useEffect, useState } from "react";
import { LABEL, fmt } from "@/lib/resources";

type Amounts = Record<string, number>;
type Data = { total: Amounts; evg: Amounts; prots: { name: string; amounts: Amounts }[] };

const list = (a: Amounts) =>
  Object.entries(a).filter(([, v]) => v !== 0).map(([k, v]) => `${LABEL[k] || k} ${fmt(v)}`).join(" · ") || "Nothing";

export default function OffshoreShares() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/gov/prots/shares", { cache: "no-store" }).then(async (res) => {
      const json = await res.json().catch(() => ({}));
      if (res.ok) setData(json);
      else setError(json.error ?? "Could not load offshore totals");
    });
  }, []);

  const rows: [string, Amounts][] = data
    ? [["Total in offshore", data.total], ["Evergreen's share", data.evg],
       ...data.prots.map((p): [string, Amounts] => [p.name, p.amounts])]
    : [];

  return (
    <div className="card space-y-2 text-xs">
      {!data && <p className="text-[var(--muted)]">{error || "Loading offshore totals…"}</p>}
      {rows.map(([label, amounts]) => (
        <p key={label}>
          <span className="font-semibold">{label}:</span> {list(amounts)}
        </p>
      ))}
    </div>
  );
}
