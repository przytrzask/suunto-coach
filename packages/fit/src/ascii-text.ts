const FILE_NAME_MAX = 80;

export const asciiText = (text: string, maxLength: number): string =>
  text
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[×✕]/gu, "x")
    .replaceAll(/[–—−]/gu, "-")
    .replaceAll(/[’‘]/gu, "'")
    .replaceAll(/[^\u0020-\u007E]/gu, "")
    .replaceAll(/\s+/gu, " ")
    .trim()
    .slice(0, maxLength)
    .trim();

export const safeFileName = (text: string, fallback: string): string => {
  const name = asciiText(
    text.replaceAll(/[\\/:*?"<>|,;]/gu, " "),
    FILE_NAME_MAX
  )
    .replace(/[. ]+$/u, "")
    .replace(/^[. ]+/u, "");

  return name === "" ? fallback : name;
};
