"use client";

import Link from "next/link";
import { useUser } from "@/lib/supabase/use-user";
import { SignOutButton } from "@/components/sign-out-button";

export function SiteHeader() {
  const { user, loading } = useUser();

  return (
    <header className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-white/90 px-4 py-3 backdrop-blur">
      <Link href="/" className="text-lg font-bold text-green-800">
        ⛳ Beer League
      </Link>
      {!loading && (
        <div className="flex items-center gap-3">
          {user ? (
            <>
              <span className="max-w-[9rem] truncate text-sm text-gray-500">
                {user.email}
              </span>
              <SignOutButton />
            </>
          ) : (
            <Link href="/" className="text-sm font-medium text-green-700">
              Sign in
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
