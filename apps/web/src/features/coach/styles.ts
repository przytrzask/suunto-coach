export const page =
  "mx-auto my-8 max-w-2xl px-4 font-sans text-neutral-900 antialiased";

export const heading = "mb-6 text-3xl font-semibold tracking-tight";

export const subheading = "mb-3 mt-10 text-xl font-semibold";

const bannerBase = "my-3 rounded-lg px-4 py-3 text-sm";

export const banner = {
  neutral: `${bannerBase} bg-slate-100 text-slate-800`,
  ok: `${bannerBase} bg-emerald-50 text-emerald-900`,
  warn: `${bannerBase} bg-amber-50 text-amber-900`,
};

export const bannerRow = `${banner.ok} flex items-center justify-between gap-4`;

export const link = "font-medium underline underline-offset-2";

export const form = "my-6 grid gap-4";

export const field = "grid gap-1";

export const label = "text-sm font-medium text-neutral-700";

export const control =
  "rounded-md border border-neutral-300 bg-white px-3 py-2 text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff1493]";

const buttonBase =
  "cursor-pointer rounded-md px-4 py-2 text-base font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff1493] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export const button = {
  danger: `${buttonBase} bg-red-600 text-white hover:bg-red-700`,
  primary: `${buttonBase} bg-neutral-900 text-white hover:bg-neutral-700`,
  secondary: `${buttonBase} border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100`,
};

export const refusal = "text-sm text-red-700";

export const planList = "grid list-none gap-2 p-0";

const planButtonBase =
  "w-full cursor-pointer rounded-md border bg-white px-4 py-3 text-left text-sm transition hover:bg-neutral-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff1493]";

export const planButton = {
  idle: `${planButtonBase} border-neutral-200`,
  selected: `${planButtonBase} border-[#ff1493]`,
};

export const rationale = "my-4 text-neutral-700";

export const week = "my-5";

export const weekHeading = "mb-2 font-semibold";

export const sessionList = "grid list-disc gap-1 pl-5 text-sm";

export const dialog =
  "m-auto bg-transparent p-0 open:flex items-center justify-center backdrop:bg-transparent";

export const backdrop = "fixed inset-0 bg-black/40";

export const panel = "relative mx-4 max-w-sm rounded-lg bg-white p-6 shadow-xl";

export const dialogTitle = "mb-2 text-lg font-semibold";

export const dialogDescription = "mb-5 text-sm text-neutral-600";

export const dialogActions = "flex justify-end gap-2";
