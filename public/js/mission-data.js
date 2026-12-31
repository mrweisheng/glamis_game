// 关卡任务数据：6 条主线 + 7 条可选任务。
// 该文件只保存逻辑与内容元数据，不依赖浏览器、DOM 或物理模块。
// 用户可见文案通过 titleKey / objectiveKey 等键在 text.js 中维护，
// title / objective / recordText 直接使用简体中文。
//
// 坐标口径：米；+x 向东，-z 向北。O01 / O02 的精确落点尚未实机标定，
// 因而明确标记 positionCalibration: 'pending'，切勿当作已验证坐标。

export const MAIN_BATCH_RULES = Object.freeze([
  { batch: 1, requiredCompleted: 0, description: '开局批次' },
  { batch: 2, requiredCompleted: 2, description: '批次 1 任意完成 2 个' },
  { batch: 3, requiredCompleted: 1, description: '批次 2 任意完成 1 个' },
]);

export const MAIN_BATCH_REQUIREMENTS = Object.freeze({
  2: { fromBatch: 1, required: 2 },
  3: { fromBatch: 2, required: 1 },
});

// 新档沙地车出生点：空槽直开与显式新建必须共用这一份数据。
export const INITIAL_SPAWN = Object.freeze({ x: 940, z: -800 });

// 北杆新场地：停车点、设备基座与皮卡车棚一起迁到实测平缓台地，避免车辆停在 20° 以上的陡坡。
// 皮卡位在停车点前向视野内，与设备基座和 8 m 停车圈都留出整车安全距离。
export const PICKUP_SPAWN = Object.freeze({ x: 626, z: -1335 });

export const NODE_RADIUS = Object.freeze({
  normal: 0,
  facility: 450,
  core: 800,
});

