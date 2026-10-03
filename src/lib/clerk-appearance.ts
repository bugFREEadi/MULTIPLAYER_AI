import type { ComponentProps } from "react";
import { SignIn } from "@clerk/nextjs";

type ClerkAppearance = NonNullable<ComponentProps<typeof SignIn>["appearance"]>;

const FONT =
  'var(--font-sans), Outfit, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

/**
 * App-wide Clerk theme (ClerkProvider) — cream / ink / orange.
 * Safe for UserButton, UserProfile, OrganizationSwitcher, etc.
 */
export const clerkBaseAppearance = {
  variables: {
    colorPrimary: "#E85D33",
    colorForeground: "#141414",
    colorBackground: "#FFFCFA",
    colorMutedForeground: "#5C5A55",
    colorMuted: "#F7F5F0",
    colorInput: "#FFFCFA",
    colorInputForeground: "#141414",
    colorNeutral: "#141414",
    colorDanger: "#CD1C18",
    colorSuccess: "#2F9E8F",
    colorWarning: "#B4551F",
    borderRadius: "4px",
    fontFamily: FONT,
    fontFamilyButtons: FONT,
    fontSize: "15px",
    fontWeight: {
      normal: 400,
      medium: 500,
      bold: 600,
    },
  },
  elements: {
    card: "bg-[#FFFCFA] border border-[rgba(20,20,20,0.08)] shadow-[0_1px_2px_rgba(20,20,20,0.04),0_8px_24px_rgba(20,20,20,0.06)]",
    formButtonPrimary:
      "bg-[#E85D33] text-white font-semibold shadow-none hover:bg-[#D14E28] normal-case tracking-normal",
    formFieldLabel: "text-[#5C5A55] font-medium text-[13px]",
    formFieldInput:
      "border border-[rgba(20,20,20,0.14)] bg-[#FFFCFA] text-[#141414] placeholder:text-[#8A8780] shadow-none focus:border-[rgba(232,93,51,0.55)] focus:ring-2 focus:ring-[rgba(232,93,51,0.18)]",
    footerActionLink: "text-[#E85D33] hover:text-[#D14E28] font-medium",
    userButtonPopoverCard:
      "bg-[#FFFCFA] border border-[rgba(20,20,20,0.08)] shadow-[0_1px_2px_rgba(20,20,20,0.04),0_8px_24px_rgba(20,20,20,0.06)]",
    userButtonPopoverActionButton: "text-[#141414] hover:bg-[#F7F5F0]",
    userButtonPopoverActionButtonText: "text-[#141414]",
    userButtonPopoverFooter: "opacity-70",
    badge: "rounded-[4px]",
  },
} satisfies ClerkAppearance;

/**
 * /sign-in + /sign-up theme — base + square card + Clerk header hidden
 * (AuthShell renders its own eyebrow / title / lead and the landing "M" mark).
 * The Development mode badge is injected by a development instance and is
 * not controlled by this theme.
 */
export const clerkAppearance = {
  variables: {
    ...clerkBaseAppearance.variables,
    colorBackground: "#F7F5F0",
    colorInput: "#FFFCFA",
    borderRadius: "0px",
  },
  elements: {
    ...clerkBaseAppearance.elements,
    rootBox: "mx-auto w-full",
    cardBox: "w-full shadow-none",
    card: [
      "bg-[#F7F5F0]",
      "border border-[rgba(20,20,20,0.08)]",
      "rounded-none",
      "shadow-none",
    ].join(" "),
    headerTitle: "hidden",
    headerSubtitle: "hidden",
    header: "hidden",
    main: "gap-4",
    socialButtonsBlockButton: [
      "rounded-none",
      "border border-[rgba(20,20,20,0.14)]",
      "bg-[#FFFCFA]",
      "text-[#141414]",
      "font-medium",
      "shadow-none",
      "hover:bg-[#EFEBE3]",
    ].join(" "),
    socialButtonsBlockButtonText: "text-[#141414] font-medium",
    dividerLine: "bg-[rgba(20,20,20,0.1)]",
    dividerText: "text-[#8A8780] text-[12px] uppercase tracking-[0.12em]",
    formFieldInput: [
      "rounded-none",
      "border border-[rgba(20,20,20,0.14)]",
      "bg-[#FFFCFA]",
      "text-[#141414]",
      "placeholder:text-[#8A8780]",
      "shadow-none",
      "focus:border-[rgba(232,93,51,0.55)]",
      "focus:ring-2 focus:ring-[rgba(232,93,51,0.18)]",
    ].join(" "),
    formButtonPrimary: [
      "rounded-none",
      "bg-[#E85D33]",
      "text-white",
      "font-semibold",
      "shadow-none",
      "hover:bg-[#D14E28]",
      "normal-case",
      "tracking-normal",
    ].join(" "),
    footer: "bg-transparent",
    logoBox: "hidden",
    logoImage: "hidden",
    footerAction: "text-[#5C5A55]",
    footerActionText: "text-[#5C5A55]",
    identityPreview:
      "rounded-none border border-[rgba(20,20,20,0.08)] bg-[#F7F5F0]",
    identityPreviewText: "text-[#141414]",
    identityPreviewEditButton: "text-[#E85D33]",
    formFieldSuccessText: "text-[#2F9E8F]",
    formFieldErrorText: "text-[#CD1C18]",
    alertText: "text-[#5C5A55]",
    otpCodeFieldInput: "rounded-none border-[rgba(20,20,20,0.14)]",
    alternativeMethodsBlockButton: [
      "rounded-none",
      "border border-[rgba(20,20,20,0.14)]",
      "bg-transparent",
      "text-[#141414]",
    ].join(" "),
    badge: "rounded-none",
    footerPages: "opacity-70",
    footerPagesLink: "text-[#8A8780] hover:text-[#5C5A55]",
  },
} satisfies ClerkAppearance;
