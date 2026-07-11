"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/supabase/use-user";
import { generateMatchCode } from "@/lib/match-code";
import { GoogleSignInButton } from "@/components/google-sign-in-button";

export default function CreateMatchPage() {
  const { user, loading } = useUser();
  const router = useRouter();
  const [name, setName] = useState("");
  const [courseName, setCourseName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ matchCode: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;

    setSubmitting(true);
    setError(null);

    const supabase = createClient();
    let lastError: string | null = null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const matchCode = generateMatchCode();
      const { error: insertError } = await supabase.from("matches").insert({
        name: name.trim(),
        course_name: courseName.trim() || null,
        match_code: matchCode,
        owner_user_id: user.id,
      });

      if (!insertError) {
        setCreated({ matchCode });
        setSubmitting(false);
        return;
      }

      // 23505 = unique_violation on match_code; retry with a new code.
      if (insertError.code !== "23505") {
        lastError = insertError.message;
        break;
      }
      lastError = insertError.message;
    }

    setError(lastError ?? "Something went wrong. Please try again.");
    setSubmitting(false);
  };

  if (loading) return null;

  if (!user) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
        <p className="text-center text-gray-600">
          Sign in to create a match.
        </p>
        <GoogleSignInButton next="/create" />
      </div>
    );
  }

  if (created) {
    const joinUrl = `/join/${created.matchCode}`;
    const leaderboardUrl = `/match/${created.matchCode}`;

    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-10">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-green-800">Match created!</h1>
          <p className="mt-1 text-3xl font-mono tracking-widest">
            {created.matchCode}
          </p>
        </div>

        <ShareLink label="Team join link" path={joinUrl} />
        <ShareLink label="Leaderboard link" path={leaderboardUrl} />

        <button
          onClick={() => router.push(leaderboardUrl)}
          className="rounded-xl bg-green-700 px-6 py-4 text-lg font-semibold text-white active:bg-green-800"
        >
          Go to Leaderboard
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold text-green-800">Create a Match</h1>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-gray-700">
            Match name
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="Saturday Scramble"
            className="rounded-xl border border-gray-300 px-4 py-3 text-lg"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-gray-700">
            Course name (optional)
          </span>
          <input
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            placeholder="Pebble Beach"
            className="rounded-xl border border-gray-300 px-4 py-3 text-lg"
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting || !name.trim()}
          className="rounded-xl bg-green-700 px-6 py-4 text-lg font-semibold text-white active:bg-green-800 disabled:opacity-50"
        >
          {submitting ? "Creating…" : "Create Match"}
        </button>
      </form>
    </div>
  );
}

function ShareLink({ label, path }: { label: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const fullUrl =
    typeof window !== "undefined" ? `${window.location.origin}${path}` : path;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard API unavailable; user can still copy manually
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-gray-700">{label}</span>
      <div className="flex gap-2">
        <input
          readOnly
          value={fullUrl}
          className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-gray-100 px-3 py-2 text-sm"
        />
        <button
          onClick={handleCopy}
          className="rounded-xl bg-gray-800 px-4 py-2 text-sm font-semibold text-white active:bg-gray-900"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
