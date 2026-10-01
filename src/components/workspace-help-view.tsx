import {
  GUEST_NOTE,
  ORG_ROLE_TABLE,
  PERSONAL_WORKSPACE,
  SEND_BLOCK_REASONS,
  SESSION_ROLES_NOTE,
  TEAM_ORGANIZATION,
  WORKSPACE_FAQ,
} from "@/lib/workspace-help";

export function WorkspaceHelpView() {
  return (
    <div data-testid="workspace-help" className="space-y-4 text-[13px] text-[#141414]">
      <section>
        <h3 className="text-[15px] font-semibold">Personal workspace</h3>
        <p className="mt-1 text-[#5C5A55]">{PERSONAL_WORKSPACE}</p>
      </section>
      <section>
        <h3 className="text-[15px] font-semibold">Team organization</h3>
        <p className="mt-1 text-[#5C5A55]">{TEAM_ORGANIZATION}</p>
      </section>
      <section>
        <h3 className="text-[15px] font-semibold">Org roles</h3>
        <p className="mt-1 text-[#5C5A55]">These manage the organization.</p>
        <table className="mt-2 w-full text-left text-[12px]">
          <thead>
            <tr className="border-b border-[#E6E2D9] text-[#8A8780]">
              <th className="py-1.5 font-medium" />
              <th className="py-1.5 font-medium">Owner</th>
              <th className="py-1.5 font-medium">Admin</th>
              <th className="py-1.5 font-medium">Member</th>
            </tr>
          </thead>
          <tbody>
            {ORG_ROLE_TABLE.map((row) => (
              <tr key={row.action} className="border-b border-[#E6E2D9]/70">
                <td className="py-1.5 pr-2">{row.action}</td>
                <td className="py-1.5">{row.owner}</td>
                <td className="py-1.5">{row.admin}</td>
                <td className="py-1.5">{row.member}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h3 className="text-[15px] font-semibold">Session roles</h3>
        <p className="mt-1 text-[#5C5A55]">{SESSION_ROLES_NOTE}</p>
      </section>
      <section>
        <h3 className="text-[15px] font-semibold">Guest</h3>
        <p className="mt-1 text-[#5C5A55]">{GUEST_NOTE}</p>
      </section>
      <section>
        <h3 className="text-[15px] font-semibold">Common confusions</h3>
        <dl className="mt-2 space-y-2">
          {WORKSPACE_FAQ.map((item) => (
            <div key={item.q}>
              <dt className="font-medium">{item.q}</dt>
              <dd className="text-[#5C5A55]">{item.a}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section data-testid="owner-cannot-send-faq">
        <h3 className="text-[15px] font-semibold">When can a session Owner not send?</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-[#5C5A55]">
          {SEND_BLOCK_REASONS.filter((reason) => reason.ownerFacing).map(
            (reason) => (
              <li key={reason.code}>{reason.ownerFaq}</li>
            )
          )}
        </ol>
      </section>
    </div>
  );
}
