"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/supabase/use-user";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import type { Match } from "@/lib/supabase/types";

export default function JoinMatchPage() {
  const params = useParams<{ match_code: string }>();
  const matchCode = params.match_code.toUpperCase();
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [match, setMatch] = useState<Match | null>(null);
  const [matchLoading, setMatchLoading] = useState(true);
  const [matchError, setMatchError] = useState<string | null>(null);

  const [checkingExisting, setCheckingExisting] = useState(true);
  const [teamName, setTeamName] = useState("");
  const [membersLabel, setMembersLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("matches")
      .select("*")
      .eq("match_code", matchCode)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) {
          setMatchError("Match not found. Double-check the link or code.");
        } else {
          setMatch(data);
        }
        setMatchLoading(false);
      });
  }, [matchCode]);

  useEffect(() => {
    if (!user || !match) return;
    const supabase = createClient();
    supabase
      .from("teams")
      .select("id")
      .eq("match_id", match.id)
      .eq("owner_user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          router.replace(`/team/${matchCode}`);
        } else {
          setCheckingExisting(false);
        }
      });
  }, [user, match, matchCode, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!match || !teamName.trim()) return;

    setSubmitting(true);
    setJoinError(null);

    const supabase = createClient();
    const { error } = await supabase.rpc("join_team", {
      p_match_id: match.id,
      p_team_name: teamName.trim(),
      p_members_label: membersLabel.trim() || null,
    });

    if (error) {
      setJoinError(
        error.message.includes("match is full")
          ? "This match already has 8 teams — it's full."
          : error.message
      );
      setSubmitting(false);
      return;
    }

    router.push(`/team/${matchCode}`);
  };

  if (userLoading || matchLoading) return null;

  if (matchError) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-2 px-4 py-10 text-center">
        <p className="text-lg font-semibold text-red-600">{matchError}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-green-800">{match!.name}</h1>
          {match!.course_name && (
            <p className="text-gray-500">{match!.course_name}</p>
          )}
        </div>
        <p className="text-center text-gray-600">
          Sign in to join this match as a team.
        </p>
        <GoogleSignInButton next={`/join/${matchCode}`} />
      </div>
    );
  }

  if (checkingExisting) return null;

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-10">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-green-800">{match!.name}</h1>
        {match!.course_name && (
          <p className="text-gray-500">{match!.course_name}</p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-gray-700">
            Team name
          </span>
          <input
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            required
            placeholder="The Birdie Hunters"
            className="rounded-xl border border-gray-300 px-4 py-3 text-lg"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-gray-700">
            Players (optional)
          </span>
          <input
            value={membersLabel}
            onChange={(e) => setMembersLabel(e.target.value)}
            placeholder="Mike & Dave"
            className="rounded-xl border border-gray-300 px-4 py-3 text-lg"
          />
        </label>

        {joinError && <p className="text-sm text-red-600">{joinError}</p>}

        <button
          type="submit"
          disabled={submitting || !teamName.trim()}
          className="rounded-xl bg-green-700 px-6 py-4 text-lg font-semibold text-white active:bg-green-800 disabled:opacity-50"
        >
          {submitting ? "Joining…" : "Join Match"}
        </button>
      </form>
    </div>
  );
}
