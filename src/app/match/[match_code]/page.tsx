"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Match, Team } from "@/lib/supabase/types";

type TeamRow = {
  team: Team;
  holesPlayed: number;
  grossStrokes: number;
  beers: number;
  adjusted: number;
};

export default function LeaderboardPage() {
  const params = useParams<{ match_code: string }>();
  const matchCode = params.match_code.toUpperCase();

  const [match, setMatch] = useState<Match | null>(null);
  const [rows, setRows] = useState<TeamRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const loadLeaderboard = useCallback(async () => {
    const supabase = createClient();

    const { data: matchData } = await supabase
      .from("matches")
      .select("*")
      .eq("match_code", matchCode)
      .maybeSingle();

    if (!matchData) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setMatch(matchData);

    const { data: teams } = await supabase
      .from("teams")
      .select("*")
      .eq("match_id", matchData.id);

    const teamList = teams ?? [];
    if (teamList.length === 0) {
      setRows([]);
      setLoading(false);
      return;
    }

    const teamIds = teamList.map((t) => t.id);

    const [{ data: scoreRows }, { data: beerRows }] = await Promise.all([
      supabase
        .from("hole_scores")
        .select("team_id, strokes")
        .in("team_id", teamIds),
      supabase.from("beer_logs").select("team_id").in("team_id", teamIds),
    ]);

    const built = teamList.map((team) => {
      const teamScores = (scoreRows ?? []).filter(
        (s) => s.team_id === team.id
      );
      const beers = (beerRows ?? []).filter(
        (b) => b.team_id === team.id
      ).length;
      const grossStrokes = teamScores.reduce((sum, s) => sum + s.strokes, 0);
      const holesPlayed = teamScores.length;
      const adjusted = grossStrokes - Math.min(beers, 30);
      return { team, holesPlayed, grossStrokes, beers, adjusted };
    });

    built.sort((a, b) => a.adjusted - b.adjusted);

    setRows(built);
    setLoading(false);
  }, [matchCode]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch on mount
    loadLeaderboard();
  }, [loadLeaderboard]);

  useEffect(() => {
    if (!match) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`leaderboard-${match.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "hole_scores" },
        () => loadLeaderboard()
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "beer_logs" },
        () => loadLeaderboard()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "teams",
          filter: `match_id=eq.${match.id}`,
        },
        () => loadLeaderboard()
      )
      .subscribe();

    // Fall back to polling in case realtime is unavailable.
    const interval = setInterval(loadLeaderboard, 15000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
    };
  }, [match, loadLeaderboard]);

  if (loading) return null;

  if (notFound || !match) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-2 px-4 py-10 text-center">
        <p className="text-lg font-semibold text-red-600">
          Match not found. Double-check the link or code.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-green-800">{match.name}</h1>
        {match.course_name && (
          <p className="text-gray-500">{match.course_name}</p>
        )}
        <p className="mt-1 font-mono text-sm tracking-widest text-gray-400">
          {match.match_code}
        </p>
      </div>

      {rows && rows.length === 0 ? (
        <p className="text-center text-gray-500">
          No teams have joined yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
          <table className="w-full min-w-[480px] text-left">
            <thead>
              <tr className="border-b border-gray-200 text-xs uppercase text-gray-400">
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Thru</th>
                <th className="px-4 py-3">Gross</th>
                <th className="px-4 py-3">Beers</th>
                <th className="px-4 py-3">Adjusted</th>
              </tr>
            </thead>
            <tbody>
              {rows?.map((row, i) => (
                <tr
                  key={row.team.id}
                  className={i === 0 ? "bg-green-50" : "border-t border-gray-100"}
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold">{row.team.team_name}</p>
                    {row.team.members_label && (
                      <p className="text-xs text-gray-400">
                        {row.team.members_label}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {row.holesPlayed === 18 ? "F" : `Thru ${row.holesPlayed}`}
                  </td>
                  <td className="px-4 py-3">{row.grossStrokes}</td>
                  <td className="px-4 py-3 text-amber-600">🍺 {row.beers}</td>
                  <td className="px-4 py-3 text-lg font-bold text-green-800">
                    {row.adjusted}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