export const MISSION_DATA = Object.freeze([
  {
    id: 'M01', type: 'main', batch: 1,
    titleKey: 'mission.m01.title', title: 'Oldsmobile 沙丘试跑',
    landmark: 'Oldsmobile Hill', position: { x: 1038, z: -863 }, positionCalibration: 'documented',
    drivingStyle: '高速沙丘、短程冲刺',
    discovery: { methods: ['batch'], batch: 1 },
    startCondition: { type: 'batch_open', batch: 1 },
    objectiveKey: 'mission.m01.objective', objective: '在北侧沙丘完成指定驾驶并通过终点停车交互',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 1106, z: -971 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [0.1, 0.2], feedbackDeadlineMs: 100, actionKey: 'interact', calibration: 'candidate' },
    // 设施朝向来车方向：由旗口中点指向收车中心，和路线门共用同一套方位判断。
    propAnchor: { x: 1112.16, z: -977.56, yaw: -0.75356 },
    route: {
      version: 1, calibration: 'candidate', maxStepM: 180,
      steps: [
        {
          id: 'm01-gate', objectiveText: '驶过沙丘试跑旗口',
          targets: [{ id: 'flag-gate', kind: 'gate', a: { x: 1047.2, z: -873.3 }, b: { x: 1012.8, z: -906.7 }, direction: 'positive' }],
        },
        {
          id: 'm01-finish', objectiveText: '冲过旗口后，在坡顶宽地停稳收车',
          targets: [{ id: 'finish-zone', kind: 'circle', center: { x: 1106, z: -971 }, radius: 24 }],
        },
      ],
    },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.m01.sandRouteRecorded'], canCompleteEarly: true,
    recordText: '这段先下后上，缓台在第二面旗后。',
  },
  {
    id: 'M02', type: 'main', batch: 1,
    titleKey: 'mission.m02.title', title: 'Filler’s Hole 出碗',
    landmark: 'Filler’s Hole', position: { x: -78, z: -1972 }, positionCalibration: 'documented',
    drivingStyle: '松软碗地、低速脱困',
    discovery: { methods: ['batch'], batch: 1 },
    startCondition: { type: 'batch_open', batch: 1 },
    objectiveKey: 'mission.m02.objective', objective: '找到碗底现场标记，完成一次现场装置操作',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: -108, z: -2026 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [1, 2], feedbackDeadlineMs: 100, actionKey: 'interact', calibration: 'candidate' },
    // 泵站正面朝向低区出口，玩家从碗底爬上来时能正视阀轮与压力表。
    propAnchor: { x: -110.78, z: -2035.61, yaw: 0.28123 },
    route: {
      version: 4, calibration: 'candidate', maxStepM: 180,
      steps: [
        {
          id: 'm02-bowl-bottom', objectiveText: '先驶入 Filler’s Hole 低处，从两根白桩之间经过',
          // 低区与台地相距约 94 m，半径 18 m，不再与泵站停车圈相交。
          targets: [{ id: 'bowl-bottom', kind: 'circle', center: { x: -82, z: -1936 }, radius: 18 }],
        },
        {
          id: 'm02-pump-exit', objectiveText: '沿白环标出的出口驶上泵站台地（西肩较短，东侧较缓）',
          objectivePoint: { x: -82, z: -1985 },
          // 两道出口门各约 20 m 宽，法线由低处指向台地；走过哪一道就把 branchId 写入路线状态。
          targets: [
            {
              id: 'pump-exit-west', kind: 'gate', branch: 'west',
              a: { x: -108.1, z: -1977.85 }, b: { x: -89.9, z: -1986.15 },
              normal: { x: -0.277, z: -0.961 }, direction: 'positive',
            },
            {
              id: 'pump-exit-east', kind: 'gate', branch: 'east',
              a: { x: -87.89, z: -1989.44 }, b: { x: -68.11, z: -1986.56 },
              normal: { x: -0.277, z: -0.961 }, direction: 'positive',
            },
            // 容错：已从低区真实爬上台地但漏过白环门时，由台地圈补记出口（不伪造西肩/东侧分支）。
            { id: 'pump-exit-rim', kind: 'circle', center: { x: -108, z: -2026 }, radius: 20 },
          ],
        },
        {
          id: 'm02-pump-stop', objectiveText: '到泵站台地停稳',
          targets: [{ id: 'pump-terrace', kind: 'circle', center: { x: -108, z: -2026 }, radius: 20 }],
        },
      ],
    },
    nodeType: 'facility', nodeRadius: NODE_RADIUS.facility, unlocksVehicle: null,
    worldChanges: ['world.m02.bowlExitConfirmed', 'world.m02.facilityLit'], canCompleteEarly: true,
    recordText: '泵站亮了，反光板标出了刚才的出口。',
    recordTextByBranch: {
      west: '沿西肩短线上来，路线更短；泵站已经点亮。',
      east: '从东侧缓线绕上来，坡更缓；泵站已经点亮。',
    },
  },
  {
    id: 'M03', type: 'main', batch: 1,
    titleKey: 'mission.m03.title', title: '北杆恢复通电',
    landmark: '北杆', position: { x: 624, z: -1314 }, positionCalibration: 'candidate',
    positionNote: '评审基线把北杆从已验证退回候选；旧档与候选停车位需按第5节白模和两车四向实车复核后再定稿。',
    drivingStyle: '机械交互、核心世界事件',
    discovery: { methods: ['batch'], batch: 1 },
    startCondition: { type: 'batch_open', batch: 1 },
    objectiveKey: 'mission.m03.objective', objective: '停车后完成约 1～2 秒的现场机械动作',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 624, z: -1314 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [1, 2], feedbackDeadlineMs: 100, actionKey: 'interact', calibration: 'candidate' },
    // 设备基座与停车中心相距约 12 m，圆内任意合法停车都不会把车开进电杆底座。
    propAnchor: { x: 618, z: -1324.5, yaw: 0.52 },
    nodeType: 'core', nodeRadius: NODE_RADIUS.core, unlocksVehicle: 'pickup',
    worldChanges: ['world.m03.northPolePowered', 'world.pickupUnlocked', 'world.m03.coreLit'], canCompleteEarly: true,
    recordText: '北杆已通电，检修灯沿着电缆亮到车棚，皮卡就在棚下。',
  },
  {
    id: 'M04', type: 'main', batch: 2,
    titleKey: 'mission.m04.title', title: 'Dogleg 连续转向',
    landmark: 'Dogleg', position: { x: -467, z: -2865 }, positionCalibration: 'documented',
    drivingStyle: '连续转向、低速线路判断',
    discovery: { methods: ['batch'], batch: 2 },
    startCondition: { type: 'batch_open', batch: 2 },
    objectiveKey: 'mission.m04.objective', objective: '在旧道路岔口完成现场检查',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: -467, z: -2865 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [1, 2], feedbackDeadlineMs: 100, actionKey: 'interact' },
    // 岔路指向板朝向来车方向（赛道现场，带动画机构）
    propAnchor: { x: -472.08, z: -2872.43, yaw: 0.6 },
    // M04 第二体验样板（候选路线，待两车四向实车定稿）：
    // 沿旧路来向（东南→西北）先过第一道错位旗口，再顺弯转向 40° 过第二道旗口，
    // 最后进入岔口 22 m 圈，到指示板旁 8 m 内停稳按交互键。门宽 28 m，允许慢开。
    // 地形采样（TerrainData.sample）：G1 中点坡度 3.9°、两端 7.5°/7.2°；G2 中点 3.0°、
    // 两端 3.8°/3.1°；G1→G2 最大坡度 7.1°；G2→岔口 70 m 最大坡度 7.5°；该线最大纵坡约 10%。
    route: {
      version: 1, calibration: 'candidate', maxStepM: 180,
      steps: [
        {
          id: 'm04-entry', objectiveText: '沿旧路驶入第一道错位旗口',
          targets: [{
            id: 'm04-entry-gate', kind: 'gate',
            a: { x: -451.6, z: -2737.9 }, b: { x: -428.5, z: -2753.8 },
            normal: { x: -0.565, z: -0.825 }, direction: 'positive',
          }],
        },
        {
          id: 'm04-turn', objectiveText: '顺着弯道转过第二道旗口',
          targets: [{
            id: 'm04-turn-gate', kind: 'gate',
            a: { x: -487.9, z: -2796.8 }, b: { x: -460.1, z: -2794.0 },
            normal: { x: 0.0997, z: -0.995 }, direction: 'positive',
          }],
        },
        {
          id: 'm04-junction', objectiveText: '到岔路指示板旁停稳',
          targets: [{ id: 'm04-junction-zone', kind: 'circle', center: { x: -467, z: -2865 }, radius: 22 }],
        },
      ],
    },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.m04.doglegPassageMarked'], canCompleteEarly: true,
    recordText: '转过第二道弯，道班房在平原那头。',
  },
  {
    id: 'M05', type: 'main', batch: 2,
    titleKey: 'mission.m05.title', title: 'Brawley Slide 侧坡',
    landmark: 'Brawley Slide', position: { x: 2810, z: 1198 }, positionCalibration: 'documented',
    drivingStyle: '高速沙丘侧坡、重心控制',
    discovery: { methods: ['batch'], batch: 2 },
    startCondition: { type: 'batch_open', batch: 2 },
    objectiveKey: 'mission.m05.objective', objective: '到达侧坡观景点并完成安装/记录交互',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 2810, z: 1198 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [1, 2], feedbackDeadlineMs: 100, actionKey: 'interact' },
    // 坡肩测风架面向主活动区方向
    propAnchor: { x: 2816.15, z: 1204.58, yaw: -2.39 },
    // M05 候选路线（route v1，待两车四向实车定稿）：从北侧低地入口进入后二选一——
    // 横切侧坡（cross，104 m，最短）或沿东侧低地绕行（detour，146 m，更绕）。
    // 地形采样：入口 h≈89.2 m / 1.8°；入口→中心 98 m 最大表面坡度 15.2°；
    // 横切门中点 h≈89.9 m / 8.7°；低绕门中点 h≈99 m / 14°。两线最后都进 22 m 观景点圈。
    route: {
      version: 1, calibration: 'candidate', maxStepM: 180,
      steps: [
        {
          id: 'm05-entry', objectiveText: '从北侧低地驶入测风架入口旗口',
          targets: [{
            id: 'm05-entry-gate', kind: 'gate',
            a: { x: 2795, z: 1100 }, b: { x: 2825, z: 1100 },
            normal: { x: 0, z: 1 }, direction: 'positive',
          }],
        },
        {
          id: 'm05-choose', objectiveText: '选择横切侧坡，或沿低地绕行',
          targets: [
            {
              id: 'm05-cross-gate', kind: 'gate', branch: 'cross',
              a: { x: 2805.5, z: 1153.2 }, b: { x: 2784.5, z: 1146.8 },
              normal: { x: -0.287, z: 0.958 }, direction: 'positive',
            },
            {
              id: 'm05-detour-gate', kind: 'gate', branch: 'detour',
              a: { x: 2876.6, z: 1136.2 }, b: { x: 2863.4, z: 1153.8 },
              normal: { x: 0.8, z: 0.6 }, direction: 'positive',
            },
          ],
        },
        {
          id: 'm05-lookout', objectiveText: '到测风架旁停稳',
          targets: [{ id: 'm05-lookout-zone', kind: 'circle', center: { x: 2810, z: 1198 }, radius: 22 }],
        },
      ],
    },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.m05.slideRouteRecorded'], canCompleteEarly: true,
    recordText: '横坡尽头有片缓地，下面也绕得过。',
    recordTextByBranch: {
      cross: '贴着侧坡横切上来，线路最短；测风架已经立稳。',
      detour: '沿低地绕上来，路远一点，车头更稳。',
    },
  },
  {
    id: 'M06', type: 'main', batch: 3,
    titleKey: 'mission.m06.title', title: 'Osborne 岩坡观景',
    landmark: 'Osborne Overlook', position: { x: -2139, z: -3109 }, positionCalibration: 'documented',
    drivingStyle: '裸岩、长行程悬挂、低速攀爬',
    discovery: { methods: ['batch'], batch: 3 },
    startCondition: { type: 'batch_open', batch: 3 },
    objectiveKey: 'mission.m06.objective', objective: '到达观景点并完成现场标定交互',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: -2117.6, z: -3051.4 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [1, 2], feedbackDeadlineMs: 100, actionKey: 'interact' },
    // 方位框落在奥斯本观景木台旁（地标实际落点由 landmarks.spots.osborne 提供，朝向前院）
    propAnchor: { x: -2117.6, z: -3051.4, yaw: -0.5 },
    // M06 候选路线（route v1，待两车四向实车定稿）：从南侧低处沿岩坡向上爬升 130 m，
    // 两道方向门校验爬坡方向，进观景台 22 m 圈后到方位框旁 8 m 内停稳。
    // 地形采样：S130 h≈142.7 m / 6.8°；S60 h≈148.8 m / 19.8°；S30 h≈154.9 m / 18.4°；
    // 观景点 h≈157.3 m；全线最大表面坡度 24.7°、最大纵坡 22.3%（4L 低速攀爬场景）。
    route: {
      version: 1, calibration: 'candidate', maxStepM: 180,
      steps: [
        {
          id: 'm06-approach', objectiveText: '从南坡驶入岩坡入口旗口',
          targets: [{
            id: 'm06-approach-gate', kind: 'gate',
            a: { x: -2132.6, z: -2921.4 }, b: { x: -2102.6, z: -2921.4 },
            normal: { x: 0, z: -1 }, direction: 'positive',
          }],
        },
        {
          id: 'm06-climb', objectiveText: '沿岩坡向上，穿过半坡旗口',
          targets: [{
            id: 'm06-climb-gate', kind: 'gate',
            a: { x: -2130.6, z: -2991.4 }, b: { x: -2104.6, z: -2991.4 },
            normal: { x: 0, z: -1 }, direction: 'positive',
          }],
        },
        {
          id: 'm06-summit', objectiveText: '到观景台方位框旁停稳',
          targets: [{ id: 'm06-summit-zone', kind: 'circle', center: { x: -2117.6, z: -3051.4 }, radius: 22 }],
        },
      ],
    },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.m06.osborneMarkerSet'], canCompleteEarly: true,
    recordText: '从这里能看见来时的两道沙脊。',
  },

  // 可选任务；O01 / O02 的精确落点尚待实机标定。
  {
    id: 'O01', type: 'optional', batch: null,
    titleKey: 'mission.o01.title', title: '旧路基巡航',
    landmark: '旧路基（主活动区内）', position: { x: 1500, z: -300 }, positionCalibration: 'pending',
    positionNote: '文档只给出主活动区旧路基范围，坐标待实机标定；不得当作已验证落点。',
    drivingStyle: '中高速硬地巡航',
    discovery: { methods: ['scene_clue'], radiusM: 90 },
    startCondition: { type: 'discovered' },
    objectiveKey: 'mission.o01.objective', objective: '靠近旧路牌线索并记录一段旧路基',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 1500, z: -300 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [0.2, 0.5], feedbackDeadlineMs: 100, actionKey: 'interact' },
    propAnchor: { x: 1505.97, z: -294.67, yaw: -2.3 },
    // O01 轻量路线（route v1，随落点一起 pending）：沿旧路基 corridor 从西南向东北，
    // 两道旗口都在 90 m 线索发现半径内（约 75 m / 35 m），发现后顺势巡航到旧里程牌旁停稳。
    // 方向沿 world-zones 的 roadbed-main corridor（0.824, 0.567）。
    route: {
      version: 1, calibration: 'pending', maxStepM: 180,
      steps: [
        {
          id: 'o01-entry', objectiveText: '沿旧路基驶入第一道方向旗口',
          targets: [{
            id: 'o01-entry-gate', kind: 'gate',
            a: { x: 1443.9, z: -350.7 }, b: { x: 1432.5, z: -334.3 },
            normal: { x: 0.824, z: 0.567 }, direction: 'positive',
          }],
        },
        {
          id: 'o01-cruise', objectiveText: '沿硬路面继续巡航，穿过第二道旗口',
          targets: [{
            id: 'o01-cruise-gate', kind: 'gate',
            a: { x: 1476.3, z: -327.2 }, b: { x: 1466.1, z: -312.4 },
            normal: { x: 0.824, z: 0.567 }, direction: 'positive',
          }],
        },
        {
          id: 'o01-mile-marker', objectiveText: '到旧里程牌旁停稳',
          targets: [{ id: 'o01-mile-zone', kind: 'circle', center: { x: 1500, z: -300 }, radius: 22 }],
        },
      ],
    },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.o01.oldRoadRecorded'], canCompleteEarly: true,
    recordText: '硬底比两侧的沙安静。',
  },
  {
    id: 'O02', type: 'optional', batch: null,
    titleKey: 'mission.o02.title', title: '砾石浅沟',
    landmark: '河床/浅沟（主活动区内）', position: { x: 1200, z: -3000 }, positionCalibration: 'pending',
    positionNote: '文档只给出主活动区河床/浅沟范围，坐标待实机标定；不得当作已验证落点。',
    drivingStyle: '砾石、硬底混合路面',
    discovery: { methods: ['scene_clue'], radiusM: 90 },
    startCondition: { type: 'discovered' },
    objectiveKey: 'mission.o02.objective', objective: '找到浅沟现场线索并记录浅沟通行点',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 1200, z: -3000 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [0.2, 0.5], feedbackDeadlineMs: 100, actionKey: 'interact' },
    propAnchor: { x: 1200.96, z: -3007.94, yaw: -0.12 },
    // O02 轻量路线（route v1，随落点一起 pending）：沿 wash-hardpan corridor 从西南向东北的硬底浅沟，
    // 两道旗口在 90 m 线索发现半径内（约 75 m / 35 m），最后到水位尺旁停稳。
    // 方向沿 world-zones 的 wash-hardpan corridor（0.976, 0.217）。
    route: {
      version: 1, calibration: 'pending', maxStepM: 180,
      steps: [
        {
          id: 'o02-entry', objectiveText: '从浅沟入口驶入砾石旗口',
          targets: [{
            id: 'o02-entry-gate', kind: 'gate',
            a: { x: 1129.2, z: -3027.0 }, b: { x: 1124.4, z: -3005.6 },
            normal: { x: 0.976, z: 0.217 }, direction: 'positive',
          }],
        },
        {
          id: 'o02-passage', objectiveText: '沿硬底浅沟穿过第二道旗口',
          targets: [{
            id: 'o02-passage-gate', kind: 'gate',
            a: { x: 1168.0, z: -3017.4 }, b: { x: 1163.6, z: -2997.8 },
            normal: { x: 0.976, z: 0.217 }, direction: 'positive',
          }],
        },
        {
          id: 'o02-gauge', objectiveText: '到水位尺旁停稳',
          targets: [{ id: 'o02-gauge-zone', kind: 'circle', center: { x: 1200, z: -3000 }, radius: 22 }],
        },
      ],
    },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.o02.washPassageRecorded'], canCompleteEarly: true,
    recordText: '低岸的碎石下是硬底。',
  },
  {
    id: 'O03', type: 'optional', batch: null,
    titleKey: 'mission.o03.title', title: 'Glamis Flats 平原线',
    landmark: 'Glamis Flats', position: { x: 2882, z: -4127 }, positionCalibration: 'documented',
    drivingStyle: '平整硬地中高速',
    discovery: { methods: ['proximity', 'related:main:M04'], radiusM: 90, relatedMainIds: ['M04'] },
    startCondition: { type: 'discovered' },
    objectiveKey: 'mission.o03.objective', objective: '完成 Glamis Flats 现场记录并确认平原线',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 2915.6, z: -4084.1 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [1, 2], feedbackDeadlineMs: 100, actionKey: 'interact' },
    // 道班房前院停车位（地标实际落点由 landmarks.spots.glamisflats 提供）
    propAnchor: { x: 2915.6, z: -4084.1, yaw: 0.18 },
    nodeType: 'facility', nodeRadius: NODE_RADIUS.facility, unlocksVehicle: null,
    worldChanges: ['world.o03.glamisFlatsFacilityLit'], canCompleteEarly: true,
    recordText: '平原尽头有了夜里能认的灯。',
  },
  {
    id: 'O04', type: 'optional', batch: null,
    titleKey: 'mission.o04.title', title: 'Gecko Loop 环线',
    landmark: 'Gecko Loop', position: { x: -3061, z: 1695 }, positionCalibration: 'documented',
    drivingStyle: '中低速连续转向',
    discovery: { methods: ['scene_clue'], radiusM: 110 },
    startCondition: { type: 'discovered' },
    objectiveKey: 'mission.o04.objective', objective: '找到环线入口并记录 Gecko Loop 环线',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: -3061, z: 1695 }, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [0.5, 1], feedbackDeadlineMs: 100, actionKey: 'interact' },
    propAnchor: { x: -3067.78, z: 1699.24, yaw: 2.13 },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.o04.geckoLoopRecorded'], canCompleteEarly: true,
    recordText: '绕过背坡，缺口牌又出现了。',
  },
  {
    id: 'O05', type: 'optional', batch: null,
    titleKey: 'mission.o05.title', title: 'Lizard Hill 远眺',
    landmark: 'Lizard Hill', position: { x: 3917, z: 3002 }, positionCalibration: 'documented',
    drivingStyle: '长途自由驾驶',
    discovery: { methods: ['proximity', 'landmark_sighting'], radiusM: 120 },
    startCondition: { type: 'discovered' },
    objectiveKey: 'mission.o05.objective', objective: '抵达 Lizard Hill 并记录外围发现点',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 3917, z: 3002 }, radiusM: 10, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [0.2, 0.5], feedbackDeadlineMs: 100, actionKey: 'interact' },
    propAnchor: { x: 3921.91, z: 3008.31, yaw: -2.48 },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.o05.lizardHillRecorded'], canCompleteEarly: true,
    recordText: '双峰在低处看起来只剩一个。',
  },
  {
    id: 'O06', type: 'optional', batch: null,
    titleKey: 'mission.o06.title', title: 'China Wall 远景',
    landmark: 'China Wall', position: { x: 6458, z: 4796 }, positionCalibration: 'documented',
    drivingStyle: '自由探索与高速巡航',
    discovery: { methods: ['proximity', 'landmark_sighting'], radiusM: 140 },
    startCondition: { type: 'discovered' },
    objectiveKey: 'mission.o06.objective', objective: '抵达 China Wall 并记录外围地标',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 6458, z: 4796 }, radiusM: 10, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [0.2, 0.5], feedbackDeadlineMs: 100, actionKey: 'interact' },
    propAnchor: { x: 6463.64, z: 4801.68, yaw: -2.36 },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.o06.chinaWallRecorded'], canCompleteEarly: true,
    recordText: '沿墙走，低处有一道风口。',
  },
  {
    id: 'O07', type: 'optional', batch: null,
    titleKey: 'mission.o07.title', title: 'The Wall 边缘',
    landmark: 'The Wall', position: { x: 6412, z: 7227 }, positionCalibration: 'documented',
    drivingStyle: '自由探索与沙丘巡航',
    discovery: { methods: ['proximity', 'landmark_sighting'], radiusM: 140 },
    startCondition: { type: 'discovered' },
    objectiveKey: 'mission.o07.objective', objective: '抵达 The Wall 并记录边缘地标',
    completion: { type: 'onsite_interaction', immediateSettlement: true, requiresReturn: false, replayable: false },
    interaction: { point: { x: 6412, z: 7227 }, radiusM: 10, stopSpeedKmh: 5, cancelSpeedKmh: 3, durationSec: [0.2, 0.5], feedbackDeadlineMs: 100, actionKey: 'interact' },
    propAnchor: { x: 6416.53, z: 7233.6, yaw: -2.54 },
    nodeType: 'normal', nodeRadius: NODE_RADIUS.normal, unlocksVehicle: null,
    worldChanges: ['world.o07.wallEdgeRecorded'], canCompleteEarly: true,
    recordText: '最后一道沙脊之后，来路还看得见。',
  },
]);

