import type { Zone } from "./profile.js";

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

export const fileLink = `${buttonBase} h-7 border bg-background px-2.5 py-1 text-xs shadow-xs hover:bg-accent hover:text-accent-foreground`;

export const planActions = "my-3 flex flex-wrap items-center gap-2";

export const planActionsNote = "text-sm text-muted-foreground";

export const sessionFoot = "flex items-start justify-between gap-2";

export const refusal = "text-sm text-destructive";

export const planList = "m-0 grid list-none gap-1 p-0";

export const shell =
  "relative grid h-dvh font-sans text-foreground antialiased md:grid-cols-[18rem_1fr]";

const sidebarBase =
  "fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r bg-sidebar transition-transform md:static md:z-auto md:translate-x-0";

export const sidebar = `${sidebarBase} -translate-x-full`;

export const sidebarOpen = `${sidebarBase} translate-x-0 shadow-lg`;

export const drawerBackdrop = "fixed inset-0 z-20 bg-black/30 md:hidden";

export const sidebarTop = "flex justify-end gap-2 p-3";

export const iconButton = `inline-flex size-9 cursor-pointer items-center justify-center rounded-full border bg-background text-lg shadow-xs transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50 ${focusRing}`;

export const coachBlock = "grid justify-items-center gap-1.5 pb-4";

export const coachName = "text-sm font-medium";

export const coachMood = "text-xs text-muted-foreground";

const mascotBase =
  "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted";

export const mascot = {
  large: `${mascotBase} size-18 text-3xl max-md:hidden`,
  small: `${mascotBase} size-8 text-base`,
};

export const mascotFallback = "leading-none select-none";

export const thinkingRow = "flex items-center gap-2.5";

export const sidebarNav =
  "flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2";

export const sidebarHeading =
  "mt-4 mb-1 px-2.5 text-xs font-normal text-muted-foreground";

export const sidebarEmpty = "px-2.5 text-sm text-muted-foreground";

const planItemBase = `grid w-full cursor-pointer gap-0.5 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:bg-accent ${focusRing}`;

export const planItem = {
  idle: planItemBase,
  selected: `${planItemBase} bg-accent`,
};

export const planItemTitle = "truncate text-sm font-medium";

export const planItemMeta = "truncate text-xs text-muted-foreground";

export const statusPill = "rounded-full bg-muted px-1.5 text-[0.6875rem]";

export const sidebarFooter = "grid gap-2 border-t p-3";

export const sidebarSuunto = `${banner.ok} my-0 flex items-center justify-between gap-2 px-3 py-2`;

export const linkButton = `cursor-pointer rounded-sm text-xs underline underline-offset-4 ${focusRing}`;

export const mainPane = "flex min-h-0 min-w-0 flex-col";

export const topbar = "flex items-center justify-center gap-2 px-4 py-2.5";

export const menuButton = `${iconButton} absolute left-3 md:hidden`;

export const topbarTitle =
  "max-w-[60%] truncate rounded-full border bg-background px-3 py-1 text-sm";

export const notices = "mx-auto w-full max-w-3xl px-6 empty:hidden";

export const thread =
  "mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 pb-6";

export const planPane = "grid gap-1 pt-4";

export const planTitle = "text-2xl font-semibold tracking-tight";

export const planMeta = "text-sm text-muted-foreground";

export const rationale = "my-4 text-muted-foreground";

export const phases = "my-5";

export const phasesHeading = "mb-2 font-semibold";

export const sessionList = "grid list-disc gap-1 pl-5 text-sm";

export const week = "my-5 overflow-hidden rounded-lg border";

export const weekHeader =
  "flex items-baseline justify-between gap-3 border-b px-4 py-3";

export const weekHeading = "font-semibold";

export const weekMeta = "shrink-0 text-xs text-muted-foreground tabular-nums";

export const sessionGrid = "grid sm:grid-cols-2";

export const sessionCard =
  "grid content-start gap-1 border-b p-4 sm:odd:border-r";

export const sessionHead = "flex items-center justify-between gap-2";

export const sessionDay = "text-xs text-muted-foreground";

export const sessionPills = "flex items-center gap-1";

export const progress = {
  done: "rounded-full bg-success px-2 text-[0.7rem] text-success-foreground",
  missed:
    "rounded-full border border-destructive/40 px-2 text-[0.7rem] text-destructive",
};

export const sportPill =
  "rounded-full border px-2 text-[0.7rem] text-muted-foreground";

export const sessionTitle = "font-semibold";

export const sessionTarget =
  "flex items-baseline justify-between gap-2 text-sm";

export const sessionTargetText = "font-medium tabular-nums";

export const sessionDuration = "shrink-0 text-muted-foreground tabular-nums";

export const profile =
  "my-1.5 flex h-11 items-end gap-px overflow-hidden rounded-md bg-muted";

export const profileBar = "block";

export const zone: Record<Zone, string> = {
  1: "bg-[#a3acb9]",
  2: "bg-[#5b84b1]",
  3: "bg-[#5a9a6e]",
  4: "bg-[#d1a443]",
  5: "bg-[#d4763b]",
  6: "bg-[#b9453e]",
};

export const sessionDescription = "text-xs text-muted-foreground";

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
    "whitespace-pre-wrap rounded-lg bg-primary px-3.5 py-2.5 text-[0.9375rem] leading-normal text-primary-foreground",
  coach:
    "rounded-lg bg-muted px-3.5 py-2.5 text-[0.9375rem] leading-normal text-foreground",
};

export const block = "grid gap-3 rounded-lg border bg-background p-3 shadow-xs";

export const blockInactive = `${block} opacity-55`;

export const blockLabel = "text-[0.8125rem] font-medium";

export const checkIn = "my-1.5 text-sm text-muted-foreground";

export const blockNotice = "my-5 rounded-lg border px-4 py-3 text-sm";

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

export const chatPane = "flex min-h-0 flex-1 flex-col";

export const composerDock =
  "mx-auto grid w-full max-w-3xl gap-1.5 px-6 pt-2 pb-4";

export const composer =
  "flex items-end gap-2 rounded-3xl border bg-background py-2 pr-2 pl-4 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50";

export const composerInput =
  "max-h-48 min-h-6 flex-1 resize-none overflow-y-auto bg-transparent py-1.5 text-base outline-none [field-sizing:content] placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50";

export const sendButton =
  "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export const note = "text-center text-xs text-muted-foreground";

export const connectCard =
  "my-6 grid justify-items-center gap-3 rounded-lg border p-6 text-center shadow-xs";

export const connectTitle = "text-lg font-semibold";

export const connectText = "text-sm text-muted-foreground";

export const accountRow =
  "flex items-center justify-between gap-2 text-sm text-muted-foreground";

export const accountEmail = "min-w-0 truncate font-medium text-foreground";

export const signInCard = "my-6 grid gap-3 rounded-lg border p-6 shadow-xs";

export const signInActions = "justify-self-start";
