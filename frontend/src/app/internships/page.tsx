import { permanentRedirect } from "next/navigation";

// Only /internships/[slug] pages exist; a trimmed URL lands on the full feed instead of a 404.
export default function Page() {
  permanentRedirect("/discover");
}
