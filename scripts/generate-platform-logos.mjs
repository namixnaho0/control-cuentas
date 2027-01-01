import { mkdir, writeFile } from "node:fs/promises";
import { icons as arcticons } from "@iconify-json/arcticons";
import { icons as cbi } from "@iconify-json/cbi";
import { icons as logos } from "@iconify-json/logos";
import { siCrunchyroll, siNetflix } from "simple-icons";

const directory = new URL("../public/plataformas/", import.meta.url);
const brands = [
  ["disney-plus", cbi, "disney-plus"],
  ["prime-video", cbi, "prime-video"],
  ["hbo-max", cbi, "hbo-max"],
  ["paramount-plus", cbi, "paramount-plus"],
  ["vix", arcticons, "vix"],
  ["spotify", logos, "spotify-icon"],
  ["youtube", logos, "youtube-icon"],
];

function svg(body, width, height, source) {
  return `<!-- ${source} -->\n<svg xmlns="http://www.w3.org/2000/svg" color="#ffffff" viewBox="0 0 ${width} ${height}">${body}</svg>\n`;
}

await mkdir(directory, { recursive: true });
await Promise.all([
  ...brands.map(([name, collection, key]) => {
    const { body, width, height } = collection.icons[key];
    return writeFile(new URL(`${name}.svg`, directory), svg(body, width ?? collection.width ?? 16, height ?? collection.height ?? 16, `Iconify ${collection.prefix}:${key}`));
  }),
  ...[siCrunchyroll, siNetflix].map((brand) =>
    writeFile(new URL(`${brand.slug}.svg`, directory), svg(`<path fill="#${brand.hex}" d="${brand.path}"/>`, 24, 24, `Simple Icons: ${brand.title}`)),
  ),
]);
