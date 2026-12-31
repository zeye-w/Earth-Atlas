import type { RenderQuality } from "./performance.ts";

export interface WorldLandmark {
  id:string; label:string; english:string; lon:number; lat:number; height:number;
  radius:number; native?:readonly [string,number];
}

// Codriver origins and dimensions come from the local CC BY manifests.
// Radius covers the mapped core, not the entire surrounding plaza.
const models: [string,string,string,number,number,number,number][] = [
  ["paris-tour-eiffel", "巴黎 · 埃菲尔铁塔", "Tour Eiffel", 2.294498492540051, 48.85826056721498, 330, 80],
  ["paris-arc-de-triomphe", "巴黎 · 凯旋门", "Arc de Triomphe", 2.2950404519841263, 48.87377871888875, 50.2, 25],
  ["paris-notre-dame", "巴黎 · 巴黎圣母院", "Notre-Dame de Paris", 2.3498344847494415, 48.85289778949129, 96, 67],
  ["paris-louvre", "巴黎 · 卢浮宫", "Palais du Louvre", 2.335852, 48.861014, 54.0, 308],
  ["colosseum", "罗马 · 斗兽场", "Colosseum", 12.49229914, 41.89019898, 48.5, 90],
  ["pantheon-rome", "罗马 · 万神殿", "Pantheon", 12.47683355, 41.898555, 44, 34],
  ["parthenon", "雅典 · 帕特农神庙", "Parthenon (Acropolis)", 23.72661765, 37.97150335, 18.0, 36],
  ["brandenburg-gate", "柏林 · 勃兰登堡门", "Brandenburg Gate", 13.37770245, 52.516274925, 26.0, 32],
  ["berlin-fernsehturm", "柏林 · 柏林电视塔", "Berlin Fernsehturm", 13.4094213, 52.52081975, 368.0, 18],
  ["london-eye", "伦敦 · 伦敦眼", "London Eye", -0.1196765, 51.5033416, 135.2, 27],
  ["palace-of-westminster", "伦敦 · 威斯敏斯特宫", "Palace of Westminster and Elizabeth Tower", -0.1245759, 51.4993173, 120.8, 128],
  ["the-shard", "伦敦 · 碎片大厦", "The Shard", -0.0865, 51.5045, 309.6, 36],
  ["cn-tower", "多伦多 · 加拿大国家电视塔", "CN Tower", -79.3870872, 43.6425888, 553.3, 31],
  ["washington-monument", "华盛顿 · 华盛顿纪念碑", "Washington Monument", -77.0352426, 38.8894753, 169.3, 14],
  ["united-states-capitol", "华盛顿 · 美国国会大厦", "United States Capitol", -77.0090014, 38.8898134, 87.8, 104],
  ["white-house", "华盛顿 · 白宫", "White House", -77.0365525, 38.8976673, 26.4, 48],
  ["gateway-arch", "圣路易斯 · 大拱门", "Gateway Arch", -90.18496865, 38.6246122, 192.0, 98],
  ["transamerica-pyramid", "旧金山 · 泛美金字塔", "Transamerica Pyramid", -122.4027858, 37.7951663, 260, 32],
  ["willis-tower", "芝加哥 · 威利斯大厦", "Willis Tower", -87.6358, 41.8789, 527, 48],
  ["atomium", "布鲁塞尔 · 原子球塔", "Atomium", 4.34151995, 50.894925, 102, 50],
  ["cologne-cathedral", "科隆 · 科隆大教堂", "Cologne Cathedral", 6.95833, 50.94139, 157.2, 68],
  ["belem-tower", "里斯本 · 贝伦塔", "Belém Tower", -9.2159, 38.6917215, 30, 25],
];