export const MISSION_IDS = Object.freeze(MISSION_DATA.map((m) => m.id));
export const MISSION_BY_ID = Object.freeze(Object.fromEntries(MISSION_DATA.map((m) => [m.id, m])));
export function getMission(id) { return MISSION_BY_ID[id] || null; }
export function getMainMissions() { return MISSION_DATA.filter((m) => m.type === 'main'); }
export function getOptionalMissions() { return MISSION_DATA.filter((m) => m.type === 'optional'); }
export function missionsInBatch(batch) { return MISSION_DATA.filter((m) => m.type === 'main' && m.batch === batch); }

// 空槽直开与“显式新建”共用的初始朝向与追踪目标：
// 朝向 M01 第一道真实门的中点，避免新建并刷新后回到 yaw=0 且没有追踪任务。
export function getNewGameStart() {
  const mission = MISSION_DATA.find((m) => m.id === 'M01') || MISSION_DATA[0];
  const target = mission?.route?.steps?.[0]?.targets?.[0];
  const point = target?.kind === 'gate' && target.a && target.b
    ? { x: (target.a.x + target.b.x) * 0.5, z: (target.a.z + target.b.z) * 0.5 }
    : (target?.center || mission?.interaction?.point || mission?.position || INITIAL_SPAWN);
  return {
    x: INITIAL_SPAWN.x,
    z: INITIAL_SPAWN.z,
    yaw: Math.atan2(point.x - INITIAL_SPAWN.x, point.z - INITIAL_SPAWN.z),
    trackedId: mission?.id || null,
  };
}