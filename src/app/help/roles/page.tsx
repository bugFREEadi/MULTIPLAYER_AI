import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import {
  CapabilityMatrix,
  CapabilityMatrixLegend,
  RoleCardsGrid,
} from "@/components/roles/capability-matrix";
import {
  ACCESS_FAQ,
  ADMIN_VIEWS_RECORDED,
  FIGMA_ANALOGY,
  TWO_LAYERS,
  WHO_CAN_SEE,
} from "@/lib/workspace-help";
import {
  MarketingAccent,
  MarketingPageShell,
  PageCtaRow,
} from "@/components/landing/marketing-page-shell";
import { WorkspaceHelpView } from "@/components/workspace-help-view";

export const metadata: Metadata = {
  title: "Roles & permissions",
  description:
    "What every Multiplayer AI session role can do — drive the agent, approve checkpoints, or watch and audit.",
};

const FAQ = [
  {
    q: "Why can't I take control?",
    a: "Your role may not be eligible (Reviewer, Observer, Auditor), the session may be Locked by the Owner, or you may be in a 30-second cooldown after a denied request.",
  },
  {
    q: "Can someone take control away from the Owner?",
    a: "Only if the Owner approves a request, hands control over, or the session is in Open mode. The Owner can always reclaim instantly in any mode.",
  },
  {
    q: "Does driving let me approve checkpoints?",
    a: "No. Holding the pen does not grant checkpoint approval. Only the role named in the policy can resolve it, and Observer and Auditor never can.",
  },
  {
    q: "What happens if the driver goes idle?",
    a: "In Request mode, if a request's 60s window ends and the controller has been idle 2+ minutes (no activity and not present), the oldest pending request auto-grants.",
  },
  {
    q: "How do I change someone's role?",
    a: "The session Owner invites people, changes roles, completes the session, and reopens it. Pilot can drive, but cannot do those.",
  },
] as const;

