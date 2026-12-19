/** Only allow same-site relative paths as post-login destinations. */
export const safeNext = (n: unknown): string =>
  typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/";
