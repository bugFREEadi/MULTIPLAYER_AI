import { permanentRedirect } from "next/navigation";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Old workspace URL. Team settings lives at /settings/team. */
export default async function OrganizationSettingsRedirect({
  searchParams,
}: PageProps) {
  const sp = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) {
      for (const item of value) params.append(key, item);
    }
  }
  const qs = params.toString();
  permanentRedirect(qs ? `/settings/team?${qs}` : "/settings/team");
}
