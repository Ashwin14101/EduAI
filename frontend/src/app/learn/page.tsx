"use client";

import React, { useEffect, useState } from "react";
import { OneNoteTutorWorkspace } from "@/components/onenote/OneNoteTutorWorkspace";

interface LaunchParams {
  question: string;
  lecture: boolean;
}

/**
 * Learn: the board where the AI teacher writes.
 * ?q= carries a question from the home page or top bar. ?mode=lecture starts the hands-free lecture at once.
 */
export default function LearnPage() {
  const [launch, setLaunch] = useState<LaunchParams | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setLaunch({ question: sp.get("q") ?? "", lecture: sp.get("mode") === "lecture" });
  }, []);

  if (launch === null) return null;
  return <OneNoteTutorWorkspace key={launch.question} initialPrompt={launch.question} autoLecture={launch.lecture} />;
}
