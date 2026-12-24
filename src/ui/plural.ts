/** The word for a count: "1 frame", "-1 frame" and "2 frames". Pass the plural when it is not just an s. */
export const plural = (n: number, one: string, many = `${one}s`): string => (Math.abs(n) === 1 ? one : many);
