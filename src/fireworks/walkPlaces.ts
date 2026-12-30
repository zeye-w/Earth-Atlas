import { LANDMARKS } from "./landmarks/index.ts";

/** Somewhere to walk to: its names, metres east and north, and how close counts as there. */
export interface Place { name: string; label: string; x: number; y: number; close: number }

const CHINESE: Readonly<Record<string, string>> = {
  "One World Trade Center": "世贸中心一号楼", "Brooklyn Bridge": "布鲁克林大桥", "Manhattan Bridge": "曼哈顿大桥", "Woolworth Building": "伍尔沃斯大楼", "8 Spruce Street": "云杉街 8 号", "40 Wall Street": "华尔街 40 号",
  "CITIC Tower (China Zun)": "中信大厦（中国尊）", "CCTV Headquarters": "中央电视台总部大楼", "China World Trade Center Tower III": "国贸三期", "Taikang Group Tower": "泰康集团大厦", "Beijing Yintai Centre": "北京银泰中心",
  "Tower Bridge": "伦敦塔桥", "The Shard": "碎片大厦", "St Paul's Cathedral": "圣保罗大教堂", "30 St Mary Axe": "圣玛丽斧街 30 号", "20 Fenchurch Street": "芬丘奇街 20 号", "White Tower": "伦敦塔白塔",
  "Shanghai Tower": "上海中心大厦", "Shanghai World Financial Center": "上海环球金融中心", "Jin Mao Tower": "金茂大厦", "Custom House": "江海关大楼", "HSBC Building": "汇丰银行大楼", "Oriental Pearl Tower": "东方明珠", "Shanghai IFC, north tower": "上海国金中心北塔", "Shanghai IFC, south tower": "上海国金中心南塔", "Peace Hotel (Sassoon House)": "和平饭店",
  "Eiffel Tower": "埃菲尔铁塔", "Arc de Triomphe": "凯旋门", "Les Invalides, Dome church": "荣军院圆顶教堂", "Grand Palais": "大皇宫", "Palais de Chaillot": "夏乐宫",
  "Tokyo Station, Marunouchi building": "东京站丸之内站房", "National Diet Building": "国会议事堂", "Tokyo International Forum, Glass Hall": "东京国际论坛大厦", "Kabuki-za": "歌舞伎座", "Wako clock building, Ginza": "银座和光钟楼",
  "HSBC Main Building": "汇丰总行大厦", "Clock Tower, Tsim Sha Tsui": "尖沙咀钟楼", "Jardine House": "怡和大厦",
  "Washington Monument": "华盛顿纪念碑", "United States Capitol": "国会大厦", "Lincoln Memorial": "林肯纪念堂", "Jefferson Memorial": "杰斐逊纪念堂", "White House": "白宫", "Church of St Mauritius": "圣毛里求斯教堂",
  "70 Pine Street": "松树街 70 号", "Oculus": "世贸中心交通枢纽（Oculus）", "The Leadenhall Building": "利德贺大厦", "Tate Modern": "泰特现代美术馆", "École Militaire": "巴黎军事学校", "Pont Alexandre III": "亚历山大三世桥",
  "Smithsonian Castle": "史密森尼城堡", "National Museum of African American History and Culture": "非裔美国人历史文化博物馆", "Queen Victoria Building": "维多利亚女王大厦", "Luna Park entrance": "月神公园入口", "Address Downtown": "迪拜市中心阿德里斯酒店", "Dubai Opera": "迪拜歌剧院",
};
/** Landmarks that the ground plans name instead of the list. */
const NAMED: Readonly<Record<string, string>> = { "eiffel-tower": "Eiffel Tower", "oriental-pearl": "Oriental Pearl Tower" };

/** The landmarks of a city that can be walked to, the nearest to its middle first. */
export function walkPlaces(city: string, reach: number, chinese: boolean, extra?: { name: string; at: readonly [number, number] }): Place[] {
  const all = (LANDMARKS[city] ?? []).map(({ name, at }) => ({ name, at }));
  if (extra && NAMED[extra.name]) all.push({ name: NAMED[extra.name], at: [extra.at[0], extra.at[1]] });
  return all.filter(({ at }) => Math.hypot(at[0], at[1]) < reach - 20).sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at))
    .map(({ name, at }) => ({ name, label: chinese ? CHINESE[name] ?? name : name, x: at[0], y: at[1], close: 75 }));
}
