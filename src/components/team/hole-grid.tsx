"use client";

import type { HoleScore } from "@/lib/supabase/types";

export function HoleGrid({
  scores,
  onOpenHole,
}: {
  scores: Map<number, HoleScore>;
  onOpenHole: (hole: number) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
      {Array.from({ length: 18 }, (_, i) => i + 1).map((hole) => {
        const score = scores.get(hole);
        return (
          <button
            key={hole}
            disabled={!!score}
            onClick={() => onOpenHole(hole)}
            className={`flex aspect-square flex-col items-center justify-center rounded-xl border text-center ${
              score
                ? "border-green-200 bg-green-50"
                : "border-gray-300 bg-white active:bg-gray-100"
            }`}
          >
            <span className="text-xs font-medium text-gray-400">
              Hole {hole}
            </span>
            {score ? (
              <span className="text-2xl font-bold text-green-800">
                {score.strokes}
              </span>
            ) : (
              <span className="text-2xl font-bold text-gray-300">+</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
