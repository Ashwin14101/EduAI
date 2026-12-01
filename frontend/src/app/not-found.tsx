import Link from "next/link";

export default function NotFound() {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "60vh",
        textAlign: "center",
        padding: "2rem",
        gap: "1rem",
      }}
    >
      <h1 className="font-serif" style={{ fontSize: "2.5rem", fontWeight: 400 }}>
        Page Not Found
      </h1>
      <p style={{ color: "var(--fg-muted)", maxWidth: "420px", fontSize: "0.95rem" }}>
        The learning module or page you were looking for doesn&apos;t exist or was moved.
      </p>
      <Link href="/" className="btn btn-primary" style={{ borderRadius: "999px", padding: "8px 20px" }}>
        Return to Tutor
      </Link>
    </div>
  );
}
