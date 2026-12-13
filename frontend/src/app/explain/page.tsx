import { redirect } from "next/navigation";

// Explain and Learn are the same board. Forward query parameters (?q=, ?pack=, ?lecture=) cleanly.
export default async function ExplainPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<never> {
  const params = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === "string") qs.set(k, v);
    else if (Array.isArray(v) && v[0]) qs.set(k, v[0]);
  }
  const suffix = qs.toString();
  redirect(suffix ? `/learn?${suffix}` : "/learn");
}
