"use client";

import { useState } from "react";

export function ScoreEntryModal({
  holeNumber,
  onCancel,
  onConfirm,
}: {
  holeNumber: number;
  onCancel: () => void;
  onConfirm: (strokes: number) => void;
}) {
  const [strokes, setStrokes] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (confirming && strokes !== null) {
    return (
      <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center">
        <div className="w-full max-w-sm rounded-t-2xl bg-white p-6 sm:rounded-2xl">
          <p className="text-center text-xl font-semibold">
            Hole {holeNumber}: score of {strokes}
          </p>
          <p className="mt-1 text-center text-sm text-gray-500">
            This can&apos;t be changed once submitted.
          </p>
          <div className="mt-6 flex gap-3">
            <button
              onClick={() => setConfirming(false)}
              className="flex-1 rounded-xl border border-gray-300 py-4 text-lg font-semibold text-gray-700 active:bg-gray-100"
            >
              Go back
            </button>
            <button
              onClick={() => onConfirm(strokes)}
              className="flex-1 rounded-xl bg-green-700 py-4 text-lg font-semibold text-white active:bg-green-800"
            >
              Confirm
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-sm rounded-t-2xl bg-white p-6 sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <p className="text-xl font-semibold">Hole {holeNumber}</p>
          <button
            onClick={onCancel}
            className="text-sm font-medium text-gray-400"
          >
            Cancel
          </button>
        </div>

        <div className="mt-4 grid grid-cols-5 gap-3">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              onClick={() => setStrokes(n)}
              className={`aspect-square rounded-xl text-2xl font-bold ${
                strokes === n
                  ? "bg-green-700 text-white"
                  : "bg-gray-100 text-gray-800 active:bg-gray-200"
              }`}
            >
              {n}
            </button>
          ))}
        </div>

        <button
          onClick={() => setConfirming(true)}
          disabled={strokes === null}
          className="mt-6 w-full rounded-xl bg-green-700 py-4 text-lg font-semibold text-white active:bg-green-800 disabled:opacity-40"
        >
          Submit
        </button>
      </div>
    </div>
  );
}
