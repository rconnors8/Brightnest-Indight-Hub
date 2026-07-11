import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { FindMatchForm } from "@/components/find-match-form";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 py-10">
      <div className="text-center">
        <h1 className="text-3xl font-extrabold text-green-800">
          ⛳ Golf Beer League Tracker
        </h1>
        <p className="mt-2 text-gray-600">
          Two-person teams. 18 holes. 30 beers. Lowest adjusted score wins.
        </p>
      </div>

      {user ? (
        <div className="flex flex-col gap-3">
          <Link
            href="/create"
            className="rounded-xl bg-green-700 px-6 py-4 text-center text-lg font-semibold text-white active:bg-green-800"
          >
            Create a Match
          </Link>
          <p className="text-center text-sm text-gray-500">
            Have a match code? Ask the team rep for the join link, or view the
            leaderboard below.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <GoogleSignInButton />
          <p className="text-center text-sm text-gray-500">
            Sign in to create a match or join as a team rep.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-gray-200 pt-6">
        <h2 className="text-sm font-semibold text-gray-700">
          View a leaderboard
        </h2>
        <FindMatchForm />
      </div>
    </div>
  );
}
