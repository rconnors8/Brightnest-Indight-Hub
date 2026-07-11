"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const CAP = 30;
const UNDO_WINDOW_MS = 8000;

export function BeerLogButton({
  teamId,
  confirmedCount,
}: {
  teamId: string;
  confirmedCount: number;
}) {
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const total = confirmedCount + pendingIds.length;
  const atCap = total >= CAP;

  const handleLog = () => {
    if (atCap) return;

    const id = `${Date.now()}-${Math.random()}`;
    setPendingIds((ids) => [...ids, id]);

    const timer = setTimeout(async () => {
      timersRef.current.delete(id);
      setPendingIds((ids) => ids.filter((pid) => pid !== id));
      const supabase = createClient();
      await supabase.rpc("log_beer", { p_team_id: teamId });
    }, UNDO_WINDOW_MS);

    timersRef.current.set(id, timer);
  };

  const handleUndo = () => {
    const lastId = pendingIds[pendingIds.length - 1];
    if (!lastId) return;
    const timer = timersRef.current.get(lastId);
    if (timer) clearTimeout(timer);
    timersRef.current.delete(lastId);
    setPendingIds((ids) => ids.filter((pid) => pid !== lastId));
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        onClick={handleLog}
        disabled={atCap}
        className="w-full rounded-xl bg-amber-500 py-5 text-xl font-bold text-white active:bg-amber-600 disabled:opacity-40"
      >
        🍺 Log a Beer — {total} / {CAP}
      </button>

      {pendingIds.length > 0 && (
        <div className="flex w-full items-center justify-between rounded-xl bg-gray-800 px-4 py-3 text-white">
          <span className="text-sm">Beer logged</span>
          <button onClick={handleUndo} className="text-sm font-bold underline">
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
