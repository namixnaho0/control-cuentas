const formatter = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });
const offset = new Intl.DateTimeFormat("en-US", { timeZone: "America/Mexico_City", timeZoneName: "longOffset" });
export const date = (value: string) => formatter.format(new Date(value));
export const number = new Intl.NumberFormat("es-MX").format;
export const stateLabel = (state: string) => state.toLowerCase().replaceAll("_", " ").replace(/^./, (character) => character.toUpperCase());
export const mexicoDay = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Mexico_City" }).format(new Date());
export const calendarDate = (value: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));

export function mexicoBoundary(day: string, end: boolean) {
  const time = end ? "23:59:59.999" : "00:00:00.000";
  const guess = new Date(`${day}T${end ? "23:00" : "06:00"}:00Z`);
  const zone = offset.formatToParts(guess).find((part) => part.type === "timeZoneName")?.value.slice(3) || "Z";
  return `${day}T${time}${zone}`;
}
