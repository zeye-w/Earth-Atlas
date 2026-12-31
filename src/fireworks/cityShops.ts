/**
 * Shops to look into from the pavement: pictures of eight of them, rendered by
 * scripts/shops/build.py, and what is written over their windows. Which trade
 * is where is made up; the signs name the trade, not a business.
 */
export const TRADES = ["fashion", "tailor", "bakery", "books", "flowers", "cafe", "grocer", "home"] as const;
/** One of them in the sheet: its room above what stands in the window, pixels. `eye`: metres from which the room was seen; `show`: metres of the window's height with things in it. */
export const SHOP_SHEET = { columns: 4, rows: 2, wide: 768, room: 628, window: 420, eye: 6, show: 2.4 } as const;
const SIGNS = {
  fr: ["MODE", "TAILLEUR", "BOULANGERIE", "LIBRAIRIE", "FLEURISTE", "CAFÉ", "ÉPICERIE", "MAISON & DÉCO"],
  en: ["FASHION", "TAILOR", "BAKERY", "BOOKS", "FLORIST", "COFFEE", "GROCER", "HOME & LIVING"],
  de: ["MODE", "SCHNEIDEREI", "BÄCKEREI", "BÜCHER", "BLUMEN", "CAFÉ", "LEBENSMITTEL", "WOHNEN"],
  ja: ["洋服店", "紳士服", "パン工房", "書店", "花屋", "喫茶店", "食料品店", "雑貨店"],
  zh: ["时尚女装", "男装", "面包房", "书店", "花店", "咖啡馆", "食品店", "家居馆"],
  is: ["TÍSKA", "KLÆÐSKERI", "BAKARÍ", "BÆKUR", "BLÓM", "KAFFI", "MATVÖRUR", "HEIMILI"],
  yue: ["時裝", "洋服", "麵包西餅", "書店", "花店", "冰室", "雜貨", "家居"],
} as const;
export type Tongue = keyof typeof SIGNS;
export const signsIn = (tongue: Tongue): readonly string[] => SIGNS[tongue];
/** The language of a city's signs, from the address of its plan. */
export const tongueOf = (url: string | null): Tongue => /paris|papeete/.test(url ?? "") ? "fr" : /tokyo/.test(url ?? "") ? "ja" : /beijing|shanghai/.test(url ?? "") ? "zh" : /hong-kong/.test(url ?? "") ? "yue" : /zermatt/.test(url ?? "") ? "de" : /reykjavik/.test(url ?? "") ? "is" : "en";

/** Fetches the pictures, half as large for a small screen. */
export async function loadShops(small: boolean): Promise<ImageBitmap> {
  const response = await fetch("/data/shops/shops.webp");
  if (!response.ok) throw new Error("Shops HTTP " + response.status);
  const { columns, rows, wide, room, window } = SHOP_SHEET;
  return createImageBitmap(await response.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none", ...(small ? { resizeWidth: columns * wide / 2, resizeHeight: rows * (room + window) / 2, resizeQuality: "high" } : {}) });
}

/** White letters on nothing, a line for each trade. */
export function drawSigns(tongue: Tongue): HTMLCanvasElement {
  const canvas = document.createElement("canvas"), LINE = 64;
  canvas.width = 512; canvas.height = LINE * TRADES.length;
  const context = canvas.getContext("2d")!, eastern = tongue === "ja" || tongue === "zh" || tongue === "yue";
  context.fillStyle = "#fff"; context.textAlign = "center"; context.textBaseline = "middle";
  SIGNS[tongue].forEach((sign, i) => {
    context.font = eastern ? '600 50px "Songti SC", "Noto Serif CJK SC", "Hiragino Mincho ProN", SimSun, serif' : '600 44px Georgia, "Times New Roman", serif';
    if ("letterSpacing" in context) context.letterSpacing = eastern ? "14px" : "6px";
    context.fillText(sign, 256, LINE * (i + 0.54), 490);
  });
  return canvas;
}
