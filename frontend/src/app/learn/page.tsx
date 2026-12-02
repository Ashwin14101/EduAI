"use client";

import React, { useEffect, useState } from "react";
import { OneNoteTutorWorkspace } from "@/components/onenote/OneNoteTutorWorkspace";

/** Learn: the board where the AI teacher writes. A question from the home page or top bar arrives as ?q=. */
export default function LearnPage() {
  const [question, setQuestion] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    setQuestion(q ?? "");
  }, []);

  if (question === null) return null;
  return <OneNoteTutorWorkspace key={question} initialPrompt={question} />;
}
