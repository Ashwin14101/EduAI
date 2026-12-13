"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OneNoteTutorWorkspace } from "@/components/onenote/OneNoteTutorWorkspace";

function LearnContent() {
  const searchParams = useSearchParams();
  const question = searchParams.get("q") ?? "";
  const packId = searchParams.get("pack") ?? "";
  // Accept both lecture spellings: ?mode=lecture (home page, materials) and ?lecture=1 (roadmaps, interviews).
  const isLecture = searchParams.get("mode") === "lecture" || searchParams.get("lecture") === "1";

  return (
    <div style={{ position: "relative", zIndex: 10 }}>
      <OneNoteTutorWorkspace
        key={`${question}::${packId}::${isLecture ? "1" : "0"}`}
        initialPrompt={question}
        initialPackId={packId}
        initialLecture={isLecture}
      />
    </div>
  );
}

/** Learn: the board where the AI teacher writes. A question from the home page or top bar arrives as ?q=. */
export default function LearnPage() {
  return (
    <Suspense fallback={null}>
      <LearnContent />
    </Suspense>
  );
}