// The same local origins as cityViews.ts, converted from the hand-built models' ENU offsets.
const originals: [string,number,string,string,string,number,number,number,number][] = [
  ["beijing",0,"citic","北京 · 中国尊","CITIC Tower",116.46024,39.9115,528,34],
  ["beijing",1,"cctv","北京 · 央视总部大楼","CCTV Headquarters",116.45797,39.91381,234,87],
  ["beijing",2,"china-world","北京 · 国贸三期","China World Tower",116.45237,39.91098,330,26],
  ["shanghai",0,"shanghai-tower","上海 · 上海中心","Shanghai Tower",121.50128,31.23557,632,51],
  ["shanghai",1,"swfc","上海 · 环球金融中心","Shanghai World Financial Center",121.50304,31.23658,492,40],
  ["shanghai",2,"jin-mao","上海 · 金茂大厦","Jin Mao Tower",121.5014,31.23725,421,42],
  ["shanghai",-1,"oriental-pearl","上海 · 东方明珠","Oriental Pearl Tower",121.49981,31.23969,468,60],
  ["tokyo",0,"tokyo-tower","东京 · 东京塔","Tokyo Tower",139.74544,35.65859,333,63],
  ["new-york",0,"one-world","纽约 · 世贸中心一号楼","One World Trade Center",-74.01319,40.713,541,45],
  ["new-york",1,"liberty","纽约 · 自由女神像","Statue of Liberty",-74.04455,40.68926,93,48],
  ["hong-kong",0,"bank-of-china","香港 · 中银大厦","Bank of China Tower",114.16157,22.27927,367,34],
  ["hong-kong",1,"ifc","香港 · 国际金融中心二期","Two IFC",114.15928,22.28530,412,36],
  ["hong-kong",2,"icc","香港 · 环球贸易广场","International Commerce Centre",114.16022,22.30338,484,52],
  ["dubai",0,"burj-khalifa","迪拜 · 哈利法塔","Burj Khalifa",55.27414,25.19721,828,80],
  ["dubai",1,"museum-of-the-future","迪拜 · 未来博物馆","Museum of the Future",55.28181,25.21909,77,66],
  ["sydney",0,"opera-house","悉尼 · 悉尼歌剧院","Sydney Opera House",151.21516,-33.85702,67,84],
  ["sydney",1,"harbour-bridge","悉尼 · 海港大桥","Sydney Harbour Bridge",151.21068,-33.85228,82,290],
  ["sydney",2,"sydney-tower","悉尼 · 悉尼塔","Sydney Tower",151.20895,-33.87050,309,20],
  ["reykjavik",0,"hallgrimskirkja","雷克雅未克 · 哈尔格林姆教堂","Hallgrímskirkja",-21.92691,64.14194,75,56],
  ["reykjavik",2,"harpa","雷克雅未克 · 哈帕音乐厅","Harpa",-21.93279,64.15040,43,60],
  ["manchester",0,"manchester-town-hall","曼彻斯特 · 市政厅","Manchester Town Hall",-2.24470,53.47935,85,60],
  ["manchester",2,"beetham-tower","曼彻斯特 · 比瑟姆塔","Beetham Tower",-2.25033,53.47550,169,28],
  ["manchester",11,"old-trafford","曼彻斯特 · 老特拉福德球场","Old Trafford",-2.29139,53.46306,47,125],
];
export const landmarks: WorldLandmark[] = [
  ...models.map(([id,label,english,lon,lat,height,radius])=>({id,label,english,lon,lat,height,radius})),
  ...originals.map(([city,index,id,label,english,lon,lat,height,radius]):WorldLandmark=>
    ({id,label,english,lon,lat,height,radius,native:[city,index]})),
];

export function detailAt(site:WorldLandmark, distance:number, quality:RenderQuality, near:boolean) {
  const limit=Math.max(550,site.height*3.8,site.radius*7);
  const threshold=limit*(quality==="eco" ? .7 : quality==="high" ? 1.5 : 1);
  return distance<threshold*(near ? 1.25 : 1) ? "near" : "far";
}

export function framing(site:WorldLandmark, close:boolean) {
  const extent=Math.max(site.height,site.radius*2.4);
  return close ? Math.max(85,site.radius*1.7,site.height*.65) : Math.max(180,extent*1.85,site.height*2.65);
}

// Initial camera targets, metres sampled from Terrarium z14 at the model origins.
// Streamed terrain takes precedence once the destination is loaded.
export const initialGrade:Record<string,number> = {
  "paris-tour-eiffel":40,"paris-arc-de-triomphe":65,"paris-notre-dame":41,"paris-louvre":47,
  colosseum:34,"pantheon-rome":29,parthenon:146,"brandenburg-gate":39,"berlin-fernsehturm":40,
  "london-eye":0,"palace-of-westminster":3,"the-shard":2,"cn-tower":83,"washington-monument":12,
  "united-states-capitol":22,"white-house":18,"gateway-arch":136,"transamerica-pyramid":5,
  "willis-tower":181,atomium:57,"cologne-cathedral":55,"belem-tower":1,citic:51,cctv:47,
  "china-world":43,"shanghai-tower":3,swfc:8,"jin-mao":19,"oriental-pearl":9,"tokyo-tower":48,
  "one-world":9,liberty:4,
  "bank-of-china":20,"ifc":5,"icc":6,"burj-khalifa":8,"museum-of-the-future":8,"opera-house":4,"harbour-bridge":0,"sydney-tower":24,"hallgrimskirkja":38,"harpa":4,"manchester-town-hall":38,"beetham-tower":33,"old-trafford":27,
};