export default function HelpRolesPage() {
  return (
    <MarketingPageShell
      layout="wide"
      eyebrow="PLATFORM"
      title={
        <>
          Roles &amp; <MarketingAccent>permissions</MarketingAccent>
        </>
      }
      lead="Every Multiplayer AI session has clear roles — who can drive the agent, who can approve risky steps, and who can only watch or audit."
      headerActions={
        <>
          <Link
            href="/sign-up"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Get started
          </Link>
          <Link
            href="/security"
            className={cn(
              buttonVariants({ size: "lg", variant: "outline" }),
              "outline-on-dark rounded-none font-semibold"
            )}
          >
            Security
          </Link>
        </>
      }
      cta={
        <PageCtaRow
          headline="Ready to run governed AI sessions?"
          primary={{ label: "Get started", href: "/sign-up" }}
          secondary={{ label: "Security", href: "/security" }}
          tertiary={{ label: "Back to home", href: "/" }}
          showHome={false}
        />
      }
    >
      <section
        id="who-can-see"
        data-testid="who-can-see-help"
        className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-20 sm:pt-8"
      >
        <Container>
          <header className="mb-8 max-w-[40rem]">
            <h2 className="page-h2">Who can see a session?</h2>
            <p className="page-body mt-3">
              A session lives in one workspace. General access works like a Figma share dialog.
            </p>
          </header>
          <table className="mb-8 w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-2 pr-4">Figma</th>
                <th className="py-2">Here</th>
              </tr>
            </thead>
            <tbody>
              {FIGMA_ANALOGY.map((row) => (
                <tr key={row.figma}>
                  <td className="py-1 pr-4">{row.figma}</td>
                  <td className="py-1">{row.here}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="mb-8 w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-2 pr-4">Layer</th>
                <th className="py-2 pr-4">Decides</th>
                <th className="py-2">Values</th>
              </tr>
            </thead>
            <tbody>
              {TWO_LAYERS.map((row) => (
                <tr key={row.layer}>
                  <td className="py-1 pr-4">{row.layer}</td>
                  <td className="py-1 pr-4">{row.decides}</td>
                  <td className="py-1">{row.values}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="mb-8 w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-2 pr-4" />
                <th className="py-2 pr-4">Private session</th>
                <th className="py-2">Team session</th>
              </tr>
            </thead>
            <tbody>
              {WHO_CAN_SEE.map((row) => (
                <tr key={row.who}>
                  <td className="py-1 pr-4">{row.who}</td>
                  <td className="py-1 pr-4">{row.private}</td>
                  <td className="py-1">{row.team}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mb-8 text-sm text-[#5C5A55]" data-testid="admin-views-recorded">
            {ADMIN_VIEWS_RECORDED}
          </p>
          <dl className="space-y-4">
            {ACCESS_FAQ.map((item) => (
              <div key={item.q}>
                <dt className="font-medium">{item.q}</dt>
                <dd className="text-[#5C5A55]">{item.a}</dd>
              </div>
            ))}
          </dl>
        </Container>
      </section>

      <section
        id="workspaces"
        data-testid="workspaces-help"
        className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-20 sm:pt-8"
      >
        <Container>
          <header className="mb-8 max-w-[40rem]">
            <h2 className="page-h2">Workspaces, organizations, and guests</h2>
          </header>
          <WorkspaceHelpView />
        </Container>
      </section>

      <section className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-20 sm:pt-8">
        <Container>
          <header className="mb-10 max-w-[40rem]">
            <h2 className="page-h2">Six roles</h2>
            <p className="page-body mt-3">
              Who each seat is for — and what they can and cannot do.
            </p>
          </header>
          <RoleCardsGrid />
        </Container>
      </section>

      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <header className="mb-6 max-w-[40rem]">
            <h2 className="page-h2">Capability matrix</h2>
            <p className="page-body mt-3">
              Sourced from the same rules the server enforces — including
              controller and control-mode conditions from take-control v2.
            </p>
          </header>
          <CapabilityMatrixLegend />
          <div className="mt-6 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[#F7F5F0] p-3 sm:p-4">
            <CapabilityMatrix />
          </div>
        </Container>
      </section>

      <section
        data-testid="take-control-how"
        className="bg-[var(--bg-soft)] py-16 sm:py-20"
      >
        <Container>
          <header className="mb-10 max-w-[40rem]">
            <h2 className="page-h2">How take control works</h2>
            <p className="page-body mt-3">
              Role is permanent permission. Controller is who holds the pen —
              separate from role, and never rewritten by control actions.
            </p>
          </header>
          <div className="grid gap-4 md:grid-cols-3">
            {(
              [
                {
                  title: "Open",
                  body: "Owner, Pilot, and Co-Pilot can take control instantly. No approval needed.",
                },
                {
                  title: "Request (default)",
                  body: "Owner takes instantly. Pilot / Co-Pilot request; the controller (or Owner) approves or denies with a 60s countdown.",
                },
                {
                  title: "Locked",
                  body: "Only the Owner can take or hand off. Others see “Locked by Owner” — no Take or Request.",
                },
              ] as const
            ).map((m) => (
              <div
                key={m.title}
                className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] p-5"
              >
                <h3 className="text-[15px] font-semibold text-[var(--foreground)]">
                  {m.title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                  {m.body}
                </p>
              </div>
            ))}
          </div>
          <ul className="mt-8 max-w-[42rem] list-disc space-y-2 pl-5 text-[14px] leading-relaxed text-[var(--muted-foreground)]">
            <li>
              <span className="text-[var(--foreground)]">60s + idle auto-grant:</span>{" "}
              if a request expires and the controller has been idle 2+ minutes
              (no activity and not present), the oldest pending request
              auto-grants.
            </li>
            <li>
              <span className="text-[var(--foreground)]">Owner override:</span>{" "}
              Owner can reclaim or revoke anyone in any mode.
            </li>
            <li>
              <span className="text-[var(--foreground)]">Pilot revoke:</span> a
              Pilot may revoke only a Co-Pilot controller — never the Owner or
              another Pilot.
            </li>
            <li>
              <span className="text-[var(--foreground)]">
                Controller is not approver:
              </span>{" "}
              driving does not grant checkpoint resolution — policies still use{" "}
              <code className="font-mono text-[12px]">required_role</code>.
            </li>
          </ul>
        </Container>
      </section>

      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <h2 className="page-h2">FAQ</h2>
          <dl className="mt-8 max-w-[42rem] space-y-6">
            {FAQ.map((item) => (
              <div key={item.q}>
                <dt className="text-[15px] font-semibold text-[var(--foreground)]">
                  {item.q}
                </dt>
                <dd className="mt-1.5 text-[14px] leading-relaxed text-[var(--muted-foreground)]">
                  {item.a}
                </dd>
              </div>
            ))}
          </dl>
        </Container>
      </section>
    </MarketingPageShell>
  );
}
