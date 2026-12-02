import { redirect } from "next/navigation";

// Explain and Learn were the same board. Old links now open Learn.
export default function ExplainPage(): never {
  redirect("/learn");
}
