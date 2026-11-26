export const page =
  "mx-auto my-8 max-w-2xl px-4 font-sans text-foreground antialiased";

export const heading = "mb-6 text-3xl font-semibold tracking-tight";

export const subheading = "mb-3 mt-10 text-xl font-semibold";

const bannerBase = "my-3 rounded-lg px-4 py-3 text-sm";

export const banner = {
  neutral: `${bannerBase} bg-muted text-muted-foreground`,
  ok: `${bannerBase} bg-success text-success-foreground`,
  warn: `${bannerBase} bg-warning text-warning-foreground`,
};

export const bannerRow = `${banner.ok} flex items-center justify-between gap-4`;

export const link = "font-medium underline underline-offset-4";

export const form = "my-6 grid gap-4";

export const field = "grid gap-2";

export const label = "text-sm font-medium leading-none";

const focusRing =
  "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:border-ring";

export const control = `w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

const buttonBase = `inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 ${focusRing}`;

export const button = {
  danger: `${buttonBase} bg-destructive text-white shadow-xs hover:bg-destructive/90`,
  primary: `${buttonBase} bg-primary text-primary-foreground shadow-xs hover:bg-primary/90`,
  secondary: `${buttonBase} border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground`,
};

export const refusal = "text-sm text-destructive";

export const planList = "grid list-none gap-2 p-0";

const planButtonBase = `w-full cursor-pointer rounded-lg border bg-card px-4 py-3 text-left text-sm text-card-foreground shadow-xs transition-colors hover:bg-accent ${focusRing}`;

export const planButton = {
  idle: `${planButtonBase} border-border`,
  selected: `${planButtonBase} border-ring`,
};

export const rationale = "my-4 text-muted-foreground";

export const week = "my-5";

export const weekHeading = "mb-2 font-semibold";

export const sessionList = "grid list-disc gap-1 pl-5 text-sm";

export const dialog =
  "m-auto bg-transparent p-0 open:flex items-center justify-center backdrop:bg-transparent";

export const backdrop = "fixed inset-0 bg-black/50";

export const panel =
  "relative mx-4 grid w-full max-w-sm gap-4 rounded-lg border bg-background p-6 shadow-lg";

export const dialogTitle = "text-lg font-semibold leading-none";

export const dialogDescription = "text-sm text-muted-foreground";

export const dialogActions = "flex justify-end gap-2";

export const trigger = `inline-flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-left text-base shadow-xs transition-[color,box-shadow] ${focusRing}`;

export const popoverBackdrop = "fixed inset-0";

export const popoverPanel =
  "z-10 rounded-md border bg-popover p-3 text-popover-foreground shadow-md outline-none";

export const listItems =
  "z-10 w-(--button-width) overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-none";

export const listItem =
  "cursor-pointer rounded-sm px-2 py-1.5 text-sm outline-none data-[active]:bg-accent data-[active]:text-accent-foreground";

const chipBase = `inline-flex size-10 cursor-pointer items-center justify-center rounded-md border text-sm font-medium shadow-xs transition-colors ${focusRing}`;

export const chip = {
  idle: `${chipBase} bg-background hover:bg-accent hover:text-accent-foreground`,
  selected: `${chipBase} border-primary bg-primary text-primary-foreground`,
};

export const chat = "my-6 grid gap-3";

export const chatEntry = {
  athlete: "grid max-w-[85%] justify-self-end",
  coach: "grid max-w-[85%] justify-self-start gap-2",
};

export const who = "text-xs text-muted-foreground";

export const bubble = {
  athlete:
    "rounded-lg bg-primary px-3.5 py-2.5 text-[0.9375rem] leading-normal text-primary-foreground",
  coach:
    "rounded-lg bg-muted px-3.5 py-2.5 text-[0.9375rem] leading-normal text-foreground",
};

export const block = "grid gap-3 rounded-lg border bg-background p-3 shadow-xs";

export const blockInactive = `${block} opacity-55`;

export const blockLabel = "text-[0.8125rem] font-medium";

export const choices = "flex flex-wrap gap-2";

export const row = "flex flex-wrap items-center gap-2";

const smallButtonBase = `inline-flex cursor-pointer items-center justify-center rounded-md border px-3 py-1.5 text-sm font-medium shadow-xs transition-colors disabled:pointer-events-none ${focusRing}`;

export const smallButton = {
  idle: `${smallButtonBase} bg-background hover:bg-accent hover:text-accent-foreground`,
  primary: `${smallButtonBase} border-primary bg-primary text-primary-foreground hover:bg-primary/90`,
};

export const stepper =
  "inline-flex items-center rounded-md border shadow-xs [&>button]:size-9 [&>button]:cursor-pointer [&>button]:text-lg";

export const stepperValue = "min-w-12 text-center font-semibold tabular-nums";

export const summary =
  "m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm [&>dt]:text-muted-foreground [&>dd]:m-0 [&>dd]:font-medium";

export const status = "text-sm text-muted-foreground";

export const composer =
  "sticky bottom-0 flex gap-2 border-t bg-background py-3";

export const note = "text-xs text-muted-foreground";

export const connectCard =
  "my-6 grid justify-items-center gap-3 rounded-lg border p-6 text-center shadow-xs";

export const connectTitle = "text-lg font-semibold";

export const connectText = "text-sm text-muted-foreground";

export const accountRow =
  "-mt-3 mb-4 flex items-center justify-between gap-3 text-sm text-muted-foreground";

export const accountEmail = "font-medium text-foreground";

export const signInCard = "my-6 grid gap-3 rounded-lg border p-6 shadow-xs";

export const signInActions = "justify-self-start";
