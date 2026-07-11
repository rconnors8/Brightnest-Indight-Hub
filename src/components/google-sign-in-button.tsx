"use client";

import { createClient } from "@/lib/supabase/client";

export function GoogleSignInButton({
  next = "/",
  className,
  children,
}: {
  next?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const handleSignIn = async () => {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          next
        )}`,
      },
    });
  };

  return (
    <button
      onClick={handleSignIn}
      className={
        className ??
        "w-full rounded-xl bg-green-700 px-6 py-4 text-lg font-semibold text-white active:bg-green-800"
      }
    >
      {children ?? "Sign in with Google"}
    </button>
  );
}
