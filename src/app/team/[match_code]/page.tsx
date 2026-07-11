"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/supabase/use-user";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { HoleGrid } from "@/components/team/hole-grid";
import { ScoreEntryModal } from "@/components/team/score-entry-modal";
import { BeerLogButton } from "@/components/team/beer-log-button";
import type { Match, Team, HoleScore } from "@/lib/supabase/types";

export default function TeamDashboardPage() {
  const params = useParams<{ match_code: string }>();
  const matchCode = params.match_code.toUpperCase();
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [match, setMatch] = useState<Match | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [scores, setScores] = useState<Map<number, HoleScore>>(new Map());
  const [beerCount, setBeerCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [openHole, setOpenHole] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();

    const { data: matchData, error: matchErr } = await supabase
      .from("matches")
      .select("*")
      .eq("match_code", matchCode)
      .maybeSingle();

    if (matchErr || !matchData) {
      setLoading(false);
      return;
    }
    setMatch(matchData);

    if (!user) {
      setLoading(false);
      return;
    }

    const { data: teamData } = await supabase
      .from("teams")
      .select("*")
      .eq("match_id", matchData.id)
      .eq("owner_user_id", user.id)
      .maybeSingle();

    if (!teamData) {
      router.replace(`/join/${matchCode}`);
      return;
    }
    setTeam(teamData);

    const [{ data: scoreRows }, { count }] = await Promise.all([
      supabase
        .from("hole_scores")
        .select("*")
        .eq("team_id", teamData.id),
      supabase
        .from("beer_logs")
        .select("*", { count: "exact", head: true })
        .eq("team_id", teamData.id),
    ]);

    setScores(new Map((scoreRows ?? []).map((s) => [s.hole_number, s])));
    setBeerCount(count ?? 0);
    setLoading(false);
  }, [matchCode, user, router]);

  useEffect(() => {
    if (userLoading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch on mount
    loadData();
  }, [userLoading, loadData]);

  useEffect(() => {
    if (!team) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`team-${team.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "hole_scores",
          filter: `team_id=eq.${team.id}`,
        },
        (payload) => {
          const row = payload.new as HoleScore;
          setScores((prev) => new Map(prev).set(row.hole_number, row));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "beer_logs",
          filter: `team_id=eq.${team.id}`,
        },
        () => {
          setBeerCount((c) => c + 1);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [team]);

  const handleConfirmScore = async (strokes: number) => {
    if (!team || openHole === null) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("hole_scores")
      .insert({ team_id: team.id, hole_number: openHole, strokes })
      .select()
      .single();

    if (error) {
      setSubmitError(error.message);
      setOpenHole(null);
      return;
    }

    setScores((prev) => new Map(prev).set(openHole, data));
    setOpenHole(null);
  };

  if (userLoading || loading) return null;

  if (!match) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-2 px-4 py-10 text-center">
        <p className="text-lg font-semibold text-red-600">
          Match not found. Double-check the link or code.
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
        <p className="text-center text-gray-600">
          Sign in to view your team dashboard.
        </p>
        <GoogleSignInButton next={`/team/${matchCode}`} />
      </div>
    );
  }

  if (!team) return null;

  const holesPlayed = scores.size;
  const status = holesPlayed === 18 ? "F" : `Thru ${holesPlayed}`;
  const totalStrokes = Array.from(scores.values()).reduce(
    (sum, s) => sum + s.strokes,
    0
  );
  const adjusted = totalStrokes - Math.min(beerCount, 30);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-6">
      <div className="text-center">
        <h1 className="text-xl font-bold text-green-800">{match.name}</h1>
        <p className="text-lg font-semibold">
          {team.team_name}
          {team.members_label && (
            <span className="text-gray-500"> · {team.members_label}</span>
          )}
        </p>
        <Link
          href={`/match/${matchCode}`}
          className="text-sm font-medium text-green-700 underline"
        >
          View leaderboard
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-3 rounded-xl bg-white p-4 text-center shadow-sm">
        <div>
          <p className="text-xs text-gray-400">Status</p>
          <p className="text-xl font-bold">{status}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400">Gross</p>
          <p className="text-xl font-bold">{totalStrokes}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400">Adjusted</p>
          <p className="text-xl font-bold text-green-800">{adjusted}</p>
        </div>
      </div>

      <BeerLogButton teamId={team.id} confirmedCount={beerCount} />

      {submitError && <p className="text-sm text-red-600">{submitError}</p>}

      <HoleGrid scores={scores} onOpenHole={setOpenHole} />

      {openHole !== null && (
        <ScoreEntryModal
          holeNumber={openHole}
          onCancel={() => setOpenHole(null)}
          onConfirm={handleConfirmScore}
        />
      )}
    </div>
  );
}
