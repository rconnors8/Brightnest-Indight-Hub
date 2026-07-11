"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function FindMatchForm() {
  const [code, setCode] = useState("");
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (trimmed) router.push(`/match/${trimmed}`);
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="MATCH CODE"
        maxLength={6}
        className="min-w-0 flex-1 rounded-xl border border-gray-300 px-4 py-3 text-lg uppercase tracking-widest"
      />
      <button
        type="submit"
        className="rounded-xl bg-gray-800 px-5 py-3 text-lg font-semibold text-white active:bg-gray-900"
      >
        View
      </button>
    </form>
  );
}
