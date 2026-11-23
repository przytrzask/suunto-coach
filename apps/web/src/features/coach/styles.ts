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
