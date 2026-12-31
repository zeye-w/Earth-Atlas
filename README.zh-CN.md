<div align="center">

# TerraScope · 数字地球

**在浏览器中探索的交互式三维数字地球：用开放数据融合地球科学、天文、卫星、自然灾害和全球基础设施，还有可以走进去的三维城市。**

[English](README.md) · 简体中文

[**在线体验 →**](https://earth-atlas.edwardlab.workers.dev/)

[![CI](https://github.com/zeye-w/Earth-Atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/zeye-w/Earth-Atlas/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![CesiumJS](https://img.shields.io/badge/CesiumJS-1.146-6caddf)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

![TerraScope：实时日照、城市夜光与图层面板](docs/screenshots/hero.jpg)

</div>

## 亮点

- **此刻真实的地球**：按当前 UTC 时间计算日照，白天是 NASA Blue Marble 影像，夜晚是 Black Marble 城市灯光；地震、极光、云图、气温、台风和航班来自开放数据源。
- **三维城市**：从北京到大溪地共 15 个精细城市模型，可看白天、黄昏和夜晚，天气与季节跟随当下；还有全球三维视图，凡是 OpenStreetMap 有数据的地方，都能看到街道、建筑和地形。
- **街头漫步**：用键盘、鼠标或触屏走在街上，身边有行人、车流、店铺和声音。
- **从地面一直到冥王星**：卫星与星链、近地空间结构、带 NASA LOLA 真实地形的月球，以及按比例呈现的整个太阳系。
- **属于你所在地的天文**：月相、日食月食、流星雨和“今晚天空”，全部在浏览器中计算。
- **表演与电影模式**：在三维城市上空放烟花，从真实发射场观看虚拟火箭发射，或一键把整个网站连播成一部片子。
- **今日看点**：顶部栏的卡片从实时数据中挑出此刻值得看的事件，如强台风、即将发射的火箭、大地震、地磁暴、强耀斑或近距离飞掠的小行星，点击即可查看。
- **时间回溯**：回放过去 24 小时、7 天或 30 天，也可查看未来一天。
- **尊重数据边界**：不编造数据。数据源不可用时，图层会明确提示并停止绘制；预测、推算和示意内容均有标注。
- **轻快、开放**：按需渲染、自动调节画质、图层用到才加载；支持简体中文和英文，手机也能用。无需 API Key。

## 功能展示

<table>
<tr>
<td width="50%"><img src="docs/screenshots/night-lights.jpg" alt="夜半球城市灯光"><br><b>城市夜光</b><br>NASA Black Marble（VIIRS）夜光沿真实晨昏线显示在夜半球。只保留灯光并加上柔和光晕，底下是压暗的白天影像，看起来是同一个地球。</td>
<td width="50%"><img src="docs/screenshots/aurora.jpg" alt="极光与 Kp 面板"><br><b>极光与地磁活动</b><br>南北两极的极光帘幕，位置和亮度来自 NOAA SWPC OVATION 实时预报；面板显示当前 Kp 指数、NOAA 磁暴等级和过去 24 小时变化。</td>
</tr>
<tr>
<td><img src="docs/screenshots/tectonics.jpg" alt="地震、板块边界与火山"><br><b>地震、板块与火山</b><br>USGS 实时地震（大小表示震级，颜色表示震源深度）、Bird (2003) 板块边界（突出俯冲带）以及约 1,200 座全新世火山，点击可查看详情。</td>
<td><img src="docs/screenshots/satellites.jpg" alt="卫星与轨道"><br><b>卫星</b><br>国际空间站、天宫、哈勃和对地观测卫星沿 SGP4 预测轨道运行，可切换 60× / 300× 加速预览。<i>跟踪</i>（或直接点击卫星）会让镜头跟随卫星，并在卫星旁显示实时数据：星下点、高度、速度、航向、光照、轨道周期，以及从你所在位置看的方位、仰角和距离。<i>过境预测</i>列出未来 24 小时卫星飞过你所在位置（或任意选定地点）的时间、最高仰角、方向以及能否肉眼看到，点击即可在时间轴上查看。</td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/starlink.jpg" alt="星链星座"><br><b>星链星座</b><br>CelesTrak 提供的全部约 11,000 颗星链卫星，在后台线程中用 SGP4 每秒计算两次位置。被太阳照亮的卫星是亮点，处在地球阴影中的是暗点；能看出 53°、43°、70°、97° 几个轨道壳层，以及刚发射、排成一串的"卫星火车"。也会跟随时间轴。</td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/solar-wind.jpg" alt="太阳风与磁层"><br><b>太阳风与磁层</b><br>日地 L1 点实测的太阳风（NOAA SWPC 实时太阳风：速度、密度、行星际磁场 Bz）通过 Shue 等（1998）模型决定地球磁层顶的大小，外侧是近似的弓激波；粒子从太阳方向吹来，绕过磁层流向后方。粒子轨迹为示意并经过加速，边界大小来自实测数据。可沿时间轴回看最近约 24 小时。</td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/flights.jpg" alt="欧洲上空的实时航班"><br><b>实时航班</b><br>航空器通过 ADS-B 广播的位置由 OpenSky Network 志愿者接收站收集，定时工作流约每 15 分钟生成一次快照，再由本站 Cloudflare Worker 中转。飞机按报告高度和航向绘制；两次快照之间，巡航飞机最多继续推算 20 分钟，爬升或降落阶段最多推算 2 分钟。点击飞机可查看呼号、机型、高度和速度。覆盖范围取决于接收站分布，海洋和部分国家较稀疏；目前仅提供实时快照，不提供历史航班回放。</td>
</tr>
<tr>
<td><img src="docs/screenshots/geology.jpg" alt="地质图与查询面板"><br><b>全球地质</b><br>Macrostrat 地质图（栅格，或实验性的年代 / 岩性矢量视图）。点击地面即可列出该处的地质单元、年代和岩石类型。</td>
<td><img src="docs/screenshots/atmosphere-layers.jpg" alt="地球边缘的大气分层"><br><b>大气分层</b><br>按真实高度绘制对流层、平流层、中间层、卡门线和热层的顶部边界（美国标准大气 1976），可放大 5× / 20× 并标注为示意。</td>
</tr>
<tr>
<td><img src="docs/screenshots/timeline.jpg" alt="时间轴回放地震"><br><b>时间轴</b><br>拖动或回放过去 24 小时 / 7 天 / 30 天：晨昏线、地震（按发生顺序出现）、卫星位置和每日影像都跟随所选时刻。只有实时数据的图层（极光、云图）会明确提示，而不是显示过时的内容。</td>
<td><img src="docs/screenshots/true-color.jpg" alt="每日真彩影像"><br><b>每日真彩影像</b><br>NASA GIBS 的 NOAA-21 VIIRS 校正反射率真彩影像，显示所选日期（UTC）当天真实的云、积雪和烟尘，而不是静态的 Blue Marble。</td>
</tr>
<tr>
<td><img src="docs/screenshots/geo-labels.jpg" alt="东亚地理标注"><br><b>地理标注</b><br>大洋、海域、海峡、山脉、沙漠、平原、盆地和河流的中文标注，位置取自 Natural Earth 地理数据；自动避让重叠，拉近后显示更多。</td>
<td><img src="docs/screenshots/clouds.jpg" alt="红外卫星云图"><br><b>卫星云图</b><br>SSEC RealEarth 逐小时多卫星红外合成图，所有瓦片对齐到同一观测时次，并在面板中显示观测时间；保留约 30 天的逐小时观测，因此云层会跟随时间轴，回放时也会动起来。</td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/mobile.jpg" alt="手机上的 TerraScope" width="260"><br><sub>手机上也能用：面板变为底部抽屉，默认使用省电画质。</sub></p>

## 功能详解

顶栏有「搜索」「图层」「体验」「更多」四个入口。图层分为「地球」「太空」「人类活动」三个标签页，每页先列常用图层，其余收在「更多图层」里；三维城市、烟花、火箭、电影模式和晨昏线旅行都在「体验」里。已开启的图层以标签显示，可单独关闭或一键全部关闭。

### 三维城市

「体验」中的「三维城市」提供三种视图：区域俯瞰、**全球三维**和**城市模型**。

**城市模型。** 15 个地点各有独立的三维场景：北京、上海、香港、东京、迪拜、伦敦、曼彻斯特、巴黎、雷克雅未克、采尔马特、纽约、华盛顿、开普敦、悉尼和大溪地（帕皮提）。

- *底图*：中心约 3 公里内的建筑、道路、水面、绿地和树木，都来自随网站发布的城市数据（OpenStreetMap，经 Overture Maps），不需要 Token，也不用航拍贴图。
- *地标*：中国尊、上海中心、哈利法塔、伦敦塔桥、悉尼歌剧院等众多地标按真实位置手工建模；外形经过简化，部分比例为估计。
- *光照与天气*：可选白天、黄昏、夜晚或实时日照。季节和天气默认跟随场景时间（Open-Meteo 逐小时数据，最近 31 天），也可手动选择。
- *地形*：采尔马特建在约 33 公里见方的真实群山中，含马特洪峰；开普敦有桌山，大溪地有群山，雷克雅未克隔着海湾可见埃斯山。除采尔马特外，街道本身都是平的。
- *节日*：12 月 1 日至 1 月 6 日有圣诞树、集市和街道彩灯；春节前后北京、上海和香港挂红灯笼，还有金龙绕城飞行。
- *示意内容*：外墙、屋顶、窗后的房间、夜间灯光、车流、船只、街道设施和节日装饰均为程序生成。房屋样式只代表当地的一般面貌，不对应某一栋真实建筑。

**街头漫步。** WASD 或方向键行走，Shift 快跑，拖动画面看四周，点地面走过去；手机上用摇杆。建筑和水面会挡住去路，桥可以走，小地图帮你认路。行人、车辆和店铺均为生成内容；声音由浏览器实时合成，没有录音文件，可以静音。

**全球三维。** 在地球任意位置放大到约 9 公里以下，即可加载 OpenStreetMap 的街道和建筑，并贴合真实地形；阴影和窗户灯光随太阳变化。

- *低空漫游*：W/S/A/D 移动，Q/E 下降或上升，也可用屏幕按钮。
- *世界地标*：45 座地标可飞往、近看或自动环绕，从罗马斗兽场到加拿大国家电视塔。
- *街道生活*：树木、车流、行人、斑马线、信号灯和路灯，可按类别关闭。车流、行人、过街设施和路灯按路网模拟。
- *局限*：覆盖范围和高度精度因地区而异，缺少高度的建筑使用示意值；不是实景摄影测量。

### 表演与电影模式

- **烟花**：可在 15 个城市模型的夜空中燃放，有球形、环形和金柳三种效果，最后以齐放收尾。烟花会照亮楼面和水面，镜头可随时转动。
- **虚拟火箭发射**：从 14 个真实发射场或发射日历中的任务里选择。火箭立在带服务塔和摆臂的发射台上，经过 T−10 倒计时后点火升空，镜头跟随它穿过云层、分离助推器，可选白天或夜间。周围约 12 公里的海岸线、道路和绿地来自 OpenStreetMap。
- **电影模式**：「体验」中的一个按钮，把整个网站全屏连播：地球、气温、风暴、地震、地质、航班、光缆、三维城市、火箭发射、卫星、极光、磁层、月球、行星、太阳系，最后回到城市看烟花。每一轮换不同的地点，没有数据的场景自动略过。按 → 跳到下一个场景，按 Esc 退出并恢复原来的页面。
- **晨昏线旅行**：镜头沿日出线或日落线巡游，跟随场景时间。

烟花和火箭发射都是视觉模拟，不是真实事件、遥测数据或严格的弹道计算。

### 天文与太空

- **月球、日食月食与流星雨**：月相和月下点；未来三年的日食和月食，以及月影扫过地球的过程；十场主要流星雨；所在地或指定地点的“今晚天空”。
- **星空与太阳**：以 NASA Deep Star Maps 2020 为背景，约 1.5 万颗依巴谷亮星以清晰的光点绘制，可选星座连线；NASA SDO 五种波段的最新太阳影像，以及 NOAA GOES 的 X 射线耀斑。
- **太阳系**：行星和冥王星及其轨道、小行星带、柯伊伯带和深空探测器均按真实比例呈现，时间可加速到每秒 1、10 或 100 天。可飞往任意行星、冥王星与卡戎，以及木卫一至木卫四、土卫六和海卫一，它们都是带贴图、会自转的球体。
- **近看月球**：8K 月面影像叠加 NASA LRO LOLA 地形（474 米网格，真实比例），可降到约 18 公里高度，并可打开地形光照观察环形山。
- **近地空间结构**：轨道带与地球静止轨道环、范艾伦辐射带与南大西洋异常、地月拉格朗日点，以及从国际空间站到韦布望远镜的高度标尺。
- **小行星与探测器**：未来 60 天内飞掠到 10 倍地月距离以内的小行星及其轨迹，以及韦布、帕克、JUICE、旅行者号等探测器此刻的位置。

### 自然灾害与天气

- **自然事件**：NASA EONET 的野火、冰山、沙尘、洪水和火山。
- **热带气旋**：按强度着色的实测路径，以及 GDACS 的预测路径、不确定性范围和风圈，可沿时间轴回放。西北太平洋台风显示中文名；中文界面使用中国气象局等级，英文界面使用萨菲尔–辛普森等级。
- **全球气温**：NOAA GFS 最新分析场的 2 米气温，属于数值模式产品，不是逐点实测。
- **任意地点**：点击地面可查看附近城市、当前模式天气、海拔、时区和地质信息。

### 互联网基础设施

共五个图层，每个都标明数据的性质：

- *海底光缆*：OpenStreetMap 志愿者标注的通信光缆（ODbL），光缆上有光脉冲流动。脉冲只表示"这是一条通信线路"，属于**示意**，不代表实际流量。标注并不完整（见下方科学说明）；OSM 没有登陆站的标注，所以不显示登陆站。
- *数据中心*：OpenStreetMap 里标注为数据中心的设施；远看时点会变淡，几千个点也不会糊成一片。
- *互联网交换中心*：Wikidata（CC0）收录且有位置的交换中心。Wikidata 只给出所在城市时，用城市坐标代替，这些位置属于**推算**。
- *DNS 查询（实测）*：RIPE Atlas 探针向 13 个根服务器发起的查询。每条弧线从探针连到实际应答它的任播实例，往返延迟越长，光点飞得越慢。无法确定应答站点的查询不会显示，绝不猜测。
- *DNS 根服务器*：上述实测查询命中的实例，显示被查询次数、探针数和往返延迟中位数。不转发完整的实例清单。

### 其他功能

可跳过、可重看的 1080p 地球升空开场；在地球上显示你的位置（只在你点击时获取，不会上传）；地点与坐标搜索；可分享的场景链接（还原视角、图层、筛选条件和时间轴时刻）；全屏；尊重"减少动态效果"系统设置；省电 / 均衡 / 高清三档画质。

## 数据来源

| 图层 / 功能 | 来源 | 更新频率 |
| --- | --- | --- |
| 白天影像 | NASA GIBS：Blue Marble 地形晕渲与海底地形 | 静态 |
| 每日真彩影像 | NASA GIBS：NOAA-21 VIIRS 校正反射率 | 每日（数据完整后切换至新 UTC 日期） |
| 城市夜光 | NASA GIBS：VIIRS Black Marble 2016 | 2016 年合成（不是当晚实时灯光） |
| 极光 | NOAA SWPC：OVATION 极光实时预报 | 每 10 分钟 |
| Kp 指数 | NOAA SWPC：行星 K 指数 | 每 10 分钟 |
| 太阳风 | NOAA SWPC：L1 点实时太阳风（RTSW） | 1 分钟数据，每 10 分钟刷新 |
| 实时航班 | OpenSky Network 匿名 API；由 [Update flight snapshot](.github/workflows/flight-data.yml) 工作流生成快照，经 `/api/flights` 提供 | 约每 15 分钟（仅实时） |
| 自然事件 | NASA EONET，由 [Update natural hazards data](.github/workflows/hazard-data.yml) 工作流生成快照，经 `/api/hazards` 提供 | 每 30 分钟 |
| 热带气旋 | GDACS（预警、预测路径、不确定性范围、风圈）与 EONET 的 JTWC/NHC 路径合并，在同一份快照中 | 每 30 分钟 |
| 全球气温 | NOAA GFS 0.25° 分析场（2 米气温），由 [weather-data](.github/workflows/weather-data.yml) 工作流抽取为 1° 网格 | 每日四次 |
| 地点天气与城市模型天气 | [Open-Meteo](https://open-meteo.com/) 预报 API | 按需 |
| 发射日历 | The Space Devs：Launch Library 2，经 [Update launch calendar](.github/workflows/launch-data.yml) 工作流获取并由 `/api/launches` 提供 | 每 2 小时 |
| 发射场 | `src/launchSites.ts` 中内置的 14 个真实发射场 | 内置 |
| 地震 | USGS：GeoJSON 汇总数据 | 每 5 分钟 |
| 火山 | 史密森尼学会 GVP：*Volcanoes of the World* | 内置，由工作流刷新 |
| 板块边界 | Bird (2003) PB2002，Hugo Ahlenius / Nordpil 转换的 GeoJSON（ODC-BY） | 内置 |
| 月球、日食、行星 | 浏览器端 [astronomy-engine](https://github.com/cosinekitty/astronomy)（MIT）计算；日食结果与 NASA 星历目录误差在约一分钟内 | 按需计算 |
| 月球 | 表面：[Solar System Scope](https://www.solarsystemscope.com/textures/) 8K 贴图，基于 NASA 数据（CC BY 4.0）；地形：NASA LRO [LOLA](https://pds-geosciences.wustl.edu/missions/lro/lola.htm) LDEM_64 V3.1（公共领域） | 内置 |
| 冥王星与卫星地图 | USGS 天体地质中心整理的 NASA 新视野号、伽利略号、旅行者号与卡西尼号全球拼图（公共领域）；冥王星颜色取自 NASA/JHUAPL/SwRI（PIA11707），木卫一颜色取自 JPL（D. Seal）；由 [Moon and Pluto textures](.github/workflows/moon-textures.yml) 工作流生成 | 内置 |
| 星空背景 | NASA SVS：[Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/)（公共领域），由 [Sky layers](.github/workflows/sky-layers.yml) 工作流用其银河层与恒星层生成天空盒贴图 | 内置 |
| 亮星 | ESA 依巴谷星表（1997），经 CDS [VizieR I/239](https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=I/239) 获取，7 等以内的恒星以光点绘制 | 内置 |
| 太阳活动 | NASA SDO 最新影像（AIA 171/193/304 Å、HMI）；NOAA SWPC GOES X 射线耀斑 | 影像约每 15 分钟，耀斑每 5 分钟 |
| 近地小行星与探测器 | NASA JPL：SBDB 近距离掠过 API 和 Horizons 星历，由 [Update near-Earth space data](.github/workflows/space-data.yml) 获取，经 `/api/space` 提供 | 每日 |
| 流星雨 | International Meteor Organization：主要视觉流星雨工作列表 | 内置 |
| 卫星 | CelesTrak：GP 轨道根数（OMM JSON），由 `satellite.js` 使用 SGP4 计算 | 缓存至少 2 小时 |
| 星链星座 | CelesTrak：GP 分组 `starlink`（OMM CSV，约 1.7 MB） | 缓存至少 2 小时 |
| 云图 | SSEC / UW–Madison RealEarth：`globalir` | 每小时 |
| 地质 | Macrostrat（CC BY 4.0） | 实时瓦片与查询 |
| 城市模型与发射场周边 | OpenStreetMap 贡献者，经 Overture Maps（ODbL 1.0） | 内置，手动重建（`city-ground` 工作流） |
| 采尔马特地形 | swissALTI3D（© swisstopo）；Copernicus DEM GLO-30（© DLR e.V. 2010-2014，© Airbus Defence and Space GmbH 2014-2018，由欧盟和 ESA 通过 COPERNICUS 提供）；ESA WorldCover，经 Overture Maps（CC BY 4.0） | 内置，手动重建 |
| 开普敦、大溪地与雷克雅未克周边地形 | Copernicus DEM GLO-30 | 内置，手动重建 |
| 街上的行人 | Microsoft Rocketbox 人物模型（MIT） | 内置，手动重建（`scripts/people/build.mjs`） |
| 沿街店铺 | 本项目用 Blender 建模渲染（`scripts/shops/build.py`）；人物服装来自 Microsoft Rocketbox（MIT） | 内置，手动重建 |
| 全球三维的街道与建筑 | [OpenFreeMap](https://openfreemap.org/) / © [OpenMapTiles](https://openmaptiles.org/)，数据来自 OpenStreetMap 贡献者（ODbL 1.0） | 实时瓦片 |
| 全球三维的地形 | [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)（Terrarium） | 实时瓦片 |
| 全球三维的地标 | 22 座来自 [Codriver 3D Assets](public/models/landmarks/README.md)（CC BY 4.0），23 座为本项目建模 | 内置 |
| 近地空间结构 | IGRF-14 地磁偶极近似；地月拉格朗日点采用圆型限制性三体模型计算 | 浏览器端计算 |
| 海底光缆 | OpenStreetMap 贡献者，经 Overpass 获取（ODbL 1.0） | 内置，工作流每周刷新 |
| 数据中心 | OpenStreetMap 贡献者，经 Overpass 获取（ODbL 1.0） | 内置，工作流每周刷新 |
| 互联网交换中心 | Wikidata，经 SPARQL 获取（CC0 1.0） | 内置，工作流每周刷新 |
| DNS 查询 | RIPE Atlas 根服务器内置测量（RIPE NCC；服务条款第 4 条，商业使用需事先获得许可），经本站 Worker 中转 | 每 5 分钟（仅实时） |
| DNS 根实例 | root-servers.org：仅在服务端用于识别实际应答站点，不对外转发完整实例清单 | 按需 |
| 地理标注 | Natural Earth（公共领域） | 内置 |
| 搜索 | Open-Meteo / GeoNames；mledoze/countries（ODbL） | 按需 |

完整的数据署名和科学说明见 [docs/TECHNICAL.md](docs/TECHNICAL.md)（英文）。

## 快速开始

需要 Node.js 22 及以上版本。

```bash
npm install
npm run dev          # 启动开发服务器
npm test             # 单元测试
npm run build        # 生产构建
npm run test:e2e     # 基于构建产物的 Playwright 端到端测试（外部服务全部模拟）
```

核心地球场景和开放数据图层无需 API Key。实时影像和数据需要联网。

### 实验：录制 iPhone 实况图

顶部「实况图」入口可录制当前地球约 3 秒，选一帧作封面，然后**直接在浏览器里生成 iPhone 实况图**：不需要服务器，线上网站即可使用。画面用 WebCodecs 编码为 H.264（iOS / macOS 上的 Safari 16.4 及以上，或 Chrome），封装为带 Apple 内容标识和 still-image-time 元数据轨的 QuickTime MOV，再配一张写入相同标识的 JPEG 封面（`src/livePhotoFormat.ts`）。在 iPhone 上点「存到照片」会用分享菜单保存这两个文件；在 Mac 上把 ZIP 里的 JPG 和 MOV 一起导入「照片」即合并为一张实况图，再经 iCloud 照片同步到手机。iOS 从分享菜单保存后是否会自动合并，还需要真机确认。单元测试用 ffprobe / ExifTool 检查生成的文件；[Live Photo export](.github/workflows/live-photo.yml) 工作流在 Google Chrome 中跑完整流程，并把生成的实况图保存为构件。`tools/live-photo/` 是之前的本地服务版本，保留作参考实现和校验工具。

## 项目结构

```
src/
  App.tsx            组合各个 hook 与面板
  hooks/             Viewer、渲染画质、图层设置、实时数据轮询
  layers/            每个地图图层一个 hook（夜光、极光、地震、卫星……）
  fireworks/         城市模型、街头漫步、烟花与火箭表演
  world*.ts          全球三维视图（街道、建筑、地形、地标）
  cinema/            电影模式
  astronomy/ stars/  天文计算与亮星
  internet/          光缆、交换中心、数据中心与 DNS 查询
  locales/ i18n/     中英文文本
  panels/ ui/        玻璃卡片界面
  data/              内置数据集（火山、板块边界、地理标注）
public/              内置城市数据、地标模型、行星与星空贴图
worker/              Cloudflare Worker：数据中转、定时调度、统计
scripts/             数据生成、线上数据源检查、截图生成
tests/               单元测试（node:test）与端到端测试（Playwright）
```

部署在 Cloudflare Workers（`wrangler.jsonc`）：静态资源，加上一个小型 Worker（`worker/`），提供 `/api/flights` 航班快照、`/api/launches` 发射日历、`/api/hazards` 自然灾害、`/api/space` 近地空间数据、`/api/internet/dns-flows` 实测 DNS 查询，以及 `/api/stats/collect` 和 `/api/stats/summary` 匿名统计接口。受保护的统计后台位于 `/admin`。本页截图由 [README Screenshots](.github/workflows/screenshots.yml) 工作流使用实时数据渲染生成。

数据工作流（航班快照每 15 分钟、自然灾害每 30 分钟、发射日历与站点检查每 2 小时、GFS 气温每日四次、近地空间数据每日一次）主要由 Worker 的 Cron 触发器通过 GitHub API 启动，以减少 GitHub 定时任务延迟造成的数据过期；GitHub Actions 定时任务仍作为备用。这需要在 Worker 中配置 Secret `GITHUB_DISPATCH_TOKEN`，使用仅具有本仓库 Actions 读取和写入权限的 fine-grained GitHub token。

## 隐私与匿名使用统计

TerraScope 提供可在设置中关闭的匿名使用统计。生产站点启用后，会记录浏览器随机访客编号、标签页会话编号、界面语言、粗略设备类别、功能使用事件和前台停留时长；国家由 Cloudflare 提供，来源网站只保留域名。

统计**不会收集**姓名、精确坐标、搜索词或完整页面网址。录制模式、非正式部署、浏览器启用 Do Not Track / Global Privacy Control 时不会发送统计；关闭统计开关后会删除本地访客编号。数据保存在 Cloudflare D1 中，超过 400 天的记录会自动清理。维护者统计后台采用浅色界面，位于 `/admin`，并由运行时 Secret 保护。

## 科学说明

- 卫星位置是根据公开轨道根数做的 SGP4 **预测**，不是实时遥测。
- 烟花和虚拟火箭发射均为艺术化模拟；粒子、烟雾、倒计时、轨迹、高度和速度不是现实事件的观测或遥测数据。
- 城市模型由地图数据加程序生成的细节组成：外墙、窗户灯光、行人、车流和装饰均为示意，地标的部分比例为估计。除采尔马特外街道都是平的，只有开普敦、大溪地和雷克雅未克周边带有真实山地。
- 全球三维视图的建筑覆盖和高度取决于 OpenStreetMap；车流、行人、过街设施和路灯为模拟。
- 气温图层是数值模式分析场，不是逐点观测。
- 近地空间结构图中的示例轨道朝向为示意；标注的轨道高度和倾角才是对应的参考量。
- 城市夜光是 2016 年的年度合成影像；极光帘幕的形状和动画是风格化的，位置和亮度来自 NOAA 预报。
- 航班覆盖取决于志愿者接收站，并不是全部航班；两次更新之间的位置按速度和航向推算。
- 火山颜色反映名录中的喷发年份，不是当前的预警级别。
- 地质单元是地表填图单元；同一位置有多个结果时作为候选项列出。
- 海底光缆只包含 OpenStreetMap 志愿者标注过的部分：约 24 万 km，而实际在役的约 140 万 km；主要集中在近岸和北大西洋、欧洲一带，其中不少是无名的短片段。标注了投产年份的很少，所以不提供按年份浏览。
- Wikidata 里有位置的互联网交换中心只有几十个，远少于实际数量；数据中心是 OSM 里已标注的设施。
- DNS 查询来自 RIPE Atlas 的一小部分探针（32 个公开 anchor，分布在六大洲的 32 个国家），反映的是任播路由的效果，不代表互联网流量的去向。

更多细节见 [docs/TECHNICAL.md](docs/TECHNICAL.md)。

## 许可证

代码采用 MIT 许可证；第三方数据集遵循各自的许可（见上表）。